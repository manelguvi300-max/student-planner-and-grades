import { conectarWidgets, desconectarWidgets } from "@/app/actions/widgets"

/* La app de Android (carpeta android/) abre esta misma web a pantalla completa y le suma widgets. Aquí, lo que la web le dice. */
export const ANDROID_ID = "app.vercel.misemestre"
/** El instalador que se descarga de la web: copia de android/app/build/outputs/apk/release/app-release.apk */
export const APK = "/mi-semestre.apk"
/** La versión de ese instalador: la misma de android/app/build.gradle (lo comprueba lib/android.check.ts) */
export const VERSION = { codigo: 9, nombre: "1.8" }
/** Con la versión en el nombre, el celular no lo confunde con uno que ya había bajado */
export const ARCHIVO = `mi-semestre-${VERSION.nombre}.apk`
/** Clase que esconde la descarga dentro de la app y en iPhone; la marca la pone app/layout.tsx antes de pintar */
export const SIN_APK = "[[data-sin-apk]_&]:hidden"
const KEY = "ms.widgets" // id de la clave de este celular, para quitarla al cerrar sesión

/** ¿Está abierta dentro de la app de Android? Lo anota el script de app/layout.tsx al entrar (la dirección cambia al iniciar sesión). */
export const enAndroid = () => { try { return sessionStorage.getItem("ms.android") === "1" } catch { return false } }
/** ¿Hay una versión más nueva que la de este celular? La app dice la suya al abrir (?app=5); hasta la 1.3 decían 1 o nada. */
export const appVieja = () => { try { return enAndroid() && Number(localStorage.getItem("ms.app") || 1) < VERSION.codigo } catch { return false } }
export const widgetsConectados = () => { try { return !!localStorage.getItem(KEY) } catch { return false } }

// con `package` el mensaje solo lo puede recibir nuestra app, aunque otra declare el mismo esquema
const abrir = (path: string, extras: Record<string, string> = {}, scheme = "misemestre") => {
  window.location.href = `intent://${path}#Intent;scheme=${scheme};package=${ANDROID_ID};${Object.entries(extras).map(([k, v]) => `S.${k}=${encodeURIComponent(v)};`).join("")}end`
}

/** Le entrega a la app una clave nueva; ella descarga los datos y muestra los widgets para agregarlos. */
export async function conectar() {
  const { id, clave } = await conectarWidgets()
  localStorage.setItem(KEY, id)
  abrir("conectar", { clave })
}
/** La app pide el permiso de avisos y vuelve a /?avisos=1. La 1.0 no sabe hacerlo: Chrome vuelve a /?avisos=actualizar. */
export const pedirPermisoAvisos = () => abrir("avisos", { browser_fallback_url: `${window.location.origin}/?tab=amigos&avisos=actualizar` }, "misemestreavisos")
/** El calendario propio dentro del calendario del celular existe desde la 1.6. */
export const calendarioNativo = () => { try { return enAndroid() && Number(localStorage.getItem("ms.app")) >= 7 } catch { return false } }
/** La app lo pone (o lo actualiza) con las clases entre esas fechas, y ahí mismo deja verlo o quitarlo. Usa la misma clave de los widgets; si este celular no tiene, se crea. */
export async function abrirCalendario(rango: { desde: string; hasta: string }) {
  if (widgetsConectados()) return abrir("calendario", rango, "misemestrecalendario")
  const { id, clave } = await conectarWidgets()
  localStorage.setItem(KEY, id)
  abrir("calendario", { clave, ...rango }, "misemestrecalendario")
}
export const verWidgets = () => abrir("widgets")
/** No molestar durante Enfoque existe desde la 1.8 (android/…/NoMolestar.java). */
export const noMolestarNativo = () => { try { return enAndroid() && Number(localStorage.getItem("ms.app")) >= 9 } catch { return false } }
/** Con la hora de terminar lo pone (la primera vez pide el permiso); sin ella lo quita. Solo al tocar algo: sin un toque, Chrome no abre la app. */
export const noMolestar = (hasta: number | null) => abrir(hasta ? "poner" : "quitar", hasta ? { hasta: String(hasta) } : {}, "misemestresilencio")

/** Al cerrar sesión o desde Ajustes: los widgets y el calendario de este celular dejan de recibir datos. */
export async function desconectar() {
  const id = localStorage.getItem(KEY)
  if (!id) return
  await desconectarWidgets(id)
  localStorage.removeItem(KEY)
}
