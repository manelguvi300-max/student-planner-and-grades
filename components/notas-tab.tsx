"use client"

import { useEffect, useId, useRef, useState } from "react"
import { AlertTriangle, BookOpen, CheckCircle2, ChevronDown, ChevronRight, CircleAlert, EyeOff, Hash, Pencil, Percent, Plus, RotateCcw, SlidersHorizontal, Target, Trash2, Type } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Ring } from "@/components/ui/ring"
import { CountUp } from "@/components/ui/count-up"
import { FieldGroup, FieldRow, BARE } from "@/components/ui/field-group"
import { SubjectPicker } from "@/components/subject-picker"
import { MateriasVisibles } from "@/components/materias-opciones"
import { Fab } from "@/components/fab"
import { useToast } from "@/components/toast"
import { useSheetBack } from "@/lib/use-sheet-back"
import { cn, fmt as fmtN, numFmt, reveal, revealFromUrl } from "@/lib/utils"
import { useWide } from "@/lib/use-wide"
import { useSettings } from "@/lib/settings"
import { trackGrade } from "@/lib/actividad"
import {
  PASSING_GRADE,
  absenceStatus,
  averageOf,
  countsInAverage,
  generalRule,
  isSideActivity,
  goalPlan,
  gradeStatus,
  coveredWeight,
  accumulatedPoints,
  type Absence,
  type Subject,
  type Grade,
  type SubjectConfig,
} from "@/lib/horario-data"

type GradesMap = Record<string, Grade[]>

type Props = {
  subjects: Subject[]
  grades: GradesMap
  setGrades: React.Dispatch<React.SetStateAction<GradesMap>>
  absences: Absence[]
  subjectConfigs: Record<string, SubjectConfig>
  setSubjectConfigs: React.Dispatch<React.SetStateAction<Record<string, SubjectConfig>>>
  hiddenSubjects: string[]
  onToggleHidden: (subjectId: string) => void
  /** Abre Mis materias; con una materia, su ficha */
  onGoMaterias: (subjectId?: string) => void
  /** Abre «Créditos y promedio» */
  onPromedio: () => void
}

