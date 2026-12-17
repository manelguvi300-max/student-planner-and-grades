import { useSyncExternalStore } from "react"
import { appVieja } from "@/lib/android"

const quieta = () => () => {} // no cambia mientras la página está abierta
export const useAppVieja = () => useSyncExternalStore(quieta, appVieja, () => false)
