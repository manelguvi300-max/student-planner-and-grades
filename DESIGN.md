---
name: Mi semestre
description: Planificador universitario con aspecto de agenda de papel; horario, notas, agenda, faltas y enfoque en un solo lugar.
colors:
  paper: "oklch(0.975 0.006 85)"
  sheet: "oklch(0.995 0.003 85)"
  wash: "oklch(0.945 0.008 85)"
  ink: "oklch(0.22 0.02 270)"
  pencil: "oklch(0.47 0.015 270)"
  rule: "oklch(0.895 0.01 85)"
  field-edge: "oklch(0.62 0.012 270)"
  indigo-ink: "oklch(0.5 0.17 275)"
  pen-red: "oklch(0.53 0.2 27)"
  success: "oklch(0.5 0.13 150)"
  warning: "oklch(0.53 0.12 65)"
  night-paper: "oklch(0.165 0.018 270)"
  night-sheet: "oklch(0.2 0.02 270)"
  night-ink: "oklch(0.95 0.008 85)"
  night-pencil: "oklch(0.73 0.015 270)"
  night-rule: "oklch(0.3 0.02 270)"
  night-field-edge: "oklch(0.56 0.02 270)"
  night-indigo: "oklch(0.75 0.12 275)"
  night-pen-red: "oklch(0.72 0.16 25)"
  subject-cream: "#fbeab4"
  subject-salmon: "#f7a79f"
  subject-blue: "#a8caf0"
  subject-sky: "#cee5f6"
  subject-orange: "#f6c495"
  subject-green: "#b8dca5"
  subject-lilac: "#d8caf5"
  subject-pink: "#f6c3d9"
  subject-mint: "#a9e0d6"
  subject-lime: "#dce8a8"
  subject-sand: "#e8d5bf"
  subject-slate: "#cfd6e2"
typography:
  hero-figure:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "3rem"
    fontWeight: 600
    fontFeature: "tnum"
    letterSpacing: "-0.02em"
  display:
    fontFamily: "Sora, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 600
    letterSpacing: "-0.02em"
    lineHeight: 1.25
  headline:
    fontFamily: "Sora, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Sora, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
  body:
    fontFamily: "Sora, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Sora, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.4
  numeric:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontFeature: "tnum"
    letterSpacing: "-0.02em"
rounded:
  control: "8px"
  surface: "12px"
  pill: "9999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "6": "24px"
  "8": "32px"
  "12": "48px"
  page-x-mobile: "16px"
  page-x-tablet: "24px"
  page-x-desktop: "40px"
  appbar: "56px"
components:
  button-primary:
    backgroundColor: "{colors.indigo-ink}"
    textColor: "{colors.sheet}"
    rounded: "{rounded.control}"
    height: "40px (44px táctil)"
    padding: "0 12px"
  button-outline:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    borderColor: "{colors.field-edge}"
    rounded: "{rounded.control}"
    height: "40px (44px táctil)"
  input:
    backgroundColor: "{colors.sheet}"
    borderColor: "{colors.field-edge}"
    rounded: "{rounded.control}"
    height: "40px (44px táctil)"
    fontSize: "16px"
  surface:
    backgroundColor: "{colors.sheet}"
    borderColor: "{colors.rule}"
    rounded: "{rounded.surface}"
  nav-item-active:
    backgroundColor: "indigo-ink al 10 %"
    textColor: "{colors.indigo-ink}"
    rounded: "{rounded.control}"
    height: "48px"
---

<!-- Sistema nuevo (fase 2 de la revisión de UI/UX, dirección A). El estado anterior y los hallazgos están en docs/revision-ui-ux.md. -->

# Design System: Mi semestre

## Overview

**Creative North Star: "La agenda de papel"**

Mi semestre se ve y se ordena como la agenda universitaria de papel que reemplaza: una hoja de tono apenas cálido, renglones finos, una columna de margen con horas y fechas, tinta índigo para lo que se escribe y resaltadores de color para las materias. El carácter vive en cuatro decisiones concretas y en ningún adorno: la temperatura del papel y la tinta, los renglones en vez de tarjetas, el margen de horas en monoespaciada y la línea roja de "ahora".

Es una herramienta (modo Operate): se abre con prisa entre clases, con una mano, por personas de 16 a 70 años. La claridad gana siempre a la expresión. La marca aparece en detalles precisos, nunca en capas decorativas.

