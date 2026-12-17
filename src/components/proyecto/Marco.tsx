'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useLayoutEffect, useState } from 'react'

import { linkWhatsApp } from '@/lib/formato'
import { quitarIdioma } from '@/lib/idiomas'
import type { ItemMenu } from '@/lib/navegacion'
import { useProyecto } from '@/lib/store-proyecto'
import { llegar } from '@/lib/transiciones'
import type { Disponibilidad, Imagen, Proyecto } from '@/lib/tipos'

import { EnlaceProfundo } from '../ui/EnlaceProfundo'
import { Icono } from '../ui/Icono'
import { useRutas, useTextos } from '../ui/ProveedorIdioma'
import { BotonTema } from './BotonTema'
import { ConsultaModal } from './ConsultaModal'
import { LogoAdaptable, tieneEntidad } from './MarcaEntidad'
import { ModalQR } from './ModalQR'
import { PantallaCarga } from './PantallaCarga'
import { SelectorIdioma } from './SelectorIdioma'
import { SincronizarDisponibilidad } from './SincronizarDisponibilidad'
import { ModalSuscripcionObra } from './SuscripcionObra'

type Props = {
  proyecto: Pick<Proyecto, 'nombre' | 'eslogan' | 'logo' | 'contacto' | 'legal' | 'privacidad' | 'desarrolladora' | 'comercializadora' | 'tema'>
  menu: ItemMenu[]
  disponibilidad: Disponibilidad
  /** sección Obra prendida en el admin: ofrece la suscripción a los avances la primera vez */
  suscripcionObra: boolean
  /** imagen destacada para el modal "Seguí la obra" (último avance o portada del proyecto) */
  imagenObra?: Imagen | null
  ultimoAvance?: { titulo: string; fecha: string } | null
  children: React.ReactNode
}

