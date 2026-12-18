"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { getPlannerData, migrateFromLocal, savePlannerData, type PlannerState } from "@/app/actions/planner"
import { DEFAULT_CLASSES, NO_HIDDEN, normalizeHidden, migrateTeachers, teachersFromConfigs, withDirectory, kindsFromConfigs, withKinds, semestersFromConfigs, withSemesters, planesQueSiguen, vividColors, withTimes, SEMESTERS_KEY, TEACHERS_KEY, PLAN_KEY, type SemesterData, type Teacher, type EventKind, type ClassSession, type Exam, type Grade, type Absence, type SubjectConfig, type HiddenMap } from "@/lib/horario-data"
import type { Subject } from "@/lib/horario-data"
import { staleVersion } from "@/lib/nueva-version"

const LOCAL_KEYS = {
  classes: "horario.classes",
  grades: "horario.grades",
  exams: "horario.exams",
} as const

const MIGRATED_FLAG = "horario.migrated"
// Antes las materias ocultas vivían solo en este dispositivo; se suben una vez y se borran de aquí.
const OLD_HIDDEN_KEY = "planner_hidden_subjects"
const hiddenCount = (h: HiddenMap) => h.notas.length + h.faltas.length + h.examenes.length

function readLocalState(): PlannerState | null {
  try {
    const rawClasses = window.localStorage.getItem(LOCAL_KEYS.classes)
    const rawGrades = window.localStorage.getItem(LOCAL_KEYS.grades)
    const rawExams = window.localStorage.getItem(LOCAL_KEYS.exams)

    if (rawClasses === null && rawGrades === null && rawExams === null) return null

    return {
      subjects: [],
      classes: rawClasses ? (JSON.parse(rawClasses) as ClassSession[]) : DEFAULT_CLASSES,
      grades: rawGrades ? (JSON.parse(rawGrades) as Record<string, Grade[]>) : {},
      exams: rawExams ? (JSON.parse(rawExams) as Exam[]) : [],
      absences: [],
      subjectConfigs: {},
    }
  } catch {
    return null
  }
}

const EMPTY_SEMESTER: SemesterData = { subjects: [], classes: [], grades: {}, exams: [], absences: [], subjectConfigs: {}, hidden: NO_HIDDEN }
const isReserved = (k: string) => k.startsWith("__")
/** Datos reservados que pertenecen a cada semestre (no se comparten): profesores y el horario armado desde el PDF. */
const perSemester = (k: string) => k === TEACHERS_KEY || k === PLAN_KEY

/* ── Copia en este dispositivo ──────────────────────────────────────────────────
 * Cada cambio se guarda también en el teléfono o PC (localStorage) hasta que el servidor lo confirma.
 * Así, si se cierra la app sin conexión, nada se pierde: al volver a abrirla con internet se sube solo.
 * `base` es la huella de la versión del servidor sobre la que se hicieron los cambios: si al volver la cuenta
 * cambió desde otro lugar, no se pisa nada sin preguntar. */
export type SaveStatus = "saved" | "saving" | "offline" | "error"
type LocalCopy = { data: PlannerState; base: string; dirty: boolean; at: number }
const LOCAL_PREFIX = "planner.local:"

