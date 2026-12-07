# Revisión de UI/UX — Mi semestre

Rama `mejora-ui-ux` · 7 de diciembre de 2026 · **Fase 1: diagnóstico (sin cambios de código)**

Gravedad: **Bloquea** (P0, impide terminar la tarea) · **Confunde** (P1, lleva a error o a no entender; incluye fallos de WCAG AA) · **Se ve mal** (P2, molesta o se ve descuidado, hay salida) · **Detalle** (P3).

---

## 1. Resumen

La app **funciona y su lógica es muy propia** (qué nota necesitas, límites de faltas por horas, armar el horario desde el PDF, la clase "Ahora" con su avance). El problema está en tres capas encima:

1. **Las dos respuestas clave se leen mal.** "Tu promedio 1,58" es en realidad el acumulado y hace creer que vas perdiendo todo. Faltas abre con "Asistencia al día" en verde aunque una materia ya pasó el límite. Las clases que se cruzan se tapan en la grilla y nadie avisa.
2. **No cumple la accesibilidad mínima que exige el producto.** Cerca de la mitad del texto mide 10–12 px y el cuerpo, 14 px. El foco de teclado tiene 2:1 de contraste y los bordes de los campos, 1,3:1. Casi todos los botones miden 32–36 px en táctil. Los avisos en ámbar y verde no llegan a 4,5:1 en tema claro.
3. **La piel es genérica.** Es shadcn gris con degradado lavanda→violeta, manchas de color en el fondo, rebotes, tarjetas idénticas en todas las vistas, mosaicos de métricas, letra monoespaciada en frases enteras, Sparkles y un emoji 🔥. Lo propio (grilla semanal, colores pastel por materia, cifras en mono, línea roja de "ahora") queda diluido.

| Medida | Resultado |
|---|---|
| Heurísticas de Nielsen por zona (0–40) | Navegación, acceso, Hoy y Ajustes: **21** · Horario y Armar horario: **24** · Agenda, Notas y Faltas: **21** · Enfoque, Materias y sistema: **25** → **Aceptable**: hace falta trabajo antes de que la gente esté a gusto |
| Auditoría técnica (0–20) | Accesibilidad 2 · Rendimiento 3 · Temas 2 · Adaptación 2 · Coherencia de implementación 2 = **11/20, Aceptable** |
| Detector automático (`impeccable detect`, 38 archivos) | 6 señales: 3 curvas con rebote, texto con degradado (`.grad-text`), franja lateral (`sign-in-card.tsx:128`). No juzga composición. |
| Entradas tras unir repetidos | **Bloquea 2 · Confunde 27 · Se ve mal 64 · Detalle 56**. Vienen de ≈230 hallazgos brutos de 4 revisores más los míos; los problemas transversales S1–S15 agrupan decenas de casos cada uno. |
| Desbordes horizontales | 1: Enfoque a 375 px con la cuenta llena (438 px de ancho) |
| Errores de consola | 0 en las 96 capturas |

**Los 10 que más importan**

1. H02 · Lo editado sin conexión se puede perder, y el aviso promete lo contrario.
2. H01 · No se puede recuperar la contraseña.
3. H03 · "Promedio 1,58" es el acumulado (Hoy y Notas).
4. H06 · "Asistencia al día" en verde con una materia pasada del límite.
5. H11 · Las clases que se cruzan se tapan en la grilla, la lista y el PDF impreso.
6. S1–S3 · Texto pequeño, contraste y áreas táctiles por debajo de WCAG AA en toda la app.
7. H18 · Cambiar de pestaña no deja historial: en Android, Atrás cierra la app.
8. H12 · "Usar este horario" reemplaza clases sin confirmar ni deshacer.
9. S4 · Crear, editar y borrar funcionan de cuatro maneras distintas; no hay "Deshacer" en ningún lado.
10. H20 · Enfoque se sale de la pantalla en el celular con nombres largos.

---

## 2. Cómo se revisó

- **Cuentas de prueba** en localhost contra la base Neon del `.env`. Credenciales en `.env.test.local`, ignorado por git.
  - `vacia.ui@example.test`: usuario nuevo, sin datos.
  - `llena.ui@example.test`: 9 materias con nombres largos, 17 clases con 2 cruces (lunes 15–16 y martes 10:30–12), 24 eventos (con atrasados y sin materia), notas parciales con 3 materias en riesgo, faltas al límite (5 de 6), pasada (4 de 3), contada en horas y "solo conteo", 6 profesores con asesorías, plan de Armar horario guardado y un semestre anterior archivado. Lo creó un script de una sola vez; no quedó en el repositorio.
- **96 capturas** (2 cuentas × 7 pestañas × 375/768/1280 px × claro/oscuro) más el acceso, el error de acceso, el aviso sin conexión y el foco por teclado. Una selección está en `docs/capturas/antes/`.
- **Crítica `impeccable` en dos partes independientes.**
  - Cuatro revisores en paralelo, solo lectura, cada uno con la rúbrica, las capturas y Playwright para abrir diálogos, hojas y menús sin guardar nada.
  - El detector automático y el cálculo de contraste de los tokens, por separado.
  - Se unieron los resultados y se verificaron los hallazgos graves en el código: H02 en `lib/use-planner.ts:91-117`, H01 y H20 midiendo en el navegador.
- **Límites.**
  - No hubo lector de pantalla real (NVDA o VoiceOver): se revisaron roles y nombres en el DOM.
  - No se probó zoom al 200 %, gestos en un teléfono real ni iOS.
  - No había un PDF real de la universidad.
  - No se probó el flujo de Google.
  - Todo se capturó un lunes entre las 14:00 y las 15:30.

---

## 3. Diagnóstico general

### 3.1 ¿Se siente hecho para esta app?

**El fondo sí, la forma no.** Si se quita el texto, la mitad de las pantallas podría ser cualquier panel SaaS:

- tokens grises sin matiz;
- tarjetas `rounded-xl`/`2xl` con borde y sombra en cada contenedor (tres recetas distintas de tarjeta; el primitivo `<Card>` casi no se usa);
- tres mosaicos de métricas iguales en Hoy (PC) y en Agenda;
- etiquetas en mayúsculas con espaciado (24 usos);
- el degradado lavanda→violeta como "marca" (logo, avatar, botón central de Enfoque, baldosa de Armar horario).

Lo que sí es de Mi semestre:

- la grilla semanal con pasteles por materia;
- la línea roja de la hora actual;
- "Libre · 4 h" entre clases;
- las miniaturas de semana en las propuestas de Armar horario;
- las cifras en JetBrains Mono.

La fase 2 tiene que partir de ahí.

### 3.2 Lo que funciona (se conserva)

- **Hoy responde "¿qué tengo ahora?" sin tocar nada.** Muestra la clase actual con barra de avance y "Termina en 1 h 8 min", el resto del día con los huecos y avisos con cálculos reales ("Necesitas 4,3 de promedio en el 40 % que falta").
- **Hojas inferiores bien hechas en móvil.** Tienen asa, se cierran arrastrando, con Esc o con Atrás. Las acciones quedan fijas abajo, al alcance del pulgar, y los campos miden 44 px en táctil.
- **Diálogo de clase.** Vista previa en vivo, aviso de cruce con nombre y horas, y crear la misma clase en varios días a la vez.
- **Armar horario.** Contadores en los pasos, botón principal fijo, "el PDF no sale de tu dispositivo", "tus notas, faltas y agenda no se tocan", y "Encaja sin mover nada" / "Mueve X".
- **Panel de meta en Notas.** "Necesitas 2,91 de promedio en el 65 % que falta", con una barra que se maneja con teclado.
- **Agenda.** Agrupada por día con "Hoy", "Mañana", "en 9 días", una sección "Atrasados" con texto (no solo color) y filtros que dicen "Ver 24 eventos".
- **Pantalla completa de Enfoque.** Una sola acción grande abajo. Atrás la minimiza y la sesión sobrevive aunque se cierre la app.
- **Borrar una materia o un semestre** confirma diciendo exactamente qué se pierde.
- **Rendimiento base.** Las pestañas se cargan por separado y se precargan cuando el navegador está libre; los datos llegan ya en el HTML.

