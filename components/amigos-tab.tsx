"use client"

import { useEffect, useId, useMemo, useRef, useState } from "react"
import { ArrowLeft, Bell, CalendarPlus, Check, ChevronRight, Eye, Copy, Ellipsis, LogOut, Pencil, Plus, RefreshCw, Repeat, Send, Share2, Trash2, UserMinus, UserPlus, Users, X } from "lucide-react"
import { acceptFriend, answerPlan, dismissShare, leaveGroup, removeFriend, requestFriend, saveGroup, sendSchedule, type Result } from "@/app/actions/social"
import { AddFriend, type CodeWindow, type ImportSchedule } from "@/components/codigos"
import { CompararDia, CompararHorarios, type Row } from "@/components/comparar-horarios"
import { BarraDia, DiaDeTodos, franja, type Busy, type DayRow } from "@/components/amigos-hoy"
import { ActionList, AvatarStack, PersonAvatar, colorsOf, firstName, myBlocks, useNow, type Action } from "@/components/amigos-parts"
import type { PlanWindow } from "@/components/plan-dialog"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, useDirty } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { IconTile } from "@/components/ui/icon-tile"
import { Input } from "@/components/ui/input"
import { Fab } from "@/components/fab"
import { useToast } from "@/components/toast"
import { DAYS, DAY_SHORT, activeSemester, enVacaciones, hourLabel, minutesToLabel, visibleDays, type ClassSession, type SemestersMeta, type Subject } from "@/lib/horario-data"
import { addDays, dateOf, FREE_FROM, freeSpans, mondayOf, occurrences, planPeople, planWith, statusNow, togetherCount, unanswered, weekdayOf, ymd, type Block, type Group, type Plan, type Social } from "@/lib/social"
import type { SocialApi } from "@/lib/use-social"
import type { Avisos } from "@/lib/use-avisos"
import { ROW_PX, useSettings } from "@/lib/settings"
import { useSheetBack } from "@/lib/use-sheet-back"
import { useWide } from "@/lib/use-wide"
import { useParam } from "@/lib/use-param"
import { cn, fmt, fmtDate } from "@/lib/utils"

type Props = {
  api: SocialApi
  avisos: Avisos
  subjects: Subject[]
  classes: ClassSession[]
  onCode: (w: CodeWindow) => void
  onPlan: (w: PlanWindow) => void
  onImport: ImportSchedule
  semesters: SemestersMeta
}

const names = (list: string[]) => list.join(", ").replace(/, ([^,]*)$/, " y $1")
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const card = "surface overflow-hidden rounded-xl border bg-card"
/** Planes que vienen, el más cercano primero. Uno semanal sale una vez, en su próxima fecha. */
const upcomingOf = (plans: Plan[], today: string) => plans.filter((p) => p.weekly || p.date >= today)
  .map((p) => ({ p, next: p.weekly ? occurrences([p], today, addDays(today, 400))[0]?.date ?? p.date : p.date }))
  .sort((a, b) => a.next.localeCompare(b.next) || a.p.start - b.p.start)

