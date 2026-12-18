# Auditoría UI/UX — Mi semestre (2027-1)

Alcance: web de escritorio, PWA/app de Android en el celular y widgets. Modo claro, oscuro y automático.
Método: lectura del código de cada vista y de sus cálculos, más pruebas automáticas (`npx tsx lib/*.check.ts`).
No se pudo entrar a la app con sesión iniciada, porque solo hay cuentas reales y no se crean cuentas en producción. Lo visual se verificó con páginas de prueba locales que montan los mismos componentes.

Estado: **E** = escritorio, **M** = móvil, **E+M** = ambos.

---

## A. Lógica, datos y sincronización

### A1. Promedio y riesgo se contradicen (E+M) — crítico

**Qué pasa.** Con *Arquitectura de Computadores y Sistemas Operativos* en 2,0 sobre el 30 % calificado:
- «Tu promedio» muestra 0,60. Es el acumulado: lo no calificado cuenta como 0.
- Debajo dice «Ninguna materia en riesgo».

**Por qué.**
- `notas-tab.tsx › verdictOf` solo marca riesgo si lo que falta exige **≥ 4,0**. Aquí exige 3,43, así que sale «Necesitas sacar 3,5» en tono normal.
- `hoy-tab.tsx` repite el mismo umbral (`plan.needed >= 4`) con su propio código.
- Hay dos copias de la regla, y en ninguna una materia bajo 3,0 cuenta como riesgo.
- La cifra grande es el acumulado (0,60), que casi todo el semestre queda bajo 3,0 aunque vayas bien. Leída sola, parece una nota.

**Reglas verificadas.** Nota mínima N = 3,0; `p` = puntos acumulados (Σ nota × peso); `c` = % calificado; `r` = 100 − c.
- Promedio de lo evaluado = p / (c/100). En el ejemplo, 0,60 / 0,30 = **2,00**.
- Aporte acumulado = p. En el ejemplo, **0,60** de 5.
- Lo que necesitas en lo que falta = (N − p) / (r/100). En el ejemplo, 2,4 / 0,7 = **3,43**.
- Máximo posible = p + 5·r/100. En el ejemplo, **4,10**.
- Equivalencia útil: necesitas más de N en lo que falta ⇔ el promedio de lo evaluado está bajo N.

**Corrección.**
- Una sola función, `gradeStatus(grades)` en `lib/horario-data.ts`, que usan Notas, Hoy y los widgets. Estados:
  - *perdida*: terminó bajo N, o ya no alcanza (necesita > 5).
  - *en riesgo*: necesita más de N en lo que falta, es decir, el promedio de lo evaluado está bajo N.
  - *bien*: necesita N o menos.
  - *asegurada*: ya no necesita nada.
  - *aprobada*: terminó en N o más.
  - *sin notas*.
- Encabezado de Notas:
  - Cifra principal: **promedio de lo evaluado**.
  - Debajo, «Acumulado 0,60 de 5 · 30 % calificado».
  - Luego el estado: «1 en riesgo», o «Todas al día», que solo aparece si de verdad no hay ninguna.
- Hoy usa la misma cifra y el mismo conteo.
- El widget de Android ya recibe las dos cifras (`promedio` y `calificado`). Mostrar la de lo calificado como principal requiere una versión nueva de la app, así que queda pendiente.
- Pruebas en `lib/promedio.check.ts`: promedio ponderado, nota necesaria, máximo posible, cada estado y el caso exacto 2,0 / 30 %.

### A2. La fecha no es la misma en todas las vistas (E) — alto

**Qué pasa.** Con la pestaña abierta desde el día anterior, la cabecera de Hoy dice «Jueves, 17 de diciembre», mientras Horario y *Nuevo evento* dicen viernes 18.

**Por qué.**
- `planner-view.tsx` calcula `today` **una sola vez** al montar (`useEffect(..., [])`) y no lo vuelve a leer.
- Cada vista tiene además su propio reloj:
  - `useNow` en Hoy.
  - `useNow` en Amigos.
  - `useNowMinutes` en Horario.
  - `new Date()` suelto en Agenda.
- Ninguno se actualiza al volver a la pestaña. El navegador frena los temporizadores de las pestañas en segundo plano.

