import { NextResponse } from "next/server"
import { z } from "zod"
import { auth } from "@/auth"
import { createClass, getAllClasses, updateClass } from "@/lib/class-repository"
import { getTravelMinutes } from "@/lib/travel-time-service"
import { scheduleRemindersForClass } from "@/lib/reminder-scheduler"
import { logError } from "@/lib/logger"

const createClassSchema = z.object({
  subject: z.string().min(1),
  teacherName: z.string().optional(),
  classCenterName: z.string().optional(),
  classCenterContact: z.string().optional(),
  classType: z.enum(["online", "in_condo", "outside"]),
  address: z.string().optional(),
  postalCode: z.string().length(6).optional(),
  recurrenceType: z.enum(["daily", "specific_days", "weekly"]),
  recurrenceDays: z.array(z.number().min(0).max(6)).optional(),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  materials: z.array(z.string()).optional(),
  feeAmount: z.string().optional(),
  feeCurrency: z.string().optional(),
  feeDueDay: z.string().optional(),
  notes: z.string().optional(),
})

export async function GET() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const result = await getAllClasses()
    return NextResponse.json(result)
  } catch (err) {
    logError("classes_get", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json()
  const parsed = createClassSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
  }

  try {
    const cls = await createClass(parsed.data)

    const travel = await getTravelMinutes(parsed.data.classType, parsed.data.postalCode ?? null)
    if (travel !== null) {
      await updateClass(cls.id, { travelTimeMinutes: travel.minutes })
      cls.travelTimeMinutes = travel.minutes
    }

    await scheduleRemindersForClass(cls)

    return NextResponse.json(cls, { status: 201 })
  } catch (err) {
    logError("classes_post", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
