// Límite por IP con ventana fija y bloqueo automático. En memoria: el sitio corre en un solo proceso de pm2.
// Un reinicio (deploy) borra contadores y bloqueos, a propósito: no hay estado que limpiar a mano.

import { type ConfigSeguridad, type Grupo, leerConfig } from './config'
import { claveIp, enRango, esLocal, type Ip, ipDelPedido } from './ip'

type Cabeceras = { get(nombre: string): string | null }

type Ventana = { inicio: number; cantidad: number }

export type Resultado =
  | { permitido: true }
  | { permitido: false; motivo: 'bloqueada' | 'tope'; hasta: number; clave: string }

export type AvisoBloqueo = { clave: string; grupo: Grupo; hasta: number; cantidad: number; ventanaMs: number }

const LIMPIEZA_CADA = 1000

export class Limitador {
  private ventanas = new Map<string, Ventana>()
  private bloqueos = new Map<string, number>()
  private pedidos = 0

  constructor(
    private ahora: () => number = Date.now,
    private alBloquear: (aviso: AvisoBloqueo) => void = registrarBloqueo,
  ) {}

  /** ¿La IP está bloqueada? Devuelve hasta cuándo (ms) o null. */
  bloqueadaHasta(clave: string): number | null {
    const hasta = this.bloqueos.get(clave)
    if (hasta === undefined) return null
    if (hasta <= this.ahora()) {
      this.bloqueos.delete(clave)
      return null
    }
    return hasta
  }

  /** Cuenta un pedido del grupo. Pasar el tope bloquea la IP entera (todos los grupos) por `bloqueoMs`. */
  registrar(clave: string, grupo: Grupo, config: ConfigSeguridad): Resultado {
    const ahora = this.ahora()
    if (++this.pedidos % LIMPIEZA_CADA === 0) this.limpiar(ahora, config)

    const bloqueada = this.bloqueadaHasta(clave)
    if (bloqueada) return { permitido: false, motivo: 'bloqueada', hasta: bloqueada, clave }

    const { cantidad, ventanaMs } = config.limites[grupo]
    const id = `${grupo}|${clave}`
    // ventana fija: arranca con el primer pedido y se reinicia entera cuando vence
    let ventana = this.ventanas.get(id)
    if (!ventana || ahora - ventana.inicio >= ventanaMs) {
      ventana = { inicio: ahora, cantidad: 0 }
      this.ventanas.set(id, ventana)
    }
    ventana.cantidad++
    if (ventana.cantidad <= cantidad) return { permitido: true }

    const hasta = ahora + config.bloqueoMs
    this.bloqueos.set(clave, hasta)
    this.alBloquear({ clave, grupo, hasta, cantidad, ventanaMs })
    return { permitido: false, motivo: 'tope', hasta, clave }
  }

  private limpiar(ahora: number, config: ConfigSeguridad) {
    const ventanaMax = Math.max(...Object.values(config.limites).map((l) => l.ventanaMs))
    for (const [id, v] of this.ventanas) if (ahora - v.inicio >= ventanaMax) this.ventanas.delete(id)
    for (const [clave, hasta] of this.bloqueos) if (hasta <= ahora) this.bloqueos.delete(clave)
  }
}

function registrarBloqueo({ clave, grupo, hasta, cantidad, ventanaMs }: AvisoBloqueo) {
  // una línea JSON: queda en los logs de pm2 y se puede buscar por "ip_bloqueada"
  console.warn(
    JSON.stringify({
      nivel: 'warn',
      evento: 'ip_bloqueada',
      ip: clave,
      grupo,
      tope: `${cantidad} cada ${ventanaMs / 60_000} min`,
      hasta: new Date(hasta).toISOString(),
    }),
  )
}

// Una sola instancia por proceso: el proxy de Next y las rutas/acciones se compilan por separado, pero comparten
// globalThis. Symbol.for da la misma clave en los dos.
const CLAVE_GLOBAL = Symbol.for('ca931.seguridad.limitador')
type ConLimitador = typeof globalThis & { [CLAVE_GLOBAL]?: Limitador }

export function limitador(): Limitador {
  const g = globalThis as ConLimitador
  return (g[CLAVE_GLOBAL] ??= new Limitador())
}

/** Exenta: lo desactivó el interruptor, IP desconocida (sin proxy de confianza), local o en la lista de exentas. */
export function estaExenta(ip: Ip | null, config: ConfigSeguridad): boolean {
  if (!config.activa || !ip) return true
  return esLocal(ip) || config.ipsExentas.some((r) => enRango(ip, r))
}

export type Evaluacion = { exenta: true } | { exenta: false; clave: string }

export function evaluarPedido(cabeceras: Cabeceras, config: ConfigSeguridad = leerConfig()): Evaluacion {
  const ip = ipDelPedido(cabeceras, config.confiarEnProxy, config.cabeceraIp)
  if (estaExenta(ip, config)) return { exenta: true }
  return { exenta: false, clave: claveIp(ip!) }
}

/** Para Server Actions y Route Handlers: cuenta el pedido y dice si sigue. */
export function limitarPedido(cabeceras: Cabeceras, grupo: Grupo, config: ConfigSeguridad = leerConfig()): Resultado {
  const ev = evaluarPedido(cabeceras, config)
  if (ev.exenta) return { permitido: true }
  return limitador().registrar(ev.clave, grupo, config)
}
