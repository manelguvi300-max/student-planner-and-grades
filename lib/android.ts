import { conectarWidgets, desconectarWidgets } from "@/app/actions/widgets"

/* La app de Android (carpeta android/) abre esta misma web a pantalla completa y le suma widgets. Aquí, lo que la web le dice. */
export const ANDROID_ID = "app.vercel.misemestre"
/** El instalador que se descarga de la web: copia de android/app/build/outputs/apk/release/app-release.apk */
export const APK = "/mi-semestre.apk"
/** Clase que esconde la descarga dentro de la app y en iPhone; la marca la pone app/layout.tsx antes de pintar */
export const SIN_APK = "[[data-sin-apk]_&]:hidden"
const KEY = "ms.widgets" // id de la clave de este celular, para quitarla al cerrar sesión

/** ¿Está abierta dentro de la app de Android? Lo anota el script de app/layout.tsx al entrar (la dirección cambia al iniciar sesión). */
export const enAndroid = () => { try { return sessionStorage.getItem("ms.android") === "1" } catch { return false } }
export const widgetsConectados = () => { try { return !!localStorage.getItem(KEY) } catch { return false } }

// con `package` el mensaje solo lo puede recibir nuestra app, aunque otra declare el mismo esquema
const abrir = (path: string, extras: Record<string, string> = {}) => {
  window.location.href = `intent://${path}#Intent;scheme=misemestre;package=${ANDROID_ID};${Object.entries(extras).map(([k, v]) => `S.${k}=${encodeURIComponent(v)};`).join("")}end`
}

/** Le entrega a la app una clave nueva; ella descarga los datos y muestra los widgets para agregarlos. */
export async function conectar() {
  const { id, clave } = await conectarWidgets()
  localStorage.setItem(KEY, id)
  abrir("conectar", { clave })
}
export const verWidgets = () => abrir("widgets")

/** Al cerrar sesión o desde Ajustes: los widgets de este celular dejan de recibir datos. */
export async function desconectar() {
  const id = localStorage.getItem(KEY)
  if (!id) return
  await desconectarWidgets(id)
  localStorage.removeItem(KEY)
}
