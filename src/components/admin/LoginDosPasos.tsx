'use client'

import { Button } from '@payloadcms/ui'
import { type FormEvent, useState } from 'react'

import { CampoAdmin, mensajeDeError, pedirJson } from './comun'

// Reemplaza la pantalla de login del admin: primero email y contraseña, después el código del segundo factor.
// El servidor no emite la sesión hasta que el código es correcto (src/lib/seguridad/segundo-factor.ts).

type Paso = { tipo: 'credenciales' } | { tipo: 'codigo'; metodo: 'totp' | 'email' }

const destino = () => {
  const r = new URLSearchParams(window.location.search).get('redirect')
  // sólo rutas internas del admin: nada de redirigir afuera
  return r && r.startsWith('/admin') && !r.startsWith('//') ? r : '/admin'
}

export function LoginDosPasos() {
  const [paso, setPaso] = useState<Paso>({ tipo: 'credenciales' })
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function ingresar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setError('')
    try {
      const r = await pedirJson('/api/users/login', { email, password })
      if (!r.ok) return setError(mensajeDeError(r.datos, 'El email o la contraseña no son correctos.'))
      if (r.datos.segundoFactor === 'totp' || r.datos.segundoFactor === 'email') {
        setPaso({ tipo: 'codigo', metodo: r.datos.segundoFactor })
        setPassword('')
        return
      }
      // sin 2FA configurado: entra y el admin lo manda a Seguridad
      window.location.assign(r.datos.configurarSegundoFactor ? '/admin/seguridad' : destino())
    } finally {
      setEnviando(false)
    }
  }

  async function verificar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setError('')
    try {
      const r = await pedirJson('/api/users/login/segundo-factor', { codigo })
      if (r.ok) return window.location.assign(destino())
      setCodigo('')
      setError(mensajeDeError(r.datos, 'El código no es correcto.'))
      // el desafío venció o se agotó: vuelta al primer paso
      if (r.datos.reiniciar) {
        setPaso({ tipo: 'credenciales' })
      }
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="login-dos-pasos" style={{ width: '100%', maxWidth: 420, margin: '0 auto' }}>
      {paso.tipo === 'credenciales' ? (
        <form onSubmit={ingresar} noValidate>
          <h2 style={{ marginBottom: 'var(--base)' }}>Ingresar</h2>
          <CampoAdmin id="email" etiqueta="Email" tipo="email" valor={email} alCambiar={setEmail} autoComplete="email" autoFocus />
          <CampoAdmin
            id="password"
            etiqueta="Contraseña"
            tipo="password"
            valor={password}
            alCambiar={setPassword}
            autoComplete="current-password"
          />
          <p style={{ margin: 'calc(var(--base) / 2) 0' }}>
            <a href="/admin/forgot">¿Olvidaste la contraseña?</a>
          </p>
          {error && <p role="alert" className="login-dos-pasos__error" style={{ color: 'var(--theme-error-500)' }}>{error}</p>}
          <Button type="submit" size="large" disabled={enviando || !email || !password} buttonStyle="primary">
            {enviando ? 'Verificando…' : 'Continuar'}
          </Button>
        </form>
      ) : (
        <form onSubmit={verificar} noValidate>
          <h2 style={{ marginBottom: 'var(--base)' }}>Verificación en dos pasos</h2>
          <p style={{ marginBottom: 'var(--base)' }}>
            {paso.metodo === 'totp'
              ? 'Poné el código de 6 dígitos de tu app de autenticación.'
              : 'Te mandamos un código de 6 dígitos por mail. Vence en unos minutos.'}
          </p>
          <CampoAdmin
            id="codigo"
            etiqueta="Código"
            valor={codigo}
            alCambiar={(v) => setCodigo(v.replace(/\D/g, '').slice(0, 6))}
            autoComplete="one-time-code"
            inputMode="numeric"
            autoFocus
          />
          {error && <p role="alert" style={{ color: 'var(--theme-error-500)' }}>{error}</p>}
          <Button type="submit" size="large" disabled={enviando || codigo.length !== 6} buttonStyle="primary">
            {enviando ? 'Verificando…' : 'Ingresar'}
          </Button>
          <p style={{ marginTop: 'var(--base)' }}>
            <button
              type="button"
              className="btn--style-none"
              style={{ background: 'none', border: 0, padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}
              onClick={() => {
                setPaso({ tipo: 'credenciales' })
                setCodigo('')
                setError('')
              }}
            >
              Volver
            </button>
          </p>
        </form>
      )}
    </div>
  )
}