### 3.3 Revisión explícita

**Sobrecarga (qué va primero, qué después, qué se esconde)**

| Pantalla | Principal | Segundo plano | Detrás de "Ver más", un paso o una pestaña |
|---|---|---|---|
| Hoy (móvil) | Ahora / Sigue, y el resto del día (hoy cae cuarto, fuera de la primera pantalla) | "Para atender" (máx. 3, con "Ver N más") y la próxima entrega | Promedio, total de faltas y estudio: una línea compacta o fuera de Hoy |
| Hoy (PC) | Dos columnas: "Tu día" y "Para atender / Agenda" | — | Quitar los 3 mosaicos de métricas |
| Horario (móvil) | La lista del día (hoy empieza a 318 px, tras 5 filas de controles) | Días de la semana con conteo y marca de cruce | Materias, Profesores, Exportar y Armar horario en un menú "Más" con texto |
| Agenda (móvil) | "Esta semana" | "Próximas 2 semanas" | "Más adelante (n)" cerrado; resumen de 3 tarjetas fuera |
| Formulario de evento | Título, Fecha/Hora, Materia | Categoría como fila de chips (hoy ocupa un tercio de la hoja) | Modalidad, Vale %, Notas en "Más detalles" |
| Notas | Veredicto por materia ("Necesitas 2,9", "En riesgo", "Ya no alcanza") con las en riesgo arriba | Promedio de lo calificado | Acumulado, simulador |
| Faltas (tarjeta) | Estado + "Registrar falta" | Lista de faltas ("Ver faltas (5)") | HD, horas por clase y regla en "Ajustar límite" (hoy hay 6 bloques al mismo nivel) |
| Enfoque | Empezar | Meta de hoy | Gráfica de 7 días; una sola forma de fijar la duración (hoy hay tres: ±5, escribir y 5 botones) |
| Ajustes | Tema, formato de hora, eventos vencidos, cerrar sesión | — | Altura de filas, inicio de semana, pantalla de inicio, materias ocultas y restablecer en "Más opciones"; "Del mismo autor" al pie |

**Usuario nuevo (cuenta vacía)**

- **Hoy** sí explica y ofrece dos caminos. Pero "A mano →" no dice qué hace y lleva a Horario, que vuelve a ofrecer el PDF primero. "la U" es coloquial.
- **"Armar horario" tiene seis nombres:**
  - "Armar desde el PDF"
  - "Ármalo desde el PDF de la U"
  - "Subir PDF de horarios"
  - "Cambiar grupos" (solo un icono Sparkles en móvil)
  - "Armar horario"
  - "Continuar"

  Además, nada dice dónde se consigue ese PDF. Si agregas una clase a mano, la opción desaparece de toda la app.
- **El camino a mano da un rodeo.** "Crear primera materia" lleva a Materias; luego hay que volver a Semana y buscar "Agregar clase", aunque el diálogo de clase ya sabe crear la materia. En PC, "+ Clase" aparece deshabilitado sin explicar por qué.
- **Faltas vacía** dice "Sin materias", sin explicación ni botón. **Notas vacía** muestra dos cajas seguidas y ningún botón. El selector de materia vacío dice "Créalas en Horario → Materias", sin botón.
- **Nada explica "Enfoque"** (aunque ocupa el centro de la barra), ni "HD", "regla global", "acumulado" o "Ponderado". "Progreso" (móvil) es "Notas" en PC.
- **Agenda vacía está bien:** explica y trae botón.

**Consistencia (crear, editar, borrar, confirmar, deshacer)**

| Dónde | Crear | Editar | Borrar | Deshacer |
|---|---|---|---|---|
| Agenda | Botón flotante → hoja · "Agregar" | Hoja · "Guardar cambios" + Cancelar | Confirma: "No / Eliminar" | No |
| Notas | Botón en la tarjeta → hoja | Hoja · "Guardar", sin Cancelar | Confirma: "¿Eliminar esta nota?" | No |
| Faltas | Un toque, inmediato | No se puede editar una falta | **Un toque, sin confirmar** | No |
| Clase | Botón flotante/"+ Clase"/hueco → hoja | Hoja | Confirma: "¿Eliminar?" a 12 px con "Sí" rojo a la izquierda | No |
| Materia / Profesor | Botón → hoja | Ficha con edición **inmediata** (MultiPicker) y formulario con "Guardar cambios" | Enlace de 12 px o botón fantasma o icono | No |
| Quitar profesor de materia | — | — | **Un toque en la X pegada al chevrón** | No |
| Armar horario | — | — | "Usar este horario" reemplaza clases **sin confirmar** | No |
| Cualquier hoja | — | Esc, tocar fuera, arrastrar o Atrás **descartan los cambios sin avisar** | — | — |

Propuesta: un solo patrón. Hoja con **[Cancelar] [Guardar X]**. Borrar con confirmación que diga qué se pierde, o un aviso **"Borrado · Deshacer"** de 5 s para lo que es rápido (faltas, quitar profesor, aplicar plan). Preguntar "¿Descartar cambios?" al cerrar una hoja con cambios. Y el mismo verbo en toda la app: "Eliminar".

**Señales de "hecho por IA" encontradas**

| Señal | Dónde |
|---|---|
| Degradado lavanda→violeta | `.grad` (9 usos): logo, avatar, botón central de Enfoque, riel de tablet, baldosa de Armar horario |
| Manchas decorativas | Orbes radiales fijos en el `body` (`globals.css:95-96,132-133,166-170`); dos orbes de 120vmax animados sin fin en Enfoque |
| Vidrio | `backdrop-blur-xl` en la barra de tablet; `.glass` sin uso |
| Texto con degradado | `.grad-text` (sin uso) |
| Emoji o icono "mágico" | 🔥 para la racha; Sparkles para Armar horario y "Cambiar grupos" (no es IA) |
| Rejillas de tarjetas iguales | Mosaicos de métricas en Hoy (PC) y Agenda; listas de tarjetas idénticas en Notas, Faltas, Materias y Profesores |
| Sombra + radio grande en todo | Tres recetas de tarjeta; `shadow-lg` de color en las baldosas |
| Rebotes sin motivo | `pop` (0.3,1.6,…) en 15 sitios, `scale-in` (…1.2), resorte (.34,1.4,…) en la navegación y el selector de Horario, `active:scale` 62 veces, entradas escalonadas en cada visita |
| Franja lateral como adorno | Tarjeta "Ahora", "Asistencia al día", vitrina de acceso (la franja por materia en listas sí comunica) |
| Disfraz técnico | Monoespaciada en frases enteras ("Termina en 1 h 8 min", "Toca una clase para editarla", "Queda 65 % por asignar") |
| Rótulos sobre títulos | Mayúsculas con espaciado a 10–11 px encima de los títulos |
| Anglicismos | "Planner universitario", "tu planner" |

---

## 4. Problemas transversales (sistema)

Aparecen en casi todas las secciones. Se arreglan una vez, en `app/globals.css` y `components/ui/*`, y luego en cada sección.

