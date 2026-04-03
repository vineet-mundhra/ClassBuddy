import { and, eq } from "drizzle-orm"
import { db } from "@/db"
import { conversationStates } from "@/db/schema"
import type { ConversationState } from "@/db/schema"
import { sendWhatsApp } from "@/lib/notification-service"
import { logError } from "@/lib/logger"
import {
  getAllClasses,
  getOccurrencesInRange,
  createClass,
  updateClass,
  cancelOccurrence,
  updateOccurrence,
} from "@/lib/class-repository"

// ─── Types ───────────────────────────────────────────────────────────────────

type AccumulatedData = Record<string, unknown>

type StepResult = {
  nextStep: string
  reply: string
}

// ─── Constants ───────────────────────────────────────────────────────────────

const SESSION_TTL_MS = 30 * 60_000 // 30 minutes

const MENU = `ClassBuddy
1. Add class
2. Cancel a session
3. Edit class
4. Reschedule a session
5. View today
6. View this week
Reply with a number.`

const DAY_ABBREVS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** Map user-typed day abbreviations to day-of-week numbers (0 = Sun). */
const DAY_NAME_TO_NUM: Record<string, number> = {
  sun: 0, sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tuesday: 2,
  wed: 3, wednesday: 3,
  thu: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6,
}

const EDIT_FIELD_MENU =
  "Which field to edit?\n1. Subject\n2. Class type\n3. Recurrence\n4. Day(s)\n5. Start time\n6. End time\n7. Postal code"

const EDIT_FIELD_KEYS = ["subject", "classType", "recurrenceType", "recurrenceDays", "startTime", "endTime", "postalCode"]

// ─── Helpers ─────────────────────────────────────────────────────────────────

function isTimeFormat(s: string): boolean {
  return /^\d{1,2}:\d{2}$/.test(s)
}

function normalizeTime(s: string): string {
  const [h, m] = s.split(":").map(Number)
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}

function formatDate(dateStr: string): string {
  const [year, month, day] = dateStr.split("-").map(Number)
  const d = new Date(Date.UTC(year, month - 1, day))
  return `${DAY_ABBREVS[d.getUTCDay()]} ${day} ${MONTH_NAMES[month - 1]}`
}

/** Parse DD/MM/YYYY or YYYY-MM-DD into YYYY-MM-DD, returns null on failure. */
function parseDateInput(s: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim())
  if (iso) return s.trim()
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim())
  if (dmy) {
    const day = dmy[1].padStart(2, "0")
    const month = dmy[2].padStart(2, "0")
    return `${dmy[3]}-${month}-${day}`
  }
  return null
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10)
}

function expiresAt(): Date {
  return new Date(Date.now() + SESSION_TTL_MS)
}

// ─── State persistence ────────────────────────────────────────────────────────

async function loadState(phoneNumber: string): Promise<ConversationState | null> {
  const result = await db.query.conversationStates.findFirst({
    where: eq(conversationStates.phoneNumber, phoneNumber),
  })
  return result ?? null
}

async function saveState(
  phoneNumber: string,
  currentStep: string,
  accumulatedData: AccumulatedData,
): Promise<void> {
  await db
    .insert(conversationStates)
    .values({
      phoneNumber,
      currentStep,
      accumulatedData,
      expiresAt: expiresAt(),
    })
    .onConflictDoUpdate({
      target: conversationStates.phoneNumber,
      set: {
        currentStep,
        accumulatedData,
        updatedAt: new Date(),
        expiresAt: expiresAt(),
      },
    })
}

async function clearState(phoneNumber: string): Promise<void> {
  await db
    .delete(conversationStates)
    .where(eq(conversationStates.phoneNumber, phoneNumber))
}

// ─── Shared: class list builder ───────────────────────────────────────────────

async function buildClassList(prompt: string): Promise<string> {
  const classes = await getAllClasses()
  if (classes.length === 0) return "__no_classes__"
  const lines = classes.map((c, i) => {
    const days = c.recurrenceDays?.map((n) => DAY_ABBREVS[n]).join("/") ?? ""
    return `${i + 1}. ${c.subject}${days ? ` (${days})` : ""}`
  })
  return `${prompt}\n${lines.join("\n")}`
}

