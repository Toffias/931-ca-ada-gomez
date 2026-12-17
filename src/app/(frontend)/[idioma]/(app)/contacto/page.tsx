import { FormConsulta } from '@/components/proyecto/FormConsulta'
import { LogoAdaptable, tieneEntidad } from '@/components/proyecto/MarcaEntidad'
import { Icono } from '@/components/ui/Icono'
import { obtenerProyecto, obtenerTorres } from '@/lib/datos'
import { linkWhatsApp } from '@/lib/formato'
import { textosServidor } from '@/lib/idioma-servidor'

export const revalidate = 60

export async function generateMetadata() {
  return { title: (await textosServidor()).contacto.kicker }
}

// Contacto (spec Q): canales directos y el mismo formulario que "Consultar precio", con origen "contacto".
export default async function PaginaContacto() {
  const [p, torres, t] = await Promise.all([obtenerProyecto(), obtenerTorres(), textosServidor()])
  const c = p.contacto
  const com = p.comercializadora
  const des = p.desarrolladora
  const foto = torres[0]?.portada
  return (
    <div className="pantalla pantalla-contacto">
      {foto && <img className="contacto-foto" src={foto.grande} alt={foto.alt} />}
      <section className="contacto-panel">
        {tieneEntidad(com) && (
          <div className="contacto-comercializa">
            <span className="contacto-rol">{t.marca.atencionComercial}</span>
            {com.logo || com.logoClaro ? (
              com.web ? (
                <a className="contacto-comercializa-logo" href={com.web} target="_blank" rel="noreferrer" aria-label={com.nombre || t.marca.comercializa}>
                  <LogoAdaptable oscuro={com.logo} claro={com.logoClaro} alt={com.nombre || t.marca.comercializa} />
                </a>
              ) : (
                <span className="contacto-comercializa-logo">
                  <LogoAdaptable oscuro={com.logo} claro={com.logoClaro} alt={com.nombre || t.marca.comercializa} />
                </span>
              )
            ) : (
              <strong>{com.nombre}</strong>
            )}
          </div>
        )}
        <span className="kicker">{t.contacto.kicker}</span>
        <h1>{t.contacto.titulo}</h1>
        <div className="contacto-canales">
          {c.whatsapp && (
            <a href={linkWhatsApp(c.whatsapp, t.comun.whatsappProyecto(p.nombre))} target="_blank" rel="noreferrer">
              <Icono nombre="whatsapp" /> <span>WhatsApp<small>{t.contacto.whatsapp}</small></span>
            </a>
          )}
          {c.telefono && (
            <a href={`tel:${c.telefono.replace(/[^\d+]/g, '')}`}>
              <Icono nombre="telefono" /> <span>{c.telefono}<small>{c.horario ?? t.contacto.llamanos}</small></span>
            </a>
          )}
          {c.email && (
            <a href={`mailto:${c.email}`}>
              <Icono nombre="contacto" /> <span>{c.email}<small>{t.contacto.escribinos}</small></span>
            </a>
          )}
          {c.direccion && (
            <div>
              <Icono nombre="ubicacion" /> <span>{c.direccion}<small>{c.horario}</small></span>
            </div>
          )}
        </div>
        <FormConsulta pedido={{ origen: 'contacto' }} privacidad={p.privacidad} motivos={c.motivos} />
        {tieneEntidad(des) && (
          <div className="contacto-credito">
            <div className="contacto-credito-texto">
              <span className="contacto-rol">{des.etiqueta || t.contacto.desarrolla}</span>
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
                <a className="contacto-credito-logo" href={des.web} target="_blank" rel="noreferrer" aria-label={des.nombre || t.contacto.desarrolla}>
                  <LogoAdaptable oscuro={des.logo} claro={des.logoClaro} alt={des.nombre || t.contacto.desarrolla} />
                </a>
              ) : (
                <span className="contacto-credito-logo">
                  <LogoAdaptable oscuro={des.logo} claro={des.logoClaro} alt={des.nombre || t.contacto.desarrolla} />
                </span>
              ))}
          </div>
        )}
      </section>
    </div>
  )
}
