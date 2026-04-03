import { and, desc, eq, gte, lte } from "drizzle-orm"
import { db } from "@/db"
import { classOccurrences, classes, feePayments } from "@/db/schema"
import type { NewClass, NewClassOccurrence, NewFeePayment } from "@/db/schema"
import { getOccurrenceDates, rollingWindow } from "./recurrence-engine"

const ROLLING_DAYS = 28 // generate 4 weeks of occurrences ahead

// ─── Classes ────────────────────────────────────────────────────────────────

export async function getAllClasses() {
  return db.query.classes.findMany({
    where: eq(classes.isActive, true),
    orderBy: classes.subject,
  })
}

export async function getClassById(id: string) {
  return db.query.classes.findFirst({ where: eq(classes.id, id) })
}

export async function createClass(data: NewClass) {
  const [cls] = await db.insert(classes).values(data).returning()
  await generateOccurrences(cls.id)
  return cls
}

export async function updateClass(id: string, data: Partial<NewClass>) {
  const [cls] = await db
    .update(classes)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(classes.id, id))
    .returning()

  // Regenerate future occurrences when schedule-affecting fields change
  if (
    data.recurrenceType !== undefined ||
    data.recurrenceDays !== undefined ||
    data.startTime !== undefined ||
    data.endTime !== undefined
  ) {
    await deleteFutureOccurrences(id)
    await generateOccurrences(id)
  }

  return cls
}

export async function deleteClass(id: string) {
  await db.delete(classes).where(eq(classes.id, id))
}

// ─── Occurrences ────────────────────────────────────────────────────────────

export async function getOccurrencesInRange(from: string, to: string) {
  return db.query.classOccurrences.findMany({
    where: and(
      gte(classOccurrences.occurrenceDate, from),
      lte(classOccurrences.occurrenceDate, to),
    ),
    with: { class: true },
    orderBy: classOccurrences.occurrenceDate,
  })
}

export async function getPastOccurrencesByClassId(classId: string) {
  const today = new Date().toISOString().slice(0, 10)
  return db.query.classOccurrences.findMany({
    where: and(
      eq(classOccurrences.classId, classId),
      lte(classOccurrences.occurrenceDate, today),
    ),
    with: { class: true },
    orderBy: desc(classOccurrences.occurrenceDate),
  })
}

export async function getOccurrenceById(id: string) {
  return db.query.classOccurrences.findFirst({
    where: eq(classOccurrences.id, id),
    with: { class: true },
  })
}

export async function updateOccurrence(
  id: string,
  data: Partial<NewClassOccurrence>,
) {
  const [occ] = await db
    .update(classOccurrences)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(classOccurrences.id, id))
    .returning()
  return occ
}

export async function cancelOccurrence(id: string) {
  return updateOccurrence(id, { status: "cancelled" })
}

export async function createOccurrence(data: Pick<NewClassOccurrence, "classId" | "occurrenceDate" | "status">) {
  const [occ] = await db
    .insert(classOccurrences)
    .values({ ...data, status: data.status ?? "rescheduled" })
    .returning()
  return occ
}

// ─── Fee payments ────────────────────────────────────────────────────────────

export async function getFeePaymentsByClassId(classId: string) {
  return db.query.feePayments.findMany({
    where: eq(feePayments.classId, classId),
    orderBy: desc(feePayments.month),
  })
}

export async function createFeePayment(data: NewFeePayment) {
  const [payment] = await db.insert(feePayments).values(data).returning()
  return payment
}

export async function deleteFeePayment(id: string) {
  await db.delete(feePayments).where(eq(feePayments.id, id))
}

// ─── Internal helpers ───────────────────────────────────────────────────────

async function generateOccurrences(classId: string) {
  const cls = await getClassById(classId)
  if (!cls || !cls.isActive) return

  const { from, to } = rollingWindow(ROLLING_DAYS)
  const dates = getOccurrenceDates(cls, from, to)
  if (dates.length === 0) return

  const rows: NewClassOccurrence[] = dates.map((date) => ({
    classId,
    occurrenceDate: date,
    status: "active" as const,
  }))

  // upsert — skip duplicates (same class + date already exists)
  await db
    .insert(classOccurrences)
    .values(rows)
    .onConflictDoNothing()
}

async function deleteFutureOccurrences(classId: string) {
  const today = new Date().toISOString().slice(0, 10)
  await db
    .delete(classOccurrences)
    .where(
      and(
        eq(classOccurrences.classId, classId),
        gte(classOccurrences.occurrenceDate, today),
        eq(classOccurrences.status, "active"),
      ),
    )
}