| ID | Gravedad | Qué pasa | Dónde | Solución |
|---|---|---|---|---|
| S1 | Confunde | **Texto pequeño.** De 545 usos de tamaño, ~272 están por debajo de 13 px: 28 × `text-[10px]`, 50 × `text-[11px]`, 193 × `text-xs`. El cuerpo mide 14 px (solo 19 usos de 16 px). La barra inferior y el riel van a 11 px; las horas de la grilla y los días del selector, a 10 px; la nota de cada materia (1.4), a 11 px; la insignia de faltas, a 11 px. Hay 18 tamaños distintos. | `planner-view.tsx:402,416,370,384`; `horario-tab.tsx:249,259-260,524,574,605`; `notas-tab.tsx:80,274,569`; `faltas-tab.tsx:73,279,288,336`; `armar-horario.tsx:710`; `asesorias-view.tsx:58-96`; `focus.tsx:278,311` | Escala de 5 pasos: 13 / 16 / 20 / 24 / 32 (+ una cifra protagonista de 48). Cuerpo de 16 px. Nada informativo por debajo de 13 px. Eliminar `[10px]` y `[11px]`. |
| S2 | Confunde | **Contraste por debajo de AA.** | **Tema claro:** foco `ring/50` 2,05:1; bordes de campo 1,26–1,37:1; marca como texto 4,46:1 (botón Empezar, "Hoy"); `destructive` 4,18:1 y su botón 3,83:1; ámbar 600 ("2 en riesgo", "En 2 días", "¡Cuidado!…") 2,8–3,1:1; esmeralda 600 ("En curso", "¡meta cumplida!") 3,5:1; texto de categorías sobre su tinte (ámbar 3,2, esmeralda 3,6, celeste 3,8, naranja 3,9); "ATRASADOS" 4,18:1; "3 en riesgo" 3,49:1; error de acceso 3,52:1; placeholders 3,2:1; preset activo 4,01:1; "Sin profesor" al 60 % 2,63:1; clases terminadas atenuadas 1,9–3,1:1; círculo de "hecho" 1,8:1; barras de la semana 1,77:1; atajos `kbd` 1,98:1. **Tema oscuro:** "Cancelada" blanco sobre rojo 2,89:1; chips de materias ocultas 2,3–3:1; blanco sobre la píldora de marca 2,35:1; bordes 1,2:1. **Ambos:** "5/6" blanco sobre ámbar 2,15:1. | Elevar los tokens: marca clara L≈0,50; `--input` más oscuro solo para campos; una familia de colores de estado (riesgo, perdido, en curso) con tinta oscura en claro y clara en oscuro; nunca atenuar el texto con opacidad. |
| S3 | Confunde | **Áreas táctiles por debajo de 44 px.** | Botones por defecto 36/32 px y `sm` 32/28 px (`ui/button.tsx:24-32`); X de cerrar de los diálogos 32×32 (`ui/dialog.tsx:145-155`); segmentados de Ajustes 32; Lista/Horas 28; Lista/Calendario 34×26; presets y meta de Enfoque 32; chips 30–36; ‹ › del calendario 28; "Ocultar de esta vista", "Editar" y "Usar la global" de 16 px de alto; colores de materia 28; bloques de asesorías ≈22 px | En puntero grueso: botones `h-11`, iconos `size-11`, chips `h-10`; aplicar `.tap` (ya existe) a todo lo solo-icono; separación ≥8 px entre acciones vecinas. |
| S4 | Confunde | **Crear, editar, borrar y deshacer inconsistentes**, sin ningún "Deshacer" (ver tabla en 3.3). | `faltas-tab.tsx:136,409-415`; `multi-picker.tsx:89-91`; `clase-dialog.tsx:313-322`; `materias-tab.tsx:375`; `profesores-tab.tsx:191`; `horario-tab.tsx:291-311`; `settings-tab.tsx:172-189` | Un componente de confirmación y un aviso "Deshacer" únicos (sin dependencias nuevas); "¿Descartar cambios?" al cerrar con cambios. |
| S5 | Confunde | **Foco de teclado casi invisible.** Es un contorno automático gris de 1 px al 50 %; en tarjetas, días y cabeceras de acordeón casi no se ve. En "Subir PDF" y en la tarjeta "Ahora" no hay foco visible (`outline-none` sin reemplazo). | `globals.css:162`; `horario-tab.tsx:476`; `examenes-tab.tsx:361,410,491`; `notas-tab.tsx:254`; `faltas-tab.tsx:261` | Contorno sólido de 2 px con separación de 2 px, de ≥3:1 en ambos temas, para todos los interactivos. |
| S6 | Se ve mal | **Nombres distintos para lo mismo.** Armar horario (6 nombres); Enfoque / Estudio / Estudio de hoy; Progreso / Notas; Agenda / exámenes / eventos; Borrar / Eliminar; "Solo contar" / "Solo conteo" / "Sin máximo: solo conteo"; "Regla" / "regla global" / "Usar la global"; "Planner". | varios | Glosario fijo: Armar horario · Enfoque · Notas · Agenda (eventos) · Faltas · Eliminar · Sin límite · Límite general · "planificador". |
| S7 | Se ve mal | **Textos en inglés y erratas.** "Close" en todos los diálogos; "Miercoles" sin tilde (resúmenes, placeholders, asesorías, etiquetas accesibles); "Aún no hay profesors", "todos los materias", "Ningún materia coincide"; colores anunciados como "rose" o "amber"; errores de Better Auth y de pdf.js en inglés ("Invalid PDF structure."). | `ui/dialog.tsx:154,192`; `lib/horario-data.ts:252`; `multi-picker.tsx:149`; `examenes-tab.tsx:185`; `sign-in-card.tsx:40-41`; `armar-horario.tsx:68` | Traducir y corregir. Plural y género explícitos en MultiPicker. Errores traducidos con el siguiente paso. |
| S8 | Se ve mal | **Monoespaciada en frases y mayúsculas espaciadas.** `.num` (114 usos) se aplica a frases enteras; hay 24 rótulos en MAYÚSCULAS con espaciado a 10–11 px. | `hoy-tab.tsx:219,228`; `horario-tab.tsx:365-370`; `notas-tab.tsx:270,310,427`; `faltas-tab.tsx:277,611`; `focus.tsx:209-211`; `materias-tab.tsx:254-257`; `settings-tab.tsx:46,56` | `.num` solo en cifras; rótulos en caja normal, 13–14 px, seminegrita. |
| S9 | Se ve mal | **Movimiento.** Rebotes (3 curvas >1, `pop` en 15 sitios), `active:scale` 62 veces, entradas escalonadas en cada visita (la grilla tarda ~0,9 s y la vitrina de acceso ~2 s), 16 animaciones infinitas. Con "movimiento reducido", las infinitas siguen corriendo a 0,01 ms (113 000 iteraciones medidas). `CountUp` ignora el ajuste y muestra cifras falsas durante 0,9 s. Orbes de 120vmax con `will-change` durante toda la sesión de Enfoque, con la pantalla encendida. | `globals.css:11-17,148-160,234-239`; `planner-view.tsx:155`; `horario-tab.tsx:197-198`; `ui/count-up.tsx:9-21`; `focus.tsx:384-385` | Curva de salida sin rebote (0.22,1,0.36,1), 150–220 ms, solo opacidad y 4–8 px; escalonar solo la primera vez; `animation: none` en lo decorativo con movimiento reducido; `CountUp` muestra el valor final con movimiento reducido; quitar orbes. |
| S10 | Se ve mal | **Señales de plantilla:** degradado, orbes, vidrio, Sparkles, 🔥, mosaicos de métricas, franjas decorativas, CSS muerto (`.glass`, `.grad-text`, `@keyframes sheet` y `drop`, `slide-up` igual a `rise`). | ver 3.3 | Se resuelve con la dirección visual de la fase 2. |
| S11 | Se ve mal | **Formatos de número y fecha mezclados.** "1.4" junto a "1,11"; "3.5/9.6 h"; fechas como "03/11/2026", "Sáb 28 nov" y "Lunes, 7 de diciembre". | `notas-tab.tsx:274,306`; `lib/horario-data.ts:431`; `faltas-tab.tsx:190-193,611,627` | Un formateador es-CO con coma decimal y un formato de fecha corto común ("lun 3 nov"). |
| S12 | Se ve mal | **Tema oscuro con pasteles claros.** La grilla y las listas usan los mismos pasteles que en claro (deslumbran) y las clases terminadas se ven café. | `horario-tab.tsx:255`; `lib/horario-data.ts:293` | Variante oscura: tinte al 25 % sobre la hoja, borde saturado y texto claro. |
| S13 | Se ve mal | **Roles y nombres ARIA incompletos.** `tabpanel` sin pestaña; selectores con `role=tab` sin flechas ni `aria-controls` (Notas/Faltas, Semana/Materias/Profesores); riel de tablet sin `<nav>`; combobox sin `aria-activedescendant`; `h3` dentro de `role=button`; secciones del diálogo de clase sin `fieldset`; la contraseña se anuncia como "ContraseñaVer"; "libre" se anuncia en días con clases. | `planner-view.tsx:263-275,362`; `ui/tabs.tsx:69-77`; `horario-tab.tsx:405-413`; `multi-picker.tsx:111-125`; `notas-tab.tsx:254-270`; `clase-dialog.tsx:128-133`; `sign-in-card.tsx:269-289`; `armar-horario.tsx:674` | Completar el patrón de pestañas o usar botones con `aria-pressed`; `<nav aria-label>`; enlazar etiquetas y errores. |
| S14 | Se ve mal | **Etiquetas que son solo el texto de ejemplo, o ejemplos que parecen valores.** En acceso, materia y profesor la etiqueta desaparece al escribir; en evento y nota, "25", "3,5" o "Nota 3" parecen datos ya puestos. | `sign-in-card.tsx:259-289`; `materias-tab.tsx:121`; `teacher-parts.tsx:155-157,173,225`; `examenes-tab.tsx:295`; `notas-tab.tsx:413-423` | Etiqueta visible encima; ejemplos como "Ej.: 25" o una pista debajo. |
| S15 | Se ve mal | **Materia elegida por defecto.** "Nuevo evento" y "Nueva clase" llegan con la primera materia ya marcada; con prisa queda en la materia equivocada. | `examenes-tab.tsx:229`; `clase-dialog.tsx:51` | Llegar sin materia (o con la última usada) y pedirla al guardar. |

