import { NextResponse } from "next/server"
import { z } from "zod"
import { and, eq } from "drizzle-orm"
import { auth } from "@/auth"
import { cancelOccurrence, getOccurrenceById, updateOccurrence } from "@/lib/class-repository"
import { db } from "@/db"
import { scheduledReminders } from "@/db/schema"
import { sendWhatsApp } from "@/lib/notification-service"
import { logError, logInfo } from "@/lib/logger"

const uuidSchema = z.string().uuid()

const patchOccurrenceSchema = z.object({
  status: z.enum(["active", "cancelled", "rescheduled"]).optional(),
  occurrenceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  overrideAddress: z.string().optional(),
  overridePostalCode: z.string().length(6).optional(),
  attendanceStatus: z.enum(["attended", "absent", "excused"]).nullable().optional(),
  notes: z.string().optional(),
})

type RouteParams = { params: Promise<{ id: string }> }

export async function PATCH(request: Request, { params }: RouteParams) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  if (!uuidSchema.safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const body = await request.json()
  const parsed = patchOccurrenceSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
  }

  const occ = await updateOccurrence(id, parsed.data).catch(() => null)
  if (!occ) return NextResponse.json({ error: "Conflict or not found" }, { status: 409 })

  const isCancelled = parsed.data.status === "cancelled"
  const isRescheduled =
    parsed.data.occurrenceDate !== undefined ||
    parsed.data.startTime !== undefined ||
    parsed.data.endTime !== undefined

  if (isCancelled) {
    await db
      .update(scheduledReminders)
      .set({ status: "skipped" })
      .where(
        and(
          eq(scheduledReminders.occurrenceId, id),
          eq(scheduledReminders.status, "pending"),
        ),
      )
  }

  if (isCancelled || isRescheduled) {
    const full = await getOccurrenceById(id)
    if (full) {
      const results = await sendOccurrenceChangeNotification(
        isCancelled ? "cancelled" : "rescheduled",
        full.class.subject,
        occ.occurrenceDate,
        occ.startTime ?? full.class.startTime,
      )
      const failed = results.filter((r) => !r.ok)
      const succeeded = results.filter((r) => r.ok)
      if (succeeded.length > 0) {
        logInfo("occurrence_notify", `Sent ${isCancelled ? "cancellation" : "reschedule"} notification`, { count: succeeded.length })
      }
      for (const f of failed) {
        logError("occurrence_notify", new Error(f.error ?? "unknown"), { recipientIndex: results.indexOf(f) })
      }
    }
  }

  return NextResponse.json(occ)
}

async function sendOccurrenceChangeNotification(
  type: "cancelled" | "rescheduled",
  subject: string,
  date: string,
  startTime: string,
): Promise<{ phone: string; ok: boolean; error?: string }[]> {
  const msg =
    type === "cancelled"
      ? `Class cancelled: ${subject} on ${date} has been cancelled.`
      : `Class rescheduled: ${subject} — new time ${startTime} SGT on ${date}.`

  const phones = [
    process.env.ADMIN_PHONE,
    process.env.SPOUSE_PHONE,
    process.env.NANNY_PHONE,
  ].filter(Boolean) as string[]

  const results = await Promise.allSettled(phones.map((p) => sendWhatsApp(p, msg)))

  return results.map((r, i) => ({
    phone: phones[i],
    ok: r.status === "fulfilled",
    error: r.status === "rejected" ? String(r.reason) : undefined,
  }))
}

export async function DELETE(_req: Request, { params }: RouteParams) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  if (!uuidSchema.safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404 })

  await cancelOccurrence(id)
  return new NextResponse(null, { status: 204 })
}