// ─── Flow: idle ───────────────────────────────────────────────────────────────

async function handleIdle(text: string): Promise<StepResult> {
  switch (text.trim()) {
    case "1":
      return { nextStep: "add_class:subject", reply: "What subject? (e.g. Piano, Math)" }
    case "2":
      return { nextStep: "cancel:select_class", reply: "__load_cancel_classes__" }
    case "3":
      return { nextStep: "edit:select_class", reply: "__load_edit_classes__" }
    case "4":
      return { nextStep: "reschedule:select_class", reply: "__load_reschedule_classes__" }
    case "5":
      return { nextStep: "idle", reply: "__view_today__" }
    case "6":
      return { nextStep: "idle", reply: "__view_week__" }
    default:
      return { nextStep: "idle", reply: MENU }
  }
}

// ─── Flow: add_class ─────────────────────────────────────────────────────────

function handleAddClassSubject(text: string): StepResult {
  if (!text.trim()) return { nextStep: "add_class:subject", reply: "What subject? (e.g. Piano, Math)" }
  return {
    nextStep: "add_class:type",
    reply: "Class type?\n1. Online (at home)\n2. In condo\n3. Outside condo",
  }
}

function handleAddClassType(text: string): StepResult {
  const map: Record<string, "online" | "in_condo" | "outside"> = {
    "1": "online", "2": "in_condo", "3": "outside",
  }
  if (!map[text.trim()]) {
    return {
      nextStep: "add_class:type",
      reply: "Please reply 1, 2, or 3.\n1. Online (at home)\n2. In condo\n3. Outside condo",
    }
  }
  return {
    nextStep: "add_class:recurrence",
    reply: "Recurrence?\n1. Daily\n2. Weekly (same day each week)\n3. Specific days",
  }
}

function handleAddClassRecurrence(text: string): StepResult {
  const map: Record<string, "daily" | "weekly" | "specific_days"> = {
    "1": "daily", "2": "weekly", "3": "specific_days",
  }
  const recurrenceType = map[text.trim()]
  if (!recurrenceType) {
    return {
      nextStep: "add_class:recurrence",
      reply: "Please reply 1, 2, or 3.\n1. Daily\n2. Weekly (same day each week)\n3. Specific days",
    }
  }
  if (recurrenceType === "daily") {
    return { nextStep: "add_class:start_time", reply: "Start time? (e.g. 15:00)" }
  }
  return {
    nextStep: "add_class:days",
    reply: recurrenceType === "weekly"
      ? "What day? (Mon/Tue/Wed/Thu/Fri/Sat/Sun)"
      : "Which days? (e.g. Mon,Wed,Fri)",
  }
}

function handleAddClassDays(text: string, data: AccumulatedData): StepResult {
  const parts = text.split(",").map((d) => d.trim().toLowerCase())
  for (const part of parts) {
    if (DAY_NAME_TO_NUM[part] === undefined) {
      return {
        nextStep: "add_class:days",
        reply: data.recurrenceType === "weekly"
          ? "What day? (Mon/Tue/Wed/Thu/Fri/Sat/Sun)"
          : "Which days? (e.g. Mon,Wed,Fri)",
      }
    }
  }
  return { nextStep: "add_class:start_time", reply: "Start time? (e.g. 15:00)" }
}

function handleAddClassStartTime(text: string): StepResult {
  if (!isTimeFormat(text.trim())) {
    return { nextStep: "add_class:start_time", reply: "Please enter a valid time (e.g. 15:30)" }
  }
  return { nextStep: "add_class:end_time", reply: "End time?" }
}

function handleAddClassEndTime(text: string): StepResult {
  if (!isTimeFormat(text.trim())) {
    return { nextStep: "add_class:end_time", reply: "Please enter a valid time (e.g. 16:30)" }
  }
  return { nextStep: "add_class:postal", reply: "Postal code? (6 digits, or \"skip\")" }
}

