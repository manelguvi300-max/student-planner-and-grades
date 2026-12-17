import type { Metadata } from "next"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { SignInCard } from "@/components/sign-in-card"
import { CODE_RE } from "@/lib/social"

// La página que debe posicionar es la de inicio (/); el acceso no compite con ella en Google.
export const metadata: Metadata = {
  title: "Entrar o crear cuenta",
  alternates: { canonical: "/sign-in" },
  robots: { index: false, follow: true },
}

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ modo?: string; codigo?: string; pwa?: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() })
  const { modo, codigo, pwa } = await searchParams
  // con el código de un amigo, después de entrar se llega directo a él
  const code = codigo && CODE_RE.test(codigo) ? codigo : undefined
  if (session?.user) redirect(code ? `/?tab=amigos&codigo=${code}` : "/")

  return (
    <main>
      <SignInCard initialMode={modo === "crear" || code ? "up" : "in"} code={code} intro={!!pwa} />
    </main>
  )
}
