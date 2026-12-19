import { createHmac } from 'node:crypto'

import { describe, expect, it, vi } from 'vitest'

import { cifrar, descifrar } from './cifrado'
import { CodigosPorMail } from './codigos'
import { leerConfig } from './config'
import { claveIp, enRango, esLocal, ipDelPedido, parsearIp } from './ip'
import { estaExenta, evaluarPedido, Limitador } from './limites'
import { grupoDeRuta } from './rutas'
import { jwtValido, secretoDePayload } from './sesion-jwt'
import { base32, codigoTotp, desdeBase32, PASO_S, verificarTotp } from './totp'

const cabeceras = (h: Record<string, string>) => new Headers(h)
const ip = (s: string) => parsearIp(s)!

describe('config', () => {
  it('trae los topes por defecto y se apaga con el interruptor', () => {
    const c = leerConfig({})
    expect(c.activa).toBe(true)
    expect(c.limites.login).toEqual({ cantidad: 10, ventanaMs: 5 * 60_000 })
    expect(c.limites.cuenta).toEqual({ cantidad: 5, ventanaMs: 60 * 60_000 })
    expect(c.limites.token).toEqual({ cantidad: 5, ventanaMs: 10 * 60_000 })
    expect(c.limites.formularios).toEqual({ cantidad: 5, ventanaMs: 60 * 60_000 })
    expect(c.bloqueoMs).toBe(60 * 60_000)
    expect(leerConfig({ SEGURIDAD_ACTIVA: 'false' }).activa).toBe(false)
  })

  it('lee topes, bloqueo e IPs exentas del entorno e ignora valores rotos', () => {
    const c = leerConfig({
      SEGURIDAD_LIMITE_LOGIN: '3/1',
      SEGURIDAD_LIMITE_TOKEN: 'cualquiera',
      SEGURIDAD_BLOQUEO_MINUTOS: '15',
      SEGURIDAD_IPS_EXENTAS: '200.1.2.3, 2001:db8::/48',
    })
    expect(c.limites.login).toEqual({ cantidad: 3, ventanaMs: 60_000 })
    expect(c.limites.token).toEqual({ cantidad: 5, ventanaMs: 10 * 60_000 })
    expect(c.bloqueoMs).toBe(15 * 60_000)
    expect(c.ipsExentas).toEqual(['200.1.2.3', '2001:db8::/48'])
  })
})

describe('ip', () => {
  it('parsea IPv4, IPv6 comprimida y IPv4 mapeada en IPv6', () => {
    expect(ip('200.45.1.9')).toEqual({ version: 4, valor: 0xc82d0109n })
    expect(ip('2001:db8::1').version).toBe(6)
    expect(ip('::ffff:200.45.1.9')).toEqual({ version: 4, valor: 0xc82d0109n })
    expect(parsearIp('999.1.1.1')).toBeNull()
    expect(parsearIp('2001:db8::1::2')).toBeNull()
    expect(parsearIp('hola')).toBeNull()
  })

  it('agrupa IPv6 por /64 y deja IPv4 entera', () => {
    expect(claveIp(ip('2001:db8:aa:bb:1:2:3:4'))).toBe('2001:db8:aa:bb::/64')
    expect(claveIp(ip('2001:db8:aa:bb:ffff::9'))).toBe('2001:db8:aa:bb::/64')
    expect(claveIp(ip('2001:db8:aa:bc::1'))).toBe('2001:db8:aa:bc::/64')
    expect(claveIp(ip('200.45.1.9'))).toBe('200.45.1.9')
  })

  it('reconoce rangos y direcciones locales', () => {
    expect(enRango(ip('10.1.2.3'), '10.0.0.0/8')).toBe(true)
    expect(enRango(ip('11.1.2.3'), '10.0.0.0/8')).toBe(false)
    expect(enRango(ip('2001:db8:1::5'), '2001:db8::/32')).toBe(true)
    expect(enRango(ip('200.1.2.3'), '200.1.2.3')).toBe(true)
    for (const local of ['127.0.0.1', '::1', '192.168.0.10', '172.20.1.1', 'fe80::1', 'fd00::1']) expect(esLocal(ip(local))).toBe(true)
    for (const publica of ['200.45.1.9', '2001:db8::1', '172.32.0.1']) expect(esLocal(ip(publica))).toBe(false)
  })

  it('lee sólo la cabecera configurada y sólo si se confía en el proxy', () => {
    const ambas = cabeceras({ 'x-real-ip': '200.1.1.1', 'x-forwarded-for': '6.6.6.6, 200.1.1.2' })
    expect(ipDelPedido(ambas, true, 'x-real-ip')).toEqual(ip('200.1.1.1'))
    // el primer salto lo puede inventar el cliente: vale el último, el que agrega nginx
    expect(ipDelPedido(ambas, true, 'x-forwarded-for')).toEqual(ip('200.1.1.2'))
    // con x-forwarded-for configurada, un X-Real-IP inventado no se mira
    expect(ipDelPedido(cabeceras({ 'x-real-ip': '1.2.3.4' }), true, 'x-forwarded-for')).toBeNull()
    expect(ipDelPedido(cabeceras({ 'x-real-ip': '200.1.1.1' }), false)).toBeNull()
    expect(ipDelPedido(cabeceras({}), true)).toBeNull()
    expect(leerConfig({ SEGURIDAD_CABECERA_IP: 'X-Forwarded-For' }).cabeceraIp).toBe('x-forwarded-for')
    expect(leerConfig({}).cabeceraIp).toBe('x-real-ip')
  })
})