function handleAddClassPostal(text: string): StepResult {
  const val = text.trim().toLowerCase()
  if (val !== "skip" && !/^\d{6}$/.test(val)) {
    return { nextStep: "add_class:postal", reply: "Please enter a 6-digit postal code or \"skip\"." }
  }
  return { nextStep: "add_class:confirm", reply: "__build_add_confirm__" }
}

function buildAddClassConfirmMessage(data: AccumulatedData): string {
  const typeLabel: Record<string, string> = { online: "Online", in_condo: "In condo", outside: "Outside" }
  const subject = data.subject as string
  const classType = data.classType as string
  const recurrenceType = data.recurrenceType as string
  const startTime = data.startTime as string
  const endTime = data.endTime as string
  const postal = data.postalCode as string | undefined

  let scheduleLabel: string
  if (recurrenceType === "daily") {
    scheduleLabel = "Daily"
  } else {
    const days = (data.recurrenceDays as number[]).map((n) => DAY_ABBREVS[n])
    scheduleLabel = recurrenceType === "weekly" ? `Every ${days[0]}` : days.join("/")
  }

  const lines = [
    `${subject} · ${typeLabel[classType] ?? classType} · ${scheduleLabel} · ${startTime}\u2013${endTime} SGT`,
  ]
  if (postal && postal !== "skip") lines.push(`Location: ${postal}`)
  lines.push("Reply Y to save, N to cancel.")
  return `Got it. Confirm:\n${lines.join("\n")}`
}

async function handleAddClassConfirm(text: string, data: AccumulatedData): Promise<StepResult> {
  const answer = text.trim().toUpperCase()
  if (answer === "N") return { nextStep: "idle", reply: "Cancelled. Reply anything to start over." }
  if (answer !== "Y") return { nextStep: "add_class:confirm", reply: "Reply Y to save or N to cancel." }

  const postalCode = (data.postalCode as string | undefined)?.toLowerCase() === "skip"
    ? undefined
    : (data.postalCode as string | undefined)

  await createClass({
    subject: data.subject as string,
    classType: data.classType as "online" | "in_condo" | "outside",
    recurrenceType: data.recurrenceType as "daily" | "weekly" | "specific_days",
    recurrenceDays: data.recurrenceDays as number[] | undefined,
    startTime: data.startTime as string,
    endTime: data.endTime as string,
    postalCode,
  })

  return { nextStep: "idle", reply: "Class added. Reminders scheduled." }
}

// ─── Flow: edit_class ────────────────────────────────────────────────────────

function handleEditSelectField(text: string): StepResult {
  const idx = parseInt(text.trim(), 10) - 1
  if (isNaN(idx) || idx < 0 || idx >= EDIT_FIELD_KEYS.length) {
    return { nextStep: "edit:select_field", reply: EDIT_FIELD_MENU }
  }
  const field = EDIT_FIELD_KEYS[idx]
  const prompts: Record<string, string> = {
    subject: "New subject name?",
    classType: "New class type?\n1. Online (at home)\n2. In condo\n3. Outside condo",
    recurrenceType: "New recurrence?\n1. Daily\n2. Weekly (same day each week)\n3. Specific days",
    recurrenceDays: "New day(s)? (e.g. Mon or Mon,Wed,Fri)",
    startTime: "New start time? (e.g. 15:00)",
    endTime: "New end time? (e.g. 16:30)",
    postalCode: "New postal code? (6 digits, or \"skip\" to remove)",
  }
  return { nextStep: "edit:value", reply: prompts[field] }
}

function validateEditValue(field: string, value: string): string | null {
  switch (field) {
    case "classType": {
      const map: Record<string, string> = { "1": "online", "2": "in_condo", "3": "outside" }
      return map[value.trim()] ?? null
    }
    case "recurrenceType": {
      const map: Record<string, string> = { "1": "daily", "2": "weekly", "3": "specific_days" }
      return map[value.trim()] ?? null
    }
    case "recurrenceDays": {
      const parts = value.split(",").map((d) => d.trim().toLowerCase())
      const nums = parts.map((p) => DAY_NAME_TO_NUM[p]).filter((n) => n !== undefined)
      return nums.length === parts.length ? JSON.stringify(nums) : null
    }
    case "startTime":
    case "endTime":
      return isTimeFormat(value.trim()) ? normalizeTime(value.trim()) : null
    case "postalCode":
      return value.trim().toLowerCase() === "skip" || /^\d{6}$/.test(value.trim()) ? value.trim() : null
    case "subject":
      return value.trim() || null
    default:
      return null
  }
}