---

## 5. Bloquea y confunde (P0–P1), por sección

| ID | Gravedad | Sección | Dónde | Qué le pasa al usuario | Solución |
|---|---|---|---|---|---|
| H01 | Bloquea | Acceso | `app/components/sign-in-card.tsx:258-302` | No hay "¿Olvidaste tu contraseña?". Quien olvida la contraseña pierde todo su semestre y no hay a quién escribir. | Restablecimiento de Better Auth (`forgetPassword`/`resetPassword`) + ruta `/restablecer`. **Necesita un servicio de correo → decisión D3.** |
| H02 | Bloquea | Sin conexión | `components/planner-view.tsx:244-248`; `lib/use-planner.ts:91-117` | El aviso dice "tus cambios se guardan al volver internet", pero lo editado sin red solo vive en memoria. Si el sistema cierra la PWA (muy común en el celular), se pierde. | Guardar lo pendiente en el dispositivo y reenviarlo al abrir o al volver la red (**toca la lógica de guardado → D2**). Mientras tanto, el texto del aviso debe decir la verdad. |
| H18 | Confunde | Navegación | `planner-view.tsx:52,197,413`; `horario-tab.tsx:80` | Cambiar de pestaña no deja historial ni cambia la URL. En Android, Atrás cierra la app. Recargar en Materias vuelve a Semana. | `?tab=` (y `&vista=materias`) con `pushState` y `popstate`. |
| H19 | Confunde | Navegación | `lib/use-planner.ts:103` | Si el guardado falla con conexión (sesión vencida, error del servidor), nadie se entera. | Estado discreto en la cabecera ("Guardado" / "Sin guardar · Reintentar") con `role=status`. |
| H15 | Confunde | Acceso | `sign-in-card.tsx:240-256,295-301` | "Entrar" aparece dos veces: la pestaña negra parece el botón principal y el botón que envía es un contorno. Un usuario mayor toca la pestaña y no pasa nada. | Botón de enviar sólido; el cambio de modo como enlace ("¿No tienes cuenta? Crear cuenta"). |
| H16 | Confunde | Acceso | `sign-in-card.tsx:259-289` | Las etiquetas son invisibles. Al escribir desaparecen "Correo" y "mín. 8". | Etiquetas visibles; "Contraseña · mínimo 8 caracteres"; "Nombre (opcional)". |
| H03 | Confunde | Hoy y Notas | `hoy-tab.tsx:285-304`; `notas-tab.tsx:63-94`; `lib/horario-data.ts:398` | "Tu promedio 1,58 de 5" (en PC, "Ponderado") es la suma de puntos ganados, no un promedio. Quien lleva 4,0 en el 40 % evaluado ve 1,6 y cree que va perdiendo. | Cifra principal: promedio de lo calificado ("Vas con 3,9"). Acumulado aparte ("Llevas 1,58 de 5 · 40 % evaluado"). Mismo nombre en móvil y PC (**D6**). |
| H10 | Confunde | Hoy | `hoy-tab.tsx:110-111,119-139` | Las entregas atrasadas sin hacer no aparecen en Hoy (filtra `daysUntil ≥ 0`). Es justo lo que no se le puede pasar al estudiante. | "Atrasado · venció el 28 nov" arriba en "Para atender", con enlace al evento. |
| H11 | Confunde | Horario | `horario-tab.tsx:240-255,703`; `horario-print.tsx:66-95` | Las clases que se cruzan se dibujan una encima de otra: el martes, Física queda escondida bajo Estadística; el lunes, Álgebra tapa la hora de Bases de Datos. Ni la grilla, ni la lista, ni el PDF impreso, ni Hoy lo avisan. | Bloques lado a lado; marca "Se cruza" con icono en ambos; "1 cruce" en el subtítulo; lo mismo al imprimir y en Hoy. |
| H12 | Confunde | Armar horario | `horario-tab.tsx:291-311`; `armar-horario.tsx:440-446,602` | "Usar este horario" borra y recrea al instante las clases de las materias del plan; se pierden profesor y salones editados. No hay confirmación ni deshacer, y el botón está fijo bajo el pulgar. | "Se reemplazan 7 clases de 3 materias" con confirmación, o "Horario aplicado · Deshacer". Conservar el profesor si la materia es la misma (**D5**). |
| H13 | Confunde | Armar horario | `armar-horario.tsx:63,68` | Un archivo que no es PDF muestra "Invalid PDF structure.". El PDF escaneado explica la causa pero no ofrece salida. | "Ese archivo no es un PDF válido o está dañado. Descárgalo otra vez del portal de tu universidad." + botón "Agregar a mano". |
| H14 | Confunde | Horario | `lib/horario-data.ts:252`; `clase-dialog.tsx:215`; `horario-tab.tsx:305`; `hoy-tab.tsx:88-90` | Solo existen lunes a viernes. Una clase de sábado no se puede registrar; el plan la descarta con una nota pequeña y el sábado Hoy dice "no tienes clases". | Sábado (y domingo opcional) visibles solo si hay clases ese día. **Cambia el modelo de días → D4.** |
| H25 | Confunde | Horario | `horario-tab.tsx:476` | La acción principal del vacío, "Subir PDF de horarios", tiene el foco invisible. | Quitar `outline-none` y marcar la tarjeta con `focus-within`. |
| H04 | Confunde | Notas | `notas-tab.tsx:268-276` | La fila cerrada muestra "1.4" sin unidad dentro de un anillo que mide otra cosa (% calificado). No dice si pasas. Para saber cuáles son las "3 en riesgo" hay que abrir las 9. | Veredicto con texto e icono en la fila ("Necesitas 2,9", "En riesgo: necesitas 4,1", "Ya no alcanza"); las en riesgo primero; sin anillo. |
| H05 | Confunde | Notas y Faltas | `notas-tab.tsx:65-69,532-533` | Inglés IV sale "Meta asegurada" y cuenta como "aprobando", pero en Faltas está perdida (4 de 3). | Notas lee el estado de faltas: "Perdida por faltas" y fuera de "aprobando". |
| H06 | Confunde | Faltas | `faltas-tab.tsx:233-238,460-470` | El titular "Asistencia al día" con barra verde aparece aunque hay una materia pasada del límite y otra a una falta: solo mira las clases de hoy. | Titular global primero ("1 materia pasada del límite · 1 al límite") y lo de hoy como segunda línea; color del peor estado. |
| H07 | Confunde | Faltas | `faltas-tab.tsx:286-297` | "5/6" en riesgo se distingue solo por el color, a 11 px, blanco sobre ámbar (2,15:1). "Cancelada" en oscuro, 2,89:1. | "Te queda 1" con icono de alerta, tinta oscura sobre ámbar claro, ≥13 px. |
| H08 | Confunde | Faltas | `faltas-tab.tsx:136,409-415` | Borrar una falta es un toque, sin confirmar ni deshacer. Un roce en el bus da un margen falso. | Aviso "Falta del 3 nov eliminada · Deshacer". |
| H09 | Confunde | Faltas | `faltas-tab.tsx:195-204` | La pantalla vacía dice "Sin materias" sin explicación ni botón, y no tiene título. | "Crea tus materias en Horario para llevar tus faltas" + botón "Ir a Horario". |
| H26 | Confunde | Notas y Faltas | `notas-tab.tsx:281-287`; `faltas-tab.tsx:304-305` | El contenido de las tarjetas cerradas recibe el foco con Tab: el usuario de teclado recorre controles invisibles. | `inert` en el cuerpo cerrado. |
| H27 | Confunde | Agenda | `examenes-tab.tsx:382-387,802-807` | Por debajo de 640 px no hay forma de exportar al calendario (.ics), y el móvil es el dispositivo principal. | "Exportar al calendario" visible en móvil (menú "Más" o al final de la lista). |
| H20 | Confunde | Enfoque | `focus.tsx:215,329` | En la cuenta llena a 375 px la página mide 438 px: tarjetas y botón Empezar se salen de la pantalla y aparece scroll lateral (verificado). | `grid-cols-[minmax(0,1fr)]` / `min-w-0` en los hijos. |
| H21 | Confunde | Enfoque | `focus.tsx:381-393` | La pantalla completa se anuncia como diálogo, pero el foco no entra, no queda atrapado (Tab sale a "Ajustes") y Esc no hace nada. | Usar el Dialog de Base UI: foco inicial en Pausar, Esc minimiza, foco devuelto al cerrar. |
| H22 | Confunde | Materias y Profesores | `multi-picker.tsx:89-91`; `materias-tab.tsx:321-326`; `profesores-tab.tsx:167-172` | Un toque en la X quita al profesor de la materia **y de sus clases**, sin confirmar ni deshacer, y la X está pegada al chevrón de abrir. | Aviso con Deshacer; separar la X ≥8 px; o editar solo dentro del formulario. |

