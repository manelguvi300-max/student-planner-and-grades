/* ───────────── Lector de fotos (OCR) ─────────────
 * Encuentra los renglones de texto de una foto y los lee, sin enviar nada a ningún servidor. Dos modelos pequeños de
 * PaddleOCR (PP-OCRv6 tiny, licencia Apache 2.0): uno marca dónde hay texto y el otro lo lee. Aquí va solo el cálculo,
 * sin nada del navegador; quien lo corre es lib/ocr.worker.ts. */

export type Img = { data: Uint8ClampedArray | Uint8Array; w: number; h: number } // RGBA
export type Pt = [number, number]
/** Un renglón leído: sus cuatro esquinas en la foto (desde arriba a la izquierda), el texto y qué tan seguro es cada carácter. */
export type Line = { box: [Pt, Pt, Pt, Pt]; t: string; p: number[]; at: number[] } // at: centro de cada carácter, de 0 a 1 a lo ancho
export type Run = (data: Float32Array, dims: number[]) => Promise<{ data: Float32Array; dims: readonly number[] }>
export type Models = { det: Run; rec: Run; chars: string[] }

const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225]
const hypot = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Gira la foto un cuarto de vuelta (k veces, en el sentido del reloj). */
export function turn(im: Img, k: number): Img {
  k = ((k % 4) + 4) % 4
  if (!k) return im
  const src = new Uint32Array(im.data.buffer, im.data.byteOffset, im.w * im.h)
  const w = k % 2 ? im.h : im.w, h = k % 2 ? im.w : im.h, out = new Uint32Array(w * h)
  for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) {
    const i = k === 1 ? x * w + (w - 1 - y) : k === 2 ? (h - 1 - y) * w + (w - 1 - x) : (h - 1 - x) * w + y
    out[i] = src[y * im.w + x]
  }
  return { data: new Uint8ClampedArray(out.buffer), w, h }
}

/** Foto → entrada del detector: reducida (promediando, para no perder trazos finos) y normalizada. */
function detInput(im: Img, side: number) {
  const k = Math.min(1, side / Math.max(im.w, im.h))
  const w = Math.max(32, Math.round((im.w * k) / 32) * 32), h = Math.max(32, Math.round((im.h * k) / 32) * 32)
  const out = new Float32Array(3 * w * h), sx = im.w / w, sy = im.h / h, n = w * h
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.min(im.h, Math.floor((y + 1) * sy)))
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.min(im.w, Math.floor((x + 1) * sx)))
      let r = 0, g = 0, b = 0
      for (let j = y0; j < y1; j++) for (let i = (j * im.w + x0) * 4, e = (j * im.w + x1) * 4; i < e; i += 4) { r += im.data[i]; g += im.data[i + 1]; b += im.data[i + 2] }
      const c = (y1 - y0) * (x1 - x0) * 255, o = y * w + x // el modelo espera los canales en orden BGR
      out[o] = (b / c - MEAN[0]) / STD[0]; out[o + n] = (g / c - MEAN[1]) / STD[1]; out[o + 2 * n] = (r / c - MEAN[2]) / STD[2]
    }
  }
  return { data: out, w, h, sx, sy }
}

/** Rectángulo (girado) más pequeño que encierra los puntos. */
function minRect(pts: Pt[]): [Pt, Pt, Pt, Pt] {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (ps: Pt[]) => {
    const s: Pt[] = []
    for (const p of ps) {
      while (s.length > 1 && (s.at(-1)![0] - s.at(-2)![0]) * (p[1] - s.at(-2)![1]) - (s.at(-1)![1] - s.at(-2)![1]) * (p[0] - s.at(-2)![0]) <= 0) s.pop()
      s.push(p)
    }
    return s.slice(0, -1)
  }
  const hull = [...half(pts), ...half([...pts].reverse())]
  let best: [Pt, Pt, Pt, Pt] = [pts[0], pts[0], pts[0], pts[0]], area = Infinity
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length], l = hypot(a, b) || 1, u: Pt = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity
    for (const p of hull) {
      const pu = p[0] * u[0] + p[1] * u[1], pv = -p[0] * u[1] + p[1] * u[0]
      u0 = Math.min(u0, pu); u1 = Math.max(u1, pu); v0 = Math.min(v0, pv); v1 = Math.max(v1, pv)
    }
    if ((u1 - u0) * (v1 - v0) >= area) return
    area = (u1 - u0) * (v1 - v0)
    best = ([[u0, v0], [u1, v0], [u1, v1], [u0, v1]] as Pt[]).map(([x, y]) => [x * u[0] - y * u[1], x * u[1] + y * u[0]]) as typeof best
  })
  return best
}

