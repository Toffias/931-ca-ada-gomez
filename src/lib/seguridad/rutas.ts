import type { Grupo } from './config'

// Endpoints anónimos de auth de Payload (colección users) y formularios públicos que llegan como ruta.
// Las Server Actions (consulta, suscripción) van por POST a la página: cuentan adentro de la acción.
const RUTAS: [RegExp, Grupo][] = [
  [/^\/api\/users\/(login|first-register|unlock)\/?$/, 'login'],
  [/^\/api\/users\/forgot-password\/?$/, 'cuenta'],
  [/^\/api\/users\/(reset-password|login\/segundo-factor|verify\/[^/]+)\/?$/, 'token'],
  [/^\/api\/suscripcion\/baja\/?$/, 'formularios'],
]

export function grupoDeRuta(metodo: string, ruta: string): Grupo | null {
  if (metodo.toUpperCase() !== 'POST') return null
  return RUTAS.find(([re]) => re.test(ruta))?.[1] ?? null
}
