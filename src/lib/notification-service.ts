type ReminderContext = {
  type: "prep" | "leave" | "pickup"
  subject: string
  startTime: string
  endTime: string
  classCenterName?: string | null
  address?: string | null
  travelTimeMinutes?: number | null
  materials?: string[] | null
}

function buildMessage(ctx: ReminderContext): string {
  const travel = ctx.travelTimeMinutes ?? 0
  switch (ctx.type) {
    case "prep": {
      const venue = ctx.classCenterName ?? ctx.address ?? ""
      const bring = ctx.materials?.length ? ctx.materials.join(", ") : "nothing specific"
      return `Class in 15 min: ${ctx.subject} at ${ctx.startTime} SGT\nBring: ${bring}${venue ? `\n${venue}` : ""}`
    }
    case "leave": {
      const dest = ctx.address ?? ctx.classCenterName ?? ""
      return `Leave now for ${ctx.subject} (${travel} min drive)${dest ? `\n${dest}` : ""}`
    }
    case "pickup": {
      return `Pickup soon: ${ctx.subject} ends at ${ctx.endTime} SGT\nLeave in ${travel + 10} min`
    }
  }
}

function recipients(type: ReminderContext["type"]): string[] {
  const admin = process.env.ADMIN_PHONE
  const spouse = process.env.SPOUSE_PHONE
  const nanny = process.env.NANNY_PHONE

  switch (type) {
    case "prep":
      return [admin, spouse].filter(Boolean) as string[]
    case "leave":
      return [admin].filter(Boolean) as string[]
    case "pickup":
      return [admin, nanny].filter(Boolean) as string[]
  }
}

function normalizeWhatsAppAddress(value: string): string {
  const trimmed = value.trim()
  const withoutPrefix = trimmed.replace(/^whatsapp:/i, "").trim()
  return `whatsapp:${withoutPrefix}`
}

export async function sendWhatsApp(to: string, body: string): Promise<void> {
  const sid = process.env.TWILIO_ACCOUNT_SID
  const token = process.env.TWILIO_AUTH_TOKEN
  const from = process.env.TWILIO_WHATSAPP_FROM

  if (!sid || !token || !from) throw new Error("Twilio env vars not configured")

  const url = `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`
  const params = new URLSearchParams({
    From: normalizeWhatsAppAddress(from),
    To: normalizeWhatsAppAddress(to),
    Body: body,
  })

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  })

  if (!res.ok) {
    // Parse only the Twilio error code — avoid persisting full response body
    // which may contain account SID, phone numbers, or other account details.
    const body = await res.json().catch(() => null) as { code?: number; message?: string } | null
    const code = body?.code ?? res.status
    throw new Error(`Twilio error ${code}`)
  }
}

export async function sendReminderNotification(ctx: ReminderContext): Promise<void> {
  const message = buildMessage(ctx)
  const phones = recipients(ctx.type)
  for (const phone of phones) {
    await sendWhatsApp(phone, message)
  }
}

export type WeeklySummaryOccurrence = {
  occurrenceDate: string
  startTime: string
  endTime: string
  subject: string
  classCenterName?: string | null
  address?: string | null
  materials?: string[] | null
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

function formatSgtDate(dateStr: string): { dayName: string; day: number; month: string } {
  const [year, month, day] = dateStr.split("-").map(Number)
  const d = new Date(Date.UTC(year, month - 1, day, 0, 0, 0))
  return {
    dayName: DAY_NAMES[d.getUTCDay()],
    day,
    month: MONTH_NAMES[month - 1],
  }
}

export async function sendWeeklySummary(occs: WeeklySummaryOccurrence[]): Promise<void> {
  if (occs.length === 0) {
    const msg = "No classes scheduled for the coming week."
    const phones = [process.env.ADMIN_PHONE, process.env.SPOUSE_PHONE].filter(Boolean) as string[]
    for (const phone of phones) await sendWhatsApp(phone, msg)
    return
  }

  const sorted = [...occs].sort((a, b) => a.occurrenceDate.localeCompare(b.occurrenceDate))

  const firstDate = formatSgtDate(sorted[0].occurrenceDate)
  const lastDate = formatSgtDate(sorted[sorted.length - 1].occurrenceDate)
  const header = `Classes this week (${firstDate.dayName} ${firstDate.day} ${firstDate.month} - ${lastDate.dayName} ${lastDate.day} ${lastDate.month})`

  const lines = sorted.map((occ) => {
    const { dayName, day, month } = formatSgtDate(occ.occurrenceDate)
    const venue = occ.classCenterName ?? occ.address ?? "TBC"
    const bring = occ.materials?.length ? occ.materials.join(", ") : "nothing specific"
    return `${dayName} ${day} ${month}\n* ${occ.subject} - ${occ.startTime}-${occ.endTime} SGT\n  ${venue}\n  Bring: ${bring}`
  })

  const message = [header, ...lines].join("\n\n")
  const phones = [process.env.ADMIN_PHONE, process.env.SPOUSE_PHONE].filter(Boolean) as string[]
  for (const phone of phones) {
    await sendWhatsApp(phone, message)
  }
}
