import Link from "next/link"
import { ClipboardList, Download, FileUp, House, Smartphone, Target, Timer, UserX, Users, WifiOff, type LucideIcon } from "lucide-react"
import { Brand, Week } from "@/app/components/sign-in-card"
import { APK, SIN_APK } from "@/lib/android"
import { cn, SITE_URL } from "@/lib/utils"

/* Página pública de "/" para quien no ha iniciado sesión: es lo que leen Google y quien llega por un enlace. */

const FEATURES: [LucideIcon, string, string][] = [
  [FileUp, "Arma tu horario sin cruces", "Sube el PDF o unas fotos de la oferta de horarios de tu universidad, elige materias y grupos, y compara combinaciones sin cruces: sin huecos, saliendo temprano, sin madrugar o con días libres."],
  [Target, "Calculadora de notas", "Registra cada evaluación con su porcentaje, mira tu acumulado y tu promedio ponderado por créditos, y descubre qué nota necesitas para alcanzar tu meta."],
  [ClipboardList, "Agenda de exámenes y tareas", "Exámenes, entregas, tareas y presentaciones en lista o calendario, con filtros por materia y avisos de lo que se acerca."],
  [UserX, "Control de faltas", "Lleva las faltas de cada materia con límites calculados por horas de clase o puestos a mano, para que ninguna se te pase."],
  [House, "Tu día de un vistazo", "Al abrir la app ves la clase en curso, la siguiente y lo que tienes pendiente para hoy."],
  [Timer, "Modo enfoque", "Temporizador de estudio por materia con descansos, objetivo diario, racha y resumen de la semana."],
  [Users, "Profesores y asesorías", "El contacto de cada profesor, las materias que dicta y sus horarios de asesoría."],
  [Download, "Exporta tu horario", "Pásalo a Google Calendar, Apple Calendar u Outlook con un archivo .ics, o descárgalo en PDF."],
  [WifiOff, "En el celular, también sin internet", "Instálala como app en Android, iPhone o el computador. Sin conexión ves tu última versión y los cambios se sincronizan al volver."],
]

const FAQ: [string, string][] = [
  ["¿Mi semestre es gratis?", "Sí. Es gratuita, no tiene publicidad y no vendemos tus datos."],
  ["¿Cómo armo mi horario universitario sin cruces?", "Sube el PDF o unas fotos de la oferta de horarios de tu universidad, elige las materias y los grupos que te sirven, y la app te muestra las combinaciones sin cruces ordenadas según lo que prefieras: evitar huecos, salir temprano, no madrugar o tener días libres. Todo se lee en tu dispositivo: ni el PDF ni las fotos se suben a ningún lado. Si algo no se lee con claridad, la app te lo muestra para que lo corrijas."],
  ["¿Cómo sé qué nota necesito para pasar una materia?", "Registra cada evaluación con su porcentaje. Mi semestre calcula tu acumulado y te dice qué nota necesitas en lo que falta para alcanzar la meta que te pongas."],
  ["¿Puedo pasar mi horario a Google Calendar?", "Sí. Exporta el horario y la agenda en formato .ics, compatible con Google Calendar, Apple Calendar y Outlook. El horario también se puede descargar en PDF."],
  ["¿Cómo se cuentan las faltas?", "Por materia. Puedes usar un límite calculado a partir de las horas de clase, poner un límite a mano o solo llevar la cuenta, en clases o en horas."],
  ["¿Funciona en el celular?", "Sí. Funciona en el navegador del celular y del computador, y la puedes instalar como app en Android, iPhone, Windows o Mac. Para Android hay además una app con widgets: descárgala desde esta página, ábrela al terminar y, si te lo pide, permite instalar apps desde tu navegador."],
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

export function Landing() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON_LD }} />

      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 pb-4 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-8">
        <Link href="/" aria-label="Mi semestre, inicio"><Brand /></Link>
        <Link href="/sign-in" className="rounded-xl border px-4 py-2 text-sm font-medium transition hover:bg-accent">Entrar</Link>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-20 pt-10 sm:px-8 lg:grid-cols-2 lg:pt-16">
          <div className="animate-rise">
            <p className={kicker}>Planificador universitario gratis</p>
            <h1 className="mt-3 text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl">
              Tu horario, notas y faltas de la universidad, <span className="text-muted-foreground">en un solo lugar.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted-foreground">
              Arma tu horario sin cruces desde el PDF o las fotos de la oferta de tu universidad, calcula la nota que necesitas para pasar y lleva tus exámenes y faltas al día. En el celular y en el computador.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/sign-in?modo=crear" className={primary}>Crear cuenta gratis</Link>
              <Link href="/sign-in" className={secondary}>Ya tengo cuenta</Link>
            </div>
            <a href={APK} download className={cn("mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-medium underline-offset-4 hover:underline", SIN_APK)}>
              <Smartphone aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span>Descargar la app para Android <span className="font-normal text-muted-foreground">· 0,8 MB</span></span>
            </a>
            <p className="mt-4 text-xs text-muted-foreground">Sin publicidad · No vendemos tus datos · Entra con Google o con tu correo</p>
          </div>
          <div aria-hidden className="hidden min-w-0 sm:block"><Week /></div>
        </section>

        <section aria-labelledby="funciones" className="border-t">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-8">
            <p className={kicker}>Funciones</p>
            <h2 id="funciones" className="mt-2 max-w-2xl text-3xl font-semibold tracking-tight">Todo lo que necesitas para organizar tu semestre</h2>
            <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(([Icon, title, text]) => (
                <li key={title} className="rounded-2xl border bg-card p-6 shadow-(--card-shadow)">
                  <span className="grid size-10 place-items-center rounded-xl bg-brand/10 text-brand"><Icon className="size-5" aria-hidden /></span>
                  <h3 className="mt-4 font-semibold">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="preguntas" className="border-t">
          <div className="mx-auto max-w-3xl px-4 py-20 sm:px-8">
            <p className={kicker}>Preguntas frecuentes</p>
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
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-20 sm:px-8 md:flex-row md:items-center md:justify-between">
            <h2 className="max-w-xl text-3xl font-semibold tracking-tight">Empieza el semestre con todo en orden.</h2>
            <Link href="/sign-in?modo=crear" className={primary}>Crear cuenta gratis</Link>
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
