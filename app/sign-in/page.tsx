import type { Metadata } from "next"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { SignInCard } from "@/components/sign-in-card"

// La página que debe posicionar es la de inicio (/); el acceso no compite con ella en Google.
export const metadata: Metadata = {
  title: "Entrar o crear cuenta",
  alternates: { canonical: "/sign-in" },
  robots: { index: false, follow: true },
}

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ modo?: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (session?.user) redirect("/")
  const { modo } = await searchParams

  return (
    <main>
      <SignInCard initialMode={modo === "crear" ? "up" : "in"} />
    </main>
  )
}