**Corrección.**
- Un solo reloj, `lib/use-clock.ts`, que avanza cada 30 s y **se pone al día al volver a la pestaña** (`visibilitychange` y `focus`).
- Lo usan la cabecera, Hoy, Horario y Amigos.
- Prueba: `lib/use-clock.check.ts` verifica que la fecha y el día de la semana se derivan igual en todas partes, incluido el cambio de medianoche.

### A3. Estados que divergen sin avisar entre computador y celular (E+M) — alto

**Qué pasa.** Al volver a la app, `use-planner.ts` trae lo último de la cuenta solo dentro de la app de Android (`if (!enAndroid()) return`). Ejemplo:
1. En el computador la pestaña queda abierta.
2. Desde el celular agregas una nota.
3. Al volver al computador sigue la versión vieja.
4. El siguiente guardado, que envía todo, **borra la nota del celular**. Mientras tanto «Todo guardado» sigue en verde.

**Corrección.**
- Traer lo último al volver a la pestaña en **todas** las plataformas, con las mismas protecciones que ya tiene: si hay algo sin enviar o enviándose, no se pisa.
- Los ajustes ya viajan en la cuenta (`__settings`) y se aplican al llegar, así que quedan cubiertos por lo mismo.
- Los avisos son por dispositivo a propósito: el permiso del navegador es de cada equipo. Se deja así, y el texto de Ajustes ya dice «a este dispositivo».

### A4. Modal «Nuevo evento» (E+M) — medio

**Hora vacía.**
- En escritorio se ve «Sin hora» y, al lado, el campo del navegador vacío («--:-- -----»). Dice lo mismo dos veces y parece un error.
- Corrección en `ui/clock-field.tsx`: sin hora se ve solo «Sin hora». Al enfocarlo aparece el campo para escribir, y la × lo quita.

**Campos escondidos.**
- Cuánto vale, solo o en grupo y las notas estaban plegados tras «+ Solo o en grupo, cuánto vale y notas».
- Corrección en `examenes-tab.tsx`: se muestran siempre, en un segundo grupo. En reuniones no se muestra «Vale».

### A5. Profesores con materias ya creadas (E+M) — medio

**Qué pasa.** Con materias en 2027-1 y sin profesores, solo se ofrece «Agregar primer profesor» y «Traer de otros semestres». No hay forma de empezar desde cada materia.

**Decisión.** Se probó una lista «Materias sin profesor» y se quitó: no gustó. Profesores queda como estaba.

---

## B. Móvil

### B1. Entrada a Amigos y Ajustes (M)

- **Posición.** Se quedan donde están: arriba a la derecha.
- **Problema.** El ícono de Amigos es gris claro y no parece botón. Ajustes es solo tu inicial o tu foto.
- **Corrección.**
  - Los dos botones tienen fondo, borde y contraste de texto normal.
  - El avatar lleva un pequeño engranaje en la esquina, así se entiende que abre Ajustes.
  - El área táctil sigue en 44 px.

### B2. El botón «+» tapa contenido (M)

- **Qué pasa.** El botón flotante mide 56 px y queda 16 px sobre la barra inferior. El relleno inferior de la página es de 96 px, así que al final de la página tapa unos 40 px de contenido. Pasa en:
  - las últimas filas de Semana y Día;
  - el control «Ocultar» de Materias y Faltas;
  - el encabezado de fecha de Agenda;
  - la columna derecha de Amigos.
- **Corrección.** En `globals.css`, cuando hay botón flotante (`body:has(.fab)`), el relleno inferior crece lo que mide el botón. Sigue apartándose al bajar, como ya hacía.

### B3. Semana estrecha (M)

**Horario → Semana.**
- En columnas de unos 45 px los nombres se parten por sílabas («For-mula-ción», «Arqui-tec-tura»).
- Corrección: `shortName()` en `lib/horario-data.ts` abrevia cada palabra larga hasta la primera sílaba cerrada, sin cortar dentro de la palabra:
  - Arquitectura → «Arq.»
  - Computadores → «Comp.»
  - Formulación → «Form.»
  - Desarrollo → «Des.»
- Quita «de», «la», «y» y similares. Tocar la clase sigue abriendo su ficha con el nombre completo. **Día** sigue siendo la vista por defecto.