// JSON con las claves ordenadas: el servidor guarda JSONB y puede devolver las claves en otro orden
const canon = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(canon).join(",")}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort().filter((k) => (v as Record<string, unknown>)[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(",")}}`
  : JSON.stringify(v) ?? "null"
/** Huella corta de un estado (FNV-1a). */
export function hashOf(state: PlannerState): string {
  const str = canon({ ...state, hidden: normalizeHidden(state.hidden) })
  let h = 2166136261
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) }
  return `${(h >>> 0).toString(36)}.${str.length}`
}
const readLocal = (owner: string): LocalCopy | null => {
  try { const raw = localStorage.getItem(LOCAL_PREFIX + owner); return raw ? JSON.parse(raw) : null } catch { return null }
}
const writeLocal = (owner: string, copy: LocalCopy) => {
  try { localStorage.setItem(LOCAL_PREFIX + owner, JSON.stringify(copy)) } catch {} // sin espacio: queda solo en memoria, como antes
}
/** Al cerrar sesión: borra las copias ya subidas (las que tienen cambios pendientes se quedan hasta subirse). */
export function clearSyncedLocalCopies() {
  try {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith(LOCAL_PREFIX)) continue
      if (!JSON.parse(localStorage.getItem(k) ?? "{}").dirty) localStorage.removeItem(k)
    }
  } catch {}
}
/** Al eliminar la cuenta: borra su copia en este dispositivo, aunque tenga cambios sin subir. */
export function forgetLocalCopy(owner: string) {
  try { localStorage.removeItem(LOCAL_PREFIX + owner) } catch {}
}
/** ¿Quedan cambios de esta cuenta sin subir en este dispositivo? */
export const hasUnsyncedChanges = (owner: string) => !!readLocal(owner)?.dirty

export function usePlanner(initial: PlannerState, owner: string) {
  // Los datos llegan ya cargados desde el servidor (ver app/page.tsx); migrateTeachers pasa a los profesores antiguos al directorio.
  const [init] = useState(() => {
    const mig = migrateTeachers(initial.subjects ?? [], initial.subjectConfigs ?? {})
    return { ...initial, subjects: vividColors(mig.subjects), subjectConfigs: mig.configs, hidden: normalizeHidden(initial.hidden) }
  })
  const [subjects, setSubjects] = useState<Subject[]>(init.subjects)
  const [rawClasses, setClasses] = useState<ClassSession[]>(init.classes)
  const classes = useMemo(() => withTimes(rawClasses), [rawClasses]) // del servidor, de este dispositivo o de un semestre archivado
  const [grades, setGrades] = useState<Record<string, Grade[]>>(init.grades)
  const [exams, setExams] = useState<Exam[]>(init.exams)
  const [absences, setAbsences] = useState<Absence[]>(init.absences ?? [])
  const [subjectConfigs, setSubjectConfigs] = useState<Record<string, SubjectConfig>>(init.subjectConfigs)
  const [hidden, setHidden] = useState<HiddenMap>(init.hidden)

  // Una sola vez por dispositivo: datos del localStorage antiguo y materias ocultas de este dispositivo.
  useEffect(() => {
    let cancelled = false
    async function legacy() {
      try {
        if (!window.localStorage.getItem(MIGRATED_FLAG)) {
          const local = readLocalState()
          if (local) {
            const data = await migrateFromLocal(local)
            if (cancelled) return
            const mig = migrateTeachers(data.subjects ?? [], data.subjectConfigs ?? {})
            setSubjects(vividColors(mig.subjects))
            setClasses(data.classes)
            setGrades(data.grades)
            setExams(data.exams)
            setAbsences(data.absences ?? [])
            setSubjectConfigs(mig.configs)
          }
          window.localStorage.setItem(MIGRATED_FLAG, "true")
        }
        const old = window.localStorage.getItem(OLD_HIDDEN_KEY)
        if (old) {
          const local = normalizeHidden(JSON.parse(old))
          if (!hiddenCount(init.hidden) && hiddenCount(local)) setHidden(local) // la cuenta aún no tenía ocultas: se adoptan las de este dispositivo
          window.localStorage.removeItem(OLD_HIDDEN_KEY)
        }
      } catch {}
    }
    legacy()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Guardado: se espera a que el usuario deje de editar (700 ms) y se envía todo junto. Si la app pasa a segundo plano
  // o se cierra con cambios pendientes, se envían al instante (en el móvil el sistema puede matar la app en cualquier momento).
  const latest = useRef<PlannerState>({ subjects, classes, grades, exams, absences, subjectConfigs, hidden })
  latest.current = { subjects, classes, grades, exams, absences, subjectConfigs, hidden }
  const dirty = useRef(false)
  const inFlight = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const firstRun = useRef(true)
  const serverHash = useRef("")
  const [status, setStatus] = useState<SaveStatus>("saved")
  const [conflict, setConflict] = useState<LocalCopy | null>(null)

  const flush = useRef(() => {})
  flush.current = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    if (!dirty.current) return
    const snap = latest.current
    writeLocal(owner, { data: snap, base: serverHash.current, dirty: true, at: Date.now() }) // primero en el dispositivo
    if (inFlight.current) return // al terminar el envío en curso se manda lo nuevo
    dirty.current = false
    inFlight.current = true
    setStatus("saving")
    let failed = false
    savePlannerData(snap)
      .then(() => {
        serverHash.current = hashOf(snap)
        if (!dirty.current) { writeLocal(owner, { data: snap, base: serverHash.current, dirty: false, at: Date.now() }); setStatus("saved") }
      })
      .catch((e) => {
        dirty.current = true
        failed = true
        staleVersion(e)
        setStatus(navigator.onLine ? "error" : "offline")
      })
      .finally(() => {
        inFlight.current = false
        // cambios hechos durante el envío, o reintento tras un error (sin red se espera al evento "online")
        if (dirty.current && navigator.onLine) timer.current = setTimeout(() => flush.current(), failed ? 15_000 : 700)
      })
  }

  // Al abrir: ¿quedaron en este dispositivo cambios sin subir de la vez anterior?
  useEffect(() => {
    const h0 = hashOf(initial)
    serverHash.current = h0
    const local = readLocal(owner)
    if (!local) return
    const adopt = (copy: LocalCopy) => {
      const d = copy.data
      setSubjects(d.subjects); setClasses(d.classes); setGrades(d.grades); setExams(d.exams)
      setAbsences(d.absences ?? []); setSubjectConfigs(d.subjectConfigs); setHidden(normalizeHidden(d.hidden))
    }
    const localHash = hashOf(local.data)
    if (localHash === h0) { if (local.dirty) writeLocal(owner, { ...local, base: h0, dirty: false }); return } // ya estaba subido
    if (local.dirty) {
      // la cuenta no cambió desde que se hicieron: se aplican y se suben; si cambió desde otro lugar, se pregunta
      if (local.base === h0) adopt(local)
      else setConflict(local)
      return
    }
    // Sin conexión, la página viene de la copia guardada por el service worker, que puede ser más vieja que lo último que
    // se guardó aquí: se usa lo de este dispositivo. Con conexión manda el servidor (puede traer cambios de otro dispositivo).
    // ponytail: navigator.onLine puede mentir (red sin salida); en ese caso manda el servidor, como antes.
    if (!navigator.onLine) { serverHash.current = localHash; adopt(local) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const resolveConflict = (useLocal: boolean) => {
    if (!conflict) return
    if (useLocal) {
      const d = conflict.data
      setSubjects(d.subjects); setClasses(d.classes); setGrades(d.grades); setExams(d.exams)
      setAbsences(d.absences ?? []); setSubjectConfigs(d.subjectConfigs); setHidden(normalizeHidden(d.hidden))
    } else {
      writeLocal(owner, { data: latest.current, base: serverHash.current, dirty: false, at: Date.now() })
    }
    setConflict(null)
  }

  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return } // el primer render son los datos del servidor: nada que guardar
    dirty.current = true
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => flush.current(), 700)
  }, [subjects, classes, grades, exams, absences, subjectConfigs, hidden])

  useEffect(() => {
    const now = () => flush.current()
    const onHide = () => { if (document.visibilityState === "hidden") now() }
    const onOffline = () => { if (dirty.current || inFlight.current) setStatus("offline") }
    document.addEventListener("visibilitychange", onHide)
    window.addEventListener("pagehide", now)
    window.addEventListener("online", now) // al volver la red se envían los cambios que quedaron pendientes
    window.addEventListener("offline", onOffline)
    return () => {
      document.removeEventListener("visibilitychange", onHide); window.removeEventListener("pagehide", now)
      window.removeEventListener("online", now); window.removeEventListener("offline", onOffline); now()
    }
  }, [])

  // Al volver a la app se trae lo último de la cuenta: mientras tanto pudo cambiar en otro dispositivo (una nota desde el
  // celular con el computador abierto) o desde un widget. Si no, el próximo guardado (que va completo) lo desharía sin avisar.
  // Nunca pisa lo que está pendiente de subir aquí.
  useEffect(() => {
    const onShow = async () => {
      if (document.visibilityState !== "visible" || !navigator.onLine || dirty.current || inFlight.current) return
      const antes = latest.current, d = await getPlannerData().catch(() => null)
      // si se editó algo mientras llegaba, manda lo de aquí
      if (!d || dirty.current || inFlight.current || latest.current !== antes) return
      const h = hashOf(d)
      if (h === serverHash.current) return
      serverHash.current = h
      setSubjects(d.subjects); setClasses(d.classes); setGrades(d.grades); setExams(d.exams)
      setAbsences(d.absences ?? []); setSubjectConfigs(d.subjectConfigs); setHidden(normalizeHidden(d.hidden))
    }
    document.addEventListener("visibilitychange", onShow)
    return () => document.removeEventListener("visibilitychange", onShow)
  }, [])

  // directorio de profesores (vive dentro de subjectConfigs, sin cambiar la base de datos)
  const teachers = useMemo(() => teachersFromConfigs(subjectConfigs), [subjectConfigs])
  const setTeachers = (u: Teacher[] | ((prev: Teacher[]) => Teacher[])) =>
    setSubjectConfigs((prev) => withDirectory(prev, typeof u === "function" ? u(teachersFromConfigs(prev)) : u))

  // categorías propias de la agenda (también dentro de subjectConfigs)
  const kinds = useMemo(() => kindsFromConfigs(subjectConfigs), [subjectConfigs])
  const setKinds = (u: EventKind[] | ((prev: EventKind[]) => EventKind[])) =>
    setSubjectConfigs((prev) => withKinds(prev, typeof u === "function" ? u(kindsFromConfigs(prev)) : u))

  // semestres: el activo vive en el estado de siempre; los demás, archivados dentro de subjectConfigs (ver horario-data)
  const semesters = useMemo(() => semestersFromConfigs(subjectConfigs), [subjectConfigs])

  /** Guarda el semestre actual en el archivo y carga `target` (todo junto, para que se guarde una sola vez). */
  function loadSemester(nextId: string, list: typeof semesters.list, target: SemesterData, archive: typeof semesters.archive, keepExams = exams) {
    const current: SemesterData = {
      subjects, classes, grades, exams: keepExams, absences, hidden,
      subjectConfigs: Object.fromEntries(Object.entries(subjectConfigs).filter(([k]) => !isReserved(k) || perSemester(k))),
    }
    const nextArchive = { ...archive, [semesters.activeId]: current }
    delete nextArchive[nextId]
    // lo compartido entre semestres (regla global de faltas, categorías, estudio) se queda; profesores y plan van con su semestre
    const shared = Object.fromEntries(Object.entries(subjectConfigs).filter(([k]) => isReserved(k) && k !== SEMESTERS_KEY && !perSemester(k)))
    // semestres archivados antes de este cambio no traen profesores: se rescatan del directorio los que usan sus materias
    const used = new Set(target.subjects.flatMap((s) => s.teacherIds ?? []))
    const targetTeachers = target.subjectConfigs[TEACHERS_KEY]?.teachers ?? teachers.filter((t) => used.has(t.id))
    setSubjects(vividColors(target.subjects))
    setClasses(target.classes)
    setGrades(target.grades)
    setExams(target.exams)
    setAbsences(target.absences)
    setHidden(target.hidden)
    setSubjectConfigs(withSemesters(withDirectory({ ...target.subjectConfigs, ...shared }, targetTeachers), { list, activeId: nextId, archive: nextArchive }))
  }

  const switchSemester = (id: string) => {
    if (id === semesters.activeId || !semesters.list.some((s) => s.id === id)) return
    loadSemester(id, semesters.list, semesters.archive[id] ?? EMPTY_SEMESTER, semesters.archive)
  }

  /** Crea un semestre vacío ("desde 0") o con un horario ya puesto, y lo activa. Devuelve cómo deshacerlo. */
  const createSemester = (name: string, start?: { subjects: Subject[]; classes: ClassSession[] }) => {
    const clean = name.trim()
    if (!clean) return
    const id = `s-${Date.now().toString(36)}`
    // tus planes personales que vienen (un viaje, una cita) no se quedan en el semestre que termina: pasan contigo
    const d = new Date(), hoy = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
    const siguen = planesQueSiguen(exams, hoy), ids = new Set(siguen.map((e) => e.id))
    const base = start ? { ...EMPTY_SEMESTER, subjects: start.subjects, classes: start.classes, subjectConfigs: {} } : EMPTY_SEMESTER
    loadSemester(id, [...semesters.list, { id, name: clean }], { ...base, exams: siguen }, semesters.archive, exams.filter((e) => !ids.has(e.id)))
    return () => {
      setSubjects(subjects); setClasses(classes); setGrades(grades); setExams(exams)
      setAbsences(absences); setHidden(hidden); setSubjectConfigs(subjectConfigs)
    }
  }

  const updateMeta = (list: typeof semesters.list, archive = semesters.archive) =>
    setSubjectConfigs((prev) => withSemesters(prev, { list, activeId: semesters.activeId, archive }))

  const setSemesterDates = (id: string, desde?: string, hasta?: string) =>
    updateMeta(semesters.list.map((s) => (s.id === id ? { id: s.id, name: s.name, ...(desde && { desde }), ...(hasta && { hasta }) } : s)))

  const renameSemester = (id: string, name: string) => {
    const clean = name.trim()
    if (clean) updateMeta(semesters.list.map((s) => (s.id === id ? { ...s, name: clean } : s)))
  }

  /** Borra un semestre archivado (el activo no se puede borrar). */
  const deleteSemester = (id: string) => {
    if (id === semesters.activeId) return
    const { [id]: _gone, ...archive } = semesters.archive
    updateMeta(semesters.list.filter((s) => s.id !== id), archive)
  }

  return {
    status, retry: () => flush.current(), conflict, resolveConflict,
    semesters, switchSemester, createSemester, renameSemester, deleteSemester, setSemesterDates,
    teachers, setTeachers,
    kinds, setKinds,
    subjects, setSubjects,
    classes, setClasses,
    grades, setGrades,
    exams, setExams,
    absences, setAbsences,
    subjectConfigs, setSubjectConfigs,
    hidden, setHidden,
  }
}