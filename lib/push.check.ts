// Prueba del cifrado con el ejemplo oficial (RFC 8291, apéndice A): node --experimental-strip-types lib/push.check.ts
import assert from "node:assert/strict"
import { createPublicKey, sign, verify } from "node:crypto"
// @ts-expect-error -- Node ejecuta el .ts directamente (sin compilar)
import { encrypt, isPushEndpoint, pushKeys } from "./push.ts"

const raw = (s: string) => Buffer.from(s, "base64url")
assert.equal(
  encrypt("When I grow up, I want to be a watermelon",
    { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" },
    raw("DGv6ra1nlYgDCS1FRnbzlw"), raw("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw")).toString("base64url"),
  "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
)

// La llave sale siempre igual del mismo secreto, cambia con otro, y firma de verdad
const a = pushKeys("uno"), data = Buffer.from("hola")
assert.equal(a.public, pushKeys("uno").public)
assert.notEqual(a.public, pushKeys("dos").public)
assert.ok(verify("sha256", data, createPublicKey(a.key), sign("sha256", data, a.key)))

// El servidor solo llama a los servicios de los navegadores
for (const ok of ["https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x", "https://wns2-bn3p.notify.windows.com/w/?token=x"]) assert.ok(isPushEndpoint(ok), ok)
for (const no of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://169.254.169.254/x", "https://fcm.googleapis.com.malo.com/x", "https://fcm.googleapis.com:8080/x", "https://a@fcm.googleapis.com/x", "x", null]) assert.ok(!isPushEndpoint(no), String(no))
console.log("push: todo bien")