describe('limitador', () => {
  const config = leerConfig({})

  it('ventana fija: deja pasar el tope, bloquea al pasarlo y la ventana se reinicia entera', () => {
    let ahora = 0
    const avisos = vi.fn()
    const lim = new Limitador(() => ahora, avisos)
    for (let i = 0; i < 10; i++) expect(lim.registrar('200.1.1.1', 'login', config).permitido).toBe(true)
    // otra IP no se ve afectada
    expect(lim.registrar('200.1.1.2', 'login', config).permitido).toBe(true)
    const r = lim.registrar('200.1.1.1', 'login', config)
    expect(r).toMatchObject({ permitido: false, motivo: 'tope', hasta: 60 * 60_000 })
    expect(avisos).toHaveBeenCalledOnce()
    expect(avisos.mock.calls[0][0]).toMatchObject({ clave: '200.1.1.1', grupo: 'login' })
  })

  it('el bloqueo alcanza a todos los grupos y vence a los 60 minutos', () => {
    let ahora = 0
    const lim = new Limitador(() => ahora, () => {})
    for (let i = 0; i < 6; i++) lim.registrar('200.1.1.1', 'cuenta', config)
    expect(lim.bloqueadaHasta('200.1.1.1')).toBe(60 * 60_000)
    expect(lim.registrar('200.1.1.1', 'formularios', config)).toMatchObject({ permitido: false, motivo: 'bloqueada' })
    ahora = 60 * 60_000
    expect(lim.bloqueadaHasta('200.1.1.1')).toBeNull()
    expect(lim.registrar('200.1.1.1', 'formularios', config).permitido).toBe(true)
  })

  it('pasada la ventana, el contador vuelve a cero', () => {
    let ahora = 0
    const lim = new Limitador(() => ahora, () => {})
    for (let i = 0; i < 10; i++) lim.registrar('200.1.1.1', 'login', config)
    ahora = 5 * 60_000
    for (let i = 0; i < 10; i++) expect(lim.registrar('200.1.1.1', 'login', config).permitido).toBe(true)
  })

  it('exime al interruptor apagado, IPs desconocidas, locales y la lista de exentas', () => {
    expect(estaExenta(ip('200.1.1.1'), config)).toBe(false)
    expect(estaExenta(ip('200.1.1.1'), leerConfig({ SEGURIDAD_ACTIVA: 'off' }))).toBe(true)
    expect(estaExenta(null, config)).toBe(true)
    expect(estaExenta(ip('127.0.0.1'), config)).toBe(true)
    expect(estaExenta(ip('200.1.1.1'), leerConfig({ SEGURIDAD_IPS_EXENTAS: '200.1.1.0/24' }))).toBe(true)
  })

  it('evalúa el pedido con la clave /64', () => {
    expect(evaluarPedido(cabeceras({ 'x-real-ip': '2001:db8:1:2:3:4:5:6' }), config)).toEqual({
      exenta: false,
      clave: '2001:db8:1:2::/64',
    })
    expect(evaluarPedido(cabeceras({ 'x-real-ip': '127.0.0.1' }), config)).toEqual({ exenta: true })
  })
})

describe('rutas', () => {
  it('asigna cada endpoint anónimo a su grupo', () => {
    expect(grupoDeRuta('POST', '/api/users/login')).toBe('login')
    expect(grupoDeRuta('POST', '/api/users/unlock')).toBe('login')
    expect(grupoDeRuta('POST', '/api/users/forgot-password')).toBe('cuenta')
    expect(grupoDeRuta('POST', '/api/users/reset-password')).toBe('token')
    expect(grupoDeRuta('POST', '/api/users/login/segundo-factor')).toBe('token')
    expect(grupoDeRuta('POST', '/api/suscripcion/baja')).toBe('formularios')
    expect(grupoDeRuta('GET', '/api/users/login')).toBeNull()
    expect(grupoDeRuta('POST', '/api/users/segundo-factor/iniciar')).toBeNull()
  })
})

