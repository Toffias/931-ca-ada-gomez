// TOTP (RFC 6238, HMAC-SHA1, 6 dígitos, pasos de 30 s): lo que usan Google Authenticator, 1Password, Authy…
// Sin dependencias, con node:crypto.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export const PASO_S = 30
const DIGITOS = 6

export function base32(buf: Buffer): string {
  let bits = 0
  let valor = 0
  let salida = ''
  for (const byte of buf) {
    valor = (valor << 8) | byte
    bits += 8
    while (bits >= 5) {
      salida += ALFABETO[(valor >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) salida += ALFABETO[(valor << (5 - bits)) & 31]
  return salida
}

export function desdeBase32(texto: string): Buffer {
  const limpio = texto.toUpperCase().replace(/[\s=]/g, '')
  let bits = 0
  let valor = 0
  const bytes: number[] = []
  for (const c of limpio) {
    const i = ALFABETO.indexOf(c)
    if (i < 0) throw new Error('base32 inválido')
    valor = (valor << 5) | i
    bits += 5
    if (bits >= 8) {
      bytes.push((valor >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

/** Secreto nuevo de 160 bits, en base32 (lo que se carga en la app). */
export const generarSecreto = () => base32(randomBytes(20))

export function codigoTotp(secreto: Buffer, paso: number, algoritmo: 'sha1' | 'sha256' | 'sha512' = 'sha1', digitos = DIGITOS) {
  const contador = Buffer.alloc(8)
  contador.writeBigUInt64BE(BigInt(paso))
  const h = createHmac(algoritmo, secreto).update(contador).digest()
  const o = h[h.length - 1] & 0xf
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]
  return String(n % 10 ** digitos).padStart(digitos, '0')
}

export const pasoActual = (ahoraMs = Date.now()) => Math.floor(ahoraMs / 1000 / PASO_S)

/**
 * Verifica el código con ±1 paso de tolerancia (relojes desfasados). Devuelve el paso que coincidió o null.
 * `ultimoPaso` es el último ya usado: no se acepta de nuevo ni uno anterior (cada código sirve una sola vez).
 */
export function verificarTotp(secretoBase32: string, codigo: string, ultimoPaso: number | null | undefined, ahoraMs = Date.now()) {
  const limpio = codigo.replace(/\s+/g, '')
  if (!/^\d{6}$/.test(limpio)) return null
  const secreto = desdeBase32(secretoBase32)
  const actual = pasoActual(ahoraMs)
  for (const paso of [actual - 1, actual, actual + 1]) {
    if (ultimoPaso != null && paso <= ultimoPaso) continue
    if (timingSafeEqual(Buffer.from(codigoTotp(secreto, paso)), Buffer.from(limpio))) return paso
  }
  return null
}

/** URI otpauth:// para el QR. */
export function uriTotp(secretoBase32: string, cuenta: string, emisor: string) {
  const etiqueta = encodeURIComponent(`${emisor}:${cuenta}`)
  const q = new URLSearchParams({ secret: secretoBase32, issuer: emisor, algorithm: 'SHA1', digits: String(DIGITOS), period: String(PASO_S) })
  return `otpauth://totp/${etiqueta}?${q.toString()}`
}