**Key Characteristics:**
- Papel cálido (hue 85) y tinta azul-negra (hue 270); en oscuro, "tinta de noche".
- Un solo color de interfaz: el índigo sólido de Mi semestre. El resto del color pertenece al contenido (materias y categorías).
- Rojo de bolígrafo reservado: la hora actual, lo vencido, borrar y los errores.
- Listas como renglones dentro de una superficie; la sombra solo para lo que flota.
- Cuerpo de 16 px; nada importante por debajo de 13 px; áreas táctiles de 44 px.

## Colors

Papel y tinta con una temperatura mínima, un índigo de marca y la paleta de resaltadores de materia. Todos los pares de texto pasan 4.5:1 y los bordes de campo 3:1 en ambos temas (verificado en la revisión).

### Primary
- **Tinta índigo** (claro `oklch(0.5 0.17 275)`, oscuro `oklch(0.75 0.12 275)`): acción principal, destino activo de la navegación, enlaces, foco y selección. 5.9:1 sobre el papel; texto claro encima a 6.3:1. Distingue a Mi semestre de sus hermanas (Mi Espacio en rosa, Mis finanzas en latón).

### Secondary
- **Resaltadores de materia** (12 pasteles, `subject-*`): bloques del horario, chips y puntos de cada materia. En claro, pastel con texto de tinta (≥9:1). En oscuro, la clase `subject-fill` los cambia por un tinte del 24 % sobre la hoja, borde saturado y texto claro. El usuario puede crear colores propios.
- **Colores de categoría de la agenda** (`--k-*`): rosa, naranja, ámbar, esmeralda, cielo, índigo, violeta y pizarra, con un tono por tema que pasa 4.5:1 como texto sobre el papel y la hoja.

### Tertiary
- **Rojo de bolígrafo** (`--now` / `--destructive`, claro `oklch(0.53 0.2 27)`, oscuro `oklch(0.72 0.16 25)`): la línea de "ahora", lo vencido, borrar y los errores.
- **Estados** (`--success` verde, `--warning` ámbar): siempre con icono y texto, nunca solo con color.

### Neutral
- **Papel** (`--background`): fondo de la app.
- **Hoja** (`--card`, `--popover`): superficies, hojas y diálogos.
- **Lavado** (`--muted`): rellenos suaves, pistas, filas seleccionadas.
- **Tinta** (`--foreground`): texto principal, 16:1.
- **Lápiz** (`--muted-foreground`): texto secundario, 6.4:1.
- **Renglón** (`--border`): divisores decorativos.
- **Borde de campo** (`--input`): campos, botones con contorno y selectores, ≥3:1.

### Named Rules
**The One Accent Rule.** Solo el índigo es color de interfaz. Materias y categorías son contenido del usuario.
**The Red Pen Rule.** El rojo se usa para "ahora", lo vencido, borrar y los errores. Nada más.
**The Never Color Alone Rule.** Riesgo, perdido, en curso, hecho, vencido: siempre con icono o texto además del color.

## Typography

**Display Font:** Sora (con ui-sans-serif, system-ui)
**Body Font:** Sora
**Numeric Font:** JetBrains Mono con cifras tabulares, solo para cifras (horas, notas, conteos, fechas en el margen). Nunca en frases.

**Character:** Sora geométrica y amable para leer; la monoespaciada da a las cifras el aspecto del margen de una agenda.

### Hierarchy
- **Cifra protagonista** (Mono 600, 48 px): una por pantalla como máximo (hora de "Ahora", nota necesaria, temporizador).
- **Display** (600, 32 px, tracking -0.02em): título de cada vista en PC.
- **Headline** (600, 24 px): título de vista en móvil, materia en curso.
- **Title** (600, 20 px): títulos de diálogo y de sección.
- **Body** (400, 16 px, interlineado 1.5): todo el texto de lectura, nombres en listas y controles (`text-sm` y `text-base` valen 16 px).
- **Label** (500, 13 px): metadatos, pistas, fechas secundarias. En caja normal, sin mayúsculas espaciadas.

### Named Rules
**The 13 px Floor.** Nada que haya que leer va por debajo de 13 px.
**The Mono Is For Figures Rule.** `.num` solo envuelve cifras.

## Layout

