// Códigos de un solo uso que se mandan por mail (login en dos pasos, confirmar cambios del 2FA).
// Nunca se guardan ni se loguean en claro: queda un HMAC. Cada intento se cuenta ANTES de comparar, así dos
// pedidos simultáneos no pueden probar más códigos que el tope; al llegar al tope o al usarse, el código muere.

import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'

type Entrada = { hash: Buffer; vence: number; intentos: number }

export type Verificacion = 'ok' | 'invalido' | 'vencido' | 'agotado' | 'inexistente'

export class CodigosPorMail {
  private codigos = new Map<string, Entrada>()

  constructor(
    private clave: () => string,
    private ahora: () => number = Date.now,
  ) {}

  private hmac(id: string, codigo: string) {
    return createHmac('sha256', this.clave()).update(`${id}|${codigo}`).digest()
  }

  /** Genera un código nuevo para `id` (pisa el anterior) y lo devuelve para mandarlo por mail. */
  crear(id: string, vigenciaMs: number): string {
    const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0')
    this.codigos.set(id, { hash: this.hmac(id, codigo), vence: this.ahora() + vigenciaMs, intentos: 0 })
    this.limpiar()
    return codigo
  }

  verificar(id: string, codigo: string, maxIntentos: number): Verificacion {
    const entrada = this.codigos.get(id)
    if (!entrada) return 'inexistente'
    if (entrada.vence <= this.ahora()) {
      this.codigos.delete(id)
      return 'vencido'
    }
    // primero se cuenta el intento, después se compara
    entrada.intentos++
    if (entrada.intentos > maxIntentos) {
      this.codigos.delete(id)
      return 'agotado'
    }
    const limpio = codigo.replace(/\s+/g, '')
    const ok = /^\d{6}$/.test(limpio) && timingSafeEqual(entrada.hash, this.hmac(id, limpio))
    if (ok) {
      this.codigos.delete(id) // de un solo uso
      return 'ok'
    }
    if (entrada.intentos >= maxIntentos) this.codigos.delete(id)
    return 'invalido'
  }

  descartar(id: string) {
    this.codigos.delete(id)
  }

  private limpiar() {
    const ahora = this.ahora()
    for (const [id, e] of this.codigos) if (e.vence <= ahora) this.codigos.delete(id)
  }
}