---

## 6. Se ve mal y detalles (P2–P3), por sección

### Navegación y estructura
- **Se ve mal**
  - Enfoque, una función secundaria, ocupa el centro con un círculo degradado elevado y compite con el botón flotante "+" en la zona del pulgar; Agenda, donde están las entregas, queda en la esquina (`planner-view.tsx:400-407`). → Estilo igual al resto y reordenar (**D8**).
  - Aviso sin conexión con 4,0:1 (`planner-view.tsx:245`).
  - El botón flotante tapa el check de "hecho" y la última clase en la vista Horas (`fab.tsx:14`; `examenes-tab.tsx:388`; `horario-tab.tsx:401`).
- **Detalle**
  - Fecha en mayúsculas a 11 px encima del saludo (`planner-view.tsx:257`).
  - El engranaje en modo "Volver" siempre lleva a Hoy (`:231`).
  - Atajos `kbd` solo a ≥1280 px, a 10 px.
  - Contador del temporizador a 11 px.
  - Semestre activo a 12 px y sin la palabra "Semestre" en móvil (`semester-switcher.tsx:56-58`).
  - Renombrar semestre sin "Cancelar" (`:76-79`).
  - `theme-color` que no sigue al tema elegido (`layout.tsx:68-71`).
  - `backdrop-blur` en la barra de tablet (`:218`).

### Acceso
- **Se ve mal**
  - En móvil, encima del formulario aparece "HOY · LUNES Cálculo II 07:00" con datos de ejemplo que parecen reales y empujan el formulario hacia abajo (`sign-in-card.tsx:114-136`). → Quitar en móvil o rotular "Ejemplo".
  - Códigos de error no mapeados se muestran en inglés (`:40-41`).
  - El botón "Ver" está dentro de la etiqueta ("ContraseñaVer"), mide 36 px y va a 12 px (`:269-289`).
- **Detalle**
  - La vitrina tarda ~2 s en llenarse y corta las horas 07 y 19 (`:65-109`).
  - En PC no hay enlace de vuelta a la portada.
  - Al crear cuenta no se mencionan Términos ni Privacidad.
  - "Ya existe una cuenta" no ofrece cambiar a Entrar con el mismo correo.

### Hoy
- **Se ve mal**
  - Orden en móvil: "Resto del día" queda cuarto, fuera de la primera pantalla (`hoy-tab.tsx:261-297`).
  - "Faltas 14" es el total sin sentido; "2 en riesgo" mezcla una cancelada y lleva a una pantalla que dice "Asistencia al día" (`:292-293,316`).
  - El mensaje del aviso va más pequeño y gris que el nombre de la materia (`:364`).
  - Avisos cortados en 4 sin "Ver N más" (`:358`).
  - Tocar un evento o una clase lleva al inicio de la pestaña, no al elemento (`:247,360,386,429,457`).
  - "A mano →" es ambiguo (`:154-160`).
  - Materias sin clases: "Aún no has agregado clases" sin botón (`:236`).
  - Tres mosaicos de métricas idénticos en PC (`:300-319`).
- **Detalle**
  - 🔥 como icono de racha (`:274`).
  - Sparkles en "Armar desde el PDF" (`:152`).
  - Franja lateral de la tarjeta "Ahora" (`:212`).
  - "2 días" en móvil y "En 2 días" en PC; "+15" no se entiende (`:249,252`).
  - Gravedad del aviso solo por el color del punto (`:361`).
  - Notas de los mosaicos a 11 px (`:304,312,317`).

### Horario
- **Se ve mal**
  - "Toca una clase para editarla." sin clases, y en mono (`horario-tab.tsx:365-370`).
  - "Crear primera materia" desvía a Materias en vez de abrir "Agregar primera clase" con la materia dentro (`:495-499`).
  - "+ Clase" deshabilitado en PC sin explicar (`:394`).
  - Armar horario desaparece al agregar una clase a mano y luego vuelve como un icono Sparkles (`:330,381,453`).
  - El nombre se corta a una línea aunque el bloque mida 73 px: "Programa…" o "Cálculo Di…" (`:258`).
  - 9 materias con 8 colores: Cálculo y Álgebra iguales (`lib/horario-data.ts:293`).
  - 5 filas de controles antes de la primera clase en móvil (`:362-551`).
  - Cerrar la hoja descarta lo editado sin avisar (`clase-dialog.tsx:36-44`).
  - En móvil no se ve la semana de un vistazo: los puntos no dicen cuántas clases hay ni si hay cruce (`:507-531`).
