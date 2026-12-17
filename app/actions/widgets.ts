"use server"

import { headers } from "next/headers"
import { auth } from "@/lib/auth"
import { crearClave, quitarClaves } from "@/lib/widget-claves"

async function userId() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) throw new Error("Unauthorized")
  return session.user.id
}

/** Clave nueva para los widgets de este celular. Solo se entrega esta vez. */
export async function conectarWidgets() { return crearClave(await userId()) }

/** Deja de enviar datos a los widgets: a los de un celular (id) o a todos. */
export async function desconectarWidgets(id?: string) { await quitarClaves(await userId(), typeof id === "string" ? id : undefined) }