**Amigos.**
- En la semana compacta, la etiqueta de horas libres va arriba de su espacio, más pequeña, y con margen respecto a las clases.
- Las clases usan el mismo `shortName()`.
- Las franjas de menos de 1 h no llevan etiqueta.

### B4. Pulido móvil (M)

- **Enfoque.** En el código no aparece un solapamiento: el título de la vista va oculto en el celular, porque la cabecera fija ya dice «Enfoque» y el semestre. **Pendiente de ver con sesión iniciada** antes de cambiar nada.
- **Nombres largos.** Las filas que cortaban el nombre a una línea («Genocidio y la Aniquilación de la…») usan hasta 2 líneas:
  - Día (clases terminadas).
  - Faltas (resumen).
  - Selector de materia.

---

## C. Escritorio

### C1. Sidebar y densidad (E)

**Hallazgo.**
- Mis materias, Notas, Faltas y Profesores son cuatro entradas que muestran las mismas tarjetas de materia, y a 1440 px queda mucho espacio vacío.
- Los atajos de teclado (1-9) dependen del orden del menú.

**Decisión.**
- No se quitan entradas, para no romper los atajos ni la memoria muscular.
- Se usa el ancho:
  - Notas y Faltas pasan a 3 columnas desde 1280 px. Antes eran 2.
  - Los nombres de materia usan hasta 2 líneas en lugar de cortarse a una.
- Una vista maestro-detalle por materia queda como siguiente paso. Cambia la navegación, así que se propone por separado.

### C2. Ajustes (E)

**Problemas.**
- El correo y las descripciones se cortaban: «Descargar, restablecer o elimi…».
- «App para Android» estaba en «Más», junto a «Invítame un café».
- El estado de widgets solo existía dentro de la app.

**Correcciones.**
- **Jerarquía.** Los grupos quedan así:
  - Cuenta: nombre y correo completos, con salto de línea.
  - Personalizar: Apariencia y Horario.
  - Reglas académicas: Semestre, notas y agenda.
  - Avisos y privacidad.
  - Apps y widgets: la nueva sección.
  - Más: café y otras apps.
- **Apps y widgets.**
  - Fuera de la app: «App para Android (sincronizada)», con el subtítulo «Tu misma cuenta con widgets en pantalla de inicio · 1 MB».
  - Dentro de la app: «Widgets y calendario», con su estado, igual que antes.
- **Tu promedio.** La regla activa se dice en el título de la fila: «Tu promedio: por créditos» o «… todas pesan igual».
- **Marcar eventos como hechos.** Pasa a «¿Qué se marca como hecho al pasar su hora?», con las opciones «Todo», «Solo exámenes» y «Nada».
- **Formato de hora.** La vista previa usa tres horas reales (7:00, 14:30, 21:00) y cambia al tocar.
- **Altura de las filas.** La nota dice cuántas horas caben en pantalla con cada opción.
- **Contraste de «Color de la app» en oscuro.** Revisado: el anillo de selección usa `ring-foreground`, que contrasta con todos los colores. No requiere cambio.

---

## D. Verificación

Pruebas automáticas (sin frameworks, `npx tsx`):

| Prueba | Qué cubre |
|---|---|
| `lib/promedio.check.ts` | promedio ponderado (créditos/igual), evaluado vs acumulado, nota necesaria, máximo posible, estados de riesgo, caso 2,0/30 % |
| `lib/use-clock.check.ts` | fecha y día de la semana derivados de un mismo instante, cambio de medianoche |
| `lib/horario-data` vía `promedio.check.ts` | `shortName()` sin cortes dentro de palabra |
| Las existentes (`social`, `schedule-planner`, `photo-table`, `widget-datos`, …) | sin regresiones en Amigos, horario y widgets |

Además:
- `tsc --noEmit`.
- `eslint` sobre los archivos tocados.
- Revisión visual de la semana estrecha en 375 px con una página de prueba local, borrada después.
- «Todo guardado» no cambia de lógica. Solo se agrega traer lo último al volver, que no corre si hay cambios pendientes.

## Fuera de alcance / siguientes pasos

- **Maestro-detalle de materias en escritorio.** Cambia la navegación; conviene verlo con capturas antes de hacerlo.
- **Código de materia como abreviatura.** Hoy no se guarda. Si se agrega el campo, `shortName()` lo usaría primero.