- **Detalle**
  - Botones de día en PC que no hacen nada y son 5 paradas de Tab (`:646-656`).
  - Campo de hora nativo en 12 h junto a texto en 24 h (`clase-dialog.tsx:231`).
  - Selector de materia duplicado en el diálogo de clase con filas de 36 px (`:156-209`).
  - Texto del PDF impreso cortado en Ética (`horario-print.tsx:91`).
  - "Toca" también en PC.

### Armar horario
- **Se ve mal**
  - A 375 px los nombres en MAYÚSCULAS de 10 px se cortan a mitad de letra ("CÁLCULO DIFERENC E…") (`armar-horario.tsx:710`).
  - La etiqueta "libre" se anuncia en días con clases (`:674`).
- **Detalle**
  - No dice dónde conseguir el PDF (`:80-84,114-115`).
  - Los deslizadores de prioridades no tienen escala y "Restablecer" reinicia también las horas (`:506-514`).
  - Las materias creadas quedan en MAYÚSCULAS (`:327,422,459`).
  - "Hueco 4 h" parece tachado por la línea de "salir antes de" (`:695-722`).
  - "Entrar desde" y "Prioridades" quedan fuera de pantalla sin pista (`:555`).
  - "6 propuestas sin cruces" se corta (`:362`).

### Agenda
- **Se ve mal**
  - El mismo icono sirve para "exportar todo (.ics)" y "abrir uno en Google Calendar", y se repite en 24 filas (`examenes-tab.tsx:383-386,803-805`).
  - La categoría ocupa un tercio de la hoja y la fecha, único dato obligatorio, queda en cuarto lugar (`:156-175,260-305`).
  - En el calendario un atrasado es un punto normal y el panel del día no dice "Atrasado" (`:509-513,853`).
  - Las etiquetas del calendario de PC se cortan a ~8 letras: dos "Parcial…" iguales el mismo día (`:514-527`).
  - A 375 se corta la materia ("Tarea · Bases de…") (`:369-376`).
  - 24 eventos al mismo nivel: enero compite con esta semana (`:871-883`).
  - El "Vale %" no llega a Notas: el peso se escribe dos veces (`:294-296`).
- **Detalle**
  - Tres tarjetas de resumen ("Hechos 4/24") (`:765-783`).
  - "Fecha, peso y notas" frente a "Vale %" (`:923`).
  - Desde el botón flotante, la fecha empieza vacía (`:231`).
  - Tres paradas de Tab por fila y sin atajo "N" (`:361-393`).

### Notas
- **Se ve mal**
  - Sin materias aparecen dos cajas vacías seguidas y ningún botón (`notas-tab.tsx:74-104`).
- **Detalle**
  - Una nota menor de 3 se marca solo en rojo (`:305`).

### Faltas
- **Se ve mal**
  - La misma columna mezcla "2/9", "3.5/9.6 h", "0 faltas" y "Cancelada"; "2/9" parece una fecha (`faltas-tab.tsx:292-296`).
  - Cada tarjeta tiene 6 bloques al mismo nivel (`:308-445`).
  - Lista con scroll propio y ordenada de vieja a nueva: la falta recién agregada queda escondida (`:401`).
  - Registrar una falta cuesta 4–5 toques, aunque la cabecera ya muestra las clases de hoy (`:479-494`). → Botón "Falté" en cada clase de hoy, con Deshacer.
  - "Cancelada" se confunde con cancelar la materia por trámite (`:293,345,351`). → "Perdida por faltas".
  - Jerga: "96 h HD · clases de 2 h", "horas HD", fórmula ⌊ % × HD ÷ … ⌋, "Regla", "regla global" (`:37,254,319,427,433,473-476,599`). → "Horas de clase del semestre (HD)" con dónde buscarlas; "20 % de 64 h = 12,8 h → 6 clases".
- **Detalle**
  - Con 4 faltas de 3 las marcas dibujan solo 3 (`:358-371`).
  - El mismo dato (5 de 6) aparece 4 veces: insignia, anillo, marcas y frase (`:286-371`).

### Enfoque
- **Se ve mal**
  - Detener siempre guarda; no se puede descartar una sesión olvidada ni corregir el registro (`focus.tsx:90,416`).
  - El permiso de notificaciones se pide de golpe con el primer "Empezar" (`:138`).
  - Nada dice qué es Enfoque (`:208-210`).
  - Resumen en mono partido en dos columnas raras (`:209-211`).
  - "1 h 30 min" partido en dos líneas (`:290`).
  - La gráfica semanal no muestra minutos y "meta cumplida" y "hoy" van solo por color (`:301-312`).
- **Detalle**
  - Tres formas de fijar la duración (`:236-257`).
  - "Hoy X de Y" repetido (`:208-210,273-284`).
  - En pausa minimizada solo se puede "Abrir la sesión" (`:218-230`).
  - "Puedes minimizar: el tiempo sigue" aunque esté en pausa (`:420`).
  - "25′" con el signo prima (`:469`).
  - Anillo en el color de la materia (amarillo ≈2:1) (`:221-222`).
  - Minutos de materias borradas que no cuadran en las sumas (`:201`).

### Materias, profesores y asesorías
- **Se ve mal**
  - Materias y Profesores escondidas dentro de Horario y sin URL (`horario-tab.tsx:80,405-413`).
  - El selector de materia vacío no trae botón (`subject-picker.tsx:82`).
  - "Créalas en la pestaña Materias" (que no existe) (`profesores-tab.tsx:165`).
  - Los 8 colores se llaman igual ("Elegir color"), miden 28 px y la selección solo se ve con un anillo (`materias-tab.tsx:41-48`).
  - Quitar un color propio solo aparece al pasar el ratón (`:50-57`).
  - Resumen de la tarjeta en mono cortado ("3 crédit…") (`:254-257`).
  - Asesorías en vista Semana con texto de 10–11 px y bloques de ≈22 px (`asesorias-view.tsx:58-96`).
- **Detalle**
  - "Crear profesor «X»" con un ✓ que parece "ya elegido" (`multi-picker.tsx:140`).
  - Dos buscadores distintos (`profesores-tab.tsx:220-228` frente a `materias-tab.tsx:396-405`).
  - Asesorías pasadas solo atenuadas (`asesorias-view.tsx:188-194`).
  - `truncate` sin puntos suspensivos (`:200`).
  - Cuatro niveles de navegación hasta Asesorías (`profesores-tab.tsx:211-216`).
  - Errores de formulario de 12 px sin enlazar al campo y "Revisa el correo." vago (`teacher-parts.tsx:226,245`).
  - "Guardar" de 12 px dentro del selector de color (`materias-tab.tsx:71-82`).
  - Aviso de borrar que dice "exámenes" (`:368`).
  - Al entrar, las 9 tarjetas rebotan a la vez (`:249`).

### Ajustes
- **Se ve mal**
  - Con "Automático" (el valor por defecto), una entrega que pasó se marca como hecha aunque no se haya entregado (`lib/settings.tsx:25`; `settings-tab.tsx:143-145`) (**D7**).
  - El subtítulo dice "administra tu cuenta" pero solo se puede cerrar sesión (`settings-tab.tsx:89-105`; `planner-view.tsx:258`) (**D9**).
- **Detalle**
  - "Restablecer" y "Mostrar todas" actúan sin deshacer (`:172-189`).
  - Títulos de grupo en mayúsculas a 11 px.
  - "↗" como icono.
  - Los enlaces abren pestaña nueva sin avisar (`other-apps.tsx:11,21`).

---

## 7. Dirección visual propuesta (fase 2)

El diagnóstico concluye que **la identidad actual es mayormente genérica, con una semilla propia fuerte**: la grilla, los pasteles por materia, las cifras en mono y la línea de "ahora". Por eso propongo dos direcciones. Las dos conservan Sora, JetBrains Mono, el índigo como color de la familia, los pasteles por materia y todas las funciones.