async function handleEditConfirm(text: string, data: AccumulatedData): Promise<StepResult> {
  const answer = text.trim().toUpperCase()
  if (answer === "N") return { nextStep: "idle", reply: "Cancelled. Reply anything to start over." }
  if (answer !== "Y") return { nextStep: "edit:confirm", reply: "Reply Y to save or N to cancel." }

  const classId = data.editClassId as string
  const field = data.editField as string
  const rawValue = data.editValue as string

  const update: Record<string, unknown> = {}
  if (field === "recurrenceDays") {
    update[field] = JSON.parse(rawValue) as number[]
  } else if (field === "postalCode") {
    update[field] = rawValue.toLowerCase() === "skip" ? null : rawValue
  } else {
    update[field] = rawValue
  }

  await updateClass(classId, update)
  return { nextStep: "idle", reply: "Class updated. Future occurrences regenerated." }
}

// ─── Flow: reschedule ────────────────────────────────────────────────────────

async function buildRescheduleDateList(classId: string): Promise<string> {
  const from = todayStr()
  const to = new Date(Date.now() + 21 * 86_400_000).toISOString().slice(0, 10)
  const occs = await getOccurrencesInRange(from, to)
  const active = occs.filter((o) => o.classId === classId && o.status !== "cancelled")
  if (active.length === 0) return "__no_sessions__"
  const lines = active.slice(0, 7).map((o, i) => `${i + 1}. ${formatDate(o.occurrenceDate)}`)
  return `Which session to reschedule?\n${lines.join("\n")}`
}

async function handleRescheduleConfirm(text: string, data: AccumulatedData): Promise<StepResult> {
  const answer = text.trim().toUpperCase()
  if (answer === "N") return { nextStep: "idle", reply: "Cancelled. Reply anything to start over." }
  if (answer !== "Y") return { nextStep: "reschedule:confirm", reply: "Reply Y to save or N to cancel." }

  const occId = data.rescheduleOccId as string
  const newDate = data.rescheduleNewDate as string
  const newStartTime = data.rescheduleNewTime as string | undefined

  try {
    await updateOccurrence(occId, {
      occurrenceDate: newDate,
      status: "rescheduled",
      ...(newStartTime ? { startTime: newStartTime } : {}),
    })
  } catch (err) {
    logError("bot_reschedule", err, { occId, newDate })
    return { nextStep: "idle", reply: "Could not reschedule — that date may already have a session for this class." }
  }

  return { nextStep: "idle", reply: `Session rescheduled to ${formatDate(newDate)}. Everyone will be notified.` }
}

// ─── Flow: cancel ────────────────────────────────────────────────────────────

async function buildCancelDateList(classId: string): Promise<string> {
  const from = todayStr()
  const to = new Date(Date.now() + 21 * 86_400_000).toISOString().slice(0, 10)
  const occs = await getOccurrencesInRange(from, to)
  const active = occs.filter((o) => o.classId === classId && o.status !== "cancelled")
  if (active.length === 0) return "__no_sessions__"
  const lines = active.slice(0, 7).map((o, i) => `${i + 1}. ${formatDate(o.occurrenceDate)}`)
  return `Which session?\n${lines.join("\n")}`
}

// ─── Flow: view ───────────────────────────────────────────────────────────────

