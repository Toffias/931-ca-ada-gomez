'use client'

import { Link } from '@payloadcms/ui'
import { usePathname } from 'next/navigation'

// Entrada "Seguridad" en el menú lateral del admin (verificación en dos pasos).
export function EnlaceSeguridad() {
  const activo = usePathname() === '/admin/seguridad'
  return (
    <Link href="/admin/seguridad" className={`nav__link${activo ? ' active' : ''}`} prefetch={false}>
      {activo && <div className="nav__link-indicator" />}
      <span className="nav__link-label">Seguridad</span>
    </Link>
  )
}
