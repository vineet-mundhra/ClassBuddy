import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

// ─── Mock the DB layer (Drizzle query-builder chain) ─────────────────────────

// Each .select().from().where().limit() call resolves to this array.
// Tests override mockCacheRows to control what the "cache" returns.
let mockCacheRows: Array<{ minutes: number }> = []

vi.mock("@/db", () => {
  return {
    db: {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn(() => Promise.resolve(mockCacheRows)),
          })),
        })),
      })),
      insert: vi.fn(() => ({
        values: vi.fn(() => ({
          onConflictDoUpdate: vi.fn(() => Promise.resolve()),
        })),
      })),
    },
  }
})

vi.mock("@/db/schema", () => ({
  travelTimeCache: {},
}))

vi.mock("drizzle-orm", () => ({
  and: vi.fn((...args: unknown[]) => args),
  eq: vi.fn(),
}))

// Import AFTER mocks are registered
const { getTravelMinutes } = await import("./travel-time-service")

// ─── Test setup ───────────────────────────────────────────────────────────────

const mockFetch = vi.fn()
global.fetch = mockFetch

beforeEach(() => {
  vi.clearAllMocks()
  mockCacheRows = [] // no cache by default
  mockFetch.mockResolvedValue({
    ok: true,
    json: () =>
      Promise.resolve({
        rows: [{ elements: [{ status: "OK", duration: { value: 1800 } }] }],
      }),
  })
  process.env.HOME_POSTAL_CODE = "600123"
  process.env.GOOGLE_MAPS_API_KEY = "test-key"
})

afterEach(() => {
  delete process.env.HOME_POSTAL_CODE
  delete process.env.GOOGLE_MAPS_API_KEY
})

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("getTravelMinutes", () => {
  describe("online class", () => {
    it("returns 0 minutes with source 'fixed'", async () => {
      const result = await getTravelMinutes("online", null)
      expect(result).toEqual({ minutes: 0, source: "fixed" })
    })

    it("returns 0 regardless of destination postal", async () => {
      const result = await getTravelMinutes("online", "238859")
      expect(result).toEqual({ minutes: 0, source: "fixed" })
    })

    it("does not call fetch", async () => {
      await getTravelMinutes("online", "238859")
      expect(mockFetch).not.toHaveBeenCalled()
    })
  })

  describe("in_condo class", () => {
    it("returns 10 minutes with source 'fixed'", async () => {
      const result = await getTravelMinutes("in_condo", null)
      expect(result).toEqual({ minutes: 10, source: "fixed" })
    })

    it("returns 10 minutes regardless of destination postal", async () => {
      const result = await getTravelMinutes("in_condo", "238859")
      expect(result).toEqual({ minutes: 10, source: "fixed" })
    })

    it("does not call fetch", async () => {
      await getTravelMinutes("in_condo", "238859")
      expect(mockFetch).not.toHaveBeenCalled()
    })
  })

  describe("outside class — early returns", () => {
    it("returns null when destination postal is missing", async () => {
      const result = await getTravelMinutes("outside", null)
      expect(result).toBeNull()
    })

    it("returns null when HOME_POSTAL_CODE env var is not set", async () => {
      delete process.env.HOME_POSTAL_CODE
      const result = await getTravelMinutes("outside", "238859")
      expect(result).toBeNull()
    })

    it("returns null when GOOGLE_MAPS_API_KEY is not set and cache is empty", async () => {
      delete process.env.GOOGLE_MAPS_API_KEY
      const result = await getTravelMinutes("outside", "238859")
      expect(result).toBeNull()
    })
  })

  describe("outside class — cache hit", () => {
    it("returns cached value with source 'cache'", async () => {
      mockCacheRows = [{ minutes: 25 }]
      const result = await getTravelMinutes("outside", "238859")
      expect(result).toEqual({ minutes: 25, source: "cache" })
    })

    it("does not call fetch when cache hit", async () => {
      mockCacheRows = [{ minutes: 25 }]
      await getTravelMinutes("outside", "238859")
      expect(mockFetch).not.toHaveBeenCalled()
    })
  })

  describe("outside class — Maps API call", () => {
    it("returns Maps result when cache is empty and API succeeds", async () => {
      const result = await getTravelMinutes("outside", "238859")
      expect(result).toEqual({ minutes: 30, source: "maps" }) // 1800s / 60 = 30
    })

    it("rounds fractional minutes (1850s → 31 min)", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            rows: [{ elements: [{ status: "OK", duration: { value: 1850 } }] }],
          }),
      })
      const result = await getTravelMinutes("outside", "238859")
      expect(result?.minutes).toBe(31)
    })

    it("calls Maps API with Singapore postal codes", async () => {
      await getTravelMinutes("outside", "238859")
      const rawUrl = mockFetch.mock.calls[0][0] as string
      // Use URL to properly decode '+' as spaces in query params
      const params = new URL(rawUrl).searchParams
      expect(params.get("origins")).toBe("600123 Singapore")
      expect(params.get("destinations")).toBe("238859 Singapore")
      expect(params.get("mode")).toBe("driving")
    })

    it("returns null when Maps API HTTP request fails", async () => {
      mockFetch.mockResolvedValue({ ok: false, status: 503 })
      const result = await getTravelMinutes("outside", "238859")
      expect(result).toBeNull()
    })

    it("returns null when Maps returns NOT_FOUND element status", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            rows: [{ elements: [{ status: "NOT_FOUND" }] }],
          }),
      })
      const result = await getTravelMinutes("outside", "238859")
      expect(result).toBeNull()
    })
  })
})
