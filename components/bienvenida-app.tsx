"use client"

import dynamic from "next/dynamic"

const Bienvenida = dynamic(() => import("@/components/bienvenida").then((m) => m.Bienvenida))

/** Primera vez que se abre la app de Android con la sesión ya iniciada (Chrome se la pasa): la bienvenida va antes de la app.
 *  app/layout.tsx decide antes de pintar (data-intro); sin él, la bienvenida queda escondida y app/page.tsx muestra la app. */
export function BienvenidaApp() {
  return <Bienvenida signedIn onDone={() => {}} />
}
