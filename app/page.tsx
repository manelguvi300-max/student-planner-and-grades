import type { Metadata } from "next"
import { auth } from "@/lib/auth"
import { loadPlanner } from "@/lib/planner-server"
import { SETTINGS_ACCOUNT_KEY } from "@/lib/horario-data"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { PlannerView } from "@/components/planner-view"
import { Landing } from "@/app/components/landing"

export const metadata: Metadata = { alternates: { canonical: "/" } }

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string; pwa?: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) {
    // La app instalada y sus atajos (/?pwa=1, /?tab=…) van directo al acceso; el resto ve la presentación.
    const { tab, pwa } = await searchParams
    if (tab || pwa) redirect("/sign-in")
    return <Landing />
  }

  // Los datos viajan ya en el HTML: la app pinta con contenido sin esperar un segundo viaje al servidor.
  const initial = await loadPlanner(session.user.id)

  // Los ajustes de tu cuenta reemplazan la copia de este navegador antes de pintar: el tema no parpadea en otro dispositivo
  const prefs = initial.subjectConfigs[SETTINGS_ACCOUNT_KEY]?.settings
  // encodeURIComponent escapa < " y \ : nada de lo guardado puede cerrar el <script>
  const seed = prefs && `try{localStorage.setItem("planner.settings",decodeURIComponent("${encodeURIComponent(JSON.stringify(prefs))}"));applyEarlySettings()}catch(e){}`

  return (
    <>
      {seed && <script dangerouslySetInnerHTML={{ __html: seed }} />}
      <PlannerView initial={initial} userName={session.user.name ?? ""} userEmail={session.user.email ?? ""} userImage={session.user.image ?? ""} />
    </>
  )
}
