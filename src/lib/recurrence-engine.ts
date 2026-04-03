import type { Class } from "@/db/schema"

export type OccurrenceInput = Pick<
  Class,
  "id" | "recurrenceType" | "recurrenceDays" | "startTime" | "endTime" | "isActive"
>

/**
 * Returns YYYY-MM-DD strings for all dates a class occurs within [from, to].
 * All dates are in SGT — callers must pass SGT-aligned boundaries.
 */
export function getOccurrenceDates(
  cls: OccurrenceInput,
  from: Date,
  to: Date,
): string[] {
  if (!cls.isActive) return []

  const dates: string[] = []
  const cursor = new Date(from)
  cursor.setHours(0, 0, 0, 0)

  const end = new Date(to)
  end.setHours(23, 59, 59, 999)

  while (cursor <= end) {
    const dayOfWeek = cursor.getDay() // 0 = Sun … 6 = Sat

    const occurs =
      cls.recurrenceType === "daily" ||
      (cls.recurrenceType === "specific_days" &&
        (cls.recurrenceDays ?? []).includes(dayOfWeek)) ||
      (cls.recurrenceType === "weekly" &&
        (cls.recurrenceDays ?? []).includes(dayOfWeek))

    if (occurs) {
      dates.push(toDateString(cursor))
    }

    cursor.setDate(cursor.getDate() + 1)
  }

  return dates
}

/** Returns a YYYY-MM-DD string from a Date (local time). */
export function toDateString(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

/**
 * Returns a Date object for the given YYYY-MM-DD date and HH:MM time,
 * interpreted in Asia/Singapore (UTC+8).
 */
export function toSgtDate(dateStr: string, timeStr: string): Date {
  const [year, month, day] = dateStr.split("-").map(Number)
  const [hour, minute] = timeStr.split(":").map(Number)
  // SGT = UTC+8, so subtract 8 hours to get UTC
  return new Date(Date.UTC(year, month - 1, day, hour - 8, minute))
}

/** Returns a SGT Date range for a rolling N-day window starting today. */
export function rollingWindow(days: number): { from: Date; to: Date } {
  const now = new Date()
  const from = new Date(now)
  from.setHours(0, 0, 0, 0)
  const to = new Date(from)
  to.setDate(to.getDate() + days - 1)
  to.setHours(23, 59, 59, 999)
  return { from, to }
}
