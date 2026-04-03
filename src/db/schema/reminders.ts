import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core"
import { classOccurrences } from "./occurrences"

export const scheduledReminders = pgTable("scheduled_reminders", {
  id: uuid("id").primaryKey().defaultRandom(),
  occurrenceId: uuid("occurrence_id")
    .notNull()
    .references(() => classOccurrences.id, { onDelete: "cascade" }),

  // 'prep' | 'leave' | 'pickup' | 'weekly_summary'
  type: text("type").notNull().$type<"prep" | "leave" | "pickup" | "weekly_summary">(),

  // When the reminder should fire (UTC)
  fireAt: timestamp("fire_at", { withTimezone: true }).notNull(),

  // 'pending' | 'sent' | 'skipped'
  status: text("status")
    .notNull()
    .default("pending")
    .$type<"pending" | "sent" | "skipped">(),

  sentAt: timestamp("sent_at", { withTimezone: true }),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
})

export type ScheduledReminder = typeof scheduledReminders.$inferSelect
export type NewScheduledReminder = typeof scheduledReminders.$inferInsert
