import { pgTable, text, timestamp, boolean, jsonb, integer, bigserial, primaryKey, index } from "drizzle-orm/pg-core"

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("emailVerified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
})

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expiresAt").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  ipAddress: text("ipAddress"),
  userAgent: text("userAgent"),
  userId: text("userId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
})

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("accountId").notNull(),
  providerId: text("providerId").notNull(),
  userId: text("userId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("accessToken"),
  refreshToken: text("refreshToken"),
  idToken: text("idToken"),
  accessTokenExpiresAt: timestamp("accessTokenExpiresAt"),
  refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
})

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow(),
  updatedAt: timestamp("updatedAt").defaultNow(),
})

export const plannerData = pgTable("planner_data", {
  userId: text("userId").primaryKey(),
  subjects: jsonb("subjects").notNull().default([]),
  classes: jsonb("classes").notNull().default([]),
  grades: jsonb("grades").notNull().default({}),
  exams: jsonb("exams").notNull().default([]),
  // NUEVAS COLUMNAS:
  absences: jsonb("absences").notNull().default([]),
  subjectConfigs: jsonb("subjectConfigs").notNull().default({}),
  hiddenSubjects: jsonb("hiddenSubjects").notNull().default({}),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
})

/* ───────────── Amigos, grupos y planes (ver lib/social-server.ts) ─────────────
 * Todo cuelga de la cuenta: al eliminarla se borra con ella. */

/** Una fila por pareja, con los ids en orden (a < b): así dos solicitudes cruzadas no crean dos amistades. */
export const friendship = pgTable("friendship", {
  a: text("a").notNull().references(() => user.id, { onDelete: "cascade" }),
  b: text("b").notNull().references(() => user.id, { onDelete: "cascade" }),
  requestedBy: text("requestedBy").notNull(),
  accepted: boolean("accepted").notNull().default(false),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.a, t.b] }), index("friendship_b_idx").on(t.b)])

export const friendGroup = pgTable("friend_group", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  // quien lo administra; si ya no está en el grupo, pasa a ser quien lleve más tiempo en él
  ownerId: text("ownerId").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
})

export const friendGroupMember = pgTable("friend_group_member", {
  groupId: text("groupId").notNull().references(() => friendGroup.id, { onDelete: "cascade" }),
  userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.groupId, t.userId] }), index("friend_group_member_user_idx").on(t.userId)])

/** Un plan entre dos amigos (withId) o de un grupo (groupId). */
export const sharedPlan = pgTable("shared_plan", {
  id: text("id").primaryKey(),
  createdBy: text("createdBy").notNull().references(() => user.id, { onDelete: "cascade" }),
  withId: text("withId").references(() => user.id, { onDelete: "cascade" }),
  groupId: text("groupId").references(() => friendGroup.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  place: text("place").notNull().default(""),
  date: text("date").notNull(), // AAAA-MM-DD; si se repite, la primera vez
  startTime: integer("startTime").notNull(), // minutos desde medianoche, como las clases
  endTime: integer("endTime").notNull(),
  weekly: boolean("weekly").notNull().default(false),
  answers: jsonb("answers").notNull().default({}), // { idUsuario: "si" | "no" }
  createdAt: timestamp("createdAt").notNull().defaultNow(),
}, (t) => [index("shared_plan_by_idx").on(t.createdBy), index("shared_plan_with_idx").on(t.withId), index("shared_plan_group_idx").on(t.groupId)])

/** Códigos para compartir: el de amistad de cada persona y los de un horario (copia del momento, con vencimiento). */
export const shareCode = pgTable("share_code", {
  code: text("code").primaryKey(),
  userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // "amigo" | "horario"
  toUserId: text("toUserId").references(() => user.id, { onDelete: "cascade" }), // horario enviado a un amigo
  data: jsonb("data"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  expiresAt: timestamp("expiresAt"),
}, (t) => [index("share_code_user_idx").on(t.userId), index("share_code_to_idx").on(t.toUserId)])

/** Dispositivos donde alguien activó los avisos. Una fila por navegador: si ahí entra otra cuenta, pasa a ser suya. */
export const pushDevice = pgTable("push_device", {
  endpoint: text("endpoint").primaryKey(), // dirección que da el navegador (Google, Apple, Mozilla…)
  userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
  p256dh: text("p256dh").notNull(), // llaves para cifrar el mensaje
  auth: text("auth").notNull(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
}, (t) => [index("push_device_user_idx").on(t.userId)])

/** LRS: actividades de aprendizaje en formato xAPI. `actor` es un código anónimo (lib/xapi.ts), no el id de la cuenta. */
export const xapiStatement = pgTable("xapi_statement", {
  seq: bigserial("seq", { mode: "number" }).notNull(), // orden de llegada, para pasar de página
  actor: text("actor").notNull(),
  id: text("id").notNull(),
  statement: jsonb("statement").notNull(),
  stored: timestamp("stored", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.actor, t.id] }), index("xapi_statement_actor_idx").on(t.actor, t.seq)])
