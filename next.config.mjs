const dev = process.env.NODE_ENV === 'development'
// En las vistas previas de Vercel se inyecta su barra de comentarios (vercel.live); en producción no.
const preview = process.env.VERCEL_ENV === 'preview'
const live = preview ? ' https://vercel.live' : ''

// Política de contenido: qué puede cargar la página. Los scripts en línea siguen permitidos porque Next los usa en
// cada respuesta (con nonces habría que renderizar todo en el servidor en cada visita, más lento); aun así se bloquean
// scripts de otros sitios, plugins, envíos a otros dominios y que otra página meta la app en un marco.
// pdf.js y el motor que lee fotos (WebAssembly: 'wasm-unsafe-eval') vienen de cdnjs con su huella SRI (lib/schedule-planner.ts,
// lib/ocr.worker.ts); la foto de perfil, de Google.
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdnjs.cloudflare.com${live}${dev ? " 'unsafe-eval'" : ''}`,
  `style-src 'self' 'unsafe-inline'${live}`,
  `img-src 'self' data: blob: https://*.googleusercontent.com${preview ? ' https://vercel.live https://vercel.com' : ''}`,
  `font-src 'self' data:${preview ? ' https://vercel.live https://assets.vercel.com' : ''}`,
  `connect-src 'self' https://cdnjs.cloudflare.com${dev ? ' ws: wss:' : ''}${preview ? ' https://vercel.live wss://ws-us3.pusher.com' : ''}`,
  ...(preview ? ["frame-src 'self' https://vercel.live"] : []),
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  // en desarrollo la vista previa de v0 abre la app dentro de un marco
  ...(dev ? [] : ["frame-ancestors 'none'"]),
].join('; ')

const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: CSP },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
  ...(dev ? [] : [{ key: 'X-Frame-Options', value: 'DENY' }]),
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  // no anunciar "X-Powered-By: Next.js"
  poweredByHeader: false,
  // React Compiler: memoriza solo lo que hace falta, así cada cambio vuelve a dibujar menos (más fluida en
  // celulares sencillos). Los componentes que no siguen las reglas de React los deja como están.
  reactCompiler: true,
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  // En desarrollo, abrir la app desde el reenvío de puertos de VS Code (dev tunnels); sin esto Next bloquea sus scripts
  allowedDevOrigins: ['**.devtunnels.ms'],
  // Vercel marca el alias *.vercel.app con "X-Robots-Tag: noindex"; solo el dominio público (SITE_URL en lib/utils.ts)
  // pide ser indexado. Las URLs de cada despliegue y las previews conservan el noindex de Vercel.
  async headers() {
    return [
      { source: '/:path*', headers: SECURITY_HEADERS },
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'misemestre.vercel.app' }],
        headers: [{ key: 'X-Robots-Tag', value: 'index, follow' }],
      },
    ]
  },
}

export default nextConfig
