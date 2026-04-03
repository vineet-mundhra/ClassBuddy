import { and, eq, gte, inArray } from "drizzle-orm"

import { db } from "@/db"
import { classOccurrences, scheduledReminders } from "@/db/schema"
import type { Class } from "@/db/schema"
import { toSgtDate } from "@/lib/recurrence-engine"

const SCHEDULE_DAYS = 14

export async function scheduleRemindersForClass(cls: Class): Promise<void> {
  const today = new Date().toISOString().slice(0, 10)

  const occs = await db.query.classOccurrences.findMany({
    where: and(
      eq(classOccurrences.classId, cls.id),
      gte(classOccurrences.occurrenceDate, today),
      eq(classOccurrences.status, "active"),
    ),
  })

  if (occs.length === 0) return

  const occIds = occs.map((o) => o.id)

  // Delete pending reminders so re-saves with updated times take effect
  await db
    .delete(scheduledReminders)
    .where(
      and(
        inArray(scheduledReminders.occurrenceId, occIds),
        eq(scheduledReminders.status, "pending"),
      ),
    )

  if (cls.classType === "online") return

  const travelMins =
    cls.classType === "in_condo" ? 10 : (cls.travelTimeMinutes ?? null)

  const now = new Date()
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() + SCHEDULE_DAYS)
  const cutoffStr = cutoff.toISOString().slice(0, 10)

  const rows: Array<{
    occurrenceId: string
    type: "prep" | "leave" | "pickup"
    fireAt: Date
    status: "pending"
  }> = []

  for (const occ of occs) {
    if (occ.occurrenceDate > cutoffStr) continue

    const startTime = occ.startTime ?? cls.startTime
    const endTime = occ.endTime ?? cls.endTime
    const startUtc = toSgtDate(occ.occurrenceDate, startTime)
    const endUtc = toSgtDate(occ.occurrenceDate, endTime)

    const prepAt = new Date(startUtc.getTime() - 15 * 60_000)
    if (prepAt > now) {
      rows.push({ occurrenceId: occ.id, type: "prep", fireAt: prepAt, status: "pending" })
    }

    if (travelMins !== null) {
      const leaveAt = new Date(startUtc.getTime() - travelMins * 60_000)
      if (leaveAt > now) {
        rows.push({ occurrenceId: occ.id, type: "leave", fireAt: leaveAt, status: "pending" })
      }

      const pickupAt = new Date(endUtc.getTime() - (travelMins + 10) * 60_000)
      if (pickupAt > now) {
        rows.push({ occurrenceId: occ.id, type: "pickup", fireAt: pickupAt, status: "pending" })
      }
    }
  }

  if (rows.length > 0) {
    await db.insert(scheduledReminders).values(rows)
  }
}