export function AmigosTab({ api, avisos, subjects, semesters, classes, onCode, onPlan, onImport }: Props) {
  const { social: s, schedules, failed, run, refresh, watch } = api
  const toast = useToast()
  const now = useNow()
  const { settings } = useSettings()
  const label = (m: number) => minutesToLabel(m, settings.timeFormat)
  const [con, select, back] = useParam("con")
  const pc = useWide(1280) // lista y comparación lado a lado solo si la semana cabe bien; antes, una a la vez
  const roomy = useWide()
  const [group, setGroup] = useState<{ open: boolean; editing?: Group }>({ open: false })
  const [busy, setBusy] = useState(false)
  useEffect(() => watch(), [watch])

  // de vacaciones no tienes clases: para tus amigos sales libre
  const mine = useMemo(() => myBlocks(subjects, enVacaciones(activeSemester(semesters), ymd(new Date())) ? [] : classes), [subjects, classes, semesters])
  const blocksOf = (id: string) => (id === s?.me ? mine : schedules?.[id] ?? [])

  async function act(action: () => Promise<Result>, ok?: string) {
    setBusy(true)
    const e = await run(action)
    setBusy(false)
    if (e) toast(e); else if (ok) toast(ok)
    return !e
  }

  if (!s) return failed ? (
    <section className="rounded-xl border border-dashed p-8 text-center">
      <p className="font-semibold">No pudimos cargar tus amigos</p>
      <p className="mx-auto mt-1 max-w-sm text-muted-foreground">El resto de la app sigue funcionando. Revisa tu conexión e inténtalo de nuevo.</p>
      <Button variant="outline" className="mt-4" onClick={() => void refresh()}><RefreshCw className="size-4" />Reintentar</Button>
    </section>
  ) : <div className="skeleton h-56 rounded-xl" role="status" aria-label="Cargando" />

  const colors = colorsOf([s.me, ...s.friends]), meColor = colors[s.me]
  const today = now?.date ?? ymd(new Date())
  const open = (id: string) => select(id, pc === true && exists(con)) // en PC la lista sigue al lado: pasar de uno a otro no llena el historial
  const inbox = (all = false) => <Inbox api={api} all={all} today={today} busy={busy} act={act} label={label} onSchedule={(code) => onCode({ kind: "codigo", code })} onPlan={(plan) => onPlan({ plan })} />
  const groupDialog = (
    <GroupDialog state={group} social={s} onClose={() => setGroup((g) => ({ ...g, open: false }))}
      onSave={async (g) => {
        let id: string | undefined
        const e = await run(async () => { const r = await saveGroup(g); if ("id" in r) id = r.id; return r })
        if (e) return e
        toast(g.id ? "Grupo actualizado." : `Grupo «${g.name}» creado. Ya les aparece a todos.`)
        // la hoja retira su entrada del historial al cerrarse: el grupo se abre después, para que «Atrás» no lo deshaga
        if (!g.id && id) setTimeout(() => open(id!), 250)
        return null
      }} />
  )

  // Sin amigos todavía: la pantalla misma es la forma de agregar al primero
  if (!s.friends.length && !s.groups.length) return (
    <div className="space-y-6 pb-16 md:pb-0">
      <Header />
      <div className="empty:hidden lg:max-w-sm">{inbox()}</div>
      <AvisosInvite avisos={avisos} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-10">
        <div className="lg:pt-4">
          <h3 className="text-2xl font-semibold tracking-tight text-balance">Encuentra cuándo coincides con tus amigos</h3>
          <p className="mt-2 max-w-md text-muted-foreground">Agrega a alguien y verás los dos horarios juntos: las clases en común y las horas en que ambos están libres.</p>
          <ul className="mt-5 space-y-3 max-lg:hidden">
            {["Con tres o más, arma un grupo y mira cuándo coinciden todos.", "Toca una hora libre y agenda algo: sale en el calendario de cada uno.", "Tus amigos ven tu horario. Nunca tus notas, faltas ni agenda."].map((t) => (
              <li key={t} className="flex max-w-md gap-3"><Check aria-hidden className="mt-1 size-4 shrink-0 text-brand" />{t}</li>
            ))}
          </ul>
        </div>
        <section className={cn(card, "p-4 sm:p-5")}>
          <AddFriend api={api} subjects={subjects} semesters={semesters} hasClasses={classes.length > 0} onImport={onImport} onDone={() => void refresh()} />
        </section>
      </div>
      <Outgoing social={s} busy={busy} act={act} />
      <p className="text-sm text-muted-foreground lg:hidden">Tus amigos ven tu horario. Nunca tus notas, faltas ni agenda.</p>
    </div>
  )

  const groupOf = (id: string | null) => s.groups.find((g) => g.id === id)
  const exists = (id: string | null) => !!id && (!!groupOf(id) || s.friends.includes(id))
  const current = exists(con) ? con! : null
  const overview = !current && roomy // sin nadie elegido y con espacio: el día de todos, uno debajo del otro
  // los que aún no respondes están en «Por responder»; a los que dijiste que no, ya no vas
  const next = upcomingOf(s.plans.filter((p) => p.by === s.me || p.answers[s.me] === "si"), today)

  /** Estado de una persona ahora mismo, en una línea. */
  function status(id: string) {
    if (!now || !schedules) return null
    const list = blocksOf(id)
    if (!list.length) return { text: "Aún no tiene horario", free: false }
    const st = statusNow(list, now.day, now.min)
    return st.none ? { text: "Hoy no tiene clases", free: true }
      : st.busy ? { text: `En clase hasta las ${label(st.until!)}`, free: false }
      : { text: st.until ? `Libre hasta las ${label(st.until)}` : "Libre por hoy", free: true }
  }
  /** Próximo rato de hoy en que todo el grupo está libre. */
  function nextTogether(g: Group) {
    if (!now || !schedules) return ""
    const busyToday = g.memberIds.flatMap(blocksOf).filter((b) => b.day === now.day)
    const span = freeSpans(busyToday, Math.max(now.min, 7 * 60))[0]
    return !busyToday.length ? "Hoy nadie tiene clases" : span ? `Libres hoy ${label(span.start)} – ${label(span.end)}` : "Hoy ya no coinciden libres"
  }

  // El día que se muestra de todos: hoy o, si ya no queda ninguna clase, el próximo que tenga
  const everyone = [s.me, ...s.friends]
  const ahead = now ? [0, 1, 2, 3, 4, 5, 6].find((n) => everyone.some((id) => blocksOf(id).some((b) => b.day === (now.day + n) % 7 && (n > 0 || b.end > now.min)))) ?? 0 : 0
  const date = addDays(today, ahead), wd = weekdayOf(date)
  const going = occurrences(s.plans.filter((p) => p.answers[s.me] !== "no"), date, date).map((o) => o.plan)
  const busyOf = (id: string): Busy[] => [
    ...blocksOf(id).filter((b) => b.day === wd),
    ...going.filter((p) => planPeople(p, s).includes(id) && p.answers[id] !== "no").map((p) => ({ start: p.start, end: p.end, name: p.title, plan: true })),
  ].sort((a, b) => a.start - b.start)
  const ready = !!now && !!schedules
  // si se muestra otro día, la línea de cada uno habla de ese día y no de hoy
  const laterText = (id: string) => {
    const list = blocksOf(id).filter((b) => b.day === wd)
    return !list.length ? { text: blocksOf(id).length ? "Sin clases" : "Aún no tiene horario", free: false } : { text: `${label(Math.min(...list.map((b) => b.start)))} – ${label(Math.max(...list.map((b) => b.end)))}`, free: false }
  }
  const eje = franja(ready ? everyone.flatMap(busyOf) : []), nowMin = ahead === 0 && now ? now.min : null
  const dayName = ahead === 0 ? "Hoy" : ahead === 1 ? "Mañana" : DAYS[wd]

  const pick = (id: string) => (current === id ? back() : open(id)) // en PC, tocar a quien ya está abierto lo cierra
  const rowCls = (id: string) => cn("lift flex min-h-16 w-full items-center gap-3 px-3 py-2.5 text-left", current === id && pc && "bg-brand/10 hover:bg-brand/10")
  const beside = !!current && pc === true // la lista acompaña a la comparación
  /** Los grupos, aparte de las personas. Sin «Nuevo» cuando ya está arriba en el encabezado. */
  const groupList = (canAdd: boolean) => s.groups.length > 0 && (
    <section aria-labelledby="h-grupos">
      <ListHeading id="h-grupos" title="Grupos" action={canAdd && s.friends.length ? "Nuevo" : undefined} actionLabel="Nuevo grupo" onAction={() => setGroup({ open: true })} />
      <ul className={cn(card, "divide-y")}>
        {s.groups.map((g) => {
          const others = g.memberIds.filter((id) => id !== s.me)
          return (
            <li key={g.id}>
              <button type="button" onClick={() => pick(g.id)} aria-current={current === g.id ? "true" : undefined} className={rowCls(g.id)}>
                <AvatarStack people={others.map((id) => s.people[id])} colors={colorsOf(g.memberIds)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{g.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{nextTogether(g) || plural(g.memberIds.length, "persona", "personas")}</span>
                </span>
                <ChevronRight aria-hidden className={cn("size-4 shrink-0 text-muted-foreground", current && "xl:hidden")} />
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
  const list = (
    <div className="min-w-0 space-y-6">
      {inbox()}
      <section aria-labelledby="h-amigos">
        {s.friends.length && !roomy ? <ListHeading id="h-amigos" title={dayName} sub={ahead ? fmtDate(dateOf(date)) : undefined} /> : <ListHeading id="h-amigos" title="Amigos" />}
        {s.friends.length ? (
          <ul className={cn(card, "divide-y")}>
            {/* celular: el día de cada uno en una barra, con las mismas horas y la tuya primero, para ver de un vistazo cuándo coinciden */}
            {!roomy && (
              <li className="px-3 pb-3 pt-2.5">
                <div aria-hidden className="relative ml-13 mr-7 h-5 text-xs text-muted-foreground">
                  {[8, 12, 16, 20].map((h) => <span key={h} className={cn("num absolute whitespace-nowrap", h === 20 ? "-translate-x-full" : h > 8 && "-translate-x-1/2")} style={{ left: eje.left(h * 60) }}>{hourLabel(h, settings.timeFormat).split(" ").map((t, i) => <span key={t} className={i ? "tight:hidden" : undefined}>{i ? ` ${t}` : t}</span>)}</span>)}
                </div>
                <div className="flex items-center gap-3">
                  <PersonAvatar person={s.people[s.me]} color={meColor} />
                  <span className="min-w-0 flex-1"><span className="mb-1.5 block font-medium leading-tight">Tú</span><BarraDia busy={ready ? busyOf(s.me) : null} color={meColor} nowMin={nowMin} eje={eje} /></span>
                  <span className="w-4 shrink-0" />
                </div>
              </li>
            )}
            {s.friends.map((id) => {
              const st = ahead && !roomy ? laterText(id) : status(id)
              return (
                <li key={id}>
                  <button type="button" onClick={() => pick(id)} aria-current={current === id ? "true" : undefined} className={cn(rowCls(id), !roomy && "py-3")}>
                    <PersonAvatar person={s.people[id]} color={colors[id]} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium leading-tight">{s.people[id].name}</span>
                      <span className={cn("block min-h-5 truncate text-sm", st?.free ? "font-medium text-success" : "text-muted-foreground")}>{st?.text}</span>
                      {!roomy && <span className="mt-1.5 block"><BarraDia busy={ready ? busyOf(id) : null} color={colors[id]} nowMin={nowMin} eje={eje} /></span>}
                    </span>
                    <ChevronRight aria-hidden className={cn("size-4 shrink-0 text-muted-foreground", current && "xl:hidden")} />
                  </button>
                </li>
              )
            })}
          </ul>
        ) : <p className="rounded-xl border border-dashed px-4 py-5 text-muted-foreground">Agrega a un amigo para comparar los dos horarios.</p>}
      </section>
      {groupList(true)}
      {!beside && next.length > 0 && <PlanList title="Próximos planes" plans={next} social={s} label={label} onPlan={onPlan} who max={2} />}
      {!beside && <AvisosInvite avisos={avisos} />}
      <Outgoing social={s} busy={busy} act={act} />
      {/* lo que se hace de vez en cuando va al final, junto */}
      <div className={cn(card, "divide-y")}>
          {!s.groups.length && (
            <button type="button" onClick={() => setGroup({ open: true })} className="lift flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left">
              <IconTile Icon={Users} />
              <span className="min-w-0 flex-1"><span className="block font-medium">Crear un grupo</span><span className="block text-xs text-muted-foreground">Mira cuándo coinciden</span></span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </button>
          )}
          <button type="button" onClick={() => onCode({ kind: "compartir" })} className="lift flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left font-medium">
            <IconTile Icon={Share2} /><span className="flex-1">Compartir mi horario</span><ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          </button>
      </div>
    </div>
  )

  /* Con espacio y sin nadie elegido: el día de todos, en grande. */
  function board() {
    const rows: DayRow[] = [
      { id: s!.me, avatar: <PersonAvatar person={s!.people[s!.me]} color={meColor} />, name: "Tú", color: meColor, busy: ready ? busyOf(s!.me) : null },
      ...s!.friends.map((id) => {
        const st = ahead ? laterText(id) : status(id)
        return { id, avatar: <PersonAvatar person={s!.people[id]} color={colors[id]} />, name: s!.people[id].name, text: st?.text ?? "\u00a0", free: st?.free, color: colors[id], busy: ready ? busyOf(id) : null, onOpen: () => open(id) }
      }),
    ]
    return (
      <section aria-labelledby="h-dia" className="min-w-0">
        <ListHeading id="h-dia" title={dayName} sub={`${fmtDate(dateOf(date))}. Toca a alguien para ver la semana y agendar.`} />
        <DiaDeTodos rows={rows} nowMin={nowMin} />
      </section>
    )
  }
  const aside = (
    <div className="grid min-w-0 grid-cols-1 gap-6 max-xl:md:grid-cols-2 max-xl:items-start">
      {inbox(pc === true)}
      {groupList(false)}
      {next.length > 0 ? <PlanList title="Próximos planes" plans={next} social={s} label={label} onPlan={onPlan} who max={4} /> : pc && (
        <section aria-labelledby="h-sin-planes">
          <ListHeading id="h-sin-planes" title="Próximos planes" />
          <p className="rounded-xl border border-dashed px-4 py-5 text-muted-foreground">Todavía no hay. Abre a un amigo y toca una hora libre para agendar algo juntos.</p>
        </section>
      )}
      <Outgoing social={s} busy={busy} act={act} />
    </div>
  )

  return (
    // clip: al entrar, el detalle llega desde la derecha sin ensanchar la página
    <div className="pb-16 max-xl:-mx-4 max-xl:overflow-x-clip max-xl:px-4 md:pb-0">
      {groupDialog}
      {!current && (
        <Header>
          <Button variant="outline" size="sm" onClick={() => onCode({ kind: "compartir" })}><Share2 className="size-4" />Compartir mi horario</Button>
          {s.friends.length > 0 && <Button variant="outline" size="sm" onClick={() => setGroup({ open: true })}><Users className="size-4" />Nuevo grupo</Button>}
          <Button size="sm" onClick={() => onCode({ kind: "agregar" })}><UserPlus className="size-4" />Agregar amigo</Button>
        </Header>
      )}
      {beside && <div className="mb-6 empty:hidden"><AvisosInvite avisos={avisos} /></div>}
      {overview ? (
        <div className="animate-fade-in space-y-6">
          <div className="empty:hidden"><AvisosInvite avisos={avisos} /></div>
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_21rem] xl:items-start xl:gap-8">
            {pc ? <>{board()}{aside}</> : <>{aside}{board()}</>}
          </div>
        </div>
      ) : (
      <div className={cn(current && "xl:grid xl:grid-cols-[18rem_minmax(0,1fr)] xl:items-start xl:gap-8")}>
        {(pc || !current) && (
          <div key={beside ? "lado" : "resumen"} className="min-w-0 animate-fade-in">
            {beside && (
              <header className="mb-4 flex min-h-11 items-center justify-between gap-3">
                <h2 className="text-2xl font-semibold tracking-tight">Amigos</h2>
                <Button variant="outline" size="sm" aria-label="Agregar amigo" onClick={() => onCode({ kind: "agregar" })}><UserPlus className="size-4" />Agregar</Button>
              </header>
            )}
            {list}
          </div>
        )}
        {current && (
          <Detail key={current} id={current} api={api} mine={mine} now={now} busy={busy} act={act}
            onBack={back} onCode={onCode} onPlan={onPlan} onEditGroup={(g) => setGroup({ open: true, editing: g })} />
        )}
      </div>
      )}
      {!current && <Fab label="Agregar amigo" onClick={() => onCode({ kind: "agregar" })} />}
    </div>
  )
}

function Header({ children }: { children?: React.ReactNode }) {
  return (
    <header className={cn("mb-5 flex items-center justify-between gap-3", !children ? "max-lg:hidden" : "max-md:hidden")}>
      <h2 className="text-xl font-semibold tracking-tight max-lg:sr-only lg:text-2xl">Amigos</h2>
      <div className="ml-auto flex gap-2">{children}</div>
    </header>
  )
}

function ListHeading({ id, title, sub, action, actionLabel, onAction }: { id: string; title: string; sub?: string; action?: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <div className="mb-1 flex min-h-11 items-center justify-between gap-3 px-1">
      <h3 id={id} className="font-semibold">{title}{sub && <span className="ml-2 text-sm font-normal text-muted-foreground">{sub}</span>}</h3>
      {action && <button type="button" onClick={onAction} aria-label={actionLabel} className="flex h-11 items-center gap-1 rounded-md px-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"><Plus aria-hidden className="size-4" />{action}</button>}
    </div>
  )
}

/** Los planes que vienen: cuándo, qué y, en el resumen, con quién. */
function PlanList({ title, plans, social: s, label, onPlan, who, max = 99 }: { title: string; plans: ReturnType<typeof upcomingOf>; social: Social; label: (m: number) => string; onPlan: (w: PlanWindow) => void; who?: boolean; max?: number }) {
  const [all, setAll] = useState(false)
  const id = useId()
  const cant = (p: Plan) => names(planPeople(p, s).filter((x) => x !== s.me && x !== p.by && p.answers[x] === "no").map((x) => firstName(s.people[x].name)))
  return (
    <section aria-labelledby={id}>
      <ListHeading id={id} title={title} />
      <ul className={cn(card, "divide-y")}>
        {(all ? plans : plans.slice(0, max)).map(({ p, next }) => (
          <li key={p.id}>
            <button type="button" onClick={() => onPlan({ plan: p })} className="lift flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left">
              <span className="w-11 shrink-0 rounded-lg bg-brand/10 py-1.5 text-center leading-none text-brand">
                <span className="num block text-lg font-semibold">{dateOf(next).getDate()}</span>
                <span className="mt-0.5 block text-xs">{DAY_SHORT[weekdayOf(next)].toLowerCase()}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate font-medium", p.answers[s.me] === "no" && "text-muted-foreground")}>{p.title}</span>
                <span className="block truncate text-xs text-muted-foreground">{label(p.start)} – {label(p.end)}{who ? ` · ${planWith(p, s)}` : p.weekly ? " · Cada semana" : ""}{!who && p.place && ` · ${p.place}`}{p.answers[s.me] === "no" && " · No vas"}</span>
                {cant(p) && <span className="block truncate text-xs text-muted-foreground">No puede: {cant(p)}</span>}
              </span>
              {who && p.weekly && <Repeat aria-label="Cada semana" className="size-4 shrink-0 text-brand" />}
            </button>
          </li>
        ))}
        {!all && plans.length > max && <li><button type="button" onClick={() => setAll(true)} className="lift min-h-12 w-full px-4 text-left text-sm font-medium">Ver los {plans.length}</button></li>}
      </ul>
    </section>
  )
}

/** Invitación a activar los avisos. Sale hasta que se activan o se descarta; después, en Ajustes. */
function AvisosInvite({ avisos }: { avisos: Avisos }) {
  const toast = useToast()
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem("planner.avisos.luego") === "1" } catch { return false } })
  const install = avisos.state === "instalar"
  if (hidden || (avisos.state !== "off" && !install)) return null
  return (
    <section aria-label="Avisos" className={cn(card, "flex items-center gap-3 py-2.5 pl-4 pr-1.5 lg:max-w-xl")}>
      <Bell aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1"><span className="block font-medium leading-tight">Avisos de planes y solicitudes</span><span className="mt-0.5 block text-xs text-muted-foreground">{install ? "En iPhone, agrega la app a tu pantalla de inicio (Compartir → Agregar a inicio) y actívalos desde ahí." : "Aunque la app esté cerrada"}</span></p>
      <div className="flex shrink-0 items-center">
        {!install && <Button type="button" size="sm" variant="outline" disabled={avisos.busy} onClick={() => void avisos.toggle(true).then((e) => e !== "" && toast(e ?? "Listo: te avisaremos en este dispositivo."))}>Activar</Button>}
        <Button type="button" size="icon" variant="ghost" aria-label="Ahora no" title="Ahora no" className="text-muted-foreground" onClick={() => { setHidden(true); try { localStorage.setItem("planner.avisos.luego", "1") } catch {} toast("Puedes activarlos cuando quieras en Ajustes.") }}><X className="size-4" /></Button>
      </div>
    </section>
  )
}

type Act = (action: () => Promise<Result>, ok?: string) => Promise<boolean>

/**
 * Lo que espera una respuesta tuya: solicitudes, planes a los que te invitaron y horarios que te enviaron. Vacío, no ocupa
 * nada. Con más de una se recoge en una sola fila que abre la lista, para que tus amigos sigan arriba; `all` las muestra
 * todas (PC, en su propia columna).
 */
function Inbox({ api, all, today, busy, act, label, onSchedule, onPlan }: { api: SocialApi; all: boolean; today: string; busy: boolean; act: Act; label: (m: number) => string; onSchedule: (code: string) => void; onPlan: (p: Plan) => void }) {
  const s = api.social!
  const [open, setOpen] = useState(false)
  useSheetBack(open, () => setOpen(false))
  const plans = unanswered(s, today)
  const total = s.incoming.length + plans.length + s.received.length
  // al responder lo último, la hoja se cierra sola
  useEffect(() => { if (!total) setOpen(false) }, [total])
  const leave = (run: () => void) => () => { if (open) { setOpen(false); setTimeout(run, 250) } else run() } // deja cerrar la hoja antes de abrir otra cosa

  const row = (id: string, key: string, name: string, what: React.ReactNode, no: [string, () => void], yes: [string, () => void, typeof Check?], onOpen?: () => void) => {
    const Yes = yes[2] ?? Check
    const text = <><span className="block truncate font-medium">{name}</span><span className="block text-sm leading-snug text-muted-foreground">{what}</span></>
    return (
      <li key={key} className="space-y-3 p-3">
        <div className="flex items-center gap-3">
          <PersonAvatar person={s.people[id]} color={colorsOf([id])[id]} />
          {onOpen ? <button type="button" onClick={onOpen} className="min-w-0 flex-1 rounded-md text-left">{text}</button> : <div className="min-w-0 flex-1">{text}</div>}
        </div>
        {/* con su palabra: una ✕ y un ✓ sueltos no dicen qué pasa al tocarlos */}
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={no[1]} aria-label={`${no[0]}: ${name}`}>{no[0]}</Button>
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={yes[1]} aria-label={`${yes[0]}: ${name}`} className="bg-brand/10 text-brand hover:bg-brand/20 hover:text-brand dark:hover:bg-brand/20"><Yes aria-hidden />{yes[0]}</Button>
        </div>
      </li>
    )
  }
  const rows = [
    ...s.incoming.map((id) => row(id, id, s.people[id].name, "Quiere agregarte", ["Rechazar", () => act(() => removeFriend(id))], ["Aceptar", () => act(() => acceptFriend(id), open ? undefined : `Ahora tú y ${firstName(s.people[id].name)} son amigos.`)])) /* en la hoja, el aviso taparía las filas de abajo */,
    ...plans.map((p) => row(p.by, p.id, p.title, <>
      {p.weekly ? `Cada ${DAYS[weekdayOf(p.date)].toLowerCase()}` : fmtDate(dateOf(p.date))}, {label(p.start)} · {p.groupId ? planWith(p, s) : firstName(s.people[p.by]?.name ?? "")}
    </>, ["No puedo", () => act(() => answerPlan(p.id, "no"))], ["Voy", () => act(() => answerPlan(p.id, "si"))], leave(() => onPlan(p)))),
    ...s.received.map((r) => row(r.from, r.code, s.people[r.from].name, `Su horario: ${plural(r.subjects, "materia", "materias")}`, ["Descartar", () => act(() => dismissShare(r.code))], ["Ver y copiar", leave(() => onSchedule(r.code)), Eye])),
  ]
  const kinds = [
    s.incoming.length && plural(s.incoming.length, "solicitud", "solicitudes"), plans.length && plural(plans.length, "plan", "planes"), s.received.length && plural(s.received.length, "horario", "horarios"),
  ].filter(Boolean) as string[]
  const from = [...new Set([...s.incoming, ...plans.map((p) => p.by), ...s.received.map((r) => r.from)])]

  return <>
    {total > 0 && (all || total === 1 ? (
      <section aria-labelledby="h-responder">
        <ListHeading id="h-responder" title="Por responder" />
        <ul className={cn(card, "divide-y")}>{rows}</ul>
      </section>
    ) : (
      <button type="button" onClick={() => setOpen(true)} className={cn(card, "lift flex min-h-16 w-full items-center gap-3 px-3 py-2.5 text-left")}>
        <AvatarStack people={from.map((id) => s.people[id])} colors={colorsOf(from)} />
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{total} por responder</span>
          <span className="block text-xs leading-snug text-muted-foreground">{names(kinds)}</span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </button>
    ))}
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Por responder</DialogTitle>
          <DialogDescription>{total ? names(kinds) : "Todo respondido"}</DialogDescription>
        </DialogHeader>
        <ul className="divide-y rounded-xl border">{rows}</ul>
      </DialogContent>
    </Dialog>
  </>
}

function Outgoing({ social: s, busy, act }: { social: Social; busy: boolean; act: Act }) {
  if (!s.outgoing.length) return null
  return (
    <section aria-label="Solicitudes enviadas">
      <ul className="divide-y rounded-xl border border-dashed">
        {s.outgoing.map((id) => (
          <li key={id} className="flex min-h-13 items-center gap-2 py-1 pl-4 pr-1 text-sm text-muted-foreground">
            <span className="min-w-0 flex-1 truncate">Esperando a <span className="font-medium text-foreground">{s.people[id].name}</span></span>
            <Button type="button" size="icon" variant="ghost" disabled={busy} onClick={() => act(() => removeFriend(id), "Solicitud cancelada.")} aria-label={`Cancelar la solicitud a ${s.people[id].name}`}><X className="size-4" /></Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/* ───────────── Comparar con una persona o un grupo ───────────── */

function Detail({ id, api, mine, now, busy, act, onBack, onCode, onPlan, onEditGroup }: {
  id: string
  api: SocialApi
  mine: Block[]
  now: ReturnType<typeof useNow>
  busy: boolean
  act: Act
  onBack: () => void
  onCode: (w: CodeWindow) => void
  onPlan: (w: PlanWindow) => void
  onEditGroup: (g: Group) => void
}) {
  const s = api.social!, { schedules } = api
  const toast = useToast()
  const { settings } = useSettings()
  const label = (m: number) => minutesToLabel(m, settings.timeFormat)
  const wide = useWide() // desde tablet se ve la semana; en el celular, un día
  const group = s.groups.find((g) => g.id === id)
  const target = group ? { groupId: id } : { withId: id }
  const name = group?.name ?? s.people[id].name
  // tú siempre en el primer carril
  const people = group ? [s.me, ...group.memberIds.filter((x) => x !== s.me)] : [s.me, id]
  const colors = colorsOf(people)
  const [off, setOff] = useState<string[]>([])
  const [menu, setMenu] = useState(false)
  useSheetBack(menu, () => setMenu(false))

  const today = now?.date ?? ymd(new Date())
  const wd = weekdayOf(today)
  const blocksOf = (x: string) => (x === s.me ? mine : schedules?.[x] ?? [])
  const usedDays = people.flatMap(blocksOf).map((b) => b.day)
  // la semana en curso; si ya es fin de semana y nadie tiene nada, la que viene (igual que en Horario)
  const plansHere = s.plans.filter((p) => (group ? p.groupId === id : !p.groupId && (p.withId === id || p.by === id)))
  const going = plansHere.filter((p) => p.answers[s.me] !== "no") // a lo que no vas no te ocupa esas horas
  const planToday = occurrences(going, today, today).length > 0
  const monday = addDays(mondayOf(today), wd > 4 && settings.semana !== "7" && !usedDays.includes(wd) && !planToday ? 7 : 0)
  const week = occurrences(going, monday, addDays(monday, 6))
  const days = visibleDays([...usedDays, ...week.map((o) => weekdayOf(o.date))], settings.semana === "7")

  const [chosen, pickDay] = useState<number | null>(null) // celular: día elegido · PC: un solo día en grande
  const [push, setPush] = useState("0px") // el día nuevo entra por el lado hacia el que se fue
  // celular: un día en detalle o la semana entera de un vistazo (se recuerda en este equipo)
  const [semana, setSemanaState] = useState(() => { try { return localStorage.getItem("ms.amigos.vista") === "semana" } catch { return false } })
  const setSemana = (v: boolean) => { setSemanaState(v); try { localStorage.setItem("ms.amigos.vista", v ? "semana" : "dia") } catch {} }
  const day = chosen !== null && days.includes(chosen) ? chosen : addDays(monday, wd) === today && days.includes(wd) ? wd : 0
  const setChosen = (d: number | null) => { setPush(d === null || d === day ? "0px" : d > day ? "28px" : "-28px"); pickDay(d) }

  const rows: Row[] = people.filter((x) => x === s.me || !off.includes(x)).map((x) => ({
    person: s.people[x], label: x === s.me ? "Tú" : firstName(s.people[x].name), color: colors[x], blocks: blocksOf(x),
  }))
  const all = rows.map((r) => r.blocks)
  const freeOf = (d: number, from = 0) => freeSpans([...all.flat().filter((b) => b.day === d), ...week.filter((o) => weekdayOf(o.date) === d).map((o) => o.plan)], Math.max(from, FREE_FROM)).reduce((n, x) => n + x.end - x.start, 0)
  const hours = (min: number) => fmt(min / 60, min % 60 ? 1 : 0)
  const common = togetherCount(all)
  const freeTotal = days.reduce((n, d) => n + freeOf(d), 0)
  const noSchedule = schedules ? people.filter((x) => !blocksOf(x).length) : []
  const upcoming = upcomingOf(plansHere, today)

  // celular: deslizar de lado cambia de día
  const touch = useRef<{ x: number; y: number } | null>(null)
  const onTouchEnd = (e: React.TouchEvent) => {
    const t = touch.current
    touch.current = null
    if (!t) return
    const dx = t.x - e.changedTouches[0].clientX, dy = t.y - e.changedTouches[0].clientY
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) setChosen(days[Math.max(0, Math.min(days.length - 1, days.indexOf(day) + (dx > 0 ? 1 : -1)))])
  }

  // PC: Escape cierra la comparación, si no hay una ventana abierta ni se está escribiendo
  const closeRef = useRef(onBack)
  useEffect(() => { closeRef.current = onBack })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && matchMedia("(min-width: 1280px)").matches && !document.querySelector("[role=dialog],[role=menu],[role=listbox]") && !(e.target as Element).closest?.("input,textarea,select")) closeRef.current()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const compare = { rows, monday, now, onFree: (date: string, start: number, end: number) => onPlan({ ...target, date, start, end }), onPlan: (plan: Plan) => onPlan({ plan }) }
  const later = (run: () => void) => () => { setMenu(false); setTimeout(run, 250) } // deja cerrar la hoja antes de abrir otra cosa
  const actions: Action[] = group ? [
    ...(group.ownerId === s.me ? [{ Icon: Pencil, title: "Editar grupo", sub: "Cambia el nombre o las personas.", run: later(() => onEditGroup(group)) }] : []),
    { Icon: LogOut, title: "Salir del grupo", danger: true, confirm: `Dejarás de ver «${name}» y sus planes.`, run: async () => { if (await act(() => leaveGroup(id), `Saliste de «${name}».`)) setMenu(false) } },
    ...(group.ownerId === s.me ? [{ Icon: Trash2, title: "Eliminar grupo", danger: true, confirm: `Se borra «${name}» con sus planes para todos. No se puede deshacer.`, run: async () => { if (await act(() => leaveGroup(id, true), `Grupo «${name}» eliminado.`)) setMenu(false) } }] : []),
  ] : [
    { Icon: Send, title: "Enviarle mi horario", sub: "Le llega listo para copiarlo.", run: later(() => void sendSchedule(id).then((r) => toast("error" in r ? r.error : `${firstName(name)} ya puede copiar tu horario.`), () => toast("No se pudo enviar. Revisa tu conexión e inténtalo de nuevo."))) },
    { Icon: Copy, title: "Copiar su horario", sub: "Pasa sus materias y clases al tuyo.", run: later(() => onCode({ kind: "copiar", friendId: id, name })) },
    { Icon: UserMinus, title: "Eliminar amigo", danger: true, confirm: `Tú y ${firstName(name)} dejarán de ver sus horarios, y se borran los planes que tienen juntos.`, run: async () => { if (await act(() => removeFriend(id), `${firstName(name)} ya no está entre tus amigos.`)) setMenu(false) } },
  ]

  return (
    <section aria-labelledby="h-detalle" className="min-w-0 space-y-4 max-xl:animate-push xl:animate-fade-in">
      {/* desde tablet, una sola tarjeta: con quién, cómo leerlo y la semana */}
      <div className={wide ? "surface rounded-xl border bg-card" : "space-y-4"}>
        <header className="flex items-center gap-2 sm:px-4 sm:py-3 lg:gap-3">
          <Button type="button" variant="ghost" size="icon" onClick={onBack} aria-label="Volver a tus amigos" className="-ml-2 shrink-0 xl:hidden"><ArrowLeft className="size-5" /></Button>
          {!group && <PersonAvatar person={s.people[id]} color={colors[id]} className="max-lg:size-9" />}
          <div className="min-w-0 flex-1">
            <h2 id="h-detalle" className="truncate text-lg font-semibold leading-tight tracking-tight">{name}</h2>
            <p className="min-h-4.5 text-xs text-muted-foreground lg:text-sm">
              {schedules && rows.length > 1 && <>{common > 0 && `${plural(common, "clase", "clases")} en común · `}{hours(freeTotal)}&nbsp;h libres a la vez<span className="sm:hidden"> por semana</span></>}
            </p>
          </div>
          <Button type="button" size="sm" className="hidden md:inline-flex" onClick={() => onPlan(target)}><CalendarPlus className="size-4" />Nuevo plan</Button>
          <Button type="button" variant={wide ? "ghost" : "outline"} size="icon" onClick={() => setMenu(true)} aria-label={group ? "Personas y opciones del grupo" : `Opciones de ${name}`} title="Más opciones"><Ellipsis className="size-5" /></Button>
          <Button type="button" variant="ghost" size="icon" onClick={onBack} aria-label="Cerrar la comparación" title="Cerrar (Esc)" className="-ml-2 hidden xl:inline-flex"><X className="size-5" /></Button>
        </header>

        {/* De quién es cada color. En un grupo, además, se elige quiénes entran: por eso solo ahí parecen botones */}
        {(group || wide) && (
          <div className="sm:flex sm:items-center sm:justify-between sm:gap-4 sm:border-t sm:px-4 sm:py-2.5">
            <div role="group" aria-label={group ? "A quién comparar" : "De quién es cada color"} className={cn("no-scrollbar flex items-center max-sm:-mx-4 max-sm:overflow-x-auto max-sm:px-4 sm:flex-wrap", group ? "gap-1.5" : "gap-x-5 gap-y-1")}>
              {people.map((x) => {
                const me = x === s.me, on = !off.includes(x)
                const inner = <><span aria-hidden className={cn("subject-fill size-3.5 shrink-0 rounded-full border-2 transition-opacity", !on && "opacity-30")} style={{ "--sbg": colors[x].bg, "--sb": colors[x].border } as React.CSSProperties} />{me ? "Tú" : firstName(s.people[x].name)}</>
                const chip = "inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3 text-sm font-medium pointer-coarse:h-11"
                return me || !group ? <span key={x} className={cn("inline-flex shrink-0 items-center gap-2 text-sm font-medium", group && "pr-2 max-sm:pl-1")}>{inner}</span> : (
                  <button key={x} type="button" aria-pressed={on} onClick={() => setOff((p) => (on ? [...p, x] : p.filter((y) => y !== x)))} title={on ? "Quitar de la comparación" : "Incluir en la comparación"}
                    className={cn(chip, "transition-colors", on ? "bg-card hover:bg-muted" : "border-dashed text-muted-foreground line-through hover:text-foreground")}>{inner}</button>
                )
              })}
              {wide && !group && <span className="inline-flex items-center gap-2 text-sm text-muted-foreground max-lg:hidden"><span aria-hidden className="size-3.5 shrink-0 rounded-[4px] bg-brand/25" />Libres: toca para agendar</span>}
            </div>
            {wide && (
              <div className="flex shrink-0 gap-0.5 self-start rounded-lg bg-muted p-1" role="group" aria-label="Cómo ver los horarios">
                {([["Día", day], ["Semana", null]] as const).map(([text, to]) => {
                  const on = (chosen === null) === (to === null)
                  return <button key={text} type="button" aria-pressed={on} onClick={() => setChosen(to)} className={cn("h-8 rounded-md px-3 text-sm font-medium transition-colors pointer-coarse:h-9", on ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground hover:text-foreground")}>{text}</button>
                })}
              </div>
            )}
          </div>
        )}

        {noSchedule.length > 0 && noSchedule.length < people.length && (
          <p className={cn("bg-muted px-4 py-3 text-sm", wide ? "border-t" : "rounded-xl")}>
            {noSchedule.includes(s.me) ? "Todavía no tienes clases en tu horario, así que sales libre todo el día." : `${names(noSchedule.map((x) => firstName(s.people[x].name)))} todavía no ${noSchedule.length === 1 ? "tiene" : "tienen"} clases en su horario: ${noSchedule.length === 1 ? "sale" : "salen"} libre todo el día.`}
          </p>
        )}

        {!schedules ? <div className="skeleton h-[32rem] rounded-xl sm:rounded-t-none" role="status" aria-label="Cargando los horarios" />
          : rows.length < 2 ? <p className="border-dashed p-8 text-center text-muted-foreground max-sm:rounded-xl max-sm:border sm:border-t">Elige al menos a una persona para comparar.</p>
          : wide ? (
            <CompararHorarios {...compare} days={days} only={chosen !== null ? day : null} plans={week} px={ROW_PX[settings.rowHeight]} onDay={setChosen} />
          ) : (
            <div className="space-y-3">
              <div className="flex gap-0.5 rounded-lg bg-muted p-1" role="group" aria-label="Cómo ver los horarios">
                {([["Día", false], ["Semana", true]] as const).map(([text, to]) => (
                  <button key={text} type="button" aria-pressed={semana === to} onClick={() => setSemana(to)}
                    className={cn("h-9 flex-1 rounded-md text-sm font-medium transition-colors", semana === to ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground")}>{text}</button>
                ))}
              </div>
              {semana ? (
                <div className="overflow-hidden rounded-xl border bg-card">
                  <CompararHorarios {...compare} days={days} only={null} plans={week} px={44} compact onDay={(d) => { setSemana(false); setChosen(d) }} />
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t px-3 py-2 text-xs text-muted-foreground">
                    {/* de quién es cada color (en un grupo, los chips de arriba ya lo dicen) */}
                    {!group && rows.map((r) => <span key={r.person.id} className="inline-flex items-center gap-1.5 font-medium text-foreground"><span aria-hidden className="subject-fill size-2.5 rounded-full border-2" style={{ "--sbg": r.color.bg, "--sb": r.color.border } as React.CSSProperties} />{r.label}</span>)}
                    <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-[3px] bg-brand/25" />Libres a la vez</span>
                    <span className="w-full">Toca un día o una clase para verlo en detalle.</span>
                  </div>
                </div>
              ) : <>
              <div role="group" aria-label="Día" className="grid gap-1" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
                {days.map((d) => {
                  const date = addDays(monday, d), isToday = date === today, on = d === day
                  const free = date < today ? 0 : freeOf(d, isToday && now ? now.min : 0) // lo que ya pasó no se puede aprovechar
                  return (
                    <button key={d} type="button" aria-pressed={on} onClick={() => setChosen(d)} aria-label={`${DAYS[d]}${isToday ? " (hoy)" : ""}: ${hours(free)} horas libres a la vez`}
                      className="flex min-h-18 select-none flex-col items-center justify-center gap-1 rounded-lg py-1">
                      <span className={cn("text-xs font-medium", on ? "text-foreground" : "text-muted-foreground")}>{DAY_SHORT[d]}</span>
                      <span className={cn("num grid size-9 place-items-center rounded-full font-semibold transition-colors duration-200 tight:size-auto tight:min-w-7 tight:px-1", on ? "bg-brand text-brand-foreground" : isToday ? "bg-brand/12 text-brand" : "")}>{dateOf(date).getDate()}</span>
                      <span aria-hidden className={cn("text-xs tabular-nums", free > 0 ? "font-medium text-brand" : "text-muted-foreground")}>{free ? `${hours(free)} h` : date < today ? "\u00a0" : "—"}</span>
                    </button>
                  )
                })}
              </div>
              <div key={day} className="animate-push touch-pan-y" style={{ "--push": push } as React.CSSProperties} onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }} onTouchEnd={onTouchEnd}>
                <CompararDia {...compare} day={day} plans={week} />
              </div>
              </>}
            </div>
          )}
      </div>

      {upcoming.length > 0 && <PlanList title="Planes" plans={upcoming} social={s} label={label} onPlan={onPlan} />}

      <Fab label="Nuevo plan" onClick={() => onPlan(target)} />

      <Dialog open={menu} onOpenChange={setMenu}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{name}</DialogTitle>
            <DialogDescription>{group ? "Solo tus amigos ven el nombre de tus clases. Los demás del grupo ven las horas en que estás ocupado." : "Los dos ven el horario del otro. Nunca notas ni faltas."}</DialogDescription>
          </DialogHeader>
          {group && (
            <ul className="divide-y rounded-lg border">
              {people.map((x) => (
                <li key={x} className="flex min-h-13 items-center gap-3 px-3 py-1.5">
                  <PersonAvatar person={s.people[x]} color={colors[x]} className="size-8" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{x === s.me ? "Tú" : s.people[x].name}</span>
                    {x === group.ownerId && <span className="block text-xs text-muted-foreground">Administra el grupo</span>}
                  </span>
                  {x !== s.me && !s.friends.includes(x) && (s.outgoing.includes(x)
                    ? <span className="text-xs text-muted-foreground">Solicitud enviada</span>
                    : <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => act(() => (s.incoming.includes(x) ? acceptFriend(x) : requestFriend({ mateId: x })))} aria-label={`Agregar a ${s.people[x].name}`}><UserPlus className="size-4" />{s.incoming.includes(x) ? "Aceptar" : "Agregar"}</Button>)}
                </li>
              ))}
            </ul>
          )}
          <ActionList actions={actions} busy={busy} />
        </DialogContent>
      </Dialog>
    </section>
  )
}

/* ───────────── Crear o editar un grupo ───────────── */

type SaveGroup = (g: { id?: string; name: string; memberIds: string[] }) => Promise<string | null>

function GroupDialog({ state, social, onClose, onSave }: { state: { open: boolean; editing?: Group }; social: Social; onClose: () => void; onSave: SaveGroup }) {
  useSheetBack(state.open, onClose)
  return (
    <Dialog open={state.open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{state.editing ? "Editar grupo" : "Nuevo grupo"}</DialogTitle>
          <DialogDescription>{state.editing ? "Los cambios les aparecen a todos." : "Elige a quiénes incluir. El grupo les aparece también a ellos."}</DialogDescription>
        </DialogHeader>
        <GroupForm key={state.editing?.id ?? "nuevo"} social={social} editing={state.editing} onClose={onClose} onSave={onSave} />
      </DialogContent>
    </Dialog>
  )
}

function GroupForm({ social: s, editing, onClose, onSave }: { social: Social; editing?: Group; onClose: () => void; onSave: SaveGroup }) {
  const before = editing?.memberIds.filter((x) => x !== s.me) ?? []
  const [name, setName] = useState(editing?.name ?? "")
  const [picked, setPicked] = useState(before)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useDirty(name.trim() !== (editing?.name ?? "") || picked.length !== before.length || picked.some((x) => !before.includes(x)))
  const options = [...new Set([...before, ...s.friends])]
  const colors = colorsOf(options)
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError("Ponle un nombre al grupo.")
    if (!picked.length) return setError("Elige al menos a una persona.")
    setBusy(true)
    const err = await onSave({ id: editing?.id, name: name.trim(), memberIds: picked })
    setBusy(false)
    if (err) setError(err); else onClose()
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="grupo-nombre" className="font-medium">Nombre</label>
        <Input id="grupo-nombre" value={name} onChange={(e) => { setName(e.target.value); setError("") }} maxLength={40} placeholder="Ej.: Proyecto de Física" aria-invalid={!!error && !name.trim()} />
      </div>
      <fieldset className="min-w-0">
        <legend className="mb-1.5 font-medium">Personas</legend>
        <ul className="max-h-[45dvh] divide-y overflow-y-auto rounded-xl border">
          {options.map((id) => {
            const on = picked.includes(id)
            return (
              <li key={id}>
                <label className="flex min-h-14 cursor-pointer items-center gap-3 px-3 py-1.5 transition-colors hover:bg-muted/60 has-focus-visible:bg-muted">
                  <PersonAvatar person={s.people[id]} color={colors[id]} className="size-9" />
                  <span className="min-w-0 flex-1 truncate font-medium">{s.people[id].name}</span>
                  <input type="checkbox" checked={on} onChange={() => { setError(""); setPicked((p) => (on ? p.filter((x) => x !== id) : [...p, id])) }} className="peer sr-only" />
                  <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors", on ? "border-brand bg-brand text-brand-foreground" : "border-input")}>{on && <Check className="size-4 animate-pop" strokeWidth={3} />}</span>
                </label>
              </li>
            )
          })}
        </ul>
      </fieldset>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="sheet-actions flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button type="submit" disabled={busy}>{editing ? "Guardar" : "Crear grupo"}</Button>
      </div>
    </form>
  )
}
