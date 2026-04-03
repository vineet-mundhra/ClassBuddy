import { integer, pgTable, timestamp, unique, uuid, varchar } from "drizzle-orm/pg-core"

export const travelTimeCache = pgTable(
  "travel_time_cache",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    originPostal: varchar("origin_postal", { length: 6 }).notNull(),
    destPostal: varchar("dest_postal", { length: 6 }).notNull(),
    minutes: integer("minutes").notNull(),
    lastUpdated: timestamp("last_updated", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [unique("travel_time_cache_route_unique").on(table.originPostal, table.destPostal)],
)

export type TravelTimeCache = typeof travelTimeCache.$inferSelect
export type NewTravelTimeCache = typeof travelTimeCache.$inferInsert
