import type { EmailAdapter } from 'payload'

/** Cabecera que marca un mail con códigos de verificación: su contenido no se imprime nunca. */
export const CABECERA_SENSIBLE = 'X-Contenido-Sensible'

const esSensible = (headers: unknown) => {
  if (!headers) return false
  const lista = Array.isArray(headers)
    ? headers.map((h: { key?: string }) => h.key)
    : Object.keys(headers as Record<string, unknown>)
  return lista.some((k) => k?.toLowerCase() === CABECERA_SENSIBLE.toLowerCase())
}

// Cuando no hay RESEND_API_KEY: en vez de mandar el mail, lo imprime en la consola del server
// (con los links sueltos, para poder abrir el de "restablecer contraseña").
// En producción sólo se imprimen destinatario y asunto: el link de reset es una credencial. Los mails con códigos
// de verificación (CABECERA_SENSIBLE) no muestran el contenido en ningún entorno.
export const emailConsola: EmailAdapter = ({ payload }) => ({
  name: 'consola',
  defaultFromAddress: 'no-responder@localhost',
  defaultFromName: 'Plantilla edificio 3D',
  sendEmail: async (mensaje) => {
    const encabezado = `[email] Para: ${String(mensaje.to)} · Asunto: ${mensaje.subject ?? ''}`
    if (process.env.NODE_ENV === 'production' || esSensible(mensaje.headers)) {
      payload.logger.info(`${encabezado} · [contenido oculto]`)
      return { ok: true }
    }
    const html = typeof mensaje.html === 'string' ? mensaje.html : ''
    const links = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1])
    payload.logger.info(
      [encabezado, ...links.map((l) => `[email] Link: ${l}`), typeof mensaje.text === 'string' ? mensaje.text : '']
        .filter(Boolean)
        .join('\n'),
    )
    return { ok: true }
  },
})
