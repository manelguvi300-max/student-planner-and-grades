import type { Metadata } from "next"
import { auth } from "@/lib/auth"
import { loadPlanner } from "@/lib/planner-server"
import { loadSocial } from "@/lib/social-server"
import { CODE_RE } from "@/lib/social"
import { SETTINGS_ACCOUNT_KEY } from "@/lib/horario-data"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { PlannerView } from "@/components/planner-view"
import { Landing } from "@/app/components/landing"
import { BienvenidaApp } from "@/components/bienvenida-app"

export const metadata: Metadata = { alternates: { canonical: "/" } }

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string; pwa?: string; codigo?: string; app?: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() })
  const { tab, pwa, codigo, app } = await searchParams
  if (!session?.user) {
    // La app instalada y sus atajos (/?pwa=1, /?tab=…) van directo al acceso; el resto ve la presentación.
    if (codigo && CODE_RE.test(codigo)) redirect(`/sign-in?codigo=${codigo}`) // el código del amigo no se pierde al entrar
    if (tab || pwa) redirect(`/sign-in?${new URLSearchParams({ ...(pwa && { pwa: "1" }), ...(app && { app }) })}`) // pwa: la app de Android muestra la bienvenida la primera vez
    return <Landing />
  }

  // Los datos viajan ya en el HTML: la app pinta con contenido sin esperar un segundo viaje al servidor.
  // Amigos es un extra: si falla, la app abre igual y esa sección ofrece reintentar.
  const [initial, social] = await Promise.all([
    loadPlanner(session.user.id),
    loadSocial(session.user.id).catch((e) => { console.error("social", e); return null }),
  ])

  // Los ajustes de tu cuenta reemplazan la copia de este navegador antes de pintar: el tema no parpadea en otro dispositivo
  const prefs = initial.subjectConfigs[SETTINGS_ACCOUNT_KEY]?.settings
  // encodeURIComponent escapa < " y \ : nada de lo guardado puede cerrar el <script>
  const seed = prefs && `try{localStorage.setItem("planner.settings",decodeURIComponent("${encodeURIComponent(JSON.stringify(prefs))}"));applyEarlySettings()}catch(e){}`

  return (
    <>
      {seed && <script dangerouslySetInnerHTML={{ __html: seed }} />}
      {pwa && <BienvenidaApp />}
      <div className="[[data-intro]_&]:hidden">
        <PlannerView initial={initial} social={social} userName={session.user.name ?? ""} userEmail={session.user.email ?? ""} userImage={session.user.image ?? ""} />
      </div>
    </>
  )
}
