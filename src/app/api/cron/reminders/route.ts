import { NextResponse } from "next/server"
import { and, eq, gte, lte } from "drizzle-orm"

import { db } from "@/db"
import { scheduledReminders } from "@/db/schema"
import { sendReminderNotification, sendWeeklySummary } from "@/lib/notification-service"
import { getOccurrencesInRange } from "@/lib/class-repository"
import { logError } from "@/lib/logger"

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization")
  const secret = process.env.CRON_SECRET
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const now = new Date()
  const staleThreshold = new Date(now.getTime() - 30 * 60_000)

  const pending = await db.query.scheduledReminders.findMany({
    where: and(
      eq(scheduledReminders.status, "pending"),
      lte(scheduledReminders.fireAt, now),
      gte(scheduledReminders.fireAt, staleThreshold),
    ),
    with: {
      occurrence: {
        with: { class: true },
      },
    },
    limit: 50,
  })

  let sent = 0
  let skipped = 0

  for (const reminder of pending) {
    const occ = reminder.occurrence
    const cls = occ?.class

    if (!occ || !cls) {
      await db
        .update(scheduledReminders)
        .set({ status: "skipped", errorMessage: "Occurrence or class not found" })
        .where(eq(scheduledReminders.id, reminder.id))
      skipped++
      continue
    }

    const reminderType = reminder.type
    if (reminderType === "weekly_summary") {
      // weekly_summary rows can't exist (occurrenceId FK prevents standalone rows) — skip defensively
      skipped++
      continue
    }

    try {
      await sendReminderNotification({
        type: reminderType,
        subject: cls.subject,
        startTime: occ.startTime ?? cls.startTime,
        endTime: occ.endTime ?? cls.endTime,
        classCenterName: cls.classCenterName,
        address: occ.overrideAddress ?? cls.address,
        travelTimeMinutes: cls.classType === "in_condo" ? 10 : cls.travelTimeMinutes,
        materials: cls.materials,
      })

      await db
        .update(scheduledReminders)
        .set({ status: "sent", sentAt: new Date() })
        .where(eq(scheduledReminders.id, reminder.id))
      sent++
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      logError("cron_reminder", err, { occurrenceId: reminder.occurrenceId, type: reminder.type })
      await db
        .update(scheduledReminders)
        .set({ status: "skipped", errorMessage: message })
        .where(eq(scheduledReminders.id, reminder.id))
      skipped++
    }
  }

  // Weekly summary — fires exactly once at 18:00 SGT (10:00 UTC) on Sundays
  const isSunday6pmSgt =
    now.getUTCDay() === 0 && now.getUTCHours() === 10 && now.getUTCMinutes() === 0

  let weeklySummary = false
  if (isSunday6pmSgt) {
    // Idempotency note: Vercel does not retry a cron invocation that returns 2xx.
    // The getUTCMinutes() === 0 check means only one invocation per minute can trigger
    // this block. A DB sentinel is not feasible here because scheduled_reminders requires
    // a non-null occurrence FK. Acceptable risk for a single-family app.

    const monday = new Date(now)
    monday.setUTCDate(monday.getUTCDate() + 1)
    const sunday = new Date(monday)
    sunday.setUTCDate(sunday.getUTCDate() + 6)

    const from = monday.toISOString().slice(0, 10)
    const to = sunday.toISOString().slice(0, 10)

    const weekOccs = await getOccurrencesInRange(from, to)
    const active = weekOccs.filter((o) => o.status !== "cancelled")

    await sendWeeklySummary(
      active.map((o) => ({
        occurrenceDate: o.occurrenceDate,
        startTime: o.startTime ?? o.class.startTime,
        endTime: o.endTime ?? o.class.endTime,
        subject: o.class.subject,
        classCenterName: o.class.classCenterName,
        address: o.overrideAddress ?? o.class.address,
        materials: o.class.materials,
      })),
    )
    weeklySummary = true
  }

  return NextResponse.json({ processed: pending.length, sent, skipped, weeklySummary })
}
