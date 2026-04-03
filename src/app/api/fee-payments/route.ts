import { NextResponse } from "next/server"
import { z } from "zod"
import { auth } from "@/auth"
import { createFeePayment, getFeePaymentsByClassId } from "@/lib/class-repository"

const createSchema = z.object({
  classId: z.string().uuid(),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  paidAmount: z.string().optional(),
  currency: z.string().optional(),
})

export async function GET(request: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const classId = searchParams.get("classId")
  if (!classId) return NextResponse.json({ error: "classId required" }, { status: 400 })

  const payments = await getFeePaymentsByClassId(classId)
  return NextResponse.json(payments)
}

export async function POST(request: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json()
  const parsed = createSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  try {
    const payment = await createFeePayment(parsed.data)
    return NextResponse.json(payment, { status: 201 })
  } catch {
    return NextResponse.json({ error: "Payment already recorded for this month" }, { status: 409 })
  }
}
