import type { CollectionConfig } from 'payload'

import { endpointsSegundoFactor, exigirSegundoFactorAlLoguear } from '@/lib/seguridad/segundo-factor'

const nadie = () => false

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'Usuario', plural: 'Usuarios' },
  admin: { useAsTitle: 'email', group: 'Sistema' },
  // además del límite por IP (src/lib/seguridad), Payload traba la cuenta tras 5 contraseñas mal durante 10 min
  auth: { maxLoginAttempts: 5, lockTime: 10 * 60_000 },
  // /login y /reset-password reemplazan a los de Payload: login en dos pasos y reset sin iniciar sesión
  endpoints: endpointsSegundoFactor,
  hooks: { beforeLogin: [exigirSegundoFactorAlLoguear] },
  fields: [
    { name: 'nombre', type: 'text' },
    {
      name: 'segundoFactor',
      type: 'group',
      label: 'Verificación en dos pasos',
      // sólo se cambia desde Seguridad (con el código vigente): nadie lo edita por la API ni desde este formulario
      access: { create: nadie, update: nadie },
      admin: {
        readOnly: true,
        description: 'Se configura en Seguridad (menú lateral). Es obligatoria para usar el admin.',
      },
      fields: [
        {
          name: 'metodo',
          type: 'select',
          label: 'Método',
          options: [
            { label: 'App de autenticación (TOTP)', value: 'totp' },
            { label: 'Código por mail', value: 'email' },
          ],
        },
        // secreto TOTP cifrado con una clave derivada de PAYLOAD_SECRET; nunca sale por la API
        { name: 'secreto', type: 'text', hidden: true },
        // último paso TOTP aceptado: el mismo código no sirve dos veces
        { name: 'ultimoPaso', type: 'number', hidden: true },
        { name: 'actualizado', type: 'date', label: 'Último cambio', admin: { date: { pickerAppearance: 'dayAndTime' } } },
      ],
    },
  ],
}
