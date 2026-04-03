import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { z } from "zod"
import { createOccurrence, getOccurrencesInRange, getPastOccurrencesByClassId } from "@/lib/class-repository"

const createOccurrenceSchema = z.object({
  classId: z.string().uuid(),
  occurrenceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(["active", "rescheduled"]).default("rescheduled"),
})

export async function GET(request: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const classId = searchParams.get("classId")
  const from = searchParams.get("from")
  const to = searchParams.get("to")

  if (classId) {
    const occurrences = await getPastOccurrencesByClassId(classId)
    return NextResponse.json(occurrences)
  }

  if (!from || !to) {
    return NextResponse.json({ error: "from and to query params required" }, { status: 400 })
  }

  const occurrences = await getOccurrencesInRange(from, to)
  return NextResponse.json(occurrences)
}

export async function POST(request: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json()
  const parsed = createOccurrenceSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  try {
    const occ = await createOccurrence(parsed.data)
    return NextResponse.json(occ, { status: 201 })
  } catch {
    return NextResponse.json(
      { error: "An occurrence already exists on that date for this class" },
      { status: 409 },
    )
  }
}