/** Mapa de probabilidad → cajas de renglones, en coordenadas de la foto. */
function boxes(map: Float32Array, w: number, h: number, sx: number, sy: number) {
  const seen = new Uint8Array(w * h), stack = new Int32Array(w * h), out: Line["box"][] = []
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || map[s] < 0.2) continue
    let n = 0, count = 0, sum = 0
    const edge: Pt[] = []
    stack[n++] = s; seen[s] = 1
    while (n) {
      const i = stack[--n], x = i % w, y = (i - x) / w
      count++; sum += map[i]
      let border = false
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, j = Y * w + X
        if (X < 0 || Y < 0 || X >= w || Y >= h || map[j] < 0.2) { border = true; continue }
        if (!seen[j]) { seen[j] = 1; stack[n++] = j }
      }
      if (border) edge.push([x, y], [x + 1, y + 1], [x + 1, y], [x, y + 1])
    }
    if (count < 6 || sum / count < 0.4) continue
    let r = minRect(edge)
    const a = hypot(r[0], r[1]), b = hypot(r[1], r[2])
    if (Math.min(a, b) < 2.5) continue
    // el modelo marca el núcleo del renglón: se agranda hasta cubrir las letras completas
    const d = (a * b * 1.4) / (2 * (a + b)), c: Pt = [(r[0][0] + r[2][0]) / 2, (r[0][1] + r[2][1]) / 2]
    const ux: Pt = [(r[1][0] - r[0][0]) / a, (r[1][1] - r[0][1]) / a], uy: Pt = [(r[2][0] - r[1][0]) / b, (r[2][1] - r[1][1]) / b]
    r = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as Pt[]).map(([p, q]) => [
      (c[0] + p * (a / 2 + d) * ux[0] + q * (b / 2 + d) * uy[0]) * sx, (c[1] + p * (a / 2 + d) * ux[1] + q * (b / 2 + d) * uy[1]) * sy]) as Line["box"]
    out.push(r)
  }
  return out
}

/** Ordena las esquinas para que el lado 0→1 sea el más horizontal, de izquierda a derecha. */
function upright(b: Line["box"]): Line["box"] {
  let best = 0, cos = -2
  for (let i = 0; i < 4; i++) { const p = b[i], q = b[(i + 1) % 4], c = (q[0] - p[0]) / (hypot(p, q) || 1); if (c > cos) { cos = c; best = i } }
  return [0, 1, 2, 3].map((i) => b[(best + i) % 4]) as Line["box"]
}

