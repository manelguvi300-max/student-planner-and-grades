import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Sora, JetBrains_Mono } from 'next/font/google'
import './globals.css'
import { SettingsProvider } from '@/lib/settings'
import { SwRegister } from '@/components/sw-register'
import { SITE_URL } from '@/lib/utils'

const THEME_SCRIPT = `try{var s=JSON.parse(localStorage.getItem("planner.settings")||"{}"),t=s.theme||"system",d=document.documentElement;if(t==="system")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";d.dataset.theme=t;d.dataset.motion=s.motion||"full"}catch(e){}`

const sora = Sora({ variable: '--font-sora', subsets: ['latin'] })
const mono = JetBrains_Mono({ variable: '--font-jb', subsets: ['latin'] })

const TITLE = 'Mi semestre — Planificador de horario, notas y faltas'
const DESCRIPTION =
  'Planificador universitario gratis: arma tu horario sin cruces, calcula la nota que necesitas para pasar y lleva tus exámenes y faltas al día.'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: TITLE, template: '%s — Mi semestre' },
  description: DESCRIPTION,
  applicationName: 'Mi semestre',
  category: 'education',
  robots: { index: true, follow: true, googleBot: { 'max-image-preview': 'large', 'max-snippet': -1 } },
  // Etiqueta de verificación de Google Search Console (no es secreta: Google la lee en el HTML público)
  verification: { google: 'tpCVDd_LpJAlTMhYUfsk0ruaMie8sMlbiLfFagn9-kg' },
  icons: {
    icon: [
      {
        url: '/icon.svg',
        media: '(prefers-color-scheme: light)',
        type: 'image/svg+xml',
      },
      {
        url: '/icon.svg',
        media: '(prefers-color-scheme: dark)',
        type: 'image/svg+xml',
      },
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
  },
  appleWebApp: { capable: true, title: 'Mi semestre', statusBarStyle: 'black-translucent' },
  openGraph: {
    type: 'website',
    locale: 'es_CO',
    siteName: 'Mi semestre',
    title: TITLE,
    description: DESCRIPTION,
    url: '/',
    images: [{ url: '/og-image.png', width: 1200, height: 627, alt: 'Mi semestre, planner universitario' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
    images: ['/og-image.png'],
  },
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  viewportFit: 'cover',
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f6f8fc' },
    { media: '(prefers-color-scheme: dark)', color: '#0e1018' },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="es" className={`${sora.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        {/* Aplica tema y movimiento antes de pintar para evitar el parpadeo claro/oscuro */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="font-sans">
        <SettingsProvider>{children}</SettingsProvider>
        <SwRegister />
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
