import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { lookupPostalCode } from "@/lib/location-service"

export async function GET(request: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const postal = searchParams.get("postal") ?? ""

  if (!/^\d{6}$/.test(postal)) {
    return NextResponse.json({ error: "Invalid postal code" }, { status: 400 })
  }

  const result = await lookupPostalCode(postal)
  if (!result) return NextResponse.json({ error: "Postal code not found" }, { status: 404 })

  return NextResponse.json(result)
}
