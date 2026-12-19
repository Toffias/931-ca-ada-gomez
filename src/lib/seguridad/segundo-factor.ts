// Sin 'server-only': lo importa payload.config, que también cargan los scripts de `payload run` fuera de Next.

import { randomBytes } from 'node:crypto'

import QRCode from 'qrcode'
import type { Access, CollectionBeforeLoginHook, CollectionConfig, Endpoint, GlobalConfig, Payload, PayloadRequest } from 'payload'
import { addDataAndFileToRequest, APIError, getFieldsToSign, jwtSign } from 'payload'
import { addSessionToUser, generatePayloadCookie, parseCookies } from 'payload/shared'

import { CABECERA_SENSIBLE } from '../email-consola'
import { cifrar, descifrar } from './cifrado'
import { CodigosPorMail } from './codigos'
import { leerConfig } from './config'
import { limitarPedido } from './limites'
import { generarSecreto, uriTotp, verificarTotp } from './totp'

// Verificación en dos pasos del admin (todos los usuarios son administradores: es obligatoria para todos).
// - Login en dos pasos: POST /api/users/login (reemplaza al de Payload) y POST /api/users/login/segundo-factor.
// - Sin 2FA configurado, el usuario sólo puede configurarlo: las reglas de acceso le niegan todo lo demás.
// - Cambiarlo o desactivarlo pide el código vigente, avisa por mail y cierra las demás sesiones.

export type Metodo = 'totp' | 'email'
const METODOS: Metodo[] = ['totp', 'email']
const esMetodo = (v: unknown): v is Metodo => METODOS.includes(v as Metodo)

const COLECCION = 'users'
const COOKIE_DESAFIO = 'ca931-desafio'
const DESAFIO_MS = 10 * 60_000
const EMISOR = 'Cañada de Gómez 931'

type SegundoFactor = { metodo?: Metodo | null; secreto?: string | null; ultimoPaso?: number | null }
type UsuarioDb = { id: number | string; email: string; segundoFactor?: SegundoFactor | null; sessions?: { id: string }[] | null }

// ---------------------------------------------------------------------------------------------------------------
// Estado en memoria (un solo proceso): desafíos de login pendientes y altas/cambios a medio confirmar

type Desafio = { usuario: UsuarioDb['id']; metodo: Metodo; vence: number; intentos: number }
type Alta = { metodo: Metodo; secreto?: string; vence: number; intentos: number }

type Estado = { codigos: CodigosPorMail; desafios: Map<string, Desafio>; altas: Map<string, Alta> }
const CLAVE_GLOBAL = Symbol.for('ca931.seguridad.segundo-factor')
const estado = (): Estado => {
  const g = globalThis as typeof globalThis & { [CLAVE_GLOBAL]?: Estado }
  return (g[CLAVE_GLOBAL] ??= {
    codigos: new CodigosPorMail(() => `ca931:codigos:${process.env.PAYLOAD_SECRET ?? ''}`),
    desafios: new Map(),
    altas: new Map(),
  })
}

const limpiarVencidos = <T extends { vence: number }>(m: Map<string, T>) => {
  const ahora = Date.now()
  for (const [k, v] of m) if (v.vence <= ahora) m.delete(k)
}

// ---------------------------------------------------------------------------------------------------------------
// Utilidades

const json = (cuerpo: unknown, status = 200, headers?: HeadersInit) => Response.json(cuerpo, { status, headers })
const error = (mensaje: string, status = 400) => json({ errors: [{ message: mensaje }] }, status)
// el login en dos pasos tiene que volver a empezar (desafío vencido o agotado)
const reiniciar = (mensaje: string) => json({ errors: [{ message: mensaje }], reiniciar: true }, 401)

/** Cuerpo del pedido, venga en JSON (nuestras pantallas) o como `_payload` en un form (las del admin de Payload). */
async function leerDatos(req: PayloadRequest): Promise<Record<string, unknown>> {
  try {
    if (req.data === undefined) await addDataAndFileToRequest(req)
    return (req.data as Record<string, unknown>) ?? {}
  } catch {
    return {}
  }
}

