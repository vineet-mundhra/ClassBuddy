import {
  boolean,
  decimal,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"

export const classes = pgTable("classes", {
  id: uuid("id").primaryKey().defaultRandom(),

  // Class identity
  subject: text("subject").notNull(),
  teacherName: text("teacher_name"),
  classCenterName: text("class_center_name"),
  classCenterContact: text("class_center_contact"),

  // Location
  // 'online' | 'in_condo' | 'outside'
  classType: text("class_type").notNull().$type<"online" | "in_condo" | "outside">(),
  address: text("address"),
  postalCode: varchar("postal_code", { length: 6 }),
  travelTimeMinutes: integer("travel_time_minutes"),

  // Schedule
  // 'daily' | 'specific_days' | 'weekly'
  recurrenceType: text("recurrence_type").notNull().$type<"daily" | "specific_days" | "weekly">(),
  // 0 = Sunday … 6 = Saturday; used when recurrenceType = 'specific_days' or 'weekly'
  recurrenceDays: integer("recurrence_days").array(),
  startTime: text("start_time").notNull(), // "HH:MM" in SGT
  endTime: text("end_time").notNull(),     // "HH:MM" in SGT

  // Materials & fees
  materials: text("materials").array(),
  feeAmount: decimal("fee_amount", { precision: 10, scale: 2 }),
  feeCurrency: text("fee_currency").default("SGD"),
  feeDueDay: text("fee_due_day"), // e.g. "1st of month"

  // Notes
  notes: text("notes"),

  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
})

export type Class = typeof classes.$inferSelect
export type NewClass = typeof classes.$inferInsert
