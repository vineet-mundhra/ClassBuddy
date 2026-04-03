import { describe, it, expect } from "vitest"
import { getOccurrenceDates, toDateString, toSgtDate, rollingWindow } from "./recurrence-engine"

// ─── getOccurrenceDates ───────────────────────────────────────────────────────

describe("getOccurrenceDates", () => {
  const baseClass = {
    id: "test-id",
    isActive: true,
    startTime: "09:00",
    endTime: "10:00",
  }

  describe("daily recurrence", () => {
    it("returns every day within the range", () => {
      const cls = { ...baseClass, recurrenceType: "daily" as const, recurrenceDays: null }
      const from = new Date("2024-01-01T00:00:00")
      const to = new Date("2024-01-05T23:59:59")
      const dates = getOccurrenceDates(cls, from, to)
      expect(dates).toEqual(["2024-01-01", "2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05"])
    })

    it("returns empty when class is inactive", () => {
      const cls = { ...baseClass, isActive: false, recurrenceType: "daily" as const, recurrenceDays: null }
      const from = new Date("2024-01-01T00:00:00")
      const to = new Date("2024-01-05T23:59:59")
      expect(getOccurrenceDates(cls, from, to)).toEqual([])
    })

    it("returns single day when from equals to", () => {
      const cls = { ...baseClass, recurrenceType: "daily" as const, recurrenceDays: null }
      const from = new Date("2024-01-03T00:00:00")
      const to = new Date("2024-01-03T23:59:59")
      expect(getOccurrenceDates(cls, from, to)).toEqual(["2024-01-03"])
    })
  })

  describe("weekly recurrence", () => {
    it("returns only the specified weekday across the range", () => {
      // Monday = 1; 2024-01-01 is a Monday
      const cls = { ...baseClass, recurrenceType: "weekly" as const, recurrenceDays: [1] }
      const from = new Date("2024-01-01T00:00:00")
      const to = new Date("2024-01-31T23:59:59")
      const dates = getOccurrenceDates(cls, from, to)
      expect(dates).toEqual(["2024-01-01", "2024-01-08", "2024-01-15", "2024-01-22", "2024-01-29"])
    })

    it("returns empty when the day doesn't fall in the range", () => {
      // Saturday = 6; 2024-01-01 (Mon) to 2024-01-05 (Fri) has no Saturday
      const cls = { ...baseClass, recurrenceType: "weekly" as const, recurrenceDays: [6] }
      const from = new Date("2024-01-01T00:00:00")
      const to = new Date("2024-01-05T23:59:59")
      expect(getOccurrenceDates(cls, from, to)).toEqual([])
    })
  })

  describe("specific_days recurrence", () => {
    it("returns only Mon/Wed/Fri in a week", () => {
      // 2024-01-01 = Mon, 2024-01-07 = Sun
      const cls = { ...baseClass, recurrenceType: "specific_days" as const, recurrenceDays: [1, 3, 5] }
      const from = new Date("2024-01-01T00:00:00")
      const to = new Date("2024-01-07T23:59:59")
      const dates = getOccurrenceDates(cls, from, to)
      expect(dates).toEqual(["2024-01-01", "2024-01-03", "2024-01-05"])
    })

    it("handles multiple weeks correctly", () => {
      const cls = { ...baseClass, recurrenceType: "specific_days" as const, recurrenceDays: [3] } // Wednesday
      const from = new Date("2024-01-01T00:00:00")
      const to = new Date("2024-01-21T23:59:59")
      const dates = getOccurrenceDates(cls, from, to)
      // Wednesdays in Jan 2024: 3, 10, 17
      expect(dates).toEqual(["2024-01-03", "2024-01-10", "2024-01-17"])
    })

    it("returns empty when no recurrence days match", () => {
      const cls = { ...baseClass, recurrenceType: "specific_days" as const, recurrenceDays: [] }
      const from = new Date("2024-01-01T00:00:00")
      const to = new Date("2024-01-07T23:59:59")
      expect(getOccurrenceDates(cls, from, to)).toEqual([])
    })
  })

  describe("edge cases", () => {
    it("includes the boundary dates (from and to)", () => {
      // Ensure from/to dates themselves are included if they match
      // 2024-01-01 = Monday (1)
      const cls = { ...baseClass, recurrenceType: "specific_days" as const, recurrenceDays: [1, 5] }
      const from = new Date("2024-01-01T00:00:00") // Monday
      const to = new Date("2024-01-05T23:59:59")   // Friday
      const dates = getOccurrenceDates(cls, from, to)
      expect(dates[0]).toBe("2024-01-01")
      expect(dates[dates.length - 1]).toBe("2024-01-05")
    })
  })
})

// ─── toDateString ─────────────────────────────────────────────────────────────

describe("toDateString", () => {
  it("formats a date as YYYY-MM-DD", () => {
    expect(toDateString(new Date(2024, 0, 5))).toBe("2024-01-05")
    expect(toDateString(new Date(2024, 11, 31))).toBe("2024-12-31")
  })

  it("pads single-digit months and days", () => {
    expect(toDateString(new Date(2024, 2, 7))).toBe("2024-03-07")
  })
})

// ─── toSgtDate ────────────────────────────────────────────────────────────────

describe("toSgtDate", () => {
  it("interprets time as SGT (UTC+8) and returns UTC Date", () => {
    // 2024-01-15 09:00 SGT = 2024-01-15 01:00 UTC
    const result = toSgtDate("2024-01-15", "09:00")
    expect(result.toISOString()).toBe("2024-01-15T01:00:00.000Z")
  })

  it("handles midnight SGT correctly", () => {
    // 00:00 SGT = 16:00 UTC previous day
    const result = toSgtDate("2024-01-15", "00:00")
    expect(result.toISOString()).toBe("2024-01-14T16:00:00.000Z")
  })

  it("handles end of day SGT correctly", () => {
    // 23:30 SGT = 15:30 UTC same day
    const result = toSgtDate("2024-01-15", "23:30")
    expect(result.toISOString()).toBe("2024-01-15T15:30:00.000Z")
  })
})

// ─── rollingWindow ────────────────────────────────────────────────────────────

describe("rollingWindow", () => {
  it("from is today at midnight", () => {
    const { from } = rollingWindow(7)
    const today = new Date()
    expect(from.getFullYear()).toBe(today.getFullYear())
    expect(from.getMonth()).toBe(today.getMonth())
    expect(from.getDate()).toBe(today.getDate())
    expect(from.getHours()).toBe(0)
  })

  it("to is N-1 days after from (at 23:59:59)", () => {
    const { from, to } = rollingWindow(7)
    // from = today 00:00:00, to = today+6 23:59:59 → diff ≈ 7 days
    const diffMs = to.getTime() - from.getTime()
    const diffDays = diffMs / (1000 * 60 * 60 * 24)
    expect(Math.round(diffDays)).toBe(7)
    expect(to.getHours()).toBe(23)
    expect(to.getMinutes()).toBe(59)
  })
})