/** Nota con dos decimales y coma: 3,12 */
const fmt = (n: number) => fmtN(n, 2)
/** Lo que se necesita se redondea hacia arriba: con 2,93 por delante, mostrar 2,9 haría perder la materia. */
const up = (n: number) => Math.ceil(n * 100 - 1e-6) / 100
/** Nota de una evaluación tal como se escribió: 3,5 o 3,45 */
const nota = (n: number) => numFmt("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 2 }).format(n)
/** Porcentaje sin ceros de más: 20 o 12,5 */
const pctN = (n: number) => numFmt("es-CO", { maximumFractionDigits: 2 }).format(n)

type Tone = "bad" | "warn" | "ok" | "good" | "none"
const TONE: Record<Tone, { icon?: React.ComponentType<{ className?: string }>; text: string; iconClass?: string }> = {
  bad: { icon: CircleAlert, text: "font-medium text-destructive" },
  warn: { icon: AlertTriangle, text: "font-medium text-warning" },
  ok: { text: "text-muted-foreground" },
  good: { icon: CheckCircle2, text: "text-muted-foreground", iconClass: "text-success" },
  none: { text: "text-muted-foreground" },
}
const GRADE: Record<Tone, string> = { bad: "text-destructive", warn: "text-warning", ok: "", good: "", none: "" }
const RANK: Record<Tone, number> = { bad: 0, warn: 1, ok: 2, good: 3, none: 4 }

/** Cómo va una materia frente al 3,0, en palabras (el color solo acompaña). Mismo criterio de riesgo que en Hoy. */
function verdictOf(grades: Grade[]): { tone: Tone; text: string } {
  const p = gradeStatus(grades)
  switch (p.state) {
    case "none": return { tone: "none", text: "Sin notas aún" }
    case "out": return { tone: "bad", text: `Ya no alcanza el ${fmtN(PASSING_GRADE)}` }
    case "lost": return { tone: "bad", text: `Terminó en ${fmt(p.points)}: no aprobó` }
    case "done": return { tone: "good", text: `Aprobada con ${fmt(p.points)}` }
    case "secured": return { tone: "good", text: `Ya tienes el ${fmtN(PASSING_GRADE)} asegurado` }
    // bajo la mínima en lo calificado: hace falta más que la mínima en lo que queda
    case "risk": return { tone: "warn", text: `En riesgo: necesitas ${fmt(up(p.needed))} en el ${pctN(p.remaining)} % que falta` }
    default: return { tone: "ok", text: `Necesitas sacar ${fmt(up(p.needed))}` }
  }
}

export function NotasTab({ subjects, grades, setGrades, absences, subjectConfigs, setSubjectConfigs, hiddenSubjects, onToggleHidden, onGoMaterias, onPromedio }: Props) {
  const wide = useWide()
  const cols = useWide(1280) ? 3 : 2 // PC grande: tres columnas de tarjetas
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const toggleExpanded = (id: string) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }))

  const lostByAbsences = (s: Subject) =>
    absenceStatus(subjectConfigs[s.id], generalRule(s, subjectConfigs), absences.filter((a) => a.subjectId === s.id)).cancelled
  const info = (s: Subject) => {
    const v = verdictOf(grades[s.id] ?? [])
    return lostByAbsences(s) ? { ...v, gradeTone: v.tone, tone: "bad" as Tone, text: "Perdida por faltas", lost: true } : { ...v, gradeTone: v.tone, lost: false }
  }

  // Lo que necesita atención va primero. El orden se fija al abrir Notas: así una materia no salta de lugar mientras le agregas notas.
  const [order] = useState(() => [...subjects].sort((a, b) => RANK[info(a).tone] - RANK[info(b).tone]).map((s) => s.id))
  const pos = (id: string) => { const i = order.indexOf(id); return i < 0 ? order.length : i }

  const visibleSubjects = subjects.filter((s) => !hiddenSubjects.includes(s.id)).sort((a, b) => pos(a.id) - pos(b.id))
  const hiddenSubjectsList = subjects.filter((s) => hiddenSubjects.includes(s.id))
  // las actividades que no cuentan van aparte, al final, y no entran en el resumen
  const main = visibleSubjects.filter((s) => !isSideActivity(s))
  const activities = visibleSubjects.filter(isSideActivity)

  // Cifra principal: el promedio de las notas acumuladas (por créditos o simple, según Ajustes); lo calificado va como dato secundario
  const { settings } = useSettings()
  const { avg, graded, weighted } = averageOf(subjects, grades, settings.average === "creditos", hiddenSubjects)
  const infos = main.map(info)
  const gradeRisk = infos.filter((i) => i.gradeTone === "bad" || i.gradeTone === "warn").length
  const lost = infos.filter((i) => i.lost).length

  // «+ Nueva nota» (abajo, en el celular): primero se elige la materia
  const toast = useToast()
  const [quick, setQuick] = useState({ open: false, subjectId: "" })
  const quickGrades = grades[quick.subjectId] ?? []
  const left = (id: string) => 100 - coveredWeight(grades[id] ?? [])
  function addQuick(v: { name: string; score: number; weight: number }) {
    const sid = quick.subjectId
    const g: Grade = { id: crypto.randomUUID(), ...v }
    setGrades((prev) => ({ ...prev, [sid]: [...(prev[sid] ?? []), g] }))
    trackGrade(g.id)
    setQuick((q) => ({ ...q, open: false }))
    if (hiddenSubjects.includes(sid)) onToggleHidden(sid)
    setExpanded((prev) => ({ ...prev, [sid]: true }))
    reveal(sid)
    toast(`Nota agregada en ${subjects.find((s) => s.id === sid)?.name ?? "la materia"}.`,
      () => setGrades((prev) => ({ ...prev, [sid]: (prev[sid] ?? []).filter((x) => x.id !== g.id) })))
  }

  // Al llegar desde Hoy (?ver=<materia>): abre esa materia y la resalta. Una sola vez (en desarrollo React repite los efectos).
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    const id = new URL(window.location.href).searchParams.get("ver")
    if (!id || !subjects.some((s) => s.id === id)) return
    if (hiddenSubjects.includes(id)) onToggleHidden(id)
    setExpanded((prev) => ({ ...prev, [id]: true }))
    revealFromUrl()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // solo al abrir Notas

  if (subjects.length === 0) {
    return (
      <section className="rounded-xl border bg-card px-6 py-12 text-center">
        <h2 className="text-xl font-semibold">Aún no tienes materias</h2>
        <p className="mx-auto mt-2 max-w-md text-muted-foreground">
          Crea tus materias y aquí llevarás sus notas: cuánto llevas y cuánto necesitas para aprobar.
        </p>
        <Button onClick={() => onGoMaterias()} className="mt-6 h-12 px-5 text-base"><Plus className="size-5" />Crear mis materias</Button>
      </section>
    )
  }

  function hide(s: Subject) {
    const out = countsInAverage(s, hiddenSubjects) && !countsInAverage(s, [s.id])
    onToggleHidden(s.id)
    toast(`${s.name} ya no se ve en Notas${out ? " ni cuenta en tu promedio" : ""}.`, () => onToggleHidden(s.id))
  }

  const card = (s: Subject) => (
    <SubjectGrades
      key={s.id}
      subject={s}
      verdict={info(s)}
      counts={countsInAverage(s, hiddenSubjects)}
      grades={grades[s.id] ?? []}
      setGrades={setGrades}
      expanded={expanded[s.id] ?? false}
      onToggle={() => toggleExpanded(s.id)}
      onHide={() => hide(s)}
      onEdit={() => onGoMaterias(s.id)}
      goal={subjectConfigs[s.id]?.goal ?? PASSING_GRADE}
      onGoal={(g) => setSubjectConfigs((prev) => ({ ...prev, [s.id]: { ...prev[s.id], goal: g } }))}
    />
  )

  // Móvil: una lista. PC: dos columnas independientes (izquierda, derecha, izquierda…) para que al abrir una no se estire la de al lado.
  const cards = (list: Subject[]) => list.length > 0 && <>
    {wide !== true && <div className="stagger rows sm:hidden">{list.map(card)}</div>}
    {wide !== false && <div className={cn("hidden gap-4 sm:grid sm:items-start", cols === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
      {Array.from({ length: cols }, (_, c) => <div key={c} className="stagger space-y-4">{list.filter((_, i) => i % cols === c).map(card)}</div>)}
    </div>}
  </>

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-semibold tracking-tight max-lg:sr-only">Notas</h2>
      {graded === null || avg === null ? (
        <section className="surface rounded-xl border bg-card p-4 sm:p-6">
          <h2 className="text-xl font-semibold tracking-tight">Aún no tienes notas</h2>
          <p className="mt-1 text-muted-foreground">Toca una materia de abajo y agrega su primera nota: aquí verás tu promedio y cuánto necesitas para aprobar.</p>
        </section>
      ) : (
        // Dos líneas: el promedio y cómo van las materias. Tocarla muestra de dónde sale la cifra.
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-4 rounded-xl tight:flex-wrap tight:justify-between [&::-webkit-details-marker]:hidden">
            {/* la cifra es el acumulado ponderado (cada nota por su porcentaje): no infla cómo vas. El anillo se llena hasta
                ahí (sobre 5); el color dice si vas aprobando lo calificado, porque el acumulado queda bajo 3,0 casi todo el semestre */}
            {/* 76 px: la cifra con dos decimales («4,03», 46 px) queda con ~9 px de aire a cada lado; con 64 quedaba con 3 */}
            <Ring value={avg / 5} size={76} stroke={6} className={graded >= PASSING_GRADE ? "text-success" : "text-warning"}>
              <CountUp value={avg} decimals={2} className="text-lg font-semibold" />
            </Ring>
            <span className="min-w-0 flex-1 tight:order-last tight:basis-full">
              <span className="block text-2xl font-semibold tracking-tight">Tu promedio</span>
              <span className="mt-0.5 block text-muted-foreground">
                {[
                  lost > 0 && <span key="l" className="font-medium text-destructive">{lost} perdida{lost === 1 ? "" : "s"}</span>,
                  gradeRisk > 0 && <span key="r" className={lost ? undefined : "font-medium text-warning"}>{gradeRisk} en riesgo</span>,
                ].filter(Boolean).reduce<React.ReactNode[]>((acc, el, i) => (i ? [...acc, " · ", el] : [el]), [])}
                {lost === 0 && gradeRisk === 0 && "Ninguna materia en riesgo"}
              </span>
              <span className="mt-0.5 block text-sm text-muted-foreground">Acumulado de 5 · de lo calificado <span className="num">{fmt(graded)}</span></span>
            </span>
            <ChevronDown aria-hidden className="size-5 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <div className="mt-3 space-y-1 text-sm text-muted-foreground">
            <p>
              <b className="num font-semibold text-foreground">{fmt(avg)}</b> es tu promedio acumulado{weighted ? ", por créditos" : ""}: cada nota cuenta según su porcentaje (un 2 que vale 30 % suma 0,6) y lo que aún no te califican cuenta como 0. Sube con cada nota y al final es tu promedio del semestre.
            </p>
            <p>
              <b className="num font-semibold text-foreground">{fmt(graded)}</b> es tu promedio de lo que ya te calificaron: si sigues igual, en eso terminarías. Con todo calificado, las dos cifras son iguales.
            </p>
            <p>Una materia está en riesgo si vas por debajo de {fmtN(PASSING_GRADE)} en lo calificado: en lo que falta necesitarías más de {fmtN(PASSING_GRADE)}.</p>
            <Button type="button" variant="outline" onClick={onPromedio} className="mt-2 h-11 text-foreground"><SlidersHorizontal className="size-4" />Elegir qué cuenta y sus créditos</Button>
          </div>
        </details>
      )}

      {cards(main)}
      {activities.length > 0 && (
        <section aria-labelledby="notas-actividades" className="space-y-2">
          <h2 id="notas-actividades" className="px-1 text-sm text-muted-foreground"><span className="font-semibold text-foreground">Actividades</span> · no cuentan para tu promedio</h2>
          {cards(activities)}
        </section>
      )}

      <MateriasVisibles where="Notas" subjects={subjects} hidden={hiddenSubjects} onToggle={onToggleHidden}
        note="Apaga las que no quieras ver aquí. Sus notas siguen guardadas, pero no cuentan en tu promedio mientras estén ocultas." />

      <Fab label="Nueva nota" onClick={() => setQuick({ open: true, subjectId: visibleSubjects.length === 1 ? visibleSubjects[0].id : "" })} />
      <GradeSheet
        open={quick.open}
        isNew
        grade={null}
        subjectName="Elige la materia y escribe la nota."
        maxWeight={left(quick.subjectId)}
        fallbackName={`Nota ${quickGrades.length + 1}`}
        picker={{
          subjects: [...visibleSubjects, ...hiddenSubjectsList],
          value: quick.subjectId,
          onChange: (id) => setQuick((q) => ({ ...q, subjectId: id })),
          hint: (s) => (left(s.id) > 0 ? "" : "completa"),
        }}
        onClose={() => setQuick((q) => ({ ...q, open: false }))}
        onSave={addQuick}
        onDelete={() => {}}
      />
    </div>
  )
}