const H = 48
/** Recorta un renglón, ya derecho y con la altura que espera el lector. */
export function crop(im: Img, b: Line["box"], height = H) {
  const bw = hypot(b[0], b[1]), bh = hypot(b[1], b[2]) || 1, w = Math.max(16, Math.min(2400, Math.round((bw / bh) * height)))
  const out = new Float32Array(3 * height * w), n = height * w, step = bh / height, k = Math.max(1, Math.min(3, Math.round(step))) // foto muy grande: promediar k×k
  for (let y = 0; y < height; y++) for (let x = 0; x < w; x++) {
    let R = 0, G = 0, B = 0
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
      const u = (x + (i + 0.5) / k) / w, v = (y + (j + 0.5) / k) / height
      const X = Math.max(0, Math.min(im.w - 1.001, b[0][0] + (b[1][0] - b[0][0]) * u + (b[3][0] - b[0][0]) * v - 0.5))
      const Y = Math.max(0, Math.min(im.h - 1.001, b[0][1] + (b[1][1] - b[0][1]) * u + (b[3][1] - b[0][1]) * v - 0.5))
      const x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, o = (y0 * im.w + x0) * 4, q = o + im.w * 4
      const A = (1 - fx) * (1 - fy), C = fx * (1 - fy), D = (1 - fx) * fy, E = fx * fy, t = im.data
      R += t[o] * A + t[o + 4] * C + t[q] * D + t[q + 4] * E
      G += t[o + 1] * A + t[o + 5] * C + t[q + 1] * D + t[q + 5] * E
      B += t[o + 2] * A + t[o + 6] * C + t[q + 2] * D + t[q + 6] * E
    }
    const o = y * w + x, c = k * k * 127.5
    out[o] = B / c - 1; out[o + n] = G / c - 1; out[o + 2 * n] = R / c - 1
  }
  return { data: out, w, h: height }
}

async function read(im: Img, box: Line["box"], m: Models): Promise<Line> {
  const c = crop(im, box), r = await m.rec(c.data, [1, 3, c.h, c.w]), [, T, C] = r.dims
  let t = "", prev = 0
  const p: number[] = [], at: number[] = []
  for (let i = 0; i < T; i++) {
    let k = 0, v = -1
    for (let j = i * C, e = j + C; j < e; j++) if (r.data[j] > v) { v = r.data[j]; k = j - i * C }
    if (k && k !== prev) { t += m.chars[k]; p.push(v); at.push((i + 0.5) / T) }
    prev = k
  }
  return { box, t, p, at }
}

const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / (a.length || 1)
export const sure = (l: Line) => (l.p.length ? mean(l.p) : 0)

/** Foto → renglones. Si viene acostada o al revés, la endereza primero (devuelve también la foto girada). */
export async function readImage(im: Img, m: Models, side = 1600, onProgress: (done: number) => void = () => {}): Promise<{ im: Img; lines: Line[] }> {
  const find = async (x: Img) => { const i = detInput(x, side), r = await m.det(i.data, [1, 3, i.h, i.w]); return boxes(r.data, i.w, i.h, i.sx, i.sy) }
  let found = await find(im)
  onProgress(0.1)
  // ¿acostada? La mayoría de los renglones largos serían más altos que anchos
  const long = found.filter((b) => { const a = hypot(b[0], b[1]), c = hypot(b[1], b[2]); return Math.max(a, c) > 2.5 * Math.min(a, c) })
  const tall = long.filter((b) => { const [p, q] = hypot(b[0], b[1]) > hypot(b[1], b[2]) ? [b[0], b[1]] : [b[1], b[2]]; return Math.abs(p[1] - q[1]) > Math.abs(p[0] - q[0]) }).length
  if (tall > long.length / 2) { im = turn(im, 3); found = await find(im) }
  let list = found.map(upright)
  // ¿al revés? Se prueban unos renglones largos en los dos sentidos
  const probe = [...list].sort((a, b) => hypot(b[0], b[1]) - hypot(a[0], a[1])).slice(2, 9), flip = (b: Line["box"]): Line["box"] => [b[2], b[3], b[0], b[1]]
  let up = 0, down = 0
  for (const b of probe) { up += sure(await read(im, b, m)); down += sure(await read(im, flip(b), m)) }
  if (down > up * 1.08) { im = turn(im, 2); const { w, h } = im; list = list.map((b) => flip(b).map(([x, y]) => [w - x, h - y]) as Line["box"]) }
  const lines: Line[] = []
  for (const [i, b] of list.entries()) { const l = await read(im, b, m); if (l.t.trim()) lines.push(l); onProgress(0.1 + (0.9 * (i + 1)) / list.length) }
  return { im, lines }
}

