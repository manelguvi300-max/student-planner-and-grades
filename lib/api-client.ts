import { refreshSocial, type PlanInput, type Result } from "@/app/actions/social"

/* La app agenda, cambia y elimina planes con su propia API REST (app/api/planes). Si no hay red, fetch lanza y useSocial.run lo explica. */

async function call(method: string, path: string, body?: object): Promise<Result> {
  const r = await fetch(path, { method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) })
  if (!r.ok) return { error: (await r.json()).error }
  return { social: await refreshSocial() }
}
export const savePlan = ({ id, ...plan }: PlanInput) => (id ? call("PUT", `/api/planes/${id}`, plan) : call("POST", "/api/planes", plan))
export const deletePlan = (id: string) => call("DELETE", `/api/planes/${id}`)
