/**
 * Quita la verificación en dos pasos de un usuario que perdió el celular o la casilla, y cierra sus sesiones.
 * Al volver a ingresar, el admin lo manda a Seguridad a configurarla de nuevo.
 *
 *   pnpm seguridad:quitar-2fa <email>
 *
 * Se corre en el servidor (necesita el .env y la base): es la salida de emergencia, no hay botón en el admin
 * para que una sesión robada no pueda sacarle el 2FA a otro.
 */
import config from '@payload-config'
import { getPayload } from 'payload'

async function main() {
  const email = (process.argv.slice(2).find((a) => a.includes('@')) ?? '').trim().toLowerCase()
  if (!email) throw new Error('Uso: pnpm seguridad:quitar-2fa <email>')
  const payload = await getPayload({ config })
  const user = await payload.db.findOne<{ id: number | string }>({ collection: 'users', where: { email: { equals: email } } })
  if (!user) throw new Error(`No hay un usuario con el email ${email}`)
  await payload.db.updateOne({
    collection: 'users',
    id: user.id,
    data: {
      segundoFactor: { metodo: null, secreto: null, ultimoPaso: null, actualizado: new Date().toISOString() },
      sessions: [],
    },
    returning: false,
  })
  payload.logger.warn({ evento: 'segundo_factor_quitado', email }, `[2FA] verificación en dos pasos quitada a ${email}`)
  process.exit(0)
}

// top-level await: `payload run` termina el proceso apenas se importa el archivo
try {
  await main()
} catch (err) {
  console.error(err)
  process.exit(1)
}