/* ───────────── Enderezar ───────────── */

type V3 = [number, number, number]
type M3 = [V3, V3, V3]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
/** Inversa de la matriz cuyas columnas son a, b y c. */
const inv = (a: V3, b: V3, c: V3): M3 => { const d = dot(a, cross(b, c)) || 1e-12; return [cross(b, c), cross(c, a), cross(a, b)].map((r) => r.map((x) => x / d)) as M3 }
export const map = (m: M3, [x, y]: Pt): Pt => { const p: V3 = [x, y, 1], w = dot(m[2], p); return [dot(m[0], p) / w, dot(m[1], p) / w] }
const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0

/** Un trozo de texto ya derecho. La unidad es la altura de la letra (9, como en un PDF) y «y» crece hacia arriba. */
export type Word = { t: string; x0: number; x1: number; y: number; h: number; q: number }

/** Renglones de la foto → hoja vista de frente: quita la inclinación y la perspectiva con los propios textos. */
export function straighten(im: Img, lines: Line[]): { words: Word[]; sheet?: Sheet } {
  const S = Math.max(im.w, im.h), n = (p: Pt): Pt => [(p[0] - im.w / 2) / S, (p[1] - im.h / 2) / S]
  // un renglón cortado por el borde de la foto no se lee bien: se descarta (para eso está la foto siguiente)
  lines = lines.filter(({ box: [a, b, c, d] }) => { const h = hypot(a, d) * 0.12; return (a[1] + b[1]) / 2 > -h && (c[1] + d[1]) / 2 < im.h + h })
  const rows = lines.map((l) => {
    const [a, b, c, d] = l.box.map(n) as Line["box"]
    return { l, a: [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2] as Pt, b: [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2] as Pt, h: (hypot(a, d) + hypot(b, c)) / 2 }
  })
  const wide = rows.filter((r) => hypot(r.a, r.b) > 3 * r.h)
  // 1) Hacia dónde van los renglones: cada uno es una recta y todas se juntan en un punto de fuga. pendiente = m + kx·x + ky·y
  let m = 0, ky = 0
  if (wide.length) {
    const sl = (r: (typeof rows)[0]) => (r.b[1] - r.a[1]) / (r.b[0] - r.a[0] || 1e-9), my = (r: (typeof rows)[0]) => (r.a[1] + r.b[1]) / 2 - sl(r) * ((r.a[0] + r.b[0]) / 2)
    m = med(wide.map(sl))
    for (let it = 0; it < 6; it++) { // recta robusta: los renglones mal marcados pesan poco
      let W = 0, X = 0, Y = 0, XX = 0, XY = 0
      for (const r of wide) { const x = my(r), y = sl(r), w = hypot(r.a, r.b) / (0.01 + Math.abs(y - m - ky * x)); W += w; X += w * x; Y += w * y; XX += w * x * x; XY += w * x * y }
      const d = W * XX - X * X
      if (wide.length > 5 && d > 1e-9) { ky = (W * XY - X * Y) / d; m = (Y - ky * X) / W } else m = Y / W
    }
  }
  const vr = unit([1, m, -ky]) // por (0, y) pasa la recta de pendiente m + ky·y
  // 2) Hacia dónde van las columnas: se prueban inclinaciones y gana la que mejor alinea los textos unos con otros
  const h = med(rows.map((r) => r.h)) || 0.01
  const score = (a: number, b: number) => {
    const H = inv(vr, unit([a, 1, -b]), [0, 0, 1]), o = map(H, [0, 0]), e = map(H, [0.01, 0.01 * m]), k = 0.01 / (Math.hypot(e[0] - o[0], 0) || 1e-9)
    let s = 0
    for (const f of [(r: (typeof rows)[0]) => map(H, r.a)[0], (r: (typeof rows)[0]) => map(H, r.b)[0], (r: (typeof rows)[0]) => map(H, [(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2])[0]]) {
      const v = rows.map(f).map((x) => x * k).sort((x, y) => x - y)
      let part = 0
      for (let i = 0, j = 0; i < v.length; i++) { while (v[i] - v[j] > h * 0.45) j++; part += i - j }
      s = Math.max(s, part) + Math.min(s, part) * 0.3
    }
    return s * (1 - 0.15 * Math.abs(a + m) - 0.05 * Math.abs(b)) // a igualdad, la hoja sin deformar
  }
  let a = -m, b = 0, best = rows.length > 8 ? score(a, b) : Infinity
  if (best < Infinity) for (const [ra, rb, st] of [[0.4, 0.6, 12], [0.05, 0.08, 6], [0.01, 0.02, 4]]) {
    const a0 = a, b0 = b
    for (let i = -st; i <= st; i++) for (let j = -st; j <= st; j++) { const s = score(a0 + (ra * i) / st, b0 + (rb * j) / st); if (s > best) { best = s; a = a0 + (ra * i) / st; b = b0 + (rb * j) / st } }
  }
  const H = inv(vr, unit([a, 1, -b]), [0, 0, 1])
  // 3) Escala: que la letra mida 9 en el centro de la hoja
  const jac = (p: Pt) => { const o = map(H, p), e = map(H, [p[0] + 1e-3, p[1] + 1e-3 * (m + ky * p[1])]), d = map(H, [p[0] + 1e-3 * a, p[1] + 1e-3]); return [Math.abs(e[0] - o[0]) / 1e-3, Math.abs(d[1] - o[1]) / 1e-3] }
  const mid: Pt = [med(rows.map((r) => (r.a[0] + r.b[0]) / 2)), med(rows.map((r) => (r.a[1] + r.b[1]) / 2))], [jx, jy] = jac(mid), kx = 9 / (h * jx || 1), kyy = 9 / (h * jy || 1)
  const G: M3 = [H[0].map((x) => x * kx) as V3, H[1].map((x) => -x * kyy) as V3, H[2]]
  const words: Word[] = [], tilt: number[] = []
  for (const { l, a: p, b: q, h: rh } of rows) {
    const at = (u: number): Pt => map(G, [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]), w = hypot(p, q)
    const chars = [...l.t], step = med(l.at.slice(1).map((x, i) => x - l.at[i])) || rh / 2 / w
    const hh = rh * jac([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2])[1] * kyy
    let s = 0
    const push = (e: number) => {
      let i = s, j = e
      while (i < j && chars[i] === " ") i++
      while (j > i && chars[j - 1] === " ") j--
      if (i >= j) return
      const u0 = i ? l.at[i] - step / 2 : 0, u1 = j < chars.length ? l.at[j - 1] + step / 2 : 1, A = at(u0), B = at(u1)
      tilt.push((B[1] - A[1]) / (B[0] - A[0] || 1)); words.push({ t: chars.slice(i, j).join(""), x0: A[0], x1: B[0], y: (A[1] + B[1]) / 2, h: hh, q: Math.min(1, ...l.p.slice(i, j).filter((_, k) => /[\p{L}\d]/u.test(chars[i + k]) && !/o/i.test(chars[i + k]))) })
    }
    // un hueco ancho dentro del renglón separa dos columnas
    let last = -1
    chars.forEach((c, i) => { if (c === " ") return; if (last >= 0 && i - last > 1 && (l.at[i] - l.at[last] - step) * w > rh * 0.55) { push(i); s = i } last = i })
    push(chars.length)
  }
  // 4) Hoja curva: lo que cada trozo se aparta de la altura media de su renglón dibuja la curva, y se descuenta
  const flat = bend(words, tilt), col = (j: number) => G.map((r) => r[j]) as V3, back = inv(col(0), col(1), col(2))
  const toPhoto = (x: number, y: number): Pt => { const p = map(back, [x, y + flat(x, y)]); return [p[0] * S + im.w / 2, p[1] * S + im.h / 2] }
  for (const w of words) w.y -= flat((w.x0 + w.x1) / 2, w.y)
  const out = snap(words)
  return { words: out, sheet: im.data && out.length ? flatten(im, toPhoto, out) : undefined }
}

/** Curva de la hoja (grado 3 a lo ancho, y que puede cambiar de arriba abajo): se ajusta con la inclinación que le queda a cada
 * texto y con la diferencia de altura entre vecinos del mismo renglón. */
function bend(words: Word[], tilt: number[]): (x: number, y: number) => number {
  if (words.length < 12) return () => 0
  const xs = words.map((w) => (w.x0 + w.x1) / 2), ys = words.map((w) => w.y), cx = med(xs), cy = med(ys), sx = Math.max(...xs.map((x) => Math.abs(x - cx))) || 1, sy = Math.max(...ys.map((y) => Math.abs(y - cy))) || 1
  const basis = (x: number, y: number) => { const u = (x - cx) / sx, v = (y - cy) / sy; return [u, u * u, u * u * u, u * v, u * u * v] }
  let k = [0, 0, 0, 0, 0]
  const f = (x: number, y: number) => basis(x, y).reduce((s, b, i) => s + b * k[i], 0)
  for (let it = 0; it < 6; it++) {
    const now = words.map((w, i) => ({ ...w, y: w.y - f(xs[i], w.y), i })), A = Array.from({ length: 5 }, () => new Float64Array(6))
    const add = (d: number[], e: number, w: number) => { for (let i = 0; i < 5; i++) { for (let j = 0; j < 5; j++) A[i][j] += w * d[i] * d[j]; A[i][5] += w * d[i] * e } }
    words.forEach((w, i) => {
      const len = w.x1 - w.x0, rise = (k: number[]) => basis(w.x1, ys[i]).map((v, j) => v - basis(w.x0, ys[i])[j]).reduce((s, b, j) => s + b * k[j], 0)
      if (len < 18) return
      const p = basis(w.x1, ys[i]), q = basis(w.x0, ys[i]), e = tilt[i] * len
      add(p.map((v, j) => v - q[j]), e, 1 / (0.3 + (it ? Math.abs(rise(k) - e) : 0)))
    })
    // al principio solo cuenta la inclinación: con la hoja muy curva, el vecino podría ser de otro renglón
    if (it) for (const [a, b] of pairs(now)) { const p = basis(xs[a], ys[a]), q = basis(xs[b], ys[b]); add(p.map((v, j) => v - q[j]), ys[a] - ys[b], 1 / (0.3 + Math.abs(now[a].y - now[b].y))) }
    for (let i = 0; i < 5; i++) A[i][i] += 0.05
    for (let i = 0; i < 5; i++) for (let r = 0; r < 5; r++) if (r !== i) { const m = A[r][i] / A[i][i]; for (let c = i; c < 6; c++) A[r][c] -= m * A[i][c] }
    k = A.map((r, i) => r[5] / r[i])
  }
  return f
}

/** La hoja ya plana, en grises: sirve para encontrar las líneas de la tabla y para mostrar el recorte de cada grupo. */
export type Sheet = { data: Uint8Array; w: number; h: number; x0: number; y1: number } // x0, y1: esquina de arriba a la izquierda
export const PX = 2.5 // píxeles por unidad (una letra mide 9 unidades)

function flatten(im: Img, toPhoto: (x: number, y: number) => Pt, words: Word[]): Sheet {
  const x0 = Math.min(...words.map((w) => w.x0)) - 9, x1 = Math.max(...words.map((w) => w.x1)) + 9, y1 = Math.max(...words.map((w) => w.y)) + 14, y0 = Math.min(...words.map((w) => w.y)) - 14
  const w = Math.min(3000, Math.round((x1 - x0) * PX)), h = Math.min(5000, Math.round((y1 - y0) * PX)), data = new Uint8Array(w * h)
  // la foto se reduce antes a la escala de la hoja (promediando) para que no se pierdan las líneas de un píxel
  const [a, b] = [toPhoto((x0 + x1) / 2, (y0 + y1) / 2), toPhoto((x0 + x1) / 2 + 9, (y0 + y1) / 2)], k = Math.max(1, Math.round(hypot(a, b) / 9 / PX))
  const gw = Math.floor(im.w / k), gh = Math.floor(im.h / k), g = new Uint8Array(gw * gh)
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let s = 0; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const o = ((y * k + j) * im.w + x * k + i) * 4; s += im.data[o] * 0.3 + im.data[o + 1] * 0.59 + im.data[o + 2] * 0.11 } g[y * gw + x] = s / (k * k) }
  const C = 16 // la transformación exacta se calcula cada 16 píxeles; en medio basta con interpolar
  for (let by = 0; by < h; by += C) for (let bx = 0; bx < w; bx += C) {
    const P = (i: number, j: number) => toPhoto(x0 + i / PX, y1 - j / PX), p = P(bx, by), q = P(bx + C, by), r = P(bx, by + C), s = P(bx + C, by + C)
    for (let y = by; y < Math.min(h, by + C); y++) for (let x = bx; x < Math.min(w, bx + C); x++) {
      const u = (x - bx) / C, v = (y - by) / C, X = ((p[0] * (1 - u) + q[0] * u) * (1 - v) + (r[0] * (1 - u) + s[0] * u) * v) / k - 0.5, Y = ((p[1] * (1 - u) + q[1] * u) * (1 - v) + (r[1] * (1 - u) + s[1] * u) * v) / k - 0.5
      if (X < 0 || Y < 0 || X >= gw - 1 || Y >= gh - 1) { data[y * w + x] = 128; continue }
      const xi = X | 0, yi = Y | 0, fx = X - xi, fy = Y - yi, o = yi * gw + xi
      data[y * w + x] = (g[o] * (1 - fx) + g[o + 1] * fx) * (1 - fy) + (g[o + gw] * (1 - fx) + g[o + gw + 1] * fx) * fy
    }
  }
  return { data, w, h, x0, y1 }
}