// Navegación global (spec B): menú lateral, tema, QR de la pantalla, pantalla completa y zoom.
// Vive en el layout, así no se remonta al pasar de una pantalla a otra.
export function Marco({ proyecto, menu, disponibilidad, suscripcionObra, imagenObra, ultimoAvance, children }: Props) {
  const pathname = usePathname()
  const rutas = useRutas()
  const t = useTextos()
  const { menuAbierto, set } = useProyecto()
  const [pantallaCompleta, setPantallaCompleta] = useState(false)

  // el menú se cierra al navegar y con Escape
  useEffect(() => set({ menuAbierto: false, hover: null }), [pathname, set])
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && set({ menuAbierto: false, qrAbierto: false })
    const fs = () => setPantallaCompleta(!!document.fullscreenElement)
    window.addEventListener('keydown', tecla)
    document.addEventListener('fullscreenchange', fs)
    return () => {
      window.removeEventListener('keydown', tecla)
      document.removeEventListener('fullscreenchange', fs)
    }
  }, [set])

  const alternarPantalla = () => {
    if (document.fullscreenElement) document.exitFullscreen()
    else document.documentElement.requestFullscreen?.().catch(() => {})
  }

  // se compara la sección sin el prefijo del idioma ("/en/p/torre/3" → "/p")
  const seccion = (url: string) => '/' + (quitarIdioma(url.split('?')[0]).ruta.split('/')[1] ?? '')
  const activo = (href: string) => seccion(href) === seccion(pathname)

  const c = proyecto.contacto
  const com = proyecto.comercializadora
  const des = proyecto.desarrolladora
  const conComercializadora = tieneEntidad(com)
  const conDesarrolladora = tieneEntidad(des)
  return (
    <div className="marco">
      <SincronizarDisponibilidad inicial={disponibilidad} />

      <header className="barra-superior">
        <div className="grupo">
          <button className="boton-icono" aria-label={t.marco.abrirMenu} aria-expanded={menuAbierto} onClick={() => set({ menuAbierto: true })}>
            <Icono nombre="menu" />
          </button>
        </div>
        <div className="grupo">
          <SelectorIdioma />
          <BotonTema defecto={proyecto.tema} />
          <button className="boton-icono" aria-label={t.marco.qr} title={t.marco.qrCorto} onClick={() => set({ qrAbierto: true })}>
            <Icono nombre="qr" />
          </button>
          <button
            className="boton-icono solo-escritorio"
            aria-label={pantallaCompleta ? t.comun.salirPantallaCompleta : t.comun.pantallaCompleta}
            title={t.comun.pantallaCompleta}
            onClick={alternarPantalla}
          >
            <Icono nombre={pantallaCompleta ? 'salirPantalla' : 'pantalla'} />
          </button>
        </div>
      </header>

      <div className={`menu-fondo${menuAbierto ? ' abierto' : ''}`} onClick={() => set({ menuAbierto: false })} aria-hidden />
      <nav className={`menu-lateral${menuAbierto ? ' abierto' : ''}`} aria-label={t.marco.menuPrincipal} aria-hidden={!menuAbierto} inert={!menuAbierto}>
        <div className="menu-cabecera">
          <button className="boton-icono" aria-label={t.marco.cerrarMenu} onClick={() => set({ menuAbierto: false })}>
            <Icono nombre="cerrar" />
          </button>
          <EnlaceProfundo
            href={rutas.intro()}
            tipo="salir"
            className={`marca-proyecto menu-logo${!proyecto.logo && conComercializadora ? ' menu-logo-comercial' : ''}`}
          >
            {proyecto.logo ? (
              <img src={proyecto.logo.url} alt={proyecto.nombre} />
            ) : conComercializadora ? (
              <>
                <span className="menu-rol">{com.etiqueta || t.marca.comercializa}</span>
                {com.logo || com.logoClaro ? (
                  <LogoAdaptable oscuro={com.logo} claro={com.logoClaro} alt={com.nombre || t.marca.comercializa} />
                ) : (
                  <span className="menu-logo-texto">{com.nombre}</span>
                )}
              </>
            ) : (
              proyecto.nombre
            )}
          </EnlaceProfundo>
        </div>
        <ul>
          {menu.map((item) => (
            <li key={item.etiqueta}>
              <Link href={item.href} className={`menu-item${activo(item.href) ? ' activo' : ''}`}>
                <Icono nombre={item.icono} />
                {item.etiqueta}
              </Link>
              {item.hijos && (
                <ul className="menu-hijos">
                  {item.hijos.map((h) => (
                    <li key={h.href}>
                      <Link href={h.href} className={pathname === h.href.split('?')[0] ? 'activo' : ''}>
                        {h.etiqueta}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
        <div className="menu-pie">
          {conDesarrolladora && (
            <div className="menu-desarrolladora">
              <div className="menu-desarrolladora-texto">
                <span className="menu-rol">{des.etiqueta || t.marca.desarrolla}</span>
                {des.nombre &&
                  (des.web ? (
                    <a href={des.web} target="_blank" rel="noreferrer">
                      {des.nombre}
                    </a>
                  ) : (
                    <span>{des.nombre}</span>
                  ))}
              </div>
              {(des.logo || des.logoClaro) &&
                (des.web ? (
                  <a className="menu-desarrolladora-logo" href={des.web} target="_blank" rel="noreferrer" aria-label={des.nombre || t.marca.desarrolla}>
                    <LogoAdaptable oscuro={des.logo} claro={des.logoClaro} alt={des.nombre || t.marca.desarrolla} />
                  </a>
                ) : (
                  <span className="menu-desarrolladora-logo">
                    <LogoAdaptable oscuro={des.logo} claro={des.logoClaro} alt={des.nombre || t.marca.desarrolla} />
                  </span>
                ))}
            </div>
          )}
          <div className="menu-contacto">
            {c.whatsapp && (
              <a href={linkWhatsApp(c.whatsapp, t.comun.whatsappProyecto(proyecto.nombre))} target="_blank" rel="noreferrer" aria-label="WhatsApp">
                <Icono nombre="whatsapp" />
              </a>
            )}
            {c.telefono && (
              <a href={`tel:${c.telefono.replace(/[^\d+]/g, '')}`} aria-label={t.marco.telefono}>
                <Icono nombre="telefono" />
              </a>
            )}
            {c.email && (
              <a href={`mailto:${c.email}`} aria-label="Email">
                <Icono nombre="contacto" />
              </a>
            )}
          </div>
          {/* crédito del estudio que hizo la web; el logo cambia de versión con el tema */}
          <div className="menu-credito">
            <small>{t.marco.sitioDesarrolladoPor}</small>
            <a href="https://apzsoftware.online" target="_blank" rel="noreferrer">
              <img className="solo-claro" src="/creditos/apz-software.png" alt="APZ Software" width={480} height={362} />
              <img className="solo-oscuro" src="/creditos/apz-software-oscuro.png" alt="APZ Software" width={480} height={362} />
            </a>
          </div>
        </div>
      </nav>

      <main className="contenido">{children}</main>

      {/* useSearchParams: sin este límite toda la página dejaría de ser estática */}
      <Suspense>
        <ModalQR nombre={proyecto.nombre} />
        <AvisoLlegada />
      </Suspense>
      <ConsultaModal privacidad={proyecto.privacidad} whatsapp={c.whatsapp} motivos={c.motivos} />
      <ModalSuscripcionObra
        nombre={proyecto.nombre}
        eslogan={proyecto.eslogan}
        privacidad={proyecto.privacidad}
        automatico={suscripcionObra}
        imagen={imagenObra}
        ultimoAvance={ultimoAvance}
      />
      <PantallaCarga
        nombre={proyecto.nombre}
        logo={proyecto.logo}
        eslogan={proyecto.eslogan}
        desarrolladora={proyecto.desarrolladora}
        comercializadora={proyecto.comercializadora}
      />
    </div>
  )
}

// cuando cambia la URL, la pantalla nueva ya está montada: termina la transición de profundidad (lib/transiciones)
function AvisoLlegada() {
  const pathname = usePathname()
  const busqueda = useSearchParams()
  useLayoutEffect(() => llegar(), [pathname, busqueda])
  return null
}
