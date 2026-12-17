/* Leer fotos de la oferta, fuera del hilo de la pantalla y sin que salgan del dispositivo. Lo usa lib/use-photos.ts.
 * El lector (PP-OCRv6 tiny, Apache 2.0) y su motor (ONNX Runtime Web, MIT) se bajan la primera vez que se lee una foto,
 * unos 9 MB, y quedan guardados: después funciona hasta sin conexión. */
import { pictureOf, pixelsOf, readImage, straighten, sure, type Img, type Models } from "./ocr"
import { parsePhotos, type PhotoPage } from "./photo-table"

export type OcrAsk = { read: Img | Blob; id: string } | { parse: PhotoPage[] }
export type OcrAnswer = { done: number } | { getting: true } | { thumb: Blob | null } | { page: PhotoPage; q: number; picture: Blob | null | undefined } | { courses: ReturnType<typeof parsePhotos> } | { error: "red" | "abrir" | "otro" }

// la parte pesada del motor viene de cdnjs con su huella SRI, como pdf.js: si alguien la cambiara, el navegador la rechaza
const WASM = "https://cdnjs.cloudflare.com/ajax/libs/onnxruntime-web/1.31.1/ort-wasm-simd-threaded.wasm"
const WASM_SRI = "sha512-tLmJFYfbi8M8M0bIp+gBc8M9zMGWy8Pijr6beQNYEMNJVlOnsOtE+FF6tLTkPJurWU74oQCUCylectt2ajn+Qw=="
export const OCR_CACHE = "ms-ocr-v1" // public/sw.js no lo borra

const post = (m: OcrAnswer, move: Transferable[] = []) => (self as unknown as Worker).postMessage(m, move)

/** Del caché del dispositivo; si no está, de la red (y se guarda). */
async function get(url: string, integrity?: string): Promise<ArrayBuffer> {
  const cache = await caches.open(OCR_CACHE).catch(() => null), hit = await cache?.match(url)
  if (hit) return hit.arrayBuffer()
  post({ getting: true })
  const res = await fetch(url, { integrity }).catch(() => null)
  if (!res?.ok) throw new Error("red")
  await cache?.put(url, res.clone()).catch(() => {})
  return res.arrayBuffer()
}

/* eslint-disable @typescript-eslint/no-explicit-any */
let loading: Promise<Models> | null = null
async function load(): Promise<Models> {
  const base = self.location.origin + "/ocr/"
  const [wasm, det, rec, chars] = await Promise.all([get(WASM, WASM_SRI), get(base + "det.onnx"), get(base + "rec.onnx"), get(base + "chars.json")])
  const ort: any = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ base + "ort-1.31.1.mjs").catch(() => { throw new Error("red") })
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmBinary = wasm
  ort.env.logLevel = "error"
  const model = async (b: ArrayBuffer) => {
    const s = await ort.InferenceSession.create(new Uint8Array(b), { executionProviders: ["wasm"] })
    return async (data: Float32Array, dims: number[]) => { const out = (await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", data, dims) }))[s.outputNames[0]]; return { data: out.data as Float32Array, dims: out.dims as number[] } }
  }
  return { det: await model(det), rec: await model(rec), chars: ["", ...JSON.parse(new TextDecoder().decode(chars)), " "] }
}

/** La foto del teléfono se abre y se achica aquí: en la pantalla la congelaría un momento. */
async function open(photo: Blob): Promise<Img> {
  try {
    const bmp = await createImageBitmap(photo), { img, thumb } = await pixelsOf(bmp, bmp.width, bmp.height)
    bmp.close()
    post({ thumb })
    return img
  } catch { throw new Error("abrir") } // sin soporte (o un formato que solo abre la página): se intenta allá
}

self.onmessage = async ({ data }: MessageEvent<OcrAsk>) => {
  try {
    if ("parse" in data) return post({ courses: parsePhotos(data.parse) })
    const img = data.read instanceof Blob ? await open(data.read) : data.read
    const m = await (loading ??= load().catch((e) => { loading = null; throw e }))
    const { im, lines } = await readImage(img, m, undefined, (done) => post({ done }))
    const { words, sheet } = straighten(im, lines), n = lines.reduce((s, l) => s + l.p.length, 0)
    const picture = sheet && await pictureOf(sheet).catch(() => undefined)
    post({ picture, page: { id: data.id, words, sheet }, q: n ? lines.reduce((s, l) => s + sure(l) * l.p.length, 0) / n : 0 }, sheet ? [sheet.data.buffer] : [])
  } catch (e) {
    const why = e instanceof Error && (e.message === "red" || e.message === "abrir") ? e.message : "otro"
    if (why === "otro") console.error(e)
    post({ error: why })
  }
}
