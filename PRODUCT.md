# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

PWA instalable (Android, iPhone, Windows, Mac). Se usa sobre todo en el celular; también en PC.

## Users

Estudiantes universitarios, de 16 a 70 años, con o sin experiencia en tecnología. Público principal: pregrado en universidades de Colombia (inferido: locale `es_CO`, precios en COP, "oferta de horarios" en PDF; sin confirmar si se limita a Colombia).

Situación típica: con el celular entre clases, con prisa, a veces con una sola mano, de pie en un pasillo o en el bus. Quieren saber en segundos qué clase sigue, qué entrega se acerca, si van a pasar una materia y cuántas faltas les quedan. En el PC planean con calma: arman el horario del semestre, registran notas, revisan la agenda.

Debe poder usarla sin ayuda alguien que la abre por primera vez.

## Product Purpose

Planificador del semestre: horario, notas, agenda de evaluaciones, faltas y tiempo de estudio en un solo lugar, sincronizado entre dispositivos. Éxito: el estudiante deja la libreta y las hojas de cálculo, no se le pasa una entrega, no pierde una materia por faltas y sabe qué nota necesita para pasar.

## Positioning

- Arma el horario desde el PDF de oferta de horarios de la universidad y propone combinaciones sin cruces según preferencias (sin huecos, salir temprano, no madrugar, días libres). El PDF se procesa en el dispositivo.
- Calcula la nota que falta para pasar o para una meta, ponderando por porcentaje y créditos.
- Faltas con límites calculados desde las horas de trabajo directo (HD), en clases o en horas, con regla global y por materia.
- Gratis, sin publicidad, no vende datos.

## Operating Context

- Semestres con nombre tipo `2026-2`; cada uno guarda aparte materias, horario, notas, agenda, faltas, profesores y plan.
- Notas en escala de 0 a 5; se aprueba con 3.0. Evaluaciones con porcentaje (parciales, quices, talleres, final).
- Faltas: el reglamento suele permitir un porcentaje (20 % por defecto) de las horas de trabajo directo.
- Agenda: exámenes, tareas, entregas, presentaciones, reuniones, actividades y categorías propias.
- Enfoque: temporizador de estudio por materia con objetivo diario y racha.
- Exporta el horario a PDF e `.ics` (Google, Apple, Outlook).
- Funciona sin conexión: muestra la última versión y sincroniza al volver internet.

## Capabilities and Constraints

- Next.js 16, React 19, Tailwind 4, componentes shadcn sobre Base UI, iconos lucide-react. No agregar dependencias sin aprobación.
- Datos académicos en PostgreSQL (una fila JSON por usuario); ajustes de interfaz (tema, formato de hora, inicio de semana, densidad del horario, animaciones, pestaña inicial, eventos vencidos) en el dispositivo.
- Cuenta con correo y contraseña o Google (Better Auth).
- Navegación: barra inferior en móvil (Hoy, Horario, Enfoque, Progreso, Agenda; Faltas dentro de Progreso), riel en tablet, barra lateral en PC con atajos 1–7.
- Terminología: "Agenda" (no "Exámenes") para eventos; "Progreso" agrupa Notas y Faltas en móvil; "Armar horario" es el asistente desde PDF; "Enfoque" es el temporizador.
- Sin decidir: si el público se limita a Colombia.

## Brand Commitments

- Nombre: "Mi semestre". Parte de una familia de apps del mismo autor (Mi Espacio en rosa, Mis finanzas en latón); el acento de Mi semestre es índigo/violeta.
- Fuentes Sora (texto) y JetBrains Mono (números).
- Voz: español claro y cercano (tuteo), sin tecnicismos.

## Evidence on Hand

- Sin testimonios, cifras de uso ni prensa. No inventarlos.
- Página pública con funciones y preguntas frecuentes en `app/components/landing.tsx`.

## Product Principles

1. Lo de hoy primero: abrir la app responde "¿qué tengo ahora y qué viene?" sin tocar nada.
2. Una mano, con prisa: lo frecuente se hace con el pulgar y en pocos toques.
3. Números en los que se puede confiar: notas, faltas y cálculos claros, sin ambigüedad sobre qué significa cada cifra.
4. Nunca perder datos: borrar se confirma o se deshace; sin conexión, nada se pierde.
5. Se entiende sin manual: cada vacío dice qué hacer y ofrece el botón para hacerlo.

## Accessibility & Inclusion

WCAG 2.2 AA obligatorio en los dos temas: contraste 4.5:1 en texto y 3:1 en elementos de interfaz; texto base de 16 px; nada importante por debajo de 13 px; usable con zoom al 200 %; áreas táctiles de 44 × 44 px; todo con teclado y foco visible; nunca información solo con color (faltas al límite, notas en riesgo, eventos vencidos llevan texto o icono); respetar `prefers-reduced-motion` y el ajuste de animaciones de la app. Usuarios de hasta 70 años: letra y controles generosos.