### Dirección A — "La agenda de papel" (recomendada)

**Idea.** Mi semestre se ve y se ordena como la agenda universitaria de papel: hoja de tono apenas cálido, renglones finos, una columna de margen con horas y fechas, tinta índigo para lo que se escribe y resaltadores de color para las materias. La idea vive en cuatro decisiones concretas, no en adornos:

1. **Temperatura y tinta.**
   - Neutros con un matiz cálido mínimo: papel `oklch(0.975 0.006 85)` y tinta `oklch(0.22 0.02 270)`.
   - En oscuro, "tinta de noche" azul-negra en vez de negro puro.
   - El índigo pasa a ser sólido, sin degradado, y se oscurece a L≈0,50 en claro para pasar 4,5:1 como texto y con texto blanco encima.
   - Un rojo de "bolígrafo" queda reservado para dos cosas: la hora actual y lo vencido.
2. **Renglones en vez de tarjetas.**
   - Las listas (día, agenda, notas, faltas, materias) son filas separadas por un renglón de 1 px dentro de una sola superficie.
   - Se acaba lo de "borde + sombra + radio grande" en cada ítem.
   - La sombra queda solo para lo que flota (hojas, menús, botón flotante) y un solo radio para superficies.
3. **El margen de la agenda.**
   - Horas y fechas en JetBrains Mono en una columna fija a la izquierda, igual en Hoy, Agenda, lista del Horario y Faltas.
   - Ya existe a medias en "Tu lunes" y en la lista del horario; se vuelve la regla.
   - La mono queda solo para cifras.
4. **La línea de ahora.**
   - La línea roja de la hora actual, que hoy solo está en la grilla, se vuelve el marcador común del presente: la clase en curso en Hoy, el separador "Hoy" en Agenda, el día de hoy en la semana.
   - Responde la pregunta principal del producto ("¿qué tengo ahora?") en todas partes.

**Sistema.**

| Aspecto | Regla |
|---|---|
| Tipografía | 13 / 16 / 20 / 24 / 32, y 48 solo para la cifra protagonista de cada pantalla (hora de "Ahora", nota necesaria, temporizador). Cuerpo de 16 px. |
| Espaciado | Base 4 px: 4 / 8 / 12 / 16 / 24 / 32 / 48. |
| Materias como resaltadores | Pasteles en claro. En oscuro, tinte al 25 % con borde saturado y texto claro. Paleta de 12 tonos, con contraste verificado en ambos temas. |
| Estados | Una familia de colores de estado (riesgo, perdido, en curso, hecho) con tinta legible en cada tema, siempre con icono y texto. |
| Movimiento | 150–220 ms, solo opacidad y 4–8 px. Sin rebote. Sin entrada escalonada al volver a una pestaña. Movimiento reducido = sin animación decorativa (conectado al ajuste de la app). |

**Se va:** degradado lavanda→violeta, orbes, vidrio, Sparkles, 🔥, rebotes, mosaicos de métricas, franjas decorativas, mayúsculas espaciadas y mono en frases.

**Riesgo.** Si se exagera, se vuelve disfraz de papel (texturas, letra manuscrita, espirales). Se evita sin texturas ni fuentes nuevas: la idea vive solo en temperatura, renglones, margen y la línea roja.

### Dirección B — "La cartelera de la semana"

**Idea.** El ritmo de la semana (L M M J V) es la columna vertebral visible en toda la app. La interfaz se vuelve casi monocroma y el color queda solo para las materias.

- **Franja de semana fija** bajo el encabezado en Hoy, Horario y Agenda, con el número de clases o eventos por día y marcas de cruce o vencido.
- **Notas y Faltas como un tablero de materias**, una fila por materia con su veredicto.
- **Cifras grandes (40–56 px)** como protagonistas.
- **Neutros fríos actuales**, con el índigo solo para "hoy" y la acción principal.

**Riesgo.**
- Se parece más a Google Calendar.
- Más color de materia obliga a más trabajo de contraste.
- La franja en todas partes suma carga en el celular.

### Recomendación

**A.** Es la continuación natural de lo que ya funciona (grilla, pasteles, mono). Es más tranquila para un público de 16 a 70 años. Su firma, la línea de ahora y el margen de horas, es útil, no decorativa. De B tomaría solo la franja de semana donde ya existe (Horario en móvil y Agenda), con conteo y marca de cruce.

---

## 8. Orden de trabajo (fase 3)

Un commit por sección, con `npm run build` y `npm run lint` sin errores, revisión de `web-design-guidelines` y verificación en el navegador (375 y 1280 px, claro y oscuro, cuenta vacía y llena).

1. **Sistema visual y navegación.**
   - Tokens de la dirección elegida en `globals.css` y `DESIGN.md`.
   - Escala tipográfica y de espaciado; contraste AA de todos los tokens y colores de estado.
   - Foco visible (S5); tamaños táctiles en `components/ui` (S3).
   - "Cerrar" en los diálogos y tilde en "Miércoles" (S7).
   - Movimiento sin rebote y movimiento reducido real (S9); quitar `.grad`, orbes, vidrio y CSS muerto (S10).
   - Navegación con historial (H18), etiquetas de 13 px y Enfoque sin degradado (D8).
   - Indicador de guardado (H19) y aviso sin conexión honesto (H02).
   - Componente único de confirmación y "Deshacer" (S4), sin dependencias nuevas.
2. **Inicio de sesión:** H15, H16, contraste del error, vitrina, "ContraseñaVer", errores en español (H01 si se aprueba D3).
3. **Hoy:** H03, H10, orden en móvil, sin mosaicos, avisos completos y enlazados al elemento, vacío más claro.
4. **Horario y Armar horario:**
   - Errores y cambios: H11 (cruces), H12, H13, H25.
   - Nombres y colores: un solo nombre, nombres en 2 líneas, 12 colores, tema oscuro.
   - Accesos y móvil: Armar horario siempre a la vista, camino a mano en un paso, menos controles en móvil (H14 si se aprueba D4).
5. **Agenda:** H27, formulario ordenado, agrupación por semanas, atrasados en el calendario, botón flotante que no tape, materia sin preseleccionar (S15), iconos con texto.
6. **Notas:** H03, H04, H05, vacío con botón, formatos es-CO (S11).
7. **Faltas:** H06–H09, formatos y textos sin jerga, tarjeta con menos bloques, "Falté" rápido.
8. **Enfoque:** H20, H21, descartar al detener, qué es Enfoque, cifras en mono solo donde son cifras, gráfica con datos, sin orbes.
9. **Materias, profesores y asesorías:** H22, acceso y URL, selector de color, plurales, un buscador, asesorías legibles.
10. **Ajustes:** "Más opciones", textos, D7 y D9.

Cierre: pasada final de `impeccable polish` y `impeccable audit`, recorrido completo como usuario nuevo y actualización de este documento con capturas de antes y después.

---

## 9. Decisiones que necesitan tu visto bueno

