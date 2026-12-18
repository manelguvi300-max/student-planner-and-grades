import Link from "next/link"
import { ClipboardList, Contact, Download, FileUp, House, Layers, LayoutGrid, Smartphone, Target, Timer, UserX, Users, WifiOff, type LucideIcon } from "lucide-react"
import { Brand, Week } from "@/app/components/sign-in-card"
import { TarjetaApp } from "@/components/app-android"
import { Escaparate, Muestrario } from "@/components/bienvenida"
import { LogoMark } from "@/app/components/logo-mark"
import { APK, ARCHIVO, SIN_APK } from "@/lib/android"
import { COLORS_PALETTE } from "@/lib/horario-data"
import { cn, SITE_URL } from "@/lib/utils"

/* Página pública de "/" para quien no ha iniciado sesión: es lo que leen Google y quien llega por un enlace. */

const FEATURES: [LucideIcon, string, string][] = [
  [FileUp, "Importa tu horario o la oferta", "¿Ya inscribiste? Sube tu horario y queda armado. ¿Aún no? Sube la oferta, elige materias y grupos, y compara combinaciones sin cruces: sin huecos, saliendo temprano, sin madrugar o con días libres. Sirve el PDF oficial, un pantallazo o una foto nítida."],
  [Target, "Calculadora de notas", "Registra cada evaluación con su porcentaje y mira tu promedio de lo calificado, lo que llevas acumulado, la nota que necesitas en lo que falta y qué materias están en riesgo."],
  [ClipboardList, "Agenda de exámenes y tareas", "Exámenes, entregas, tareas y presentaciones en lista o calendario, con filtros por materia y lo más cercano primero."],
  [UserX, "Control de faltas", "Lleva las faltas de cada materia con límites calculados por horas de clase o puestos a mano, para que ninguna se te pase."],
  [House, "Tu día de un vistazo", "Al abrir la app ves la clase en curso, la siguiente y lo que tienes pendiente para hoy."],
  [Timer, "Modo enfoque", "Temporizador de estudio por materia con descansos, meta diaria, racha y resumen de la semana."],
  [Users, "Amigos y planes", "Agrega a tus amigos con un código o en grupos, compara sus horarios por día o por semana, mira quién está libre ahora y armen planes en sus horas libres. Te avisa de planes nuevos y solicitudes."],
  [Contact, "Profesores y asesorías", "El contacto de cada profesor, las materias que dicta y sus horarios de asesoría."],
  [LayoutGrid, "Widgets en Android", "Tu próxima clase, tu día, tus notas y el día de tus amigos en la pantalla de inicio, sin abrir la app."],
  [Download, "Tu horario en tu calendario", "Pásalo a Google Calendar, Apple Calendar u Outlook, o descárgalo en PDF. En Android queda en el calendario del celular."],
  [Layers, "Varios semestres", "Crea, cambia y archiva semestres; cada uno guarda aparte sus materias, notas, agenda, faltas y profesores."],
  [WifiOff, "En el celular, también sin internet", "Descarga la app de Android, o agrégala al inicio en iPhone y el computador. Sin conexión ves tu última versión y los cambios se sincronizan al volver."],
]

const FAQ: [string, string][] = [
  ["¿Mi semestre es gratis?", "Sí. Es gratuita, no tiene publicidad y no vendemos tus datos."],
  ["¿Qué puedo subir para importar mi horario?", "Tu horario ya inscrito o la oferta de materias de tu universidad, en el formato que tengas: el PDF oficial, un pantallazo o una foto. Si es foto, que sea nítida y con buena luz, donde se vean bien los días y las horas. Todo se lee en tu dispositivo."],
  ["¿Cómo armo mi horario universitario sin cruces?", "Sube la oferta de horarios de tu universidad (PDF, pantallazos o fotos), elige las materias y los grupos que te sirven, y la app te muestra las combinaciones sin cruces ordenadas según lo que prefieras: evitar huecos, salir temprano, no madrugar o tener días libres. Todo se lee en tu dispositivo: ni el PDF ni las fotos se suben a ningún lado. Si algo no se lee con claridad, la app te lo muestra para que lo corrijas."],
  ["¿Cómo sé qué nota necesito para pasar una materia?", "Registra cada evaluación con su porcentaje. Mi semestre calcula tu acumulado y te dice qué nota necesitas en lo que falta para alcanzar la meta que te pongas."],
  ["¿Puedo pasar mi horario a Google Calendar?", "Sí. Exporta el horario y la agenda en formato .ics, compatible con Google Calendar, Apple Calendar y Outlook. El horario también se puede descargar en PDF."],
  ["¿Qué puedo hacer con mis amigos?", "Agrégalos con tu código o armen un grupo. Puedes comparar sus horarios con el tuyo por día o por semana, ver quién está libre ahora y proponer planes en las horas libres que comparten."],
  ["¿Y en vacaciones?", "Pones cuándo empiezan y terminan tus clases. Fuera de esas fechas las clases se esconden y la agenda sigue para tus citas, salidas, viajes y lo que quieras. Tu horario del semestre queda a un toque."],
  ["¿Cómo se cuentan las faltas?", "Por materia. Puedes usar un límite calculado a partir de las horas de clase, poner un límite a mano o solo llevar la cuenta, en clases o en horas."],
  ["¿Funciona en el celular?", "Sí. Funciona en el navegador del celular y del computador, y la puedes agregar al inicio en iPhone, Windows o Mac. Para Android está la app oficial, con widgets: descárgala desde esta página, ábrela al terminar y, si te lo pide, permite instalar apps desde tu navegador."],
  ["¿Puedo llevar varios semestres?", "Sí. Crea, cambia y archiva semestres; cada uno guarda aparte sus materias, horario, notas, agenda, faltas y profesores."],
  ["¿Qué pasa con mis datos?", "Tus datos académicos se guardan asociados a tu cuenta. No los vendemos, no hay publicidad y puedes exportarlos o eliminar tu cuenta cuando quieras."],
]