const texto = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

async function usuarioDb(payload: Payload, id: UsuarioDb['id'], req?: PayloadRequest): Promise<UsuarioDb | null> {
  return (await payload.db.findOne({ collection: COLECCION, req, where: { id: { equals: id } } })) as UsuarioDb | null
}

const secreto = () => process.env.PAYLOAD_SECRET ?? ''

const seguro = () => process.env.NODE_ENV === 'production'

function cookieDesafio(valor: string, maxAgeS: number) {
  return [
    `${COOKIE_DESAFIO}=${valor}`,
    'Path=/api/users',
    `Max-Age=${maxAgeS}`,
    'HttpOnly',
    'SameSite=Strict',
    ...(seguro() ? ['Secure'] : []),
  ].join('; ')
}

/** Tope por IP para verificar códigos (grupo "token"): también para usuarios con sesión. */
const codigoPermitido = (req: PayloadRequest) => limitarPedido(req.headers, 'token').permitido
const DEMASIADOS = 'Demasiados intentos. Probá de nuevo más tarde.'

// ---------------------------------------------------------------------------------------------------------------
// Mails

async function mandarCodigo(payload: Payload, email: string, codigo: string, para: string) {
  const minutos = Math.round(leerConfig().codigo.vigenciaMs / 60_000)
  await payload.sendEmail({
    to: email,
    subject: `Tu código de verificación — ${EMISOR}`,
    // el contenido de este mail no se imprime nunca en la consola (ver email-consola.ts)
    headers: { [CABECERA_SENSIBLE]: '1' },
    text: `Tu código para ${para} es ${codigo}.\nVence en ${minutos} minutos y sirve una sola vez.\n\nSi no fuiste vos, cambiá tu contraseña.`,
    html: `<p style="font:14px/1.5 sans-serif">Tu código para ${para} es</p>
      <p style="font:600 28px/1.2 monospace;letter-spacing:4px">${codigo}</p>
      <p style="font:14px/1.5 sans-serif;color:#666">Vence en ${minutos} minutos y sirve una sola vez.<br>Si no fuiste vos, cambiá tu contraseña.</p>`,
  })
}

async function avisarCambio(payload: Payload, email: string, descripcion: string) {
  const cuando = new Date().toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })
  const cuerpo = `${descripcion} (${cuando}).\nSe cerraron las demás sesiones abiertas de tu cuenta.\n\nSi no fuiste vos, avisale ya a otro administrador y cambiá tu contraseña.`
  await payload.sendEmail({
    to: email,
    subject: `Cambió la verificación en dos pasos de tu cuenta — ${EMISOR}`,
    text: cuerpo,
    html: `<p style="font:14px/1.5 sans-serif">${cuerpo.replace(/\n/g, '<br>')}</p>`,
  })
}

const NOMBRE_METODO: Record<Metodo, string> = { totp: 'app de autenticación', email: 'código por mail' }

// ---------------------------------------------------------------------------------------------------------------
// Sesión: la misma que arma el login de Payload (sesión en el usuario + JWT con sid + cookie)

async function emitirSesion(req: PayloadRequest, id: UsuarioDb['id'], extra: Record<string, unknown> = {}) {
  const { payload } = req
  const collectionConfig = payload.collections[COLECCION].config
  const user = await usuarioDb(payload, id, req)
  if (!user) return error('Usuario inexistente.', 401)
  // el paso de la contraseña no llega a confirmar el reinicio de intentos fallidos (se corta antes): va acá
  await payload.db.updateOne({
    collection: COLECCION,
    id,
    data: { loginAttempts: 0, lockUntil: null },
    req,
    returning: false,
  })
  const { sid } = await addSessionToUser({ collectionConfig, payload, req, user: user as never })
  const fieldsToSign = getFieldsToSign({ collectionConfig, email: user.email, sid, user: user as never })
  const { exp, token } = await jwtSign({ fieldsToSign, secret: payload.secret, tokenExpiration: collectionConfig.auth.tokenExpiration })
  const headers = new Headers()
  headers.append('Set-Cookie', generatePayloadCookie({ collectionAuthConfig: collectionConfig.auth, cookiePrefix: payload.config.cookiePrefix, token }) as string)
  headers.append('Set-Cookie', cookieDesafio('', 0))
  return json({ message: 'Sesión iniciada.', exp, ...extra }, 200, headers)
}