/** Qué tanto hay una línea de tabla en cada altura (o en cada posición a lo ancho, con «v») mirando solo entre a y b. */
export function lineHits(s: Sheet, dir: "h" | "v", a: number, b: number): Float32Array {
  const across = dir === "h", n = across ? s.h : s.w, to = (v: number) => (across ? (v - s.x0) * PX : (s.y1 - v) * PX), hit = new Float32Array(n)
  const i0 = Math.max(1, Math.round(Math.min(to(a), to(b)))), i1 = Math.min((across ? s.w : s.h) - 2, Math.round(Math.max(to(a), to(b))))
  if (i1 - i0 < 8) return hit
  const st = Math.max(1, Math.round((i1 - i0) / 220)), R = 5, at = (i: number, j: number) => s.data[across ? Math.min(n - 1, Math.max(0, j)) * s.w + i : i * s.w + Math.min(n - 1, Math.max(0, j))]
  for (let j = R; j < n - R; j++) {
    let c = 0, light = 0, m = 0
    for (let i = i0; i <= i1; i += st) {
      m++
      for (const d of [0, -1, 1]) { const v = at(i, j + d), p = Math.max(at(i, j + d - R), at(i, j + d - 3)), q = Math.max(at(i, j + d + R), at(i, j + d + 3)), t = 5 + 0.03 * Math.max(p, q); if (v < p - t && v < q - t) { c++; break } if (v > at(i, j + d - R) + t && v > at(i, j + d + R) + t) { light++; break } }
    }
    // líneas claras (modo oscuro, celdas de color): tienen que ser casi continuas, para no confundirlas con el espacio entre renglones
    hit[j] = Math.max(c, light > m * 0.9 ? light : 0) / m
  }
  return hit
}
/** Dónde están esas líneas, en unidades de la hoja. */
export function rules(s: Sheet, dir: "h" | "v", hit: Float32Array, share: number): number[] {
  const out: number[] = []
  for (let j = 0; j < hit.length; j++) {
    if (hit[j] < share) continue
    let e = j
    while (e < hit.length && hit[e] >= share * 0.8) e++
    if (e - j < 12) out.push(dir === "h" ? s.y1 - (j + e - 1) / 2 / PX : s.x0 + (j + e - 1) / 2 / PX)
    j = e
  }
  return out
}

