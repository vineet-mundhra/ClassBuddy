import { pgTable, text, timestamp, unique, uuid, varchar } from "drizzle-orm/pg-core"
import { classes } from "./classes"

export const classOccurrences = pgTable("class_occurrences", {
  id: uuid("id").primaryKey().defaultRandom(),
  classId: uuid("class_id")
    .notNull()
    .references(() => classes.id, { onDelete: "cascade" }),

  // Date of this specific occurrence (YYYY-MM-DD, SGT)
  occurrenceDate: text("occurrence_date").notNull(),

  // Override fields — null means fall back to the parent class value
  startTime: text("start_time"),
  endTime: text("end_time"),
  overrideAddress: text("override_address"),
  overridePostalCode: varchar("override_postal_code", { length: 6 }),

  // 'active' | 'cancelled' | 'rescheduled'
  status: text("status")
    .notNull()
    .default("active")
    .$type<"active" | "cancelled" | "rescheduled">(),

  // null until user records attendance for this occurrence
  attendanceStatus: text("attendance_status")
    .$type<"attended" | "absent" | "excused" | null>(),

  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
},
(table) => [
  unique("class_occurrences_class_date_unique").on(table.classId, table.occurrenceDate),
])

export type ClassOccurrence = typeof classOccurrences.$inferSelect
export type NewClassOccurrence = typeof classOccurrences.$inferInsert
