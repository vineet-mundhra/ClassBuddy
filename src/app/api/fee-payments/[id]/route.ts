import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { deleteFeePayment } from "@/lib/class-repository"

type RouteParams = { params: Promise<{ id: string }> }

export async function DELETE(_req: Request, { params }: RouteParams) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  await deleteFeePayment(id)
  return new NextResponse(null, { status: 204 })
}
