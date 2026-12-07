# Guía: opciones de cuenta en Ajustes

Hoy Ajustes solo permite **cerrar sesión** (por eso el subtítulo ahora dice "Preferencias de la app y tu sesión"). Estas son las cuatro opciones que una app de este tipo suele tener, de la más fácil a la más delicada. Todas usan lo que Better Auth ya trae (versión 1.7); ninguna necesita librerías nuevas.

> **Antes de empezar:** la tabla de usuarios es la misma de **Mi Espacio** y **Mis Finanzas**. Cambiar el nombre o la contraseña cambia las tres apps, y **borrar la cuenta la borra de las tres**. Por eso la opción 4 propone borrar solo los datos de Mi semestre.

## 1. Cambiar el nombre (fácil)

En la tarjeta de cuenta de Ajustes, un botón "Cambiar nombre" que abra un campo y llame a:

```ts
await authClient.updateUser({ name: nuevoNombre.trim() })
```

Luego `router.refresh()` para que el saludo de Hoy use el nombre nuevo.

## 2. Descargar mis datos (fácil, sin servidor)

Todo el semestre ya está en el navegador. Un botón "Descargar mis datos" que guarde un archivo:

```ts
const blob = new Blob([JSON.stringify({ materias: subjects, clases: classes, notas: grades, agenda: exams, faltas: absences }, null, 2)], { type: "application/json" })
const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "mi-semestre.json" })
a.click()
```

Opcional y más útil para la gente: la agenda ya se puede exportar al calendario (`lib/ics.ts`).

## 3. Cambiar la contraseña (media)

Un formulario con "Contraseña actual", "Contraseña nueva" y la casilla "Cerrar sesión en los demás dispositivos":

```ts
const { error } = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true })
```

- Error `INVALID_PASSWORD` → "La contraseña actual no es correcta."
- **Quien entró con Google no tiene contraseña.** Para esa persona muestra "Entraste con Google: tu contraseña la maneja Google" en vez del formulario. (Si algún día quieres que también tenga contraseña, Better Auth tiene `auth.api.setPassword`, que se llama desde el servidor.)

## 4. Borrar mis datos o la cuenta (delicada)

**Recomendado: "Borrar mis datos de Mi semestre".** Una server action que borre solo la fila del usuario en `planner_data`:

```ts
await db.delete(plannerData).where(eq(plannerData.userId, userId))
```

La cuenta sigue viva para Mi Espacio y Mis Finanzas, y la persona empieza de cero en Mi semestre.

**Borrar la cuenta entera** (solo si de verdad lo quieres, porque afecta a las tres apps). En `lib/auth.ts`:

```ts
user: {
  deleteUser: {
    enabled: true,
    // planner_data no está atada al usuario en la base de datos: hay que borrarla a mano
    beforeDelete: async (user) => { await db.delete(plannerData).where(eq(plannerData.userId, user.id)) },
  },
},
```

Y en el cliente: `await authClient.deleteUser({ password })` (pide la contraseña para confirmar; para quien entró con Google, Better Auth exige una sesión reciente, de menos de un día).

**En la pantalla, para las dos variantes:**
- Botón rojo al final de Ajustes, nunca arriba.
- Confirmación que diga exactamente qué se pierde: "Se borrarán tus 9 materias, 42 notas y 24 eventos. No se puede deshacer."
- Pedir escribir la palabra **BORRAR** para activar el botón.
- Sugerir antes "Descargar mis datos" (opción 2).

## Orden sugerido

1 y 2 juntas (una hora). Después 3. La 4 al final, y empezando por "Borrar mis datos de Mi semestre".