const JSON_LD = JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", name: "Mi semestre", url: `${SITE_URL}/`, inLanguage: "es" },
    {
      "@type": "WebApplication",
      name: "Mi semestre",
      url: `${SITE_URL}/`,
      image: `${SITE_URL}/og-image.png`,
      description: "Planificador universitario gratis para armar el horario sin cruces, calcular notas y llevar exámenes y faltas.",
      applicationCategory: "EducationalApplication",
      operatingSystem: "Web, Android, iOS, Windows, macOS",
      inLanguage: "es",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "COP" },
      featureList: FEATURES.map(([, title]) => title),
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
    },
  ],
}).replace(/</g, "\\u003c")

const kicker = "text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground"
const primary =
  "inline-flex h-12 items-center justify-center rounded-xl bg-foreground px-6 font-semibold text-background transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand active:scale-[0.98]"
const secondary =
  "inline-flex h-12 items-center justify-center rounded-xl border px-6 font-medium transition hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand active:scale-[0.98]"

// Estas ya se ven arriba con su dibujo (Muestrario en celular, Escaparate en computador)
const CON_DIBUJO = new Set(["Importa tu horario o la oferta", "Calculadora de notas", "Agenda de exámenes y tareas", "Modo enfoque", "Amigos y planes", "Widgets en Android"])

/** Portada en celular: la app contestando, en el mismo orden, las tres preguntas del texto de arriba. Se ve como la app en
 *  modo oscuro (la portada en celular es de noche en los dos temas): la materia translúcida con borde de su color. */
function Celular() {
  const fila = "flex items-center justify-between gap-3 border-t border-white/10 py-4 text-left"
  const c = COLORS_PALETTE[0]
  return (
    <div aria-hidden className="mx-auto w-full max-w-sm animate-rise rounded-t-[2.5rem] border-x-[7px] border-t-[7px] border-[#2d2d36] bg-[#1b1b22] px-5 pb-6 pt-6 text-white [animation-delay:120ms]">
      <p className="text-xl font-semibold tracking-tight">Hoy</p>
      <div className="mt-3 rounded-xl border-[1.5px] p-4" style={{ background: `color-mix(in oklab, ${c.bg} 22%, #1b1b22)`, borderColor: c.border }}>
        <p className="text-[13px] font-medium text-white/75">Sigue en <span className="num">25</span> min</p>
        <p className="mt-1 text-2xl font-semibold leading-tight tracking-tight">Cálculo II</p>
        <p className="mt-1 text-sm text-white/75"><span className="num">14:00</span> a <span className="num">16:00</span>, salón B-201</p>
      </div>
      <div className={cn(fila, "mt-2 border-t-0")}>
        <p><span className="block font-semibold leading-tight">Nota que necesitas</span><span className="mt-0.5 block text-[13px] text-white/60">En el final, para pasar</span></p>
        <span className="num text-2xl font-semibold">3,3</span>
      </div>
      <div className={fila}>
        <p><span className="block font-semibold leading-tight">Faltas que te quedan</span><span className="mt-0.5 block text-[13px] text-white/60">Llevas 2 de 5</span></p>
        <span className="num text-2xl font-semibold">3</span>
      </div>
    </div>
  )
}

