import { relations } from "drizzle-orm"
import { classes } from "./classes"
import { feePayments } from "./fee-payments"
import { classOccurrences } from "./occurrences"
import { scheduledReminders } from "./reminders"

export const classesRelations = relations(classes, ({ many }) => ({
  occurrences: many(classOccurrences),
  feePayments: many(feePayments),
}))

export const feePaymentsRelations = relations(feePayments, ({ one }) => ({
  class: one(classes, {
    fields: [feePayments.classId],
    references: [classes.id],
  }),
}))

export const occurrencesRelations = relations(classOccurrences, ({ one, many }) => ({
  class: one(classes, {
    fields: [classOccurrences.classId],
    references: [classes.id],
  }),
  reminders: many(scheduledReminders),
}))

export const remindersRelations = relations(scheduledReminders, ({ one }) => ({
  occurrence: one(classOccurrences, {
    fields: [scheduledReminders.occurrenceId],
    references: [classOccurrences.id],
  }),
}))
