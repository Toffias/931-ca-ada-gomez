import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { PanelSegundoFactor } from './PanelSegundoFactor'

// /admin/seguridad: configurar, cambiar o desactivar la verificación en dos pasos. Es la única pantalla que ve un
// usuario que todavía no la configuró.
export function VistaSeguridad({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const { req, locale, permissions, visibleEntities } = initPageResult
  // las vistas propias del admin no exigen sesión por sí solas
  if (!req.user) redirect('/admin/login?redirect=%2Fadmin%2Fseguridad')
  const metodo = (req.user as { segundoFactor?: { metodo?: 'totp' | 'email' | null } }).segundoFactor?.metodo ?? null

  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user}
      visibleEntities={visibleEntities}
    >
      <Gutter>
        <h1 style={{ margin: 'calc(var(--base) * 2) 0 var(--base)' }}>Seguridad</h1>
        <PanelSegundoFactor metodoInicial={metodo} email={req.user.email ?? ''} />
      </Gutter>
    </DefaultTemplate>
  )
}