function SubjectGrades({
  subject,
  verdict,
  grades,
  setGrades,
  expanded,
  onToggle,
  counts,
  onHide,
  onEdit,
  goal,
  onGoal,
}: {
  subject: Subject
  verdict: { tone: Tone; gradeTone: Tone; text: string; lost: boolean }
  grades: Grade[]
  setGrades: React.Dispatch<React.SetStateAction<GradesMap>>
  expanded: boolean
  onToggle: () => void
  counts: boolean
  onHide: () => void
  onEdit: () => void
  goal: number
  onGoal: (goal: number) => void
}) {
  const subjectId = subject.id
  const bodyId = useId()
  // La hoja de agregar/editar se mantiene montada: al cerrarse solo cambia `open`, así no parpadea al salir.
  const [sheet, setSheet] = useState<{ open: boolean; id: string | null }>({ open: false, id: null })
  const editing = sheet.id ? grades.find((g) => g.id === sheet.id) ?? null : null

  const usedWeight = coveredWeight(grades)
  const remainingWeight = 100 - usedWeight

  function save(v: { name: string; score: number; weight: number }) {
    if (editing) {
      setGrades((prev) => ({ ...prev, [subjectId]: (prev[subjectId] ?? []).map((g) => (g.id === editing.id ? { ...g, ...v } : g)) }))
    } else {
      const id = crypto.randomUUID()
      setGrades((prev) => ({ ...prev, [subjectId]: [...(prev[subjectId] ?? []), { id, ...v }] }))
      trackGrade(id)
    }
    setSheet((s) => ({ ...s, open: false }))
  }

  function remove() {
    if (!editing) return
    setGrades((prev) => ({ ...prev, [subjectId]: (prev[subjectId] ?? []).filter((g) => g.id !== editing.id) }))
    setSheet((s) => ({ ...s, open: false }))
  }

  const tone = TONE[verdict.tone]
  // nota acumulada: lo ya ganado sobre 5 (lo que falta calificar cuenta como 0); con todo calificado, es la nota final
  const acc = coveredWeight(grades) > 0 ? accumulatedPoints(grades) : null

  // La meta, en una línea; el simulador completo solo se abre si lo pides
  const [goalOpen, setGoalOpen] = useState(false)
  const plan = grades.length > 0 ? goalPlan(grades, goal) : null
  const goalLine = !plan ? ""
    : plan.state === "open" ? `Meta ${fmtGoal(goal)}: necesitas ${fmt(up(plan.needed))} en el ${pctN(plan.remaining)} % que falta`
    : plan.state === "secured" ? `Meta ${fmtGoal(goal)}: ya la tienes asegurada`
    : plan.state === "out" ? `Meta ${fmtGoal(goal)}: ya no alcanza (lo máximo es ${fmt(plan.maxPossible)})`
    : plan.state === "done" ? `Terminaste en ${fmt(plan.points)}: cumpliste tu meta`
    : `Terminaste en ${fmt(plan.points)}, por debajo de tu meta`

  return (
    <div className="bg-card sm:overflow-hidden sm:rounded-xl sm:border sm:shadow-[var(--card-shadow)]">
      {/* Desde tablet, todas las tarjetas cerradas miden lo mismo: la altura de un nombre de dos líneas (más se corta) y
          el estado en una sola línea, con todo centrado. En rem: crece igual que la letra si la agrandan. */}
      <h3>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-controls={bodyId}
          data-ver={subjectId}
          className="lift flex min-h-[4.5rem] w-full items-center gap-3 px-4 py-3 text-left sm:h-[5.875rem]"
        >
          <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: subject.border }} />
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 font-semibold leading-snug hyphens-auto">{subject.name}</span>
            <span className={cn("mt-0.5 block text-sm sm:truncate", tone.text)}>
              {tone.icon && <tone.icon aria-hidden className={cn("mr-1.5 inline size-4 align-[-3px]", tone.iconClass)} />}{verdict.text}
              {!counts && !subject.extra && <span className="font-normal text-muted-foreground"> · no cuenta</span>}
            </span>
          </span>
          {acc !== null && (
            // la nota acumulada (sobre 5); con dos decimales, como «Aprobada con 3,34»
            <span className={cn("num shrink-0 text-xl font-semibold", GRADE[verdict.gradeTone])}><span className="sr-only">Acumulado </span>{fmt(acc)}</span>
          )}
          <ChevronDown aria-hidden className={cn("size-5 shrink-0 text-muted-foreground transition-transform duration-200", expanded && "rotate-180")} />
        </button>
      </h3>

      {/* Cuerpo plegable; cerrado no recibe foco (inert) */}
      <div id={bodyId} inert={!expanded} className={cn("grid transition-[grid-template-rows] duration-200 ease-out-soft", expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div className="overflow-hidden">
          <div className="space-y-4 border-t p-4">
            {verdict.lost && (
              <p className="flex gap-2 rounded-lg bg-destructive/10 px-3 py-2.5 text-sm">
                <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
                <span>Pasaste el máximo de faltas de esta materia, así que no cuenta como aprobada aunque tus notas alcancen.</span>
              </p>
            )}

            {/* Evaluaciones primero (es lo del día a día): tocar una fila la edita; agregar abre la misma hoja */}
            <section>
              <h4 className="mb-1 text-sm font-semibold">Evaluaciones</h4>
              {grades.length > 0 && (
                <ul className="divide-y divide-border/60">
                  {grades.map((g) => (
                    <li key={g.id}>
                      <button
                        type="button"
                        onClick={() => setSheet({ open: true, id: g.id })}
                        aria-label={`Editar ${g.name}: ${nota(g.score)}, vale ${pctN(g.weight)} %`}
                        className="group -mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-2.5 text-left transition active:bg-foreground/[0.05] hover:bg-foreground/[0.03]"
                      >
                        <span className="num grid h-10 w-14 shrink-0 place-items-center rounded-xl bg-foreground/[0.07] text-base font-semibold">
                          {nota(g.score)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{g.name}</span>
                          <span className="block text-sm text-muted-foreground">
                            Vale {pctN(g.weight)} % · aporta {fmt((g.score * g.weight) / 100)}
                            {g.score < PASSING_GRADE && <span className="text-destructive"> · bajo {fmtN(PASSING_GRADE)}</span>}
                          </span>
                        </span>
                        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {grades.length === 0 ? (
                <div className="space-y-3 py-3 text-center">
                  <p className="text-muted-foreground">Agrega la primera nota para ver cuánto necesitas.</p>
                  <Button onClick={() => setSheet({ open: true, id: null })} className="h-11 w-full"><Plus className="size-4" />Agregar la primera nota</Button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setSheet({ open: true, id: null })}
                  disabled={remainingWeight <= 0}
                  className="-mx-2 mt-1 flex w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-2.5 text-left font-medium transition active:bg-foreground/[0.05] enabled:hover:bg-foreground/[0.03] disabled:opacity-60"
                >
                  <span className="grid h-10 w-14 shrink-0 place-items-center rounded-xl border border-dashed border-foreground/30 text-brand"><Plus className="size-4" /></span>
                  <span className="flex-1">{remainingWeight > 0 ? "Agregar nota" : "Ya asignaste el 100 %"}</span>
                  {remainingWeight > 0 && <span className="text-sm font-normal text-muted-foreground">queda {pctN(remainingWeight)} %</span>}
                </button>
              )}
            </section>

            {/* Meta: una línea; «Probar» abre el simulador */}
            {plan && (
              <section className="rounded-lg border">
                <button type="button" onClick={() => setGoalOpen((o) => !o)} aria-expanded={goalOpen} aria-controls={`${bodyId}-goal`}
                  className="lift flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left">
                  <Target aria-hidden className="size-4 shrink-0 text-brand" />
                  <span className="min-w-0 flex-1 text-sm">{goalOpen ? <b className="font-semibold">Meta y simulador</b> : goalLine}</span>
                  <span className="shrink-0 text-sm font-medium text-muted-foreground">{goalOpen ? "Cerrar" : "Probar"}</span>
                  <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", goalOpen && "rotate-180")} />
                </button>
                {goalOpen && (
                  <div id={`${bodyId}-goal`} className="animate-fade-in border-t p-3">
                    <GoalPanel grades={grades} goal={goal} onGoal={onGoal} />
                  </div>
                )}
              </section>
            )}

            <div className="-mx-1 flex flex-wrap items-center justify-between gap-x-2 border-t pt-2 text-sm text-muted-foreground">
              <button type="button" onClick={onEdit} className="inline-flex h-11 items-center gap-2 rounded-lg px-1 transition hover:text-foreground">
                <Pencil aria-hidden className="size-4" />{subject.extra ? "Editar actividad" : "Editar materia"}
              </button>
              <button type="button" onClick={onHide} className="inline-flex h-11 items-center gap-2 rounded-lg px-1 transition hover:text-foreground">
                <EyeOff aria-hidden className="size-4" />Ocultar aquí
              </button>
            </div>
          </div>
        </div>
      </div>

      <GradeSheet
        open={sheet.open}
        isNew={sheet.id === null}
        grade={editing}
        subjectName={subject.name}
        maxWeight={remainingWeight + (editing?.weight ?? 0)}
        fallbackName={`Nota ${grades.length + 1}`}
        onClose={() => setSheet((s) => ({ ...s, open: false }))}
        onSave={save}
        onDelete={remove}
      />
    </div>
  )
}

/** Hoja para agregar o editar una nota: dos números grandes, un atajo para «el resto» y cuánto aporta a la nota final. */
function GradeSheet({ open, isNew, grade, subjectName, maxWeight, fallbackName, picker, onClose, onSave, onDelete }: {
  open: boolean
  isNew: boolean
  grade: Grade | null
  subjectName: string
  maxWeight: number
  fallbackName: string
  /** Desde «+ Nueva nota»: la hoja pide también la materia */
  picker?: { subjects: Subject[]; value: string; onChange: (id: string) => void; hint: (s: Subject) => string }
  onClose: () => void
  onSave: (v: { name: string; score: number; weight: number }) => void
  onDelete: () => void
}) {
  const [gName, setGName] = useState("")
  const [score, setScore] = useState("")
  const [weight, setWeight] = useState("")
  const [error, setError] = useState("")
  const [confirm, setConfirm] = useState(false)
  useSheetBack(open, onClose)

  // Cada vez que se abre arranca con los datos de la nota (o vacío si es nueva)
  useEffect(() => {
    if (!open) return
    setGName(grade?.name ?? ""); setScore(grade ? String(grade.score).replace(".", ",") : ""); setWeight(grade ? String(grade.weight).replace(".", ",") : "")
    setError(""); setConfirm(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, grade?.id])

  const s = Number(score.replace(",", "."))
  const w = Number(weight.replace(",", "."))
  const scoreOk = score.trim() !== "" && Number.isFinite(s) && s >= 0 && s <= 5
  const weightOk = weight.trim() !== "" && Number.isFinite(w) && w > 0 && w <= maxWeight
  const maxLabel = pctN(maxWeight)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (picker && !picker.value) return setError("Elige la materia.")
    if (!scoreOk) return setError("La nota va de 0 a 5.")
    if (!(Number.isFinite(w) && w > 0)) return setError("Indica cuánto vale (mayor que 0 %).")
    if (w > maxWeight) return setError(`Solo queda ${maxLabel} % por asignar.`)
    onSave({ name: gName.trim() || fallbackName, score: Math.round(s * 100) / 100, weight: Math.round(w * 100) / 100 })
  }

  const fmt = (n?: number) => (n === undefined ? "" : String(n).replace(".", ","))
  const dirty = open && (gName !== (grade?.name ?? "") || score !== fmt(grade?.score) || weight !== fmt(grade?.weight))
  const num = cn(BARE, "w-16 text-right text-lg font-semibold tabular-nums")
  const sub = picker && picker.subjects.find((x) => x.id === picker.value)

  return (
    <Dialog open={open} dirty={dirty} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="gap-5 sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{isNew ? "Nueva nota" : "Editar nota"}</DialogTitle>
          <DialogDescription>{subjectName}</DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          <FieldGroup>
            {picker && (
              <FieldRow icon={sub ? <span className="size-3.5 rounded-full" style={{ backgroundColor: sub.bg, boxShadow: `0 0 0 1.5px ${sub.border}` }} /> : <BookOpen />}>
                <SubjectPicker bare id="grade-subject" subjects={picker.subjects} value={picker.value} hint={picker.hint}
                  onChange={(id) => { picker.onChange(id); setError("") }} invalid={!!error && !picker.value} />
              </FieldRow>
            )}
            <FieldRow icon={<Type />}>
              <Input id="grade-name" value={gName} onChange={(e) => setGName(e.target.value)} aria-label="Nombre de la nota" placeholder={`Nombre: ${fallbackName}`} maxLength={40} className={BARE} />
            </FieldRow>
            <FieldRow icon={<Hash />} label="Nota" htmlFor="grade-score">
              <span className="flex items-center gap-2">
                <Input id="grade-score" value={score} onChange={(e) => { setScore(e.target.value); setError("") }} placeholder="3,5" inputMode="decimal" enterKeyHint="next" maxLength={4}
                  aria-invalid={!!error && !scoreOk} aria-describedby="grade-score-h" className={num} />
                <span id="grade-score-h" className="text-muted-foreground">de 0 a 5</span>
              </span>
            </FieldRow>
            <FieldRow icon={<Percent />} label="Vale" htmlFor="grade-weight">
              <span className="flex items-center gap-2">
                <Input id="grade-weight" value={weight} onChange={(e) => { setWeight(e.target.value); setError("") }} placeholder="20" inputMode="decimal" enterKeyHint="done" maxLength={5}
                  aria-invalid={!!error && scoreOk && !weightOk} aria-describedby="grade-weight-h" className={num} />
                <span id="grade-weight-h" className="text-muted-foreground">%</span>
              </span>
            </FieldRow>
          </FieldGroup>

          <p aria-live="polite" className={cn("min-h-6 text-sm", error ? "font-medium text-destructive" : "text-muted-foreground")}>
            {error || (picker && !picker.value ? "" : scoreOk && weightOk ? <>Aporta <b className="num text-foreground">{fmt((s * w) / 100)}</b> a tu nota final.</> : `Queda ${maxLabel} % por asignar en esta materia.`)}
          </p>

          <div className="sheet-actions flex items-center gap-2">
            {!isNew && (confirm ? (
              <>
                <span className="mr-auto text-sm">¿Eliminar esta nota?</span>
                <Button type="button" variant="ghost" onClick={() => setConfirm(false)}>No</Button>
                <Button type="button" variant="destructive" onClick={onDelete}>Eliminar</Button>
              </>
            ) : (
              <>
                <Button type="button" variant="ghost" onClick={() => setConfirm(true)} className="mr-auto text-destructive hover:text-destructive"><Trash2 className="size-4" />Eliminar</Button>
                <Button type="submit">Guardar</Button>
              </>
            ))}
            {isNew && (
              <>
                <Button type="button" variant="ghost" onClick={onClose} className="ml-auto">Cancelar</Button>
                <Button type="submit">Agregar nota</Button>
              </>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const fmtGoal = (n: number) => fmtN(n, Number.isInteger(n * 10) ? 1 : 2)
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** Número que se desliza hasta su nuevo valor (sin empezar de cero). */
function useTween(target: number, ms = 240) {
  const [v, setV] = useState(target)
  const from = useRef(target)
  useEffect(() => {
    const a = from.current
    if (a === target) return
    const start = performance.now()
    let raf = 0
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / ms)
      const cur = a + (target - a) * (1 - Math.pow(1 - k, 3))
      from.current = cur
      setV(cur)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return v
}

const EASE = "ease-[cubic-bezier(0.22,1,0.36,1)]"

/**
 * Meta de nota y simulador en un solo panel: un campo para la meta, una cifra grande que responde
 * («Necesitas…» o, al simular, «Quedarías en…») y una barra 0–5 donde se arrastra el punto para probar escenarios.
 */
function GoalPanel({ grades, goal, onGoal }: { grades: Grade[]; goal: number; onGoal: (g: number) => void }) {
  const inputId = useId()
  const plan = goalPlan(grades, goal)
  const { points, remaining, maxPossible } = plan
  const part = remaining / 100 // fracción de la nota que aún no se califica
  const [sim, setSim] = useState<number | null>(null) // nota que se simula en lo que falta (0–5); null = lo necesario para la meta
  const [draft, setDraft] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const [mounted, setMounted] = useState(false)
  const trackRef = useRef<HTMLDivElement>(null)
  useEffect(() => { const id = requestAnimationFrame(() => setMounted(true)); return () => cancelAnimationFrame(id) }, [])

  const guess = sim ?? (part > 0 ? clamp((goal - points) / part, 0, 5) : 0)
  const result = points + part * guess
  const hit = result >= goal - 1e-9
  const simulating = sim !== null && part > 0
  const pct = (v: number) => `${(clamp(v, 0, 5) / 5) * 100}%`
  const remainingLabel = `${pctN(remaining)} %`

  // Vibración corta al cruzar la meta arrastrando
  const wasHit = useRef(hit)
  useEffect(() => {
    if (drag && hit && !wasHit.current) { try { navigator.vibrate?.(10) } catch {} }
    wasHit.current = hit
  }, [hit, drag])

  const move = (x: number) => {
    const r = trackRef.current?.getBoundingClientRect()
    if (!r || part <= 0) return
    const v = clamp(((x - r.left) / r.width) * 5, points, maxPossible)
    setSim(clamp(Math.round(((v - points) / part) * 10) / 10, 0, 5))
  }
  const nudge = (d: number) => setSim(clamp(Math.round((guess + d) * 10) / 10, 0, 5))

  // Qué dice la cifra grande
  type Tone = "neutral" | "good" | "bad"
  let tone: Tone = "neutral", label: string, value: number, sub: string, verdict = ""
  if (simulating) {
    label = "Quedarías en"; value = result
    sub = `si sacas ${fmtN(guess)} en lo que falta`
    tone = hit ? "good" : "neutral"
    verdict = hit ? "Cumples tu meta" : `Te faltarían ${fmt(goal - result)}`
  } else if (plan.state === "open") {
    label = "Necesitas"; value = up(plan.needed); sub = `de promedio en el ${remainingLabel} que falta`
  } else if (plan.state === "secured") {
    label = "Meta asegurada"; value = points; tone = "good"; sub = `llegas aunque saques 0 en el ${remainingLabel} que falta`
  } else if (plan.state === "out") {
    label = "Ya no alcanzas tu meta"; value = maxPossible; tone = "bad"; sub = "es lo máximo que puedes lograr"
  } else {
    label = "Terminaste en"; value = points
    tone = plan.state === "done" ? "good" : "bad"; sub = plan.state === "done" ? "Alcanzaste tu meta" : "Por debajo de tu meta"
  }
  const toneClass = tone === "good" ? "text-success" : tone === "bad" ? "text-destructive" : "text-foreground"
  const shown = useTween(value)

  return (
    <section aria-label="Meta de nota" className="space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={inputId} className="font-medium">Nota que quieres sacar</label>
        <input id={inputId} type="text" inputMode="decimal" enterKeyHint="done" maxLength={4} placeholder="3,0" aria-describedby={`${inputId}-h`}
          value={draft ?? fmtGoal(goal)}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            setDraft(e.target.value)
            const n = Number(e.target.value.replace(",", "."))
            if (e.target.value.trim() && Number.isFinite(n) && n > 0 && n <= 5) { onGoal(Math.round(n * 100) / 100); setSim(null) }
          }}
          onBlur={() => setDraft(null)}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur() }}
          className="num h-11 w-20 rounded-lg border bg-muted/40 text-center text-lg font-semibold outline-none transition focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-brand/25" />
        <span id={`${inputId}-h`} className="sr-only">Nota que quieres sacar en esta materia, de 0,1 a 5</span>
      </div>

      {/* Cifra principal */}
      <div>
        <div className="flex min-h-6 items-center justify-between gap-2">
          <p key={label} className="animate-fade-in text-sm text-muted-foreground">{label}</p>
          {part > 0 && (simulating ? (
            <button type="button" onClick={() => setSim(null)} className="tap -mr-1 flex items-center gap-1 rounded-md px-1 text-sm text-muted-foreground transition hover:text-foreground active:scale-95">
              <RotateCcw aria-hidden className="size-3.5" />Volver a mi meta
            </button>
          ) : (
            <span className="text-xs text-muted-foreground">Arrastra el punto para probar</span>
          ))}
        </div>
        <p className={cn("num text-3xl font-semibold tracking-tight transition-colors duration-300", toneClass)}>{fmt(shown)}</p>
        <p key={simulating ? "sim" : plan.state} className="animate-fade-in min-h-10 text-sm text-muted-foreground">
          {sub}{verdict && <span className={cn("block font-medium", toneClass)}>{verdict}</span>}
        </p>
      </div>

      {/* Barra 0–5: lo que llevas, lo que aún puedes sumar, la meta y el punto de simulación */}
      <div>
        <div
          ref={trackRef}
          role={part > 0 ? "slider" : undefined}
          tabIndex={part > 0 ? 0 : undefined}
          aria-label="Probar una nota en lo que falta"
          aria-valuemin={0} aria-valuemax={5} aria-valuenow={Number(guess.toFixed(1))}
          aria-valuetext={`Si sacas ${fmtN(guess)} quedarías en ${fmt(result)}`}
          className={cn("group relative h-11 touch-pan-y select-none outline-none", part > 0 && (drag ? "cursor-grabbing" : "cursor-grab"))}
          onPointerDown={(e) => { if (part <= 0) return; e.currentTarget.setPointerCapture(e.pointerId); setDrag(true); move(e.clientX) }}
          onPointerMove={(e) => { if (drag) move(e.clientX) }}
          onPointerUp={() => setDrag(false)}
          onPointerCancel={() => setDrag(false)}
          onKeyDown={(e) => {
            if (part <= 0) return
            const k = e.key
            if (k === "ArrowRight" || k === "ArrowUp") nudge(0.1)
            else if (k === "ArrowLeft" || k === "ArrowDown") nudge(-0.1)
            else if (k === "Home") setSim(0)
            else if (k === "End") setSim(5)
            else return
            e.preventDefault()
          }}
        >
          <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 overflow-hidden rounded-full bg-foreground/10">
            {/* hasta dónde se puede llegar */}
            <div aria-hidden className="absolute inset-y-0 text-foreground" style={{ left: pct(points), width: pct(maxPossible - points), backgroundImage: "repeating-linear-gradient(135deg, transparent 0 4px, color-mix(in oklab, currentColor 16%, transparent) 4px 8px)" }} />
            {/* lo que sumarías con la nota simulada */}
            <div aria-hidden className={cn("absolute inset-y-0 transition-colors duration-300", hit ? "bg-success" : "bg-brand", !drag && `transition-[width,background-color] duration-300 ${EASE}`)}
              style={{ left: pct(points), width: mounted ? pct(result - points) : 0 }} />
            {/* lo que ya llevas */}
            <div aria-hidden className={cn("absolute inset-y-0 left-0 rounded-full bg-foreground transition-[width] duration-400", EASE)} style={{ width: mounted ? pct(points) : 0 }} />
          </div>

          {/* meta */}
          <span aria-hidden className={cn("absolute top-1/2 h-5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground transition-[left] duration-300", EASE)} style={{ left: pct(goal) }} />

          {/* punto de simulación */}
          {part > 0 && (
            <span aria-hidden
              className={cn(
                "absolute top-1/2 grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 bg-background shadow-md shadow-black/30 group-focus-visible:ring-3 group-focus-visible:ring-brand/40",
                hit ? "border-success" : "border-brand",
                drag ? "scale-110 transition-transform duration-150" : `transition-[left,transform] duration-300 ${EASE}`
              )}
              style={{ left: pct(result) }}
            >
              <span className={cn("size-1.5 rounded-full transition-colors", hit ? "bg-success" : "bg-brand")} />
              {simulating && hit && <span key="ripple" className="ripple absolute inset-0 rounded-full bg-success/50" />}
            </span>
          )}
        </div>

        <div className="relative h-5">
          <span className={cn("num absolute -translate-x-1/2 whitespace-nowrap text-xs font-medium text-muted-foreground transition-[left] duration-300", EASE)}
            style={{ left: `clamp(2rem, ${pct(goal)}, calc(100% - 2rem))` }}>meta {fmtGoal(goal)}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm text-muted-foreground">
        <span>Llevas <b className="num font-semibold text-foreground">{fmt(points)}</b> de 5 · {pctN(100 - remaining)} % calificado</span>
        {part > 0 && <span>Máximo posible: <span className="num">{fmt(maxPossible)}</span></span>}
      </div>
    </section>
  )
}
