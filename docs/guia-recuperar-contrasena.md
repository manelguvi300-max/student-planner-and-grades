# Guía: "¿Olvidaste tu contraseña?"

Hoy, quien olvida la contraseña no tiene cómo entrar (salvo que use Google). Para arreglarlo hace falta **un servicio que envíe correos**. Lo demás ya lo trae Better Auth (versión 1.7 en este proyecto).

Tiempo estimado: una tarde.

## 1. Elegir el servicio de correo

Recomendado: **Resend** (resend.com).
- Gratis hasta 3.000 correos al mes (100 al día).
- Se usa con un simple `fetch`: **no hace falta instalar ninguna librería**.
- Para enviar a cualquier persona hay que **verificar un dominio** (p. ej. `misemestre.com`): Resend te da 3 registros DNS para pegar en tu proveedor de dominio. Sin dominio solo puedes enviarte correos a ti mismo (sirve para probar).

Alternativa sin dominio: Gmail con contraseña de aplicación por SMTP. Funciona, pero necesita la librería `nodemailer` y Gmail limita a ~500 correos al día.

## 2. Guardar la clave

En Vercel → Settings → Environment Variables (y en `.env` para local):

```
RESEND_API_KEY=re_xxxxxxxx
CORREO_REMITENTE=Mi semestre <no-responder@tudominio.com>
```

## 3. Decirle a Better Auth cómo enviar el correo

En `lib/auth.ts`, dentro de `emailAndPassword`:

```ts
emailAndPassword: {
  enabled: true,
  minPasswordLength: 8,
  resetPasswordTokenExpiresIn: 60 * 60, // el enlace vale 1 hora
  sendResetPassword: async ({ user, url }) => {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.CORREO_REMITENTE,
        to: user.email,
        subject: "Cambia tu contraseña de Mi semestre",
        html: `<p>Hola ${user.name ?? ""}:</p>
               <p>Para elegir una contraseña nueva, toca este enlace (vale por 1 hora):</p>
               <p><a href="${url}">Cambiar mi contraseña</a></p>
               <p>Si no lo pediste, ignora este correo: tu contraseña sigue igual.</p>`,
      }),
    })
  },
},
```

> Ojo: la base de datos de usuarios es la misma de **Mi Espacio** y **Mis Finanzas**. La contraseña nueva sirve para las tres apps; dilo en el correo si quieres evitar sorpresas.

## 4. Las dos pantallas

**a) En el acceso** (`app/components/sign-in-card.tsx`), un enlace "¿Olvidaste tu contraseña?" bajo el campo de contraseña que pida el correo y llame a:

```ts
await authClient.requestPasswordReset({ email, redirectTo: "/restablecer" })
```

Muestra siempre el mismo mensaje, exista o no la cuenta (así nadie averigua qué correos están registrados):
"Si ese correo tiene cuenta, te llegó un enlace para cambiar la contraseña. Revisa también el correo no deseado."

**b) Página nueva `app/restablecer/page.tsx`.** El enlace del correo llega a `/restablecer?token=…` (o con `?error=INVALID_TOKEN` si venció). Pide la contraseña nueva dos veces y llama a:

```ts
const token = new URLSearchParams(location.search).get("token")
const { error } = await authClient.resetPassword({ newPassword, token })
```

Si sale bien: "Listo, ya puedes entrar con tu contraseña nueva" y un botón a `/sign-in`. Si el enlace venció: "Este enlace ya no sirve. Pide otro" con el botón para volver a pedirlo.

## 5. Probar

1. En local, con tu propio correo: pide el enlace, ábrelo, cambia la contraseña y entra.
2. Abre el mismo enlace otra vez: debe decir que ya no sirve.
3. Pide el enlace con un correo que no existe: el mensaje debe ser el mismo.

## Qué cambia en la base de datos

Nada que tengas que crear: Better Auth guarda el enlace temporal en la tabla `verification`, que ya existe.
