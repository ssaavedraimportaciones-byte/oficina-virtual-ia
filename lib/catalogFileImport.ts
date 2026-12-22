import { getProvider } from './llm'
import { callVisionText, UnsupportedImageError } from './receipts'
import { toPesos as apiToPesos, type CatalogItem } from './integrations/types'

/**
 * Importar el catálogo desde un archivo que el dueño ya tiene: una foto de la
 * carta, un PDF o una planilla Excel/CSV, en vez de tener que escribir cada
 * producto a mano. Tres caminos, un mismo resultado (CatalogItem[]) que se
 * previsualiza antes de guardar — nunca se escribe directo al catálogo,
 * porque una lectura automática de precios puede equivocarse y acá se habla
 * de plata real.
 */

export const MAX_FILE_BYTES = 10 * 1024 * 1024
/** Tope de items por importación: una carta real no tiene miles de líneas; esto frena una alucinación del modelo. */
/**
 * Precio escrito por una persona en Chile: "$2.500" y "1.234.567" usan el punto como separador de miles
 * (el peso no tiene decimales). `toPesos` de las integraciones lo lee como decimal porque las APIs mandan "4500.00".
 */
function toPesos(value: unknown): number {
  if (typeof value === 'string') {
    const t = value.replace(/[\s$]/g, '')
    if (/^\d{1,3}(\.\d{3})+$/.test(t)) return apiToPesos(t.replace(/\./g, ''))
  }
  return apiToPesos(value)
}

const MAX_ITEMS = 300

export class CatalogFileError extends Error {}

const ITEMS_PROMPT = `Eres un asistente que pasa la carta o lista de precios de un negocio chileno a una lista estructurada.
Mira el contenido y devuelve SOLO un objeto JSON, sin texto alrededor, con esta forma:
{"items": [{"nombre": string, "precio": number, "stock": number|null}]}
Reglas:
- Un producto con variantes de tamaño o tipo (ej: "Completo" en mediano y grande, o con distintas carnes) se separa en una línea por variante, con el tamaño o la variante en el nombre (ej: "Completo mediano", "Completo grande", "As Palta Ave").
- El precio va en pesos chilenos, como número entero, sin puntos ni signo "$".
- Si no hay información de stock o cantidad disponible, usa null (no inventes un número).
- Ignora encabezados, categorías sueltas sin precio, textos promocionales, redes sociales y datos de contacto: solo productos con su precio.
- Si un precio no se alcanza a leer con certeza, no inventes: omite esa línea.
- Si el documento no parece una carta o lista de precios, responde {"items": []}.`