export function Landing() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON_LD }} />

      {/* En celular la portada es de noche, como el logo, en los dos temas */}
      <div className="portada">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 pb-4 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-8">
        <Link href="/" aria-label="Mi semestre, inicio"><span className="max-lg:hidden"><Brand /></span><span className="flex items-center gap-2.5 font-semibold lg:hidden"><LogoMark className="size-9" />Mi semestre</span></Link>
        <Link href="/sign-in" className="inline-flex items-center text-sm font-medium transition max-lg:-mr-3 max-lg:h-11 max-lg:px-3 lg:rounded-xl lg:border lg:px-4 lg:py-2 lg:hover:bg-accent">Entrar</Link>
      </header>

        <section className="mx-auto grid max-w-6xl items-center px-4 pb-10 pt-8 sm:px-8 lg:gap-12 lg:grid-cols-2 lg:pb-20 lg:pt-16">
          <div className="animate-rise max-lg:mx-auto max-lg:max-w-md max-lg:text-center">
            <p className={cn(kicker, "max-lg:hidden")}>Planificador universitario gratis</p>
            <h1 className="mt-3 text-4xl font-semibold leading-[1.08] tracking-tight text-balance max-lg:mt-0 max-lg:leading-[1.12] lg:text-5xl lg:text-wrap">
              Tu horario, notas y faltas de la universidad, <span className="lg:text-muted-foreground">en un solo lugar.</span>
            </h1>
            <p className="mt-4 text-pretty text-muted-foreground lg:hidden">Abre la app y sabes qué clase sigue, qué nota necesitas y cuántas faltas te quedan.</p>
            <p className="mt-5 max-w-xl text-lg text-muted-foreground max-lg:hidden">
              Importa tu horario o la oferta de tu universidad desde el PDF, un pantallazo o una foto, calcula la nota que necesitas para pasar, lleva tus exámenes y faltas al día y organízate con tus amigos. En el celular y en el computador.
            </p>
            <div className="mt-8 flex flex-wrap gap-3 max-lg:mt-7">
              <Link href="/sign-in?modo=crear" className={cn(primary, "max-lg:w-full")}>Crear cuenta gratis</Link>
              <Link href="/sign-in" className={cn(secondary, "max-lg:hidden")}>Ya tengo cuenta</Link>
            </div>
            <a href={APK} download={ARCHIVO} className={cn("mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-medium underline-offset-4 hover:underline max-lg:hidden", SIN_APK)}>
              <Smartphone aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span>Descargar la app para Android <span className="font-normal text-muted-foreground">· 1 MB</span></span>
            </a>
            <p className="mt-4 text-xs text-muted-foreground max-lg:hidden">Sin publicidad · No vendemos tus datos · Entra con Google o con tu correo</p>
          </div>
          <div aria-hidden className="hidden min-w-0 lg:block"><Week /></div>
        </section>
        <div className="px-6 lg:hidden"><Celular /></div>
      </div>

      <main className="max-lg:relative max-lg:bg-background max-lg:pt-6">
        <div className="mx-auto max-w-xl px-4 sm:px-8 lg:hidden">
          <TarjetaApp />
        </div>

        <section aria-labelledby="funciones" className="lg:border-t">
          <div className="mx-auto max-w-6xl px-4 py-20 max-lg:py-12 sm:px-8">
            <p className={cn(kicker, "max-lg:hidden")}>Funciones</p>
            <h2 id="funciones" className="mt-2 max-w-2xl text-3xl font-semibold tracking-tight">Todo lo que necesitas para organizar tu semestre</h2>
            <div className="-mx-4 mt-6 sm:-mx-8 lg:hidden"><Muestrario /></div>
            <div className="mt-14 hidden lg:block"><Escaparate /></div>
            <h3 className="mt-24 text-xl font-semibold tracking-tight max-lg:hidden">Y además</h3>
            <ul className="mt-6 grid gap-4 max-lg:mt-8 max-lg:gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.filter(([, title]) => !CON_DIBUJO.has(title)).map(([Icon, title, text]) => (
                <li key={title} className="max-lg:grid max-lg:grid-cols-[auto_1fr] max-lg:gap-x-4 lg:rounded-2xl lg:border lg:bg-card lg:p-6 lg:shadow-(--card-shadow)">
                  <span className="grid size-10 place-items-center rounded-xl bg-brand/10 text-brand max-lg:row-span-2 max-lg:size-6 max-lg:bg-transparent"><Icon className="size-5" aria-hidden /></span>
                  <h3 className="font-semibold lg:mt-4">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground max-lg:mt-1">{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="preguntas" className="border-t">
          <div className="mx-auto max-w-3xl px-4 py-20 sm:px-8">
            <p className={cn(kicker, "max-lg:hidden")}>Preguntas frecuentes</p>
            <h2 id="preguntas" className="mt-2 text-3xl font-semibold tracking-tight">Lo que suelen preguntar</h2>
            <div className="mt-8 divide-y rounded-2xl border bg-card shadow-(--card-shadow)">
              {FAQ.map(([q, a]) => (
                <details key={q} className="group px-5 py-4 [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                    {q}
                    <span aria-hidden className="text-xl leading-none text-muted-foreground transition group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-20 max-lg:py-14 sm:px-8 md:flex-row md:items-center md:justify-between">
            <h2 className="max-w-xl text-3xl font-semibold tracking-tight">Empieza el semestre con todo en orden.</h2>
            <Link href="/sign-in?modo=crear" className={cn(primary, "max-lg:w-full")}>Crear cuenta gratis</Link>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-8 text-xs text-muted-foreground sm:px-8">
          <p>© {new Date().getFullYear()} Mi semestre</p>
          <nav aria-label="Documentos legales" className="flex gap-4">
            <a href="/privacidad.html" className="hover:text-foreground">Privacidad</a>
            <a href="/terminos.html" className="hover:text-foreground">Términos</a>
          </nav>
        </div>
      </footer>
    </>
  )
}
