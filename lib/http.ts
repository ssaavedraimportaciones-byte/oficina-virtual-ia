/**
 * Lee el cuerpo JSON de una petición sin reventar: con un JSON inválido (o vacío) devuelve `null`, y la ruta
 * lo trata como cualquier cuerpo que no pasa su validación (400). Antes `request.json()` lanzaba y respondía 500.
 */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    return null
  }
}
