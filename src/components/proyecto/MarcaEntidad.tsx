import type { EntidadMarca, Imagen } from '@/lib/tipos'

export const tieneEntidad = (e?: EntidadMarca | null): e is EntidadMarca =>
  Boolean(e && (e.nombre || e.logo || e.logoClaro))

type LogoAdaptableProps = {
  oscuro?: Imagen | null
  claro?: Imagen | null
  alt: string
  /** sobre fotos o renders el fondo siempre es oscuro: usa la versión para fondo oscuro */
  sobreFoto?: boolean
  className?: string
}

/**
 * Logo que cambia de versión según el tema (oscuro/claro) con CSS puro, sin parpadeo al hidratar.
 * Si sólo hay una versión cargada, la usa en ambos temas con un halo suave de contraste.
 */
export function LogoAdaptable({ oscuro, claro, alt, sobreFoto, className }: LogoAdaptableProps) {
  const base = className ? `logo-adaptable ${className}` : 'logo-adaptable'
  if (sobreFoto) {
    const img = oscuro ?? claro
    if (!img) return null
    return <img className={`${base}${!oscuro ? ' logo-unico' : ''}`} src={img.url} alt={alt} />
  }
  if (oscuro && claro) {
    return (
      <>
        <img className={`${base} solo-oscuro`} src={oscuro.url} alt={alt} />
        <img className={`${base} solo-claro`} src={claro.url} alt={alt} />
      </>
    )
  }
  const unica = oscuro ?? claro
  if (!unica) return null
  return <img className={`${base} logo-unico`} src={unica.url} alt={alt} />
}

type FirmaMarcasProps = {
  comercializadora?: EntidadMarca | null
  desarrolladora?: EntidadMarca | null
  etiquetaComercializa: string
  etiquetaDesarrolla: string
  variante: 'intro' | 'carga' | 'cierre'
  /** envuelve cada marca en su link web si está cargado */
  enlace?: boolean
}

/**
 * Firma compartida entre la inmobiliaria (comercializadora) y la constructora (desarrolladora).
 * Si falta una de las dos, muestra sólo la que está cargada para mantener compatibilidad con la plantilla.
 */
export function FirmaMarcas({
  comercializadora,
  desarrolladora,
  etiquetaComercializa,
  etiquetaDesarrolla,
  variante,
  enlace = false,
}: FirmaMarcasProps) {
  const items: { clave: string; entidad: EntidadMarca; rol: string }[] = []
  if (tieneEntidad(comercializadora)) {
    items.push({ clave: 'comercializadora', entidad: comercializadora, rol: comercializadora.etiqueta || etiquetaComercializa })
  }
  if (tieneEntidad(desarrolladora)) {
    items.push({ clave: 'desarrolladora', entidad: desarrolladora, rol: desarrolladora.etiqueta || etiquetaDesarrolla })
  }
  if (!items.length) return null

  const sobreFoto = variante === 'intro'
  return (
    <div className={`firma-marcas firma-${variante}${items.length === 1 ? ' firma-sola' : ''}`}>
      {items.map((item, i) => {
        const { entidad, rol } = item
        const tieneLogo = Boolean(entidad.logo || entidad.logoClaro)
        const marca = tieneLogo ? (
          <LogoAdaptable oscuro={entidad.logo} claro={entidad.logoClaro} alt={entidad.nombre || rol} sobreFoto={sobreFoto} />
        ) : (
          <span className="firma-nombre">{entidad.nombre}</span>
        )
        const contenido =
          enlace && entidad.web ? (
            <a className="firma-enlace" href={entidad.web} target="_blank" rel="noreferrer" aria-label={entidad.nombre || rol}>
              {marca}
            </a>
          ) : (
            <span className="firma-marca">{marca}</span>
          )

        return (
          <div className="firma-bloque" key={item.clave}>
            {i > 0 && <span className="firma-divisor" aria-hidden />}
            <div className="firma-item">
              <span className="firma-rol">{rol}</span>
              {contenido}
            </div>
          </div>
        )
      })}
    </div>
  )
}
