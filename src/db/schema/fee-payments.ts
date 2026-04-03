import { decimal, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core"
import { classes } from "./classes"

export const feePayments = pgTable(
  "fee_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    month: text("month").notNull(), // "YYYY-MM"
    paidAmount: decimal("paid_amount", { precision: 10, scale: 2 }),
    currency: text("currency").default("SGD"),
    paidAt: timestamp("paid_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("fee_payments_class_month_unique").on(table.classId, table.month),
  ],
)

export type FeePayment = typeof feePayments.$inferSelect
export type NewFeePayment = typeof feePayments.$inferInsert
