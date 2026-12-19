// IP del visitante y su "clave" para contar pedidos. Sin dependencias: lo usa el proxy de Next.

type Cabeceras = { get(nombre: string): string | null }

export type Ip = { version: 4 | 6; valor: bigint }

function parsearV4(s: string): bigint | null {
  const partes = s.split('.')
  if (partes.length !== 4) return null
  let v = 0n
  for (const p of partes) {
    if (!/^\d{1,3}$/.test(p) || Number(p) > 255) return null
    v = (v << 8n) | BigInt(p)
  }
  return v
}

function parsearV6(s: string): bigint | null {
  let texto = s.toLowerCase().split('%')[0] // sin zona (fe80::1%eth0)
  // IPv4 embebida al final (::ffff:1.2.3.4)
  const v4 = texto.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/)
  if (v4) {
    const n = parsearV4(v4[2])
    if (n === null) return null
    texto = `${v4[1]}${(n >> 16n).toString(16)}:${(n & 0xffffn).toString(16)}`
  }
  const dobles = texto.split('::')
  if (dobles.length > 2) return null
  const izq = dobles[0] ? dobles[0].split(':') : []
  const der = dobles.length === 2 && dobles[1] ? dobles[1].split(':') : []
  const faltan = 8 - izq.length - der.length
  if (dobles.length === 1 ? faltan !== 0 : faltan < 1) return null
  const grupos = [...izq, ...Array(dobles.length === 2 ? faltan : 0).fill('0'), ...der]
  let v = 0n
  for (const g of grupos) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null
    v = (v << 16n) | BigInt(parseInt(g, 16))
  }
  return v
}

export function parsearIp(texto: string | null | undefined): Ip | null {
  if (!texto) return null
  const s = texto.trim().replace(/^\[|\]$/g, '')
  const v4 = parsearV4(s)
  if (v4 !== null) return { version: 4, valor: v4 }
  const v6 = parsearV6(s)
  if (v6 === null) return null
  // ::ffff:a.b.c.d es una IPv4 vista desde un socket IPv6: se trata como IPv4
  if (v6 >> 32n === 0xffffn) return { version: 4, valor: v6 & 0xffffffffn }
  return { version: 6, valor: v6 }
}

const BITS = { 4: 32n, 6: 128n } as const

/** ¿La IP cae dentro de "1.2.3.0/24", "2001:db8::/32" o es exactamente "1.2.3.4"? */
export function enRango(ip: Ip, rango: string): boolean {
  const [base, prefijoTexto] = rango.split('/')
  const red = parsearIp(base)
  if (!red || red.version !== ip.version) return false
  const total = BITS[ip.version]
  const prefijo = prefijoTexto === undefined ? total : BigInt(Number(prefijoTexto))
  if (prefijo < 0n || prefijo > total) return false
  const corrimiento = total - prefijo
  return ip.valor >> corrimiento === red.valor >> corrimiento
}

// loopback, redes privadas, CGNAT y link-local: "direcciones locales", siempre exentas
const LOCALES = [
  '127.0.0.0/8',
  '10.0.0.0/8',
  '172.16.0.0/12',
  '192.168.0.0/16',
  '169.254.0.0/16',
  '0.0.0.0/32',
  '::1/128',
  '::/128',
  'fc00::/7',
  'fe80::/10',
]

export const esLocal = (ip: Ip) => LOCALES.some((r) => enRango(ip, r))

/**
 * Clave con la que se cuentan los pedidos: la IPv4 entera, o el /64 de una IPv6 (un mismo cliente suele tener
 * todo un /64 y rotar direcciones adentro).
 */
export function claveIp(ip: Ip): string {
  if (ip.version === 4) {
    const v = ip.valor
    return [24n, 16n, 8n, 0n].map((c) => ((v >> c) & 0xffn).toString()).join('.')
  }
  const red = ip.valor >> 64n
  const grupos = [48n, 32n, 16n, 0n].map((c) => ((red >> c) & 0xffffn).toString(16))
  return `${grupos.join(':')}::/64`
}

/**
 * IP del cliente, de una sola cabecera: la que pone el proxy. Con `x-real-ip`, nginx tiene que hacer
 * `proxy_set_header X-Real-IP $remote_addr` (pisa lo que mande el cliente). Con `x-forwarded-for` vale el último
 * salto, el que agrega `$proxy_add_x_forwarded_for`; los anteriores los puede inventar cualquiera.
 * Sin proxy de confianza Next no expone el socket: se devuelve null.
 */
export function ipDelPedido(cabeceras: Cabeceras, confiarEnProxy: boolean, cabecera: 'x-real-ip' | 'x-forwarded-for' = 'x-real-ip'): Ip | null {
  if (!confiarEnProxy) return null
  if (cabecera === 'x-real-ip') return parsearIp(cabeceras.get('x-real-ip'))
  const saltos = (cabeceras.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  return parsearIp(saltos.at(-1))
}
