import { and, eq } from "drizzle-orm"
import { db } from "@/db"
import { travelTimeCache } from "@/db/schema"
import { logError, logWarn } from "@/lib/logger"

const FIXED_IN_CONDO_MINUTES = 10
const GOOGLE_MAPS_URL = "https://maps.googleapis.com/maps/api/distancematrix/json"

export type TravelTimeResult = {
  minutes: number
  source: "fixed" | "maps" | "cache"
}

export async function getTravelMinutes(
  classType: "online" | "in_condo" | "outside",
  destPostal: string | null | undefined,
): Promise<TravelTimeResult | null> {
  if (classType === "online") return { minutes: 0, source: "fixed" }
  if (classType === "in_condo") return { minutes: FIXED_IN_CONDO_MINUTES, source: "fixed" }

  // outside — requires a destination postal and home postal env var
  if (!destPostal) return null
  const homePostal = process.env.HOME_POSTAL_CODE
  if (!homePostal) return null

  // Try cache first
  const cached = await getCached(homePostal, destPostal)
  if (cached !== null) return { minutes: cached, source: "cache" }

  // Hit Google Maps, fall back to cache on failure
  const apiKey = process.env.GOOGLE_MAPS_API_KEY
  if (!apiKey) return null

  try {
    const minutes = await fetchFromMaps(homePostal, destPostal, apiKey)
    await upsertCache(homePostal, destPostal, minutes)
    return { minutes, source: "maps" }
  } catch (err) {
    logWarn("travel_time", "Maps API failed, returning null", { destPostal })
    logError("travel_time", err)
    return null
  }
}

async function getCached(origin: string, dest: string): Promise<number | null> {
  const rows = await db
    .select({ minutes: travelTimeCache.minutes })
    .from(travelTimeCache)
    .where(and(eq(travelTimeCache.originPostal, origin), eq(travelTimeCache.destPostal, dest)))
    .limit(1)
  return rows[0]?.minutes ?? null
}

async function upsertCache(origin: string, dest: string, minutes: number): Promise<void> {
  await db
    .insert(travelTimeCache)
    .values({ originPostal: origin, destPostal: dest, minutes })
    .onConflictDoUpdate({
      target: [travelTimeCache.originPostal, travelTimeCache.destPostal],
      set: { minutes, lastUpdated: new Date() },
    })
}

type MapsResponse = {
  rows?: Array<{
    elements?: Array<{
      status: string
      duration?: { value: number }
    }>
  }>
}

async function fetchFromMaps(origin: string, dest: string, apiKey: string): Promise<number> {
  const params = new URLSearchParams({
    origins: `${origin} Singapore`,
    destinations: `${dest} Singapore`,
    mode: "driving",
    key: apiKey,
  })
  const res = await fetch(`${GOOGLE_MAPS_URL}?${params}`)
  if (!res.ok) throw new Error("Google Maps API request failed")

  const data = (await res.json()) as MapsResponse
  const element = data.rows?.[0]?.elements?.[0]
  if (element?.status !== "OK" || !element.duration) {
    throw new Error(`No route found: ${element?.status ?? "unknown"}`)
  }
  return Math.round(element.duration.value / 60)
}