describe('códigos por mail', () => {
  it('son de un solo uso', () => {
    const c = new CodigosPorMail(() => 'clave')
    const codigo = c.crear('login:1', 60_000)
    expect(codigo).toMatch(/^\d{6}$/)
    expect(c.verificar('login:1', codigo, 5)).toBe('ok')
    expect(c.verificar('login:1', codigo, 5)).toBe('inexistente')
  })

  it('cuentan cada intento antes de comparar y mueren al llegar al tope', () => {
    const c = new CodigosPorMail(() => 'clave')
    const codigo = c.crear('login:1', 60_000)
    const malo = codigo === '000000' ? '111111' : '000000'
    for (let i = 0; i < 4; i++) expect(c.verificar('login:1', malo, 5)).toBe('invalido')
    expect(c.verificar('login:1', malo, 5)).toBe('invalido')
    // el quinto fallo lo invalidó: ni el correcto sirve ya
    expect(c.verificar('login:1', codigo, 5)).toBe('inexistente')
  })

  it('vencen', () => {
    let ahora = 0
    const c = new CodigosPorMail(() => 'clave', () => ahora)
    const codigo = c.crear('alta:1', 60_000)
    ahora = 60_000
    expect(c.verificar('alta:1', codigo, 5)).toBe('vencido')
  })

  it('un código nuevo reemplaza al anterior', () => {
    const c = new CodigosPorMail(() => 'clave')
    const primero = c.crear('login:1', 60_000)
    let segundo = c.crear('login:1', 60_000)
    while (segundo === primero) segundo = c.crear('login:1', 60_000)
    expect(c.verificar('login:1', primero, 5)).toBe('invalido')
    expect(c.verificar('login:1', segundo, 5)).toBe('ok')
  })
})

describe('TOTP', () => {
  // vectores del apéndice B del RFC 6238 (SHA1, 8 dígitos)
  const semilla = Buffer.from('12345678901234567890')
  it.each([
    [59, '94287082'],
    [1111111109, '07081804'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
  ])('t=%i → %s', (t, esperado) => {
    expect(codigoTotp(semilla, Math.floor(t / PASO_S), 'sha1', 8)).toBe(esperado)
  })

  it('base32 ida y vuelta', () => {
    expect(base32(Buffer.from('12345678901234567890'))).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
    expect(desdeBase32('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ').toString()).toBe('12345678901234567890')
  })

  it('acepta ±1 paso y no acepta un paso ya usado', () => {
    const secreto = base32(semilla)
    const ahora = 1111111109_000
    const paso = Math.floor(ahora / 1000 / PASO_S)
    const actual = codigoTotp(semilla, paso)
    const anterior = codigoTotp(semilla, paso - 1)
    expect(verificarTotp(secreto, actual, null, ahora)).toBe(paso)
    expect(verificarTotp(secreto, anterior, null, ahora)).toBe(paso - 1)
    expect(verificarTotp(secreto, codigoTotp(semilla, paso - 2), null, ahora)).toBeNull()
    // reutilizar el mismo código (o uno anterior) no vale
    expect(verificarTotp(secreto, actual, paso, ahora)).toBeNull()
    expect(verificarTotp(secreto, anterior, paso, ahora)).toBeNull()
    expect(verificarTotp(secreto, 'abc123', null, ahora)).toBeNull()
  })
})

describe('cifrado', () => {
  it('ida y vuelta, y falla con otra clave', () => {
    const c = cifrar('JBSWY3DPEHPK3PXP', 'secreto-a')
    expect(c).not.toContain('JBSWY3DPEHPK3PXP')
    expect(descifrar(c, 'secreto-a')).toBe('JBSWY3DPEHPK3PXP')
    expect(() => descifrar(c, 'secreto-b')).toThrow()
  })
})

describe('cookie de sesión en el proxy', () => {
  const firmar = (cuerpo: object, secret: string) => {
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
    const base = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(cuerpo)}`
    return `${base}.${createHmac('sha256', secretoDePayload(secret)).update(base).digest('base64url')}`
  }

  it('acepta un JWT de Payload vigente y rechaza vencidos, ajenos o adulterados', () => {
    const ahora = 1_800_000_000_000
    const vigente = firmar({ id: 1, collection: 'users', exp: ahora / 1000 + 60 }, 'mi-secreto')
    expect(jwtValido(vigente, 'mi-secreto', ahora)).toBe(true)
    expect(jwtValido(vigente, 'otro-secreto', ahora)).toBe(false)
    expect(jwtValido(firmar({ id: 1, exp: ahora / 1000 - 1 }, 'mi-secreto'), 'mi-secreto', ahora)).toBe(false)
    const [c, , f] = vigente.split('.')
    const otroCuerpo = Buffer.from(JSON.stringify({ id: 2, exp: ahora / 1000 + 60 })).toString('base64url')
    expect(jwtValido(`${c}.${otroCuerpo}.${f}`, 'mi-secreto', ahora)).toBe(false)
    expect(jwtValido(undefined, 'mi-secreto', ahora)).toBe(false)
    expect(jwtValido('basura', 'mi-secreto', ahora)).toBe(false)
  })
})