async function cerrarOtrasSesiones(req: PayloadRequest, id: UsuarioDb['id']) {
  const user = await usuarioDb(req.payload, id, req)
  if (!user) return
  const actual = (req.user as { _sid?: string } | null)?._sid
  await req.payload.db.updateOne({
    collection: COLECCION,
    id,
    data: { sessions: (user.sessions ?? []).filter((s) => s.id === actual) },
    req,
    returning: false,
  })
}

// ---------------------------------------------------------------------------------------------------------------
// Verificación del factor vigente

async function verificarFactorVigente(req: PayloadRequest, user: UsuarioDb, codigo: string, proposito: string) {
  const sf = user.segundoFactor
  if (sf?.metodo === 'totp' && sf.secreto) {
    const paso = verificarTotp(descifrar(sf.secreto, secreto()), codigo, sf.ultimoPaso)
    if (paso === null) return false
    // cada código TOTP se acepta una sola vez
    await req.payload.db.updateOne({
      collection: COLECCION,
      id: user.id,
      data: { segundoFactor: { ...sf, ultimoPaso: paso } },
      req,
      returning: false,
    })
    return true
  }
  if (sf?.metodo === 'email') {
    return estado().codigos.verificar(`${proposito}:${user.id}`, codigo, leerConfig().codigo.maxIntentos) === 'ok'
  }
  return false
}

// ---------------------------------------------------------------------------------------------------------------
// Hook: el login de Payload (Local API, scripts) no puede saltear el segundo factor

class ContrasenaVerificada extends Error {
  constructor(readonly usuario: UsuarioDb) {
    super('contraseña verificada')
  }
}

export const exigirSegundoFactorAlLoguear: CollectionBeforeLoginHook = ({ context, user }) => {
  // POST /api/users/login: la contraseña ya se validó; se corta acá para no emitir sesión todavía
  if (context.soloVerificar) throw new ContrasenaVerificada(user as UsuarioDb)
  // reset de contraseña: no inicia sesión (ver reiniciarContrasena)
  if (context.resetSinSesion) return user
  if ((user as UsuarioDb).segundoFactor?.metodo && context.segundoFactorOk !== true) {
    throw new APIError('Esta cuenta usa verificación en dos pasos: ingresá desde el admin.', 401, undefined, true)
  }
  return user
}

// ---------------------------------------------------------------------------------------------------------------
// Endpoints

/** Paso 1: email y contraseña. Sin 2FA inicia sesión (y el admin lo manda a configurarlo); con 2FA pide el código. */
const login: Endpoint = {
  path: '/login',
  method: 'post',
  handler: async (req) => {
    const datos = await leerDatos(req)
    const email = texto(datos.email).toLowerCase()
    const password = typeof datos.password === 'string' ? datos.password : ''
    if (!email || !password) return error('Completá el email y la contraseña.')

    let usuario: UsuarioDb
    req.context.soloVerificar = true
    try {
      await req.payload.login({ collection: COLECCION, data: { email, password }, req })
      return error('No se pudo verificar la contraseña.', 500) // no debería llegar: el hook corta antes
    } catch (err) {
      if (!(err instanceof ContrasenaVerificada)) throw err // credenciales mal, cuenta trabada: lo responde Payload
      usuario = err.usuario
    } finally {
      delete req.context.soloVerificar
    }

    const metodo = usuario.segundoFactor?.metodo
    if (!esMetodo(metodo)) return emitirSesion(req, usuario.id, { configurarSegundoFactor: true })

    const { desafios, codigos } = estado()
    limpiarVencidos(desafios)
    const id = randomBytes(32).toString('base64url')
    desafios.set(id, { usuario: usuario.id, metodo, vence: Date.now() + DESAFIO_MS, intentos: 0 })
    if (metodo === 'email') {
      const codigo = codigos.crear(`login:${usuario.id}`, leerConfig().codigo.vigenciaMs)
      await mandarCodigo(req.payload, usuario.email, codigo, 'ingresar al admin')
    }
    return json({ segundoFactor: metodo }, 200, { 'Set-Cookie': cookieDesafio(id, DESAFIO_MS / 1000) })
  },
}

