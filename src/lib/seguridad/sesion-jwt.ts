// Verifica la cookie de sesión de Payload sin cargar Payload (lo usa el proxy para saber si un pedido es anónimo).
// Sólo firma y vencimiento: alcanza para no bloquear a un admin logueado. La sesión en sí la valida Payload después.

import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

/** Payload firma con los primeros 32 caracteres del sha256 hex de PAYLOAD_SECRET (ver payload/dist/index.js). */
export const secretoDePayload = (secret: string) => createHash('sha256').update(secret).digest('hex').slice(0, 32)

const base64url = (b: Buffer) => b.toString('base64url')

export function jwtValido(token: string | undefined, secret: string, ahoraMs = Date.now()): boolean {
  if (!token || !secret) return false
  const partes = token.split('.')
  if (partes.length !== 3) return false
  const [cabecera, cuerpo, firma] = partes
  try {
    const { alg } = JSON.parse(Buffer.from(cabecera, 'base64url').toString('utf8'))
    if (alg !== 'HS256') return false
    const esperada = base64url(createHmac('sha256', secretoDePayload(secret)).update(`${cabecera}.${cuerpo}`).digest())
    const a = Buffer.from(firma)
    const b = Buffer.from(esperada)
    if (a.length !== b.length || !timingSafeEqual(a, b)) return false
    const { exp } = JSON.parse(Buffer.from(cuerpo, 'base64url').toString('utf8'))
    return typeof exp === 'number' && exp * 1000 > ahoraMs
  } catch {
    return false
  }
}
