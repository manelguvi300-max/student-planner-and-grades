import { DrizzleQueryError } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { Pool } from "pg"
import * as schema from "./schema"

// Un error de consulta trae los valores enviados (ids, notas, nombres…) y Next lo escribe en los registros. Al imprimirlo
// queda solo lo que sirve para arreglarlo: la consulta sin valores, el código de Postgres y en qué parte del código fue.
Object.defineProperty(DrizzleQueryError.prototype, Symbol.for("nodejs.util.inspect.custom"), {
  value(this: DrizzleQueryError) {
    const c = this.cause as { code?: string; table?: string; constraint?: string } | undefined
    const at = this.stack?.split("\n").filter((l) => /^\s+at /.test(l)).slice(0, 6).join("\n") ?? ""
    return `Error de base de datos ${[c?.code, c?.table, c?.constraint].filter(Boolean).join(" ")}\n  consulta: ${this.query}\n${at}`
  },
})

export const pool = new Pool({ connectionString: process.env.DATABASE_URL })
export const db = drizzle(pool, { schema })