/** Paso 2: el código (de la app o del mail). */
const loginSegundoFactor: Endpoint = {
  path: '/login/segundo-factor',
  method: 'post',
  handler: async (req) => {
    const id = parseCookies(req.headers).get(COOKIE_DESAFIO)
    const { desafios } = estado()
    const desafio = id ? desafios.get(id) : undefined
    if (!id || !desafio || desafio.vence <= Date.now()) {
      if (id) desafios.delete(id)
      return reiniciar('El ingreso venció. Volvé a poner tu email y contraseña.')
    }
    // se cuenta antes de comparar; al tope, el desafío muere y hay que volver a empezar
    desafio.intentos++
    if (desafio.intentos > leerConfig().codigo.maxIntentos) {
      desafios.delete(id)
      return reiniciar('Demasiados códigos incorrectos. Volvé a poner tu email y contraseña.')
    }
    const codigo = texto((await leerDatos(req)).codigo, 20)
    const user = await usuarioDb(req.payload, desafio.usuario, req)
    if (!user || user.segundoFactor?.metodo !== desafio.metodo) {
      desafios.delete(id)
      return reiniciar('El ingreso venció. Volvé a poner tu email y contraseña.')
    }
    if (!(await verificarFactorVigente(req, user, codigo, 'login'))) return error('El código no es correcto.', 401)
    desafios.delete(id)
    return emitirSesion(req, user.id)
  },
}

/** El reset de contraseña de Payload inicia sesión solo: acá se cambia la contraseña y se pide ingresar de nuevo. */
const reiniciarContrasena: Endpoint = {
  path: '/reset-password',
  method: 'post',
  handler: async (req) => {
    const datos = await leerDatos(req)
    req.context.resetSinSesion = true
    try {
      const { user } = await req.payload.resetPassword({
        collection: COLECCION,
        data: { token: texto(datos.token, 500), password: typeof datos.password === 'string' ? datos.password : '' },
        overrideAccess: true,
        req,
      })
      // el reset ya cierra todas las sesiones; se descarta también la que acaba de abrir
      const id = (user as { id?: UsuarioDb['id'] } | undefined)?.id
      if (id !== undefined) await req.payload.db.updateOne({ collection: COLECCION, id, data: { sessions: [] }, req, returning: false })
    } finally {
      delete req.context.resetSinSesion
    }
    return json({ message: 'Contraseña actualizada. Ingresá con la nueva.' })
  },
}

const conUsuario =
  (fn: (req: PayloadRequest, user: UsuarioDb) => Promise<Response>): Endpoint['handler'] =>
  async (req) => {
    if (!req.user || req.user.collection !== COLECCION) return error('Tenés que ingresar.', 401)
    const user = await usuarioDb(req.payload, req.user.id, req)
    return user ? fn(req, user) : error('Tenés que ingresar.', 401)
  }

/** Estado del 2FA del usuario logueado. */
const estadoSegundoFactor: Endpoint = {
  path: '/segundo-factor',
  method: 'get',
  handler: conUsuario(async (_req, user) =>
    json({ metodo: user.segundoFactor?.metodo ?? null, email: user.email }),
  ),
}

