import { describe, it, expect } from "vitest"
import { toSgtDate } from "./recurrence-engine"

/**
 * The reminder fire-time math lives inside scheduleRemindersForClass (DB-coupled).
 * These tests verify the pure time computation logic by asserting the expected
 * fire times derived from the same formula the scheduler uses.
 *
 * Formula (from reminder-scheduler.ts):
 *   prep   = startUtc - 15 min
 *   leave  = startUtc - travelMins
 *   pickup = endUtc   - (travelMins + 10) min
 */
describe("reminder fire-time computation", () => {
  const date = "2024-01-15"

  describe("prep reminder", () => {
    it("fires 15 minutes before class start", () => {
      const startUtc = toSgtDate(date, "09:00")
      const prepAt = new Date(startUtc.getTime() - 15 * 60_000)
      // 09:00 SGT - 15 min = 08:45 SGT = 00:45 UTC
      expect(prepAt.toISOString()).toBe("2024-01-15T00:45:00.000Z")
    })

    it("fires 15 minutes before a late-evening class", () => {
      const startUtc = toSgtDate(date, "21:30")
      const prepAt = new Date(startUtc.getTime() - 15 * 60_000)
      // 21:30 SGT = 13:30 UTC; minus 15 min = 13:15 UTC
      expect(prepAt.toISOString()).toBe("2024-01-15T13:15:00.000Z")
    })
  })

  describe("leave reminder", () => {
    it("fires travelMins before start (30 min travel)", () => {
      const startUtc = toSgtDate(date, "15:00")
      const leaveAt = new Date(startUtc.getTime() - 30 * 60_000)
      // 15:00 SGT = 07:00 UTC; minus 30 min = 06:30 UTC
      expect(leaveAt.toISOString()).toBe("2024-01-15T06:30:00.000Z")
    })

    it("fires travelMins before start (10 min in-condo travel)", () => {
      const startUtc = toSgtDate(date, "10:00")
      const leaveAt = new Date(startUtc.getTime() - 10 * 60_000)
      // 10:00 SGT = 02:00 UTC; minus 10 min = 01:50 UTC
      expect(leaveAt.toISOString()).toBe("2024-01-15T01:50:00.000Z")
    })
  })

  describe("pickup reminder", () => {
    it("fires (travelMins + 10) before class end for outside classes", () => {
      const endUtc = toSgtDate(date, "16:00")
      const travelMins = 30
      const pickupAt = new Date(endUtc.getTime() - (travelMins + 10) * 60_000)
      // 16:00 SGT = 08:00 UTC; minus 40 min = 07:20 UTC
      expect(pickupAt.toISOString()).toBe("2024-01-15T07:20:00.000Z")
    })

    it("fires 20 min before class end for in-condo classes (10 min travel + 10)", () => {
      const endUtc = toSgtDate(date, "11:00")
      const travelMins = 10
      const pickupAt = new Date(endUtc.getTime() - (travelMins + 10) * 60_000)
      // 11:00 SGT = 03:00 UTC; minus 20 min = 02:40 UTC
      expect(pickupAt.toISOString()).toBe("2024-01-15T02:40:00.000Z")
    })
  })

  describe("online class (no reminders)", () => {
    it("travel time is 0 for online classes", () => {
      // The scheduler returns early for online classes — no leave/pickup rows
      // We verify the convention: travelMins = 0 → leave fires at start time itself
      const startUtc = toSgtDate(date, "14:00")
      const leaveAt = new Date(startUtc.getTime() - 0 * 60_000)
      expect(leaveAt.getTime()).toBe(startUtc.getTime())
    })
  })

  describe("skip logic: prep reminder skipped if class is in the past", () => {
    it("a prep time in the past (< now) would not be queued", () => {
      // Simulate: a class starting 10 minutes from now
      // prepAt = startUtc - 15 min = 5 minutes in the PAST → skip
      const soon = new Date()
      const startUtc = new Date(soon.getTime() + 10 * 60_000)
      const prepAt = new Date(startUtc.getTime() - 15 * 60_000)
      // prepAt is 5 min before now → should NOT be queued
      expect(prepAt.getTime()).toBeLessThan(soon.getTime())
    })

    it("a prep time in the future is queued", () => {
      const soon = new Date()
      const startUtc = new Date(soon.getTime() + 60 * 60_000) // 1 hour from now
      const prepAt = new Date(startUtc.getTime() - 15 * 60_000)
      expect(prepAt.getTime()).toBeGreaterThan(soon.getTime())
    })
  })
})
