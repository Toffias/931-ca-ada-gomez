// Configuración del endurecimiento de auth, toda por variables de entorno (ver .env.example).
// Se lee en cada pedido (es barato) para que los tests y un cambio de .env + reload no necesiten build.

export const GRUPOS = ['login', 'cuenta', 'token', 'formularios'] as const
export type Grupo = (typeof GRUPOS)[number]

export type Limite = { cantidad: number; ventanaMs: number }

/** De qué cabecera sale la IP: la que pisa el proxy, nunca una que el cliente pueda mandar tal cual. */
export type CabeceraIp = 'x-real-ip' | 'x-forwarded-for'

export type ConfigSeguridad = {
  activa: boolean
  confiarEnProxy: boolean
  cabeceraIp: CabeceraIp
  bloqueoMs: number
  ipsExentas: string[]
  limites: Record<Grupo, Limite>
  codigo: { maxIntentos: number; vigenciaMs: number }
}

const MIN = 60_000

// tope por defecto de cada grupo: cantidad de pedidos por ventana (en minutos)
const POR_DEFECTO: Record<Grupo, [number, number]> = {
  login: [10, 5],
  cuenta: [5, 60],
  token: [5, 10],
  formularios: [5, 60],
}

type Entorno = Record<string, string | undefined>

const booleano = (v: string | undefined, defecto: boolean) =>
  v === undefined || v.trim() === '' ? defecto : !/^(0|false|no|off)$/i.test(v.trim())

const entero = (v: string | undefined, defecto: number) => {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : defecto
}

/** "10/5" = 10 pedidos cada 5 minutos */
function limite(v: string | undefined, [cantidad, minutos]: [number, number]): Limite {
  const m = v?.trim().match(/^(\d+)\s*\/\s*(\d+)$/)
  return m && Number(m[1]) > 0 && Number(m[2]) > 0
    ? { cantidad: Number(m[1]), ventanaMs: Number(m[2]) * MIN }
    : { cantidad, ventanaMs: minutos * MIN }
}

export function leerConfig(env: Entorno = process.env): ConfigSeguridad {
  return {
    activa: booleano(env.SEGURIDAD_ACTIVA, true),
    // en producción el sitio está detrás de nginx: la IP real llega en X-Real-IP / X-Forwarded-For
    confiarEnProxy: booleano(env.SEGURIDAD_CONFIAR_EN_PROXY, true),
    cabeceraIp: env.SEGURIDAD_CABECERA_IP?.trim().toLowerCase() === 'x-forwarded-for' ? 'x-forwarded-for' : 'x-real-ip',
    bloqueoMs: entero(env.SEGURIDAD_BLOQUEO_MINUTOS, 60) * MIN,
    ipsExentas: (env.SEGURIDAD_IPS_EXENTAS ?? '')
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean),
    limites: Object.fromEntries(
      GRUPOS.map((g) => [g, limite(env[`SEGURIDAD_LIMITE_${g.toUpperCase()}`], POR_DEFECTO[g])]),
    ) as Record<Grupo, Limite>,
    codigo: {
      maxIntentos: entero(env.SEGURIDAD_CODIGO_MAX_INTENTOS, 5),
      vigenciaMs: entero(env.SEGURIDAD_CODIGO_MINUTOS, 10) * MIN,
    },
  }
}
