'use client'

import { useAuth } from '@payloadcms/ui'
import { usePathname, useRouter } from 'next/navigation'
import { type ReactNode, useEffect } from 'react'

// Sin verificación en dos pasos, el admin sólo deja estar en Seguridad (y salir). Es la parte visible: lo que de
// verdad lo impide son las reglas de acceso (src/lib/seguridad/segundo-factor.ts), que le niegan todo lo demás.
const LIBRES = ['/admin/seguridad', '/admin/logout', '/admin/login', '/admin/forgot', '/admin/reset']

export function GuardiaSegundoFactor({ children }: { children?: ReactNode }) {
  const { user } = useAuth<{ segundoFactor?: { metodo?: string | null } }>()
  const ruta = usePathname()
  const router = useRouter()
  const falta = Boolean(user && !user.segundoFactor?.metodo)
  const libre = LIBRES.some((r) => ruta === r || ruta.startsWith(`${r}/`))

  useEffect(() => {
    if (falta && !libre) router.replace('/admin/seguridad')
  }, [falta, libre, router])

  return <>{children}</>
}
