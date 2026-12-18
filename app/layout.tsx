import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Sora, JetBrains_Mono } from 'next/font/google'
import './globals.css'
import { SettingsProvider } from '@/lib/settings'
import { SwRegister } from '@/components/sw-register'
import { SITE_URL } from '@/lib/utils'

// applyEarlySettings: app/page.tsx la vuelve a llamar después de poner los ajustes de la cuenta
const ANDROID_ID = "app.vercel.misemestre" // la app de Android (android/); ver lib/android.ts
// marcarApp: ¿dentro de la app de Android? La delata quién la abrió; si se pierde (al abrirla desde un aviso, p. ej.), vale
// que este celular ya la haya usado y se vea sin barra de navegador. Sin barra en Android tampoco se ofrece la descarga.
// Sin el aviso de Chrome para instalar la web: se confundía con la app de Android. Va aquí porque el evento llega muy pronto.
const THEME_SCRIPT = `addEventListener("beforeinstallprompt",function(e){e.preventDefault()});function applyEarlySettings(){try{var s=JSON.parse(localStorage.getItem("planner.settings")||"{}"),t=s.theme||"system",d=document.documentElement;if(t==="system")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";d.dataset.theme=t;d.dataset.motion=s.motion||"full";d.dataset.accent=s.accent||"indigo";if(localStorage.getItem("planner.rail"))d.dataset.rail=""}catch(e){}}applyEarlySettings();function marcarApp(){try{var s=sessionStorage,l=localStorage,k="ms.android",v=/[?&]app=([0-9]+)/.exec(location.search),a=/Android/.test(navigator.userAgent)&&matchMedia("(display-mode: standalone)").matches;if(document.referrer.indexOf("android-app://${ANDROID_ID}")===0||v){s.setItem(k,"1");l.setItem(k,"1");if(v)l.setItem("ms.app",v[1])}else if(a&&l.getItem(k))s.setItem(k,"1");if(a||s.getItem(k)||/iPhone|iPad/.test(navigator.userAgent))document.documentElement.dataset.sinApk=""}catch(e){}}try{window.__msPrimera=!localStorage.getItem("ms.app")}catch(e){}marcarApp();try{if(/[?&]widgets=1/.test(location.search))sessionStorage.setItem("ms.widgets","1");if(sessionStorage.getItem("ms.android")&&/[?&]pwa=1/.test(location.search)&&!localStorage.getItem("ms.intro")&&(location.pathname==="/sign-in"||location.pathname==="/"&&window.__msPrimera))document.documentElement.dataset.intro=""}catch(e){}`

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
  // Barra de estado del color del fondo (--background); lib/settings la cambia según el tema elegido en la app
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f2f2f2' },
    { media: '(prefers-color-scheme: dark)', color: '#080808' },
  ],
  // En Android el teclado achica la página: la barra de «Guardar» de las hojas queda encima del teclado
  interactiveWidget: 'resizes-content',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="es" className={`${sora.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        {/* Aplica tema, movimiento y menú contraído antes de pintar para evitar parpadeos */}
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
