/** @type {import('next').NextConfig} */
const nextConfig = {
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
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'gestion-universitaria-fikx.vercel.app' }],
        headers: [{ key: 'X-Robots-Tag', value: 'index, follow' }],
      },
    ]
  },
}

export default nextConfig
