// La versión que anuncia la web es la del instalador. Correr: npx tsx lib/android.check.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const gradle = readFileSync("android/app/build.gradle", "utf8"), web = readFileSync("lib/android.ts", "utf8")
const [, codigo, nombre] = web.match(/VERSION = { codigo: (\d+), nombre: "([\d.]+)" }/)!
assert.equal(codigo, gradle.match(/versionCode (\d+)/)![1])
assert.equal(nombre, gradle.match(/versionName '([\d.]+)'/)![1])
assert.ok(gradle.includes(`app=${codigo}"`), "la dirección de inicio dice otra versión")
console.log("android: ok")