- Escala de espaciado de 4 px: 4 / 8 / 12 / 16 / 24 / 32 / 48. Grupos apretados, separaciones generosas, más aire encima de un título que debajo.
- Móvil: barra superior de 56 px, contenido con margen de 16 px, barra inferior con cinco destinos (Hoy · Horario · Agenda · Notas · Enfoque), todos del mismo tamaño.
- Tablet (≥768 px): riel lateral con icono y etiqueta de 13 px.
- PC (≥1024 px): barra lateral de 256 px con marca, semestre y siete destinos con atajo numérico; contenido hasta 1152 px con 40 px de margen.
- **El margen de la agenda:** horas y fechas en una columna fija a la izquierda, igual en Hoy, Agenda, Horario (lista) y Faltas.

## Elevation & Depth

Plana por defecto. Las superficies se separan del papel con un renglón de 1 px, no con sombra.

### Shadow Vocabulary
- **Flotante** (`.float`, `--float-shadow`: `0 2px 6px rgb(30 30 60 / 0.08), 0 16px 40px -16px rgb(30 30 60 / 0.3)`): hojas, diálogos, menús, avisos y el botón flotante. Es la única sombra del sistema.

### Named Rules
**The Flat Page Rule.** Lo que está en la página no lleva sombra; solo lo que flota encima.

## Shapes

- **Superficie:** 12 px (tarjetas, hojas, diálogos).
- **Control:** 8 px (botones, campos, selectores, filas activas).
- **Píldora:** solo chips pequeños y puntos.
- Sin franjas de color en un solo lado de una caja: la materia se marca con un punto, un chip o el relleno del bloque.

## Motion

- 150–220 ms, curva de salida `cubic-bezier(0.16, 1, 0.3, 1)`, solo opacidad y 4–8 px. Sin rebote ni escala al pulsar.
- Una vista entra con un fundido corto; no hay desfiles escalonados al volver a una pestaña.
- Movimiento reducido (sistema o ajuste "Animaciones" de la app): `animation: none` y transiciones a 0; los números que cuentan muestran el valor final.

## Components

### Buttons
- **Shape:** 8 px.
- **Primary:** relleno índigo, texto claro, 40 px (44 px en pantallas táctiles), 16 px de letra. Una sola acción principal por pantalla.
- **Outline:** hoja con borde de campo. **Ghost:** solo fondo al pasar. **Destructive:** rojo al 10 % con texto rojo.
- **Focus:** contorno sólido índigo de 2 px separado 2 px, igual en todos los controles.

### Surfaces
- Hoja sobre papel, renglón de 1 px, radio de 12 px, sin sombra. Las listas son filas con divisor dentro de una sola superficie; nunca tarjetas dentro de tarjetas.

### Inputs / Fields
- Hoja con borde de campo (≥3:1), 40/44 px, 16 px de letra (evita el zoom en iPhone). Etiqueta visible encima; el ejemplo va como "Ej.: …" y no reemplaza la etiqueta.

### Dialogs and Sheets
- Móvil: hoja inferior que se arrastra para cerrar; PC: diálogo centrado. Botón "Cerrar" de 44 px, foco atrapado y devuelto, Esc cierra.

### Toast
- Aviso de tinta al pie (sobre la barra en móvil) con "Deshacer" para borrados rápidos; dura 8 s y se pausa con el cursor o el foco.

### Navigation
- Móvil: cinco destinos iguales con icono de 22 px y etiqueta de 13 px; el activo con fondo índigo al 10 % y texto índigo.
- PC: lista vertical; el activo con fondo índigo al 10 %; atajos `1–7`.
- El destino activo vive en la URL (`?tab=`), así que Atrás y Adelante funcionan.

### Grilla del horario (signature)
Columnas por día con horas en el margen, bloques de materia con su resaltador, nombre en dos líneas, horas y salón; cruces lado a lado con la marca "Se cruza"; línea roja de la hora actual.

## Do's and Don'ts

### Do:
- **Do** usar el índigo solo para lo que se puede tocar o lo que está activo.
- **Do** marcar estados con icono y texto además del color.
- **Do** mostrar cifras con coma decimal (`fmt`) y fechas cortas comunes ("lun 3 nov", `fmtDate`).
- **Do** ofrecer "Deshacer" o una confirmación en todo borrado.

### Don't:
- **Don't** usar degradados, orbes, vidrio ni texto con degradado.
- **Don't** poner franjas de color en un solo lado de una caja.
- **Don't** usar sombras en lo que no flota, ni borde y sombra a la vez.
- **Don't** usar curvas con rebote ni escalar al pulsar.
- **Don't** escribir rótulos en MAYÚSCULAS espaciadas ni frases en monoespaciada.
- **Don't** escribir texto importante por debajo de 13 px.