async function buildViewMessage(type: "today" | "week"): Promise<string> {
  const from = todayStr()
  const to = type === "today"
    ? from
    : new Date(Date.now() + 6 * 86_400_000).toISOString().slice(0, 10)

  const occs = await getOccurrencesInRange(from, to)
  const active = occs.filter((o) => o.status !== "cancelled")

  if (active.length === 0) {
    return type === "today" ? "No classes today." : "No classes this week."
  }

  const lines = active.map((o) => {
    const time = `${o.startTime ?? o.class.startTime}\u2013${o.endTime ?? o.class.endTime}`
    return `${formatDate(o.occurrenceDate)} · ${o.class.subject} · ${time} SGT`
  })
  return lines.join("\n")
}

// ─── Main entry point ─────────────────────────────────────────────────────────

export async function handleBotMessage(rawFrom: string, body: string): Promise<void> {
  const from = rawFrom.replace(/^whatsapp:/, "")
  const text = body.trim()

  // Whitelist check
  const allowed = (process.env.BOT_ALLOWED_PHONES ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)

  if (!allowed.includes(from)) {
    await sendWhatsApp(from, "Sorry, I don't recognise this number.")
    return
  }

  // Global escape hatch
  if (text.toLowerCase() === "cancel" || text.toLowerCase() === "quit") {
    await clearState(from)
    await sendWhatsApp(from, "Cancelled. Reply anything to start over.")
    return
  }

  // Load state, reset if expired
  const existing = await loadState(from)
  const now = new Date()
  let currentStep = "idle"
  let data: AccumulatedData = {}

  if (existing) {
    if (existing.expiresAt > now) {
      currentStep = existing.currentStep
      data = existing.accumulatedData as AccumulatedData
    } else {
      await clearState(from)
    }
  }

  let result: StepResult

  switch (currentStep) {
    case "idle": {
      result = await handleIdle(text)
      break
    }

    // ── Add class steps ──
    case "add_class:subject": {
      result = handleAddClassSubject(text)
      if (result.nextStep !== "add_class:subject") data = { ...data, subject: text.trim() }
      break
    }
    case "add_class:type": {
      const typeMap: Record<string, "online" | "in_condo" | "outside"> = {
        "1": "online", "2": "in_condo", "3": "outside",
      }
      result = handleAddClassType(text)
      if (result.nextStep !== "add_class:type") data = { ...data, classType: typeMap[text.trim()] }
      break
    }
    case "add_class:recurrence": {
      const recMap: Record<string, "daily" | "weekly" | "specific_days"> = {
        "1": "daily", "2": "weekly", "3": "specific_days",
      }
      result = handleAddClassRecurrence(text)
      if (result.nextStep !== "add_class:recurrence") {
        const rt = recMap[text.trim()]
        data = { ...data, recurrenceType: rt }
        if (rt === "daily") data = { ...data, recurrenceDays: [] }
      }
      break
    }
    case "add_class:days": {
      const parts = text.split(",").map((d) => d.trim().toLowerCase())
      result = handleAddClassDays(text, data)
      if (result.nextStep !== "add_class:days") {
        const nums = parts.map((p) => DAY_NAME_TO_NUM[p]).filter((n) => n !== undefined)
        data = { ...data, recurrenceDays: nums }
      }
      break
    }
    case "add_class:start_time": {
      result = handleAddClassStartTime(text)
      if (result.nextStep !== "add_class:start_time") data = { ...data, startTime: normalizeTime(text.trim()) }
      break
    }
    case "add_class:end_time": {
      result = handleAddClassEndTime(text)
      if (result.nextStep !== "add_class:end_time") data = { ...data, endTime: normalizeTime(text.trim()) }
      break
    }
    case "add_class:postal": {
      result = handleAddClassPostal(text)
      if (result.nextStep !== "add_class:postal") data = { ...data, postalCode: text.trim() }
      if (result.reply === "__build_add_confirm__") {
        result = { nextStep: "add_class:confirm", reply: buildAddClassConfirmMessage(data) }
      }
      break
    }
    case "add_class:confirm": {
      result = await handleAddClassConfirm(text, data)
      break
    }

    // ── Edit class steps ──
    case "edit:select_class": {
      const classes = await getAllClasses()
      const idx = parseInt(text.trim(), 10) - 1
      if (isNaN(idx) || idx < 0 || idx >= classes.length) {
        result = { nextStep: "edit:select_class", reply: await buildClassList("Which class to edit?") }
      } else {
        data = { ...data, editClassId: classes[idx].id, editClassName: classes[idx].subject }
        result = { nextStep: "edit:select_field", reply: EDIT_FIELD_MENU }
      }
      break
    }
    case "edit:select_field": {
      const idx = parseInt(text.trim(), 10) - 1
      result = handleEditSelectField(text)
      if (result.nextStep === "edit:value") {
        data = { ...data, editField: EDIT_FIELD_KEYS[idx] }
      }
      break
    }
    case "edit:value": {
      const field = data.editField as string
      const validated = validateEditValue(field, text)
      if (validated === null) {
        // Re-show the field-specific prompt by re-entering select_field handling
        result = handleEditSelectField(
          String(EDIT_FIELD_KEYS.indexOf(field) + 1)
        )
      } else {
        data = { ...data, editValue: validated }
        const fieldLabel = EDIT_FIELD_MENU.split("\n").find((l) =>
          l.startsWith(`${EDIT_FIELD_KEYS.indexOf(field) + 1}.`)
        )?.replace(/^\d+\. /, "") ?? field
        result = {
          nextStep: "edit:confirm",
          reply: `Change ${fieldLabel} of ${data.editClassName as string} to "${validated}"?\nReply Y to save, N to cancel.`,
        }
      }
      break
    }
    case "edit:confirm": {
      result = await handleEditConfirm(text, data)
      break
    }

    // ── Reschedule steps ──
    case "reschedule:select_class": {
      const classes = await getAllClasses()
      const idx = parseInt(text.trim(), 10) - 1
      if (isNaN(idx) || idx < 0 || idx >= classes.length) {
        result = { nextStep: "reschedule:select_class", reply: await buildClassList("Which class?") }
      } else {
        data = { ...data, rescheduleClassId: classes[idx].id, rescheduleClassName: classes[idx].subject }
        const dateList = await buildRescheduleDateList(classes[idx].id)
        if (dateList === "__no_sessions__") {
          result = { nextStep: "idle", reply: "No upcoming sessions for this class." }
        } else {
          result = { nextStep: "reschedule:select_date", reply: dateList }
        }
      }
      break
    }
    case "reschedule:select_date": {
      const classId = data.rescheduleClassId as string
      const from2 = todayStr()
      const to2 = new Date(Date.now() + 21 * 86_400_000).toISOString().slice(0, 10)
      const occs = await getOccurrencesInRange(from2, to2)
      const active = occs
        .filter((o) => o.classId === classId && o.status !== "cancelled")
        .slice(0, 7)
      const idx = parseInt(text.trim(), 10) - 1
      if (isNaN(idx) || idx < 0 || idx >= active.length) {
        result = { nextStep: "reschedule:select_date", reply: await buildRescheduleDateList(classId) }
      } else {
        data = { ...data, rescheduleOccId: active[idx].id, rescheduleOldDate: active[idx].occurrenceDate }
        result = {
          nextStep: "reschedule:new_date",
          reply: "New date? (DD/MM/YYYY or YYYY-MM-DD)",
        }
      }
      break
    }
    case "reschedule:new_date": {
      const newDate = parseDateInput(text)
      if (!newDate) {
        result = { nextStep: "reschedule:new_date", reply: "Invalid date. Use DD/MM/YYYY or YYYY-MM-DD." }
      } else {
        data = { ...data, rescheduleNewDate: newDate }
        result = { nextStep: "reschedule:new_time", reply: "New start time? (e.g. 15:00, or \"skip\" to keep the same)" }
      }
      break
    }
    case "reschedule:new_time": {
      if (text.trim().toLowerCase() === "skip") {
        data = { ...data, rescheduleNewTime: undefined }
      } else if (isTimeFormat(text.trim())) {
        data = { ...data, rescheduleNewTime: normalizeTime(text.trim()) }
      } else {
        result = { nextStep: "reschedule:new_time", reply: "Invalid time. Use HH:MM or \"skip\"." }
        break
      }
      const oldDate = data.rescheduleOldDate as string
      const newDate = data.rescheduleNewDate as string
      const newTime = data.rescheduleNewTime as string | undefined
      result = {
        nextStep: "reschedule:confirm",
        reply: `Reschedule ${data.rescheduleClassName as string} from ${formatDate(oldDate)} to ${formatDate(newDate)}${newTime ? ` at ${newTime}` : ""}?\nReply Y/N.`,
      }
      break
    }
    case "reschedule:confirm": {
      result = await handleRescheduleConfirm(text, data)
      break
    }

    // ── Cancel steps ──
    case "cancel:select_class": {
      const classes = await getAllClasses()
      const idx = parseInt(text.trim(), 10) - 1
      if (isNaN(idx) || idx < 0 || idx >= classes.length) {
        result = { nextStep: "cancel:select_class", reply: await buildClassList("Which class?") }
      } else {
        data = { ...data, cancelClassId: classes[idx].id, cancelClassName: classes[idx].subject }
        const dateList = await buildCancelDateList(classes[idx].id)
        if (dateList === "__no_sessions__") {
          result = { nextStep: "idle", reply: "No upcoming sessions to cancel for this class." }
        } else {
          result = { nextStep: "cancel:select_date", reply: dateList }
        }
      }
      break
    }
    case "cancel:select_date": {
      const classId = data.cancelClassId as string
      const from2 = todayStr()
      const to2 = new Date(Date.now() + 21 * 86_400_000).toISOString().slice(0, 10)
      const occs = await getOccurrencesInRange(from2, to2)
      const active = occs
        .filter((o) => o.classId === classId && o.status !== "cancelled")
        .slice(0, 7)
      const idx = parseInt(text.trim(), 10) - 1
      if (isNaN(idx) || idx < 0 || idx >= active.length) {
        result = { nextStep: "cancel:select_date", reply: await buildCancelDateList(classId) }
      } else {
        data = { ...data, cancelOccurrenceId: active[idx].id, cancelDate: active[idx].occurrenceDate }
        result = {
          nextStep: "cancel:confirm",
          reply: `Cancel ${data.cancelClassName as string} on ${formatDate(active[idx].occurrenceDate)}? Reply Y/N.`,
        }
      }
      break
    }
    case "cancel:confirm": {
      const answer = text.trim().toUpperCase()
      if (answer === "N") {
        result = { nextStep: "idle", reply: "Cancelled. Reply anything to start over." }
      } else if (answer !== "Y") {
        result = { nextStep: "cancel:confirm", reply: "Reply Y to confirm or N to cancel." }
      } else {
        await cancelOccurrence(data.cancelOccurrenceId as string)
        result = { nextStep: "idle", reply: "Session cancelled. Reminders skipped." }
      }
      break
    }

    default: {
      result = { nextStep: "idle", reply: MENU }
      break
    }
  }

  // Resolve sentinel replies
  if (result.reply === "__view_today__") {
    result = { nextStep: "idle", reply: await buildViewMessage("today") }
  } else if (result.reply === "__view_week__") {
    result = { nextStep: "idle", reply: await buildViewMessage("week") }
  } else if (result.reply === "__load_cancel_classes__") {
    const list = await buildClassList("Which class?")
    result = list === "__no_classes__"
      ? { nextStep: "idle", reply: "No active classes found." }
      : { nextStep: "cancel:select_class", reply: list }
  } else if (result.reply === "__load_edit_classes__") {
    const list = await buildClassList("Which class to edit?")
    result = list === "__no_classes__"
      ? { nextStep: "idle", reply: "No active classes found." }
      : { nextStep: "edit:select_class", reply: list }
  } else if (result.reply === "__load_reschedule_classes__") {
    const list = await buildClassList("Which class?")
    result = list === "__no_classes__"
      ? { nextStep: "idle", reply: "No active classes found." }
      : { nextStep: "reschedule:select_class", reply: list }
  }

  if (result.nextStep === "idle") {
    await clearState(from)
  } else {
    await saveState(from, result.nextStep, data)
  }

  await sendWhatsApp(from, result.reply)
}