/** Manda un código al mail del usuario para confirmar un cambio cuando su método vigente es el mail. */
const enviarCodigoVigente: Endpoint = {
  path: '/segundo-factor/enviar-codigo',
  method: 'post',
  handler: conUsuario(async (req, user) => {
    if (user.segundoFactor?.metodo !== 'email') return error('Tu verificación no es por mail.')
    if (!limitarPedido(req.headers, 'cuenta').permitido) return error(DEMASIADOS, 403)
    const codigo = estado().codigos.crear(`vigente:${user.id}`, leerConfig().codigo.vigenciaMs)
    await mandarCodigo(req.payload, user.email, codigo, 'confirmar el cambio de la verificación en dos pasos')
    return json({ ok: true })
  }),
}

/**
 * Empieza el alta o el cambio de método. Si ya tiene uno, pide el código vigente. Para TOTP devuelve el secreto y
 * el QR; para mail, manda un código a la casilla del usuario.
 */
const iniciar: Endpoint = {
  path: '/segundo-factor/iniciar',
  method: 'post',
  handler: conUsuario(async (req, user) => {
    const datos = await leerDatos(req)
    const metodo = datos.metodo
    if (!esMetodo(metodo)) return error('Elegí cómo querés verificar.')
    if (user.segundoFactor?.metodo) {
      if (!codigoPermitido(req)) return error(DEMASIADOS, 403)
      if (!(await verificarFactorVigente(req, user, texto(datos.codigoActual, 20), 'vigente'))) {
        return error('El código actual no es correcto.', 401)
      }
    }
    const { altas, codigos } = estado()
    limpiarVencidos(altas)
    const vence = Date.now() + DESAFIO_MS
    const clave = String(user.id)
    if (metodo === 'totp') {
      const nuevo = generarSecreto()
      altas.set(clave, { metodo, secreto: nuevo, vence, intentos: 0 })
      const uri = uriTotp(nuevo, user.email, EMISOR)
      return json({ metodo, secreto: nuevo, uri, qr: await QRCode.toDataURL(uri, { margin: 1, width: 220 }) })
    }
    altas.set(clave, { metodo, vence, intentos: 0 })
    const codigo = codigos.crear(`alta:${user.id}`, leerConfig().codigo.vigenciaMs)
    await mandarCodigo(req.payload, user.email, codigo, 'activar la verificación por mail')
    return json({ metodo })
  }),
}

/** Confirma el alta o el cambio con un código del método nuevo. Cierra las demás sesiones y avisa por mail. */
const confirmar: Endpoint = {
  path: '/segundo-factor/confirmar',
  method: 'post',
  handler: conUsuario(async (req, user) => {
    const { altas, codigos } = estado()
    const clave = String(user.id)
    const alta = altas.get(clave)
    if (!alta || alta.vence <= Date.now()) {
      altas.delete(clave)
      return error('Se venció la configuración. Empezá de nuevo.', 400)
    }
    if (!codigoPermitido(req)) return error(DEMASIADOS, 403)
    const { maxIntentos } = leerConfig().codigo
    alta.intentos++
    if (alta.intentos > maxIntentos) {
      altas.delete(clave)
      codigos.descartar(`alta:${user.id}`)
      return error('Demasiados códigos incorrectos. Empezá de nuevo.', 400)
    }
    const codigo = texto((await leerDatos(req)).codigo, 20)
    let ultimoPaso: number | null = null
    if (alta.metodo === 'totp') {
      ultimoPaso = verificarTotp(alta.secreto!, codigo, null)
      if (ultimoPaso === null) return error('El código no es correcto. Revisá la hora del celular.', 401)
    } else if (codigos.verificar(`alta:${user.id}`, codigo, maxIntentos) !== 'ok') {
      return error('El código no es correcto.', 401)
    }
    altas.delete(clave)
    const anterior = user.segundoFactor?.metodo
    await req.payload.db.updateOne({
      collection: COLECCION,
      id: user.id,
      data: {
        segundoFactor: {
          metodo: alta.metodo,
          secreto: alta.secreto ? cifrar(alta.secreto, secreto()) : null,
          ultimoPaso,
          actualizado: new Date().toISOString(),
        },
      },
      req,
      returning: false,
    })
    await cerrarOtrasSesiones(req, user.id)
    await avisarCambio(
      req.payload,
      user.email,
      anterior
        ? `Se cambió la verificación en dos pasos de tu cuenta a ${NOMBRE_METODO[alta.metodo]}`
        : `Se activó la verificación en dos pasos de tu cuenta con ${NOMBRE_METODO[alta.metodo]}`,
    ).catch((err) => req.payload.logger.error({ err, msg: '[2FA] aviso de cambio' }))
    return json({ ok: true, metodo: alta.metodo })
  }),
}