/** Vecinos de renglón: para cada trozo, el más cercano a su derecha que esté a la misma altura. */
function pairs(words: Word[]): [number, number, number][] {
  const out: [number, number, number][] = []
  words.forEach((a, i) => {
    let best = -1, cost = Infinity
    words.forEach((b, j) => { const dx = b.x0 - a.x1, dy = Math.abs(a.y - b.y); if (i !== j && b.x0 > a.x0 && dx > -3 && dy < 3.2) { const c = dx + dy * 12; if (c < cost) { cost = c; best = j } } })
    if (best >= 0) out.push([i, best, cost])
  })
  return out
}

/** Los trozos de un mismo renglón quedan a la misma altura exacta, aunque la hoja esté un poco curva. */
function snap(words: Word[]): Word[] {
  const parent = words.map((_, i) => i), root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])))
  const sets = new Map(words.map((w, i) => [i, [w]]))
  for (const [i, j] of pairs(words).sort((a, b) => a[2] - b[2])) {
    const A = root(i), B = root(j)
    if (A === B) continue
    const x = sets.get(A)!, y = sets.get(B)!
    if (x.some((p) => y.some((q) => Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0) > 2))) continue // se montan: son dos renglones
    parent[B] = A; sets.set(A, [...x, ...y]); sets.delete(B)
  }
  return [...sets.values()].flatMap((s) => { const y = s.reduce((t, w) => t + w.y, 0) / s.length; return s.map((w) => ({ ...w, y })) })
}

