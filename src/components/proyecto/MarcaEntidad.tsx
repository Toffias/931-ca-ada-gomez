import type { EntidadMarca, FuenteLogo, Imagen, Proyecto, VarianteFondoLogo } from '@/lib/tipos'

export const tieneEntidad = (e?: EntidadMarca | null): e is EntidadMarca =>
  Boolean(e && (e.nombre || e.logo || e.logoClaro))

type LogoAdaptableProps = {
  oscuro?: Imagen | null
  claro?: Imagen | null
  alt: string
  /**
   * Fuerza una versión fija (por ejemplo sobre fotos de portada):
   * - `'oscuro'`: usa el logo para fondo oscuro (blanco / claro), con fallback al otro
   * - `'claro'`: usa el logo para fondo claro (negro / oscuro), con fallback al otro
   * Sin este prop, el logo cambia automáticamente según el tema del sitio (`data-tema`).
   */
  forzar?: VarianteFondoLogo
  className?: string
}

/**
 * Logo que cambia de versión según el tema (oscuro/claro) con CSS puro, sin parpadeo al hidratar.
 * Si se pasa `forzar`, fija la versión elegida para fondos con imagen.
 */
export function LogoAdaptable({ oscuro, claro, alt, forzar, className }: LogoAdaptableProps) {
  const base = className ? `logo-adaptable ${className}` : 'logo-adaptable'
  if (forzar) {
    const img = forzar === 'claro' ? (claro ?? oscuro) : (oscuro ?? claro)
    if (!img) return null
    const varianteClase = forzar === 'claro' ? ' logo-sobre-claro' : ' logo-sobre-oscuro'
    return <img className={`${base}${varianteClase}`} src={img.url} alt={alt} />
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

export type LogoResuelto = {
  oscuro: Imagen | null
  claro: Imagen | null
  alt: string
  /** etiqueta de rol cuando el logo corresponde a comercializadora o desarrolladora */
  rol: string | null
  /** nombre visible en texto si la entidad elegida no tiene imagen */
  texto: string
}

/**
 * Resuelve qué marca y par de logos usar según la fuente elegida en el admin (`logoMenu` o `logoIntro`).
 * Si se elige comercializadora/desarrolladora pero no está cargada, cae al logo del proyecto (o su nombre).
 */
export function resolverLogo(
  proyecto: Pick<Proyecto, 'nombre' | 'logo' | 'logoClaro' | 'comercializadora' | 'desarrolladora'>,
  fuente: FuenteLogo,
  etiquetas: { comercializa: string; desarrolla: string },
): LogoResuelto {
  if (fuente === 'nombre') {
    return { oscuro: null, claro: null, alt: proyecto.nombre, rol: null, texto: proyecto.nombre }
  }
  if (fuente === 'comercializadora' && tieneEntidad(proyecto.comercializadora)) {
    const com = proyecto.comercializadora
    const rol = com.etiqueta || etiquetas.comercializa
    return {
      oscuro: com.logo,
      claro: com.logoClaro,
      alt: com.nombre || rol,
      rol,
      texto: com.nombre || proyecto.nombre,
    }
  }
  if (fuente === 'desarrolladora' && tieneEntidad(proyecto.desarrolladora)) {
    const des = proyecto.desarrolladora
    const rol = des.etiqueta || etiquetas.desarrolla
    return {
      oscuro: des.logo,
      claro: des.logoClaro,
      alt: des.nombre || rol,
      rol,
      texto: des.nombre || proyecto.nombre,
    }
  }
  return {
    oscuro: proyecto.logo,
    claro: proyecto.logoClaro,
    alt: proyecto.nombre,
    rol: null,
    texto: proyecto.nombre,
  }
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

  const forzar = variante === 'intro' ? 'oscuro' : undefined
  return (
    <div className={`firma-marcas firma-${variante}${items.length === 1 ? ' firma-sola' : ''}`}>
      {items.map((item, i) => {
        const { entidad, rol } = item
        const tieneLogo = Boolean(entidad.logo || entidad.logoClaro)
        const marca = tieneLogo ? (
          <LogoAdaptable oscuro={entidad.logo} claro={entidad.logoClaro} alt={entidad.nombre || rol} forzar={forzar} />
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
