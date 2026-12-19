// Cifrado de secretos guardados en la base (el secreto TOTP), con una clave derivada de PAYLOAD_SECRET.
// Si alguien se lleva un backup de la base sin el .env, no puede generar códigos.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

const clave = (secret: string) => createHash('sha256').update(`ca931:segundo-factor:${secret}`).digest()

export function cifrar(texto: string, secret: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', clave(secret), iv)
  const datos = Buffer.concat([c.update(texto, 'utf8'), c.final()])
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), datos.toString('base64url')].join('.')
}

export function descifrar(cifrado: string, secret: string): string {
  const [version, iv, tag, datos] = cifrado.split('.')
  if (version !== 'v1' || !iv || !tag || !datos) throw new Error('secreto cifrado inválido')
  const d = createDecipheriv('aes-256-gcm', clave(secret), Buffer.from(iv, 'base64url'))
  d.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([d.update(Buffer.from(datos, 'base64url')), d.final()]).toString('utf8')
}
