'use client'

// Piezas compartidas por las pantallas de login y Seguridad del admin.

export type RespuestaJson = { ok: boolean; status: number; datos: Record<string, unknown> }

export async function pedirJson(url: string, cuerpo?: unknown, metodo = 'POST'): Promise<RespuestaJson> {
  try {
    const res = await fetch(url, {
      method: metodo,
      credentials: 'include',
      headers: cuerpo === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    })
    const datos = (await res.json().catch(() => ({}))) as Record<string, unknown>
    return { ok: res.ok, status: res.status, datos }
  } catch {
    return { ok: false, status: 0, datos: { errors: [{ message: 'No hay conexión con el servidor.' }] } }
  }
}

export function mensajeDeError(datos: Record<string, unknown>, porDefecto: string): string {
  const errores = datos.errors as { message?: string }[] | undefined
  return errores?.[0]?.message || (typeof datos.message === 'string' ? datos.message : '') || porDefecto
}

type PropsCampo = {
  id: string
  etiqueta: string
  valor: string
  alCambiar: (v: string) => void
  tipo?: string
  autoComplete?: string
  autoFocus?: boolean
  inputMode?: 'numeric' | 'text'
}

/** Input con las clases de los campos de Payload, para que se vea como el resto del admin. */
export function CampoAdmin({ id, etiqueta, valor, alCambiar, tipo = 'text', autoComplete, autoFocus, inputMode }: PropsCampo) {
  return (
    <div className="field-type text" style={{ marginBottom: 'var(--base)' }}>
      <label className="field-label" htmlFor={id}>
        {etiqueta}
      </label>
      <div className="field-type__wrap">
        <input
          id={id}
          name={id}
          type={tipo}
          value={valor}
          onChange={(e) => alCambiar(e.target.value)}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          inputMode={inputMode}
        />
      </div>
    </div>
  )
}