/** Busca el primer objeto JSON con la clave "items" dentro del texto, tolerando texto alrededor (modelos que razonan antes de responder). */
function parseItemsJson(text: string): unknown[] {
  const clean = text.replace(/<think>[\s\S]*?<\/think>/g, '')
  const starts = [...clean.matchAll(/\{\s*"items"/g)].map((m) => m.index!).reverse()
  for (const start of starts) {
    for (let end = clean.lastIndexOf('}'); end > start; end = clean.lastIndexOf('}', end - 1)) {
      try {
        const parsed = JSON.parse(clean.slice(start, end + 1)) as { items?: unknown }
        if (Array.isArray(parsed.items)) return parsed.items
      } catch {
        // probar con una llave de cierre anterior
      }
    }
  }
  return []
}

function toCatalogItems(raw: unknown[]): CatalogItem[] {
  const out: CatalogItem[] = []
  for (const entry of raw.slice(0, MAX_ITEMS)) {
    if (!entry || typeof entry !== 'object') continue
    const r = entry as Record<string, unknown>
    const name = typeof r.nombre === 'string' ? r.nombre.trim() : ''
    if (!name) continue
    const price = typeof r.precio === 'number' ? r.precio : toPesos(r.precio)
    if (!Number.isFinite(price) || price <= 0) continue
    const stock = typeof r.stock === 'number' && Number.isFinite(r.stock) ? Math.max(0, Math.round(r.stock)) : null
    out.push({ name: name.slice(0, 120), price: Math.round(price), stock, active: true })
  }
  return out
}

async function extractWithTextModel(text: string): Promise<CatalogItem[]> {
  const provider = getProvider()
  const completion = await provider.complete({
    system: ITEMS_PROMPT,
    messages: [{ role: 'user', text: text.slice(0, 20_000) }],
    maxTokens: 4000,
    effort: 'low',
  })
  return toCatalogItems(parseItemsJson(completion.text))
}

/** Foto o escaneo de la carta: se manda directo a un modelo con visión. */
export async function parseImageCatalog(bytes: Uint8Array, mimeType: string): Promise<CatalogItem[]> {
  if (bytes.length > MAX_FILE_BYTES) throw new CatalogFileError('La imagen es muy pesada (máximo 10 MB).')
  let text: string | null
  try {
    text = await callVisionText(bytes, mimeType, ITEMS_PROMPT)
  } catch (error) {
    if (error instanceof UnsupportedImageError) throw new CatalogFileError(error.message)
    throw error
  }
  if (text === null) {
    throw new CatalogFileError('No hay un modelo de IA con visión configurado para leer imágenes.')
  }
  return toCatalogItems(parseItemsJson(text))
}

/** PDF con texto (no un escaneo): se saca el texto y se lo pasa a la IA para estructurarlo. */
export async function parsePdfCatalog(bytes: Uint8Array): Promise<CatalogItem[]> {
  if (bytes.length > MAX_FILE_BYTES) throw new CatalogFileError('El PDF es muy pesado (máximo 10 MB).')

  const { PDFParse } = await import('pdf-parse')
  let text = ''
  try {
    const parser = new PDFParse({ data: Buffer.from(bytes) })
    const result = await parser.getText()
    text = result.text.trim()
  } catch {
    throw new CatalogFileError('No se pudo leer ese PDF. Prueba exportarlo de nuevo o súbelo como foto.')
  }

  if (text.length < 20) {
    throw new CatalogFileError(
      'Este PDF parece ser un escaneo (una imagen dentro de un PDF) y no se le puede sacar texto. Sube una foto de la carta en su lugar: con eso sí funciona.',
    )
  }
  return extractWithTextModel(text)
}

const NAME_HEADERS = ['nombre', 'producto', 'item', 'ítem', 'descripcion', 'descripción', 'plato', 'articulo', 'artículo']
const PRICE_HEADERS = ['precio', 'valor', 'price', 'pvp']
const STOCK_HEADERS = ['stock', 'cantidad', 'existencia', 'existencias']

/** Encuentra qué columna de la fila de encabezado corresponde a nombre, precio y stock. */
function findColumns(header: unknown[]): { name: number; price: number; stock: number } {
  const norm = header.map((h) => String(h ?? '').trim().toLowerCase())
  const find = (candidates: string[]) => norm.findIndex((h) => candidates.some((c) => h.includes(c)))
  return { name: find(NAME_HEADERS), price: find(PRICE_HEADERS), stock: find(STOCK_HEADERS) }
}

/** Topes al leer una planilla: un archivo malicioso no puede llenar la memoria del servidor aunque pese poco. */
const MAX_SHEET_ROWS = 5000
const MAX_SHEET_COLS = 40
const MAX_UNZIPPED_BYTES = 80 * 1024 * 1024

/**
 * Un .xlsx es un zip: uno pequeño puede descomprimirse a gigas (zip bomb). Antes de abrirlo se suman los
 * tamaños descomprimidos que declara el directorio central y se rechaza si pasan del tope.
 */
function assertSafeXlsx(bytes: Uint8Array) {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (buf.length < 4 || buf.readUInt32LE(0) !== 0x04034b50) {
    throw new CatalogFileError('Ese archivo no es un Excel .xlsx válido. Si es un .xls antiguo, guárdalo como .xlsx o CSV.')
  }
  let total = 0
  let entries = 0
  for (let i = buf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])); i !== -1 && i + 46 <= buf.length; i = buf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), i + 46)) {
    total += buf.readUInt32LE(i + 24)
    entries += 1
    if (total > MAX_UNZIPPED_BYTES || entries > 500) {
      throw new CatalogFileError('El archivo es demasiado grande por dentro. Exporta solo la hoja de productos.')
    }
  }
}

