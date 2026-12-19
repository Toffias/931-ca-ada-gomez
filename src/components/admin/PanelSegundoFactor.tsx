'use client'

import { Button } from '@payloadcms/ui'
import { type FormEvent, useState } from 'react'

import { CampoAdmin, mensajeDeError, pedirJson } from './comun'

type Metodo = 'totp' | 'email'

const NOMBRES: Record<Metodo, string> = { totp: 'App de autenticación', email: 'Código por mail' }

// Cada etapa de la pantalla. Cambiar o desactivar arranca pidiendo el código vigente.
type Etapa =
  | { tipo: 'estado' }
  | { tipo: 'vigente'; accion: 'cambiar' | 'desactivar'; metodoNuevo?: Metodo }
  | { tipo: 'alta'; metodo: Metodo; qr?: string; secreto?: string }

export function PanelSegundoFactor({ metodoInicial, email }: { metodoInicial: Metodo | null; email: string }) {
  const [metodo, setMetodo] = useState<Metodo | null>(metodoInicial)
  const [etapa, setEtapa] = useState<Etapa>({ tipo: 'estado' })
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [enviando, setEnviando] = useState(false)

  const limpiar = () => {
    setCodigo('')
    setError('')
  }

  async function correr(fn: () => Promise<void>) {
    setEnviando(true)
    setError('')
    setAviso('')
    try {
      await fn()
    } finally {
      setEnviando(false)
    }
  }

  /** Empieza el alta (o el cambio, con el código vigente ya puesto). */
  const iniciar = (nuevo: Metodo, codigoActual?: string) =>
    correr(async () => {
      const r = await pedirJson('/api/users/segundo-factor/iniciar', { metodo: nuevo, codigoActual })
      if (!r.ok) return setError(mensajeDeError(r.datos, 'No se pudo empezar la configuración.'))
      setCodigo('')
      setEtapa({ tipo: 'alta', metodo: nuevo, qr: r.datos.qr as string | undefined, secreto: r.datos.secreto as string | undefined })
    })

  const confirmar = (e: FormEvent) => {
    e.preventDefault()
    return correr(async () => {
      const r = await pedirJson('/api/users/segundo-factor/confirmar', { codigo })
      if (!r.ok) {
        setCodigo('')
        return setError(mensajeDeError(r.datos, 'El código no es correcto.'))
      }
      setMetodo(r.datos.metodo as Metodo)
      setEtapa({ tipo: 'estado' })
      limpiar()
      setAviso('Listo: la verificación en dos pasos quedó activada. Cerramos tus otras sesiones y te avisamos por mail.')
      // el resto del admin recién se habilita con la sesión actualizada
      if (!metodo) window.setTimeout(() => window.location.assign('/admin'), 1500)
    })
  }

  /** Pide el código vigente para cambiar o desactivar; si es por mail, primero lo manda. */
  const pedirVigente = (accion: 'cambiar' | 'desactivar', metodoNuevo?: Metodo) =>
    correr(async () => {
      if (metodo === 'email') {
        const r = await pedirJson('/api/users/segundo-factor/enviar-codigo', {})
        if (!r.ok) return setError(mensajeDeError(r.datos, 'No se pudo mandar el código.'))
      }
      limpiar()
      setEtapa({ tipo: 'vigente', accion, metodoNuevo })
    })

  const usarVigente = (e: FormEvent) => {
    e.preventDefault()
    if (etapa.tipo !== 'vigente') return
    if (etapa.accion === 'cambiar' && etapa.metodoNuevo) return iniciar(etapa.metodoNuevo, codigo)
    return correr(async () => {
      const r = await pedirJson('/api/users/segundo-factor/desactivar', { codigoActual: codigo })
      if (!r.ok) {
        setCodigo('')
        return setError(mensajeDeError(r.datos, 'El código no es correcto.'))
      }
      setMetodo(null)
      setEtapa({ tipo: 'estado' })
      limpiar()
      setAviso('Desactivaste la verificación en dos pasos. Para seguir usando el admin, configurala de nuevo.')
    })
  }

  const cancelar = () => {
    setEtapa({ tipo: 'estado' })
    limpiar()
  }

  const errorYAviso = (
    <>
      {error && <p role="alert" style={{ color: 'var(--theme-error-500)' }}>{error}</p>}
      {aviso && <p role="status" style={{ color: 'var(--theme-success-500)' }}>{aviso}</p>}
    </>
  )

  if (etapa.tipo === 'alta') {
    return (
      <form onSubmit={confirmar} style={{ maxWidth: 520 }} noValidate>
        <h2>{NOMBRES[etapa.metodo]}</h2>
        {etapa.metodo === 'totp' ? (
          <>
            <p>Escaneá el código con tu app (Google Authenticator, 1Password, Authy, Microsoft Authenticator…).</p>
            {etapa.qr && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={etapa.qr} alt="Código QR para la app de autenticación" width={220} height={220} style={{ background: '#fff', padding: 8 }} />
            )}
            <p>
              ¿No podés escanear? Cargá esta clave a mano: <code style={{ userSelect: 'all', wordBreak: 'break-all' }}>{etapa.secreto}</code>
            </p>
            <p>Después poné el código de 6 dígitos que muestra la app.</p>
          </>
        ) : (
          <p>Te mandamos un código de 6 dígitos a {email}. Ponelo acá para activar la verificación por mail.</p>
        )}
        <CampoAdmin
          id="codigo-alta"
          etiqueta="Código"
          valor={codigo}
          alCambiar={(v) => setCodigo(v.replace(/\D/g, '').slice(0, 6))}
          autoComplete="one-time-code"
          inputMode="numeric"
          autoFocus
        />
        {errorYAviso}
        <div style={{ display: 'flex', gap: 'var(--base)' }}>
          <Button type="submit" disabled={enviando || codigo.length !== 6}>
            Activar
          </Button>
          <Button type="button" buttonStyle="secondary" onClick={cancelar}>
            Cancelar
          </Button>
        </div>
      </form>
    )
  }

  if (etapa.tipo === 'vigente') {
    return (
      <form onSubmit={usarVigente} style={{ maxWidth: 520 }} noValidate>
        <h2>{etapa.accion === 'desactivar' ? 'Desactivar la verificación' : 'Cambiar el método'}</h2>
        <p>
          {metodo === 'email'
            ? `Te mandamos un código a ${email}. Ponelo para confirmar que sos vos.`
            : 'Poné el código que muestra tu app de autenticación ahora, para confirmar que sos vos.'}
        </p>
        <CampoAdmin
          id="codigo-vigente"
          etiqueta="Código actual"
          valor={codigo}
          alCambiar={(v) => setCodigo(v.replace(/\D/g, '').slice(0, 6))}
          autoComplete="one-time-code"
          inputMode="numeric"
          autoFocus
        />
        {errorYAviso}
        <div style={{ display: 'flex', gap: 'var(--base)' }}>
          <Button type="submit" disabled={enviando || codigo.length !== 6} buttonStyle={etapa.accion === 'desactivar' ? 'error' : 'primary'}>
            {etapa.accion === 'desactivar' ? 'Desactivar' : 'Continuar'}
          </Button>
          <Button type="button" buttonStyle="secondary" onClick={cancelar}>
            Cancelar
          </Button>
        </div>
      </form>
    )
  }

  return (
    <div style={{ maxWidth: 620 }}>
      <h2>Verificación en dos pasos</h2>
      {metodo ? (
        <p>
          Activada con <strong>{NOMBRES[metodo].toLowerCase()}</strong>. Cada vez que ingreses al admin te vamos a pedir
          un código además de la contraseña.
        </p>
      ) : (
        <p>
          <strong>Es obligatoria para usar el admin.</strong> Elegí cómo querés recibir el código que te vamos a pedir al
          ingresar, además de la contraseña.
        </p>
      )}
      {errorYAviso}
      <div style={{ display: 'flex', gap: 'var(--base)', flexWrap: 'wrap' }}>
        {(['totp', 'email'] as const)
          .filter((m) => m !== metodo || metodo === 'totp') // con TOTP se puede volver a configurar (celular nuevo)
          .map((m) => (
            <Button
              key={m}
              buttonStyle={metodo ? 'secondary' : 'primary'}
              disabled={enviando}
              onClick={() => (metodo ? pedirVigente('cambiar', m) : iniciar(m))}
            >
              {metodo ? (m === metodo ? 'Configurar en otro celular' : `Cambiar a ${NOMBRES[m].toLowerCase()}`) : NOMBRES[m]}
            </Button>
          ))}
        {metodo && (
          <Button buttonStyle="error" disabled={enviando} onClick={() => pedirVigente('desactivar')}>
            Desactivar
          </Button>
        )}
      </div>
      {!metodo && (
        <p style={{ marginTop: 'var(--base)', opacity: 0.8 }}>
          Recomendamos la app de autenticación: funciona sin conexión y no depende del mail.
        </p>
      )}
    </div>
  )
}
