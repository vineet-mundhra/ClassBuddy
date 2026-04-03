import { jsonb, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core"

export const conversationStates = pgTable("conversation_states", {
  id: uuid("id").primaryKey().defaultRandom(),

  // The WhatsApp phone number of the active conversation (E.164 format)
  phoneNumber: varchar("phone_number", { length: 20 }).notNull().unique(),

  // Which step in the conversation flow the user is at
  currentStep: text("current_step").notNull(),

  // Answers collected so far — shape depends on the active command
  accumulatedData: jsonb("accumulated_data").notNull().default({}),

  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),

  // Conversations expire after 30 minutes of inactivity
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
})

export type ConversationState = typeof conversationStates.$inferSelect
export type NewConversationState = typeof conversationStates.$inferInsert