/** CSV (RFC 4180): comillas, comas dentro de comillas y saltos de línea dentro de celdas; coma, punto y coma o tabulación como separador. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '')
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? ''
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 }
  let quoted = false
  for (const ch of firstLine) {
    if (ch === '"') quoted = !quoted
    else if (!quoted && ch in counts) counts[ch] += 1
  }
  // Excel en español exporta con punto y coma: se elige el separador más frecuente en el encabezado.
  const sep = (Object.keys(counts) as string[]).sort((a, b) => counts[b] - counts[a])[0]
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false
  const endCell = () => {
    row.push(cell)
    cell = ''
  }
  const endRow = () => {
    endCell()
    if (row.some((c) => c.trim() !== '')) rows.push(row.slice(0, MAX_SHEET_COLS))
    row = []
  }
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i]
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"'
          i += 1
        } else inQuotes = false
      } else cell += ch
    } else if (ch === '"') inQuotes = true
    else if (ch === sep) endCell()
    else if (ch === '\n') endRow()
    else if (ch !== '\r') cell += ch
    if (rows.length > MAX_SHEET_ROWS) break
  }
  if (cell !== '' || row.length > 0) endRow()
  return rows
}

/** Excel (.xlsx) o CSV: se lee la primera hoja como filas y se buscan las columnas de nombre y precio. */
export async function parseExcelCatalog(bytes: Uint8Array): Promise<CatalogItem[]> {
  if (bytes.length > MAX_FILE_BYTES) throw new CatalogFileError('El archivo es muy pesado (máximo 10 MB).')

  let rows: unknown[][]
  try {
    if (bytes.length >= 4 && Buffer.from(bytes.subarray(0, 4)).readUInt32LE(0) === 0x04034b50) {
      assertSafeXlsx(bytes)
      const { readSheet } = await import('read-excel-file/node')
      rows = (await readSheet(Buffer.from(bytes))) as unknown[][]
    } else if (bytes.length >= 8 && Buffer.from(bytes.subarray(0, 8)).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))) {
      throw new CatalogFileError('Los Excel antiguos (.xls) ya no se pueden leer. Abre el archivo y guárdalo como .xlsx o CSV.')
    } else {
      rows = parseCsv(Buffer.from(bytes).toString('utf-8'))
    }
  } catch (error) {
    if (error instanceof CatalogFileError) throw error
    throw new CatalogFileError('No se pudo leer ese archivo. Revisa que sea un Excel o CSV válido.')
  }
  rows = rows.slice(0, MAX_SHEET_ROWS).map((row) => (Array.isArray(row) ? row.slice(0, MAX_SHEET_COLS) : []))
  if (rows.length === 0) throw new CatalogFileError('El archivo no tiene filas con datos.')

  let { name: nameCol, price: priceCol, stock: stockCol } = findColumns(rows[0])
  let dataRows = rows.slice(1)
  if (nameCol === -1 || priceCol === -1) {
    // Sin encabezados reconocibles: se asume columna 1 = nombre, columna 2 = precio.
    nameCol = 0
    priceCol = 1
    stockCol = -1
    dataRows = rows
  }

  const items: CatalogItem[] = []
  for (const row of dataRows) {
    const name = String(row[nameCol] ?? '').trim()
    if (!name) continue
    const price = toPesos(row[priceCol])
    if (price <= 0) continue
    const stockRaw = stockCol >= 0 ? row[stockCol] : undefined
    const stock = stockRaw !== undefined && stockRaw !== '' && stockRaw !== null ? Math.max(0, Math.round(toPesos(stockRaw))) : null
    items.push({ name: name.slice(0, 120), price, stock, active: true })
    if (items.length >= MAX_ITEMS) break
  }
  if (items.length === 0) {
    throw new CatalogFileError('No se encontraron productos con precio en el archivo. Revisa que tenga columnas de nombre y precio.')
  }
  return items
}