/* ───────────── Lienzos (en el worker si se puede; si no, en la pantalla) ───────────── */

type Canvas = HTMLCanvasElement | OffscreenCanvas
const canvas = (w: number, h: number): { c: Canvas; ctx: CanvasRenderingContext2D } => {
  const c: Canvas = typeof document === "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h })
  return { c, ctx: c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D }
}
const jpeg = (c: Canvas, quality: number) => ("convertToBlob" in c ? c.convertToBlob({ type: "image/jpeg", quality }) : new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", quality)))

const MAX = 2800 // px del lado largo: más grande no se lee mejor y gasta memoria
/** Una imagen ya abierta → sus píxeles, a un tamaño razonable, y una miniatura. */
export async function pixelsOf(el: CanvasImageSource, w0: number, h0: number): Promise<{ img: Img; thumb: Blob | null }> {
  const draw = (k: number) => {
    const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k)), { c, ctx } = canvas(w, h)
    ctx.imageSmoothingQuality = "high"
    ctx.fillStyle = "#fff"
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(el, 0, 0, w, h)
    return { c, ctx, w, h }
  }
  const { ctx, w, h } = draw(Math.min(1, MAX / Math.max(w0, h0)))
  return { img: { data: ctx.getImageData(0, 0, w, h).data, w, h }, thumb: await jpeg(draw(Math.min(1, 168 / Math.min(w0, h0))).c, 0.7) }
}

/** La hoja derecha, en grises → una imagen para mostrar pedazos de ella al corregir. */
export function pictureOf(s: Sheet): Promise<Blob | null> {
  const { c, ctx } = canvas(s.w, s.h), im = ctx.createImageData(s.w, s.h)
  for (let i = 0; i < s.data.length; i++) { const o = i * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = s.data[i]; im.data[o + 3] = 255 }
  ctx.putImageData(im, 0, 0)
  return jpeg(c, 0.8)
}
