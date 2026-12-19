import { type NextRequest, NextResponse } from 'next/server'

import { CABECERA_IDIOMA, COOKIE_IDIOMA, esIdioma, IDIOMA_DEFECTO, type Idioma, idiomaDelNavegador } from '@/lib/idiomas'
import { leerConfig } from '@/lib/seguridad/config'
import { evaluarPedido, limitador } from '@/lib/seguridad/limites'
import { grupoDeRuta } from '@/lib/seguridad/rutas'
import { jwtValido } from '@/lib/seguridad/sesion-jwt'

// cookie de sesión de Payload (`${cookiePrefix}-token`; no cambiamos el prefijo)
const COOKIE_SESION = 'payload-token'

export function proxy(req: NextRequest) {
  const bloqueo = seguridad(req)
  if (bloqueo) return bloqueo
  // el idioma sólo aplica al sitio público (lo que antes filtraba el matcher)
  if (!/^\/(admin|api)(\/|$)/.test(req.nextUrl.pathname)) return idiomaDelSitio(req)
  return NextResponse.next()
}

/**
 * Límite por IP de los endpoints anónimos de auth y bloqueo de la IP que pase un tope: mientras dure, todo pedido
 * anónimo recibe 403 (con sesión válida se sigue). Las Server Actions de formularios cuentan por su cuenta.
 */
function seguridad(req: NextRequest): NextResponse | null {
  const config = leerConfig()
  const ev = evaluarPedido(req.headers, config)
  if (ev.exenta) return null

  const anonimo = !jwtValido(req.cookies.get(COOKIE_SESION)?.value, process.env.PAYLOAD_SECRET ?? '')
  const lim = limitador()
  if (anonimo && lim.bloqueadaHasta(ev.clave)) return prohibido(req)

  const grupo = grupoDeRuta(req.method, req.nextUrl.pathname)
  if (grupo && !lim.registrar(ev.clave, grupo, config).permitido) return prohibido(req)
  return null
}

function prohibido(req: NextRequest) {
  const api = req.nextUrl.pathname.startsWith('/api/')
  return api
    ? NextResponse.json({ errors: [{ message: 'Demasiados intentos. Probá de nuevo más tarde.' }] }, { status: 403 })
    : new NextResponse('Acceso bloqueado temporalmente por demasiados intentos.', {
        status: 403,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
}

// Idioma del sitio público (ver src/lib/idiomas.ts):
// - /en/…: se sirve tal cual y queda guardado en la cookie (así entra el selector de idioma).
// - /es/… (el de defecto con prefijo): redirige a la URL sin prefijo, guardando la elección.
// - sin prefijo: si el visitante eligió otro idioma (cookie) o, la primera vez, su navegador lo prefiere, redirige
//   a /<idioma>/…; si no, se reescribe por dentro a /es/… para caer en app/(frontend)/[idioma].
function idiomaDelSitio(req: NextRequest) {
  const { pathname } = req.nextUrl
  const primero = pathname.split('/')[1]
  const cookie = req.cookies.get(COOKIE_IDIOMA)?.value

  if (esIdioma(primero)) {
    if (primero === IDIOMA_DEFECTO) {
      const url = req.nextUrl.clone()
      url.pathname = pathname.slice(primero.length + 1) || '/'
      return guardar(NextResponse.redirect(url), primero, cookie)
    }
    return guardar(seguir(req, primero), primero, cookie)
  }

  const elegido = esIdioma(cookie) ? cookie : idiomaDelNavegador(req.headers.get('accept-language'))
  if (elegido && elegido !== IDIOMA_DEFECTO) {
    const url = req.nextUrl.clone()
    url.pathname = `/${elegido}${pathname === '/' ? '' : pathname}`
    return guardar(NextResponse.redirect(url), elegido, cookie)
  }

  const url = req.nextUrl.clone()
  url.pathname = `/${IDIOMA_DEFECTO}${pathname === '/' ? '' : pathname}`
  return seguir(req, IDIOMA_DEFECTO, url)
}

/** sigue a la página (reescribiendo si hace falta) con el idioma en una cabecera para global-not-found */
function seguir(req: NextRequest, idioma: Idioma, reescribirA?: URL) {
  const headers = new Headers(req.headers)
  headers.set(CABECERA_IDIOMA, idioma)
  return reescribirA ? NextResponse.rewrite(reescribirA, { request: { headers } }) : NextResponse.next({ request: { headers } })
}

function guardar(res: NextResponse, idioma: Idioma, actual?: string) {
  if (actual !== idioma) res.cookies.set(COOKIE_IDIOMA, idioma, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
  return res
}

export const config = {
  // todo menos los archivos de Next y cualquier archivo con extensión (sitemap.xml, imágenes…): el admin y las APIs
  // entran por la seguridad, el resto además por el idioma
  matcher: ['/((?!_next|.*\\..*).*)'],
}
