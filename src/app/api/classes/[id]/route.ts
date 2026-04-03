import { NextResponse } from "next/server"
import { z } from "zod"
import { auth } from "@/auth"
import { deleteClass, getClassById, updateClass } from "@/lib/class-repository"
import { getTravelMinutes } from "@/lib/travel-time-service"
import { scheduleRemindersForClass } from "@/lib/reminder-scheduler"
import { logError } from "@/lib/logger"

const uuidSchema = z.string().uuid()

const updateClassSchema = z.object({
  subject: z.string().min(1).optional(),
  teacherName: z.string().optional(),
  classCenterName: z.string().optional(),
  classCenterContact: z.string().optional(),
  classType: z.enum(["online", "in_condo", "outside"]).optional(),
  address: z.string().optional(),
  postalCode: z.string().length(6).optional(),
  recurrenceType: z.enum(["daily", "specific_days", "weekly"]).optional(),
  recurrenceDays: z.array(z.number().min(0).max(6)).optional(),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  materials: z.array(z.string()).optional(),
  feeAmount: z.string().optional(),
  feeDueDay: z.string().optional(),
  notes: z.string().optional(),
  isActive: z.boolean().optional(),
})

type RouteParams = { params: Promise<{ id: string }> }

export async function GET(_req: Request, { params }: RouteParams) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  if (!uuidSchema.safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404 })

  try {
    const cls = await getClassById(id)
    if (!cls) return NextResponse.json({ error: "Not found" }, { status: 404 })
    return NextResponse.json(cls)
  } catch (err) {
    logError("class_get", err, { classId: id })
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function PATCH(request: Request, { params }: RouteParams) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  if (!uuidSchema.safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const body = await request.json()
  const parsed = updateClassSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
  }

  try {
    const cls = await updateClass(id, parsed.data)

    const locationChanged = "classType" in parsed.data || "postalCode" in parsed.data
    if (locationChanged && cls) {
      const travel = await getTravelMinutes(cls.classType, cls.postalCode ?? null)
      if (travel !== null) {
        await updateClass(id, { travelTimeMinutes: travel.minutes })
        cls.travelTimeMinutes = travel.minutes
      }
    }

    const updatedCls = await getClassById(id)
    if (updatedCls) await scheduleRemindersForClass(updatedCls)

    return NextResponse.json(cls)
  } catch (err) {
    logError("class_patch", err, { classId: id })
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function DELETE(_req: Request, { params }: RouteParams) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  if (!uuidSchema.safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404 })

  try {
    await deleteClass(id)
    return new NextResponse(null, { status: 204 })
  } catch (err) {
    logError("class_delete", err, { classId: id })
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
