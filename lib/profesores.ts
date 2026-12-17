import type { SemestersMeta, Teacher } from "./horario-data"

export const norm = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim()

export type PastSemester = { id: string; name: string; teachers: { teacher: Teacher; subjects: { name: string; bg: string; border: string }[] }[] }

/**
 * Profesores de los demás semestres que todavía no están en este, del semestre más nuevo al más viejo. El que se repite
 * (mismo registro o mismo nombre) sale una sola vez, con sus datos más recientes.
 */
export function pastTeachers(meta: SemestersMeta, current: Teacher[]): PastSemester[] {
  const seen = new Set(current.flatMap((t) => [t.id, norm(t.name)]))
  const out: PastSemester[] = []
  for (const sem of [...meta.list].reverse()) {
    const data = sem.id === meta.activeId ? undefined : meta.archive[sem.id]
    const teachers = (data?.subjectConfigs["__teachers"]?.teachers ?? []).filter((t) => t.name.trim() && !seen.has(t.id) && !seen.has(norm(t.name)))
    if (!data || !teachers.length) continue
    for (const t of teachers) seen.add(t.id).add(norm(t.name))
    out.push({
      id: sem.id, name: sem.name,
      teachers: teachers.sort((a, b) => a.name.localeCompare(b.name, "es"))
        .map((teacher) => ({ teacher, subjects: data.subjects.filter((s) => s.teacherIds?.includes(teacher.id)).map(({ name, bg, border }) => ({ name, bg, border })) })),
    })
  }
  return out
}

/** Copia para este semestre. El horario de asesorías solo si se pide: suele cambiar de un semestre a otro. */
export const importedTeacher = ({ id, name, email, phone, office, hours, slots }: Teacher, withSlots: boolean): Teacher =>
  ({ id, name, email, phone, office, ...(withSlots && { hours, slots }) })