| # | Decisión | Por qué te la pregunto | Mi recomendación |
|---|---|---|---|
| D1 | Dirección visual A o B | Cambia el aspecto de toda la app | **A, "La agenda de papel"** |
| D2 | Guardar en el dispositivo lo editado sin conexión y reenviarlo al volver la red | Toca `lib/use-planner.ts` (lógica de guardado) | Sí: es la única forma de cumplir "nunca perder datos". Sin dependencias nuevas (localStorage). |
| D3 | "¿Olvidaste tu contraseña?" | Necesita un servicio que envíe correos (cuenta, clave y probablemente una dependencia) y configurar Better Auth | Sí, pero como tarea aparte: dime qué servicio de correo usar. Mientras tanto, en acceso se sugiere entrar con Google. |
| D4 | Sábado (y domingo) en el horario | Cambia el modelo de días (`DAYS`, día 5), la lectura del PDF, Hoy y faltas | Sí: mostrar el sábado solo si hay clases ese día. |
| D5 | Al aplicar Armar horario, conservar profesor y salón de las materias que siguen | Toca la lógica de aplicar el plan (`horario-tab.tsx:291-311`) | Sí, más confirmación y "Deshacer". |
| D6 | Cifra principal de Notas y Hoy: promedio de lo calificado; el acumulado como dato secundario. Notas lee el estado de faltas | Es una decisión de producto sobre qué número mostrar (no cambia datos) | Sí. |
| D7 | Eventos vencidos en "Automático": no marcar como hechas las tareas ni las entregas | Cambia un comportamiento por defecto | Sí: solo se marcan solos exámenes, reuniones y actividades. |
| D8 | Barra inferior en móvil: Enfoque deja de ser el círculo degradado del centro. Orden: Hoy · Horario · Agenda · Notas · Enfoque. "Progreso" pasa a llamarse "Notas" (con Faltas dentro) | Mueve la navegación principal | Sí. |
| D9 | "Administra tu cuenta" sin opciones de cuenta | Cambiar contraseña, descargar datos o borrar la cuenta es trabajo de servidor | Por ahora, cambiar el subtítulo y dejar esas funciones como tarea aparte. |
| D10 | Tus cambios sin commit de main (página de presentación, SEO, robots, sitemap y retoques en acceso y layout) están en esta rama | Voy a tocar `sign-in-card.tsx` y `layout.tsx`, que tienen esos cambios | Commit aparte con tus cambios antes de los míos. ¿Reviso también la página de presentación? |
| D11 | Hay otras dos sesiones de Claude abiertas en esta carpeta ("Quiero que apliques todas las herramientas" y "Revisión completa UI/UX y accesibilidad") | Comparten la carpeta: si vuelven a trabajar, sus commits caen en `mejora-ui-ux` y pueden pisar archivos | Cerrarlas o no usarlas mientras dura esta revisión. |

---

## 10. Capturas del estado actual

En `docs/capturas/antes/`, con nombres `<cuenta>-<pestaña>-<ancho>-<tema>.png`:

- **Móvil (375 px):**
  - Cuenta vacía: `vacia-hoy`, `vacia-horario`, `vacia-faltas`.
  - Cuenta llena: `llena-hoy` (claro y oscuro), `llena-horario`, `llena-notas`, `llena-faltas`, `llena-examenes`, `llena-enfoque`.
  - Acceso: `publico-acceso`, `estado-acceso-error`.
  - Sin conexión: `estado-sin-conexion`.
- **PC (1280 px):** `llena-hoy` (claro y oscuro), `llena-horario` (claro y oscuro), `llena-notas`, `llena-examenes`, `llena-faltas`, `llena-enfoque`, `llena-ajustes`, `publico-acceso`.

Las capturas de página completa muestran la barra inferior fija a media altura y el indicador "N" de Next.js abajo a la izquierda. Las dos cosas vienen de la herramienta de captura y del modo de desarrollo; no son errores de la app.

---

## 11. Lo que cambió (fase 3)

Rama `mejora-ui-ux`, un commit por sección. Capturas nuevas en `docs/capturas/despues/` con los mismos nombres que las de `antes/` (`<cuenta>-<pestaña>-<ancho>-<tema>.png`), a 375 px y 1280 px, en claro y oscuro, cuenta llena y vacía. En las 20 capturas: sin errores de consola y sin desborde horizontal.

### Decisiones que tomaste durante el trabajo

- **Gris y negro, no azul.** El acento índigo queda solo para lo activo y el foco; el resto es neutro, como la versión original. El tema claro también es gris neutro.
- **Sin degradados en tarjetas** (se sentían "hechos por IA"). La vida viene del movimiento: entradas en cascada, anillos y barras que se llenan, el "hecho" que aparece con un pequeño salto.
- **Bloques de materia en oscuro:** translúcidos con el borde del color de la materia ("así sí estaban bien"). En claro, pastel como el original.
- **Inicio:** vuelve el formato del original (lo de ahora arriba, tu día y tu agenda lado a lado), con más vida.
- **Formularios:** nada de una etiqueta encima de cada campo con "(opcional)" por todas partes. Los datos van **agrupados en filas de una sola tarjeta** (como Contactos o Calendario del teléfono), con icono y, cuando hace falta, el nombre corto a la izquierda. La materia nueva se escribe **sobre su propia tarjeta de color**.

### Por sección

| Sección | Qué cambió |
|---|---|
| Sistema | Letra de 16 px, nada importante por debajo de 13 px, foco visible, objetivos táctiles de 44 px, "Deshacer" en lo que se borra, guardado sin conexión que se reenvía al volver la red (D2), navegación con historial del navegador. |
| Navegación | Barra inferior con Enfoque al centro (como el original, sin degradado); Faltas vive dentro de Notas en el teléfono (D8). |
| Acceso | Etiquetas visibles, un solo botón principal, errores en español, vitrina con el horario de ejemplo en pastel. |
| Hoy | Formato original con más vida; "Tu agenda" alineada con "Tu día"; promedio de lo calificado como cifra principal (D6). |
| Horario | Sábado y domingo solo si hay clases (D4); cruces a la vista; Armar horario con "Deshacer". En el teléfono, **Día** o **Semana**: la semana entera en pequeño, con todas las horas. |
| Clase (formulario) | La materia se busca escribiendo en un campo normal (o se crea ahí mismo); horas en el formato de la app (24 h o 12 h) en vez del reloj del navegador; salón y grupo con etiqueta. |
| Agenda | Lo de esta semana primero, atrasados claros, exportar al calendario desde el teléfono. Formulario: tipo arriba y luego una tarjeta con título, materia, fecha (en palabras: "Viernes · 11 dic") y hora; lo demás plegado. El ejemplo del título cambia según el tipo. |
| Notas | Primero las evaluaciones; la meta queda en una línea que abre el simulador cuando lo quieres usar. |
| Faltas | Tarjeta general con menos texto; "¿Faltaste hoy?" en un toque y con "Deshacer"; las reglas de cada materia salen de la tarjeta y viven en su ventana. |
| Enfoque | Cabe en el teléfono; la ventana de sesión atrapa el foco y se cierra con Esc; la gráfica se puede leer con lector de pantalla. |
| Materias | Tarjetas con el color arriba, el nombre completo, los días de clase de un vistazo (L M X J V S), horas por semana y profesor. Formulario: el nombre se escribe sobre la tarjeta de color, 12 colores con nombre, créditos con − / +. |
| Profesores | Formulario como antes (nombre, rol, los 3 datos de contacto agrupados) con asesorías en el formato de hora de la app; eliminar un profesor se puede deshacer (H22). |
| Ajustes | Qué eventos se marcan solos al pasar su hora: **Todos / Exámenes / Ninguno** (D7; por defecto Exámenes: tareas y entregas las marcas tú). Textos sin jerga, botones de 44 px en el teléfono. Subtítulo honesto: "Preferencias de la app y tu sesión" (D9). |
| Guías | `docs/guia-recuperar-contrasena.md` (D3) y `docs/guia-opciones-de-cuenta.md` (D9). |

### Lo que quedó pendiente

- **Enfoque:** descartar una sesión al detenerla toca la lógica de datos (pide tu visto bueno); explicar qué es Enfoque la primera vez; pedir permiso de notificaciones en el momento en que se usan.
- **Avisar antes de cerrar una ventana con cambios sin guardar** (hoy se descartan sin preguntar).
- **D5:** al aplicar Armar horario, conservar profesor y salón de las materias que siguen.
- **`npm run lint`** no corre: eslint no está instalado en el proyecto (agregarlo es una dependencia nueva).
- **Captura de la página de presentación y del acceso:** mientras esté activa la entrada local sin iniciar sesión, `/` y `/sign-in` llevan directo a la app.