/** Desactiva el 2FA con el código vigente. Es obligatorio: después sólo puede volver a configurarlo. */
const desactivar: Endpoint = {
  path: '/segundo-factor/desactivar',
  method: 'post',
  handler: conUsuario(async (req, user) => {
    if (!user.segundoFactor?.metodo) return error('No tenés la verificación en dos pasos activada.')
    if (!codigoPermitido(req)) return error(DEMASIADOS, 403)
    const codigo = texto((await leerDatos(req)).codigoActual, 20)
    if (!(await verificarFactorVigente(req, user, codigo, 'vigente'))) return error('El código actual no es correcto.', 401)
    await req.payload.db.updateOne({
      collection: COLECCION,
      id: user.id,
      data: { segundoFactor: { metodo: null, secreto: null, ultimoPaso: null, actualizado: new Date().toISOString() } },
      req,
      returning: false,
    })
    await cerrarOtrasSesiones(req, user.id)
    await avisarCambio(req.payload, user.email, 'Se desactivó la verificación en dos pasos de tu cuenta').catch((err) =>
      req.payload.logger.error({ err, msg: '[2FA] aviso de cambio' }),
    )
    return json({ ok: true })
  }),
}

// van antes que los de Payload (que se agregan después): /login y /reset-password reemplazan a los suyos
export const endpointsSegundoFactor: Endpoint[] = [
  login,
  loginSegundoFactor,
  reiniciarContrasena,
  estadoSegundoFactor,
  enviarCodigoVigente,
  iniciar,
  confirmar,
  desactivar,
]

// ---------------------------------------------------------------------------------------------------------------
// Acceso: un usuario sin 2FA no puede hacer nada (salvo leerse a sí mismo y configurarlo con los endpoints de arriba)

type UsuarioReq = { id: number | string; collection?: string; segundoFactor?: SegundoFactor | null } | null | undefined

export const sinSegundoFactor = (user: UsuarioReq) =>
  Boolean(user && user.collection === COLECCION && !user.segundoFactor?.metodo)

function envolver(original: Access | undefined, propio = false): Access {
  return (args) => {
    const user = args.req.user as UsuarioReq
    if (sinSegundoFactor(user)) return propio ? { id: { equals: user!.id } } : false
    // sin regla propia Payload exige un usuario logueado
    return original ? original(args) : Boolean(args.req.user)
  }
}

const OPERACIONES = ['create', 'read', 'update', 'delete', 'readVersions', 'unlock'] as const

export function exigirSegundoFactorEnColeccion(c: CollectionConfig): CollectionConfig {
  const access = { ...c.access } as Record<string, Access | undefined>
  for (const op of OPERACIONES) {
    if (op === 'unlock' && !c.auth) continue
    access[op] = envolver(access[op], c.slug === COLECCION && op === 'read')
  }
  return { ...c, access: access as CollectionConfig['access'] }
}

export function exigirSegundoFactorEnGlobal(g: GlobalConfig): GlobalConfig {
  const access = { ...g.access } as Record<string, Access | undefined>
  for (const op of ['read', 'update', 'readVersions'] as const) access[op] = envolver(access[op])
  return { ...g, access: access as GlobalConfig['access'] }
}
