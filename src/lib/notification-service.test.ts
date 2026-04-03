import { describe, it, expect, vi, beforeEach } from "vitest"
import { sendReminderNotification, sendWeeklySummary, sendWhatsApp } from "./notification-service"

// Mock fetch at the HTTP boundary — the Twilio API call
const mockFetch = vi.fn()
global.fetch = mockFetch

beforeEach(() => {
  vi.clearAllMocks()
  mockFetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({}) } as Response)

  process.env.TWILIO_ACCOUNT_SID = "ACtest"
  process.env.TWILIO_AUTH_TOKEN = "authtoken"
  process.env.TWILIO_WHATSAPP_FROM = "whatsapp:+15005550006"
  process.env.ADMIN_PHONE = "+6591000001"
  process.env.SPOUSE_PHONE = "+6591000002"
  process.env.NANNY_PHONE = "+6591000003"
})

// ─── sendReminderNotification ─────────────────────────────────────────────────

describe("sendReminderNotification", () => {
  describe("prep reminder", () => {
    it("sends to admin and spouse (not nanny)", async () => {
      await sendReminderNotification({
        type: "prep",
        subject: "Piano",
        startTime: "15:00",
        endTime: "16:00",
      })

      const calledTos = mockFetch.mock.calls.map((call) => {
        const body = new URLSearchParams(call[1].body as string)
        return body.get("To")
      })

      expect(calledTos).toContain("whatsapp:+6591000001")
      expect(calledTos).toContain("whatsapp:+6591000002")
      expect(calledTos).not.toContain("whatsapp:+6591000003")
    })

    it("message includes class name and start time", async () => {
      await sendReminderNotification({
        type: "prep",
        subject: "Math",
        startTime: "14:30",
        endTime: "15:30",
      })

      const body = new URLSearchParams(mockFetch.mock.calls[0][1].body as string)
      const message = body.get("Body") ?? ""
      expect(message).toContain("Math")
      expect(message).toContain("14:30")
    })

    it("message includes materials to bring", async () => {
      await sendReminderNotification({
        type: "prep",
        subject: "Piano",
        startTime: "15:00",
        endTime: "16:00",
        materials: ["music book", "pencil"],
      })

      const body = new URLSearchParams(mockFetch.mock.calls[0][1].body as string)
      expect(body.get("Body")).toContain("music book")
      expect(body.get("Body")).toContain("pencil")
    })

    it("message says 'nothing specific' when no materials", async () => {
      await sendReminderNotification({
        type: "prep",
        subject: "Art",
        startTime: "10:00",
        endTime: "11:00",
        materials: [],
      })

      const body = new URLSearchParams(mockFetch.mock.calls[0][1].body as string)
      expect(body.get("Body")).toContain("nothing specific")
    })

    it("includes venue when classCenterName is provided", async () => {
      await sendReminderNotification({
        type: "prep",
        subject: "Ballet",
        startTime: "16:00",
        endTime: "17:00",
        classCenterName: "Dance Academy",
      })

      const body = new URLSearchParams(mockFetch.mock.calls[0][1].body as string)
      expect(body.get("Body")).toContain("Dance Academy")
    })
  })

  describe("leave reminder", () => {
    it("sends only to admin", async () => {
      await sendReminderNotification({
        type: "leave",
        subject: "Soccer",
        startTime: "09:00",
        endTime: "10:00",
        travelTimeMinutes: 20,
      })

      const calledTos = mockFetch.mock.calls.map((call) => {
        const body = new URLSearchParams(call[1].body as string)
        return body.get("To")
      })

      expect(calledTos).toHaveLength(1)
      expect(calledTos[0]).toBe("whatsapp:+6591000001")
    })

    it("message includes class name, destination, and travel time", async () => {
      await sendReminderNotification({
        type: "leave",
        subject: "Soccer",
        startTime: "09:00",
        endTime: "10:00",
        address: "123 Sports Drive",
        travelTimeMinutes: 25,
      })

      const body = new URLSearchParams(mockFetch.mock.calls[0][1].body as string)
      const message = body.get("Body") ?? ""
      expect(message).toContain("Soccer")
      expect(message).toContain("25")
    })
  })

  describe("pickup reminder", () => {
    it("sends to admin and nanny (not spouse)", async () => {
      await sendReminderNotification({
        type: "pickup",
        subject: "Swimming",
        startTime: "14:00",
        endTime: "15:00",
        travelTimeMinutes: 15,
      })

      const calledTos = mockFetch.mock.calls.map((call) => {
        const body = new URLSearchParams(call[1].body as string)
        return body.get("To")
      })

      expect(calledTos).toContain("whatsapp:+6591000001")
      expect(calledTos).toContain("whatsapp:+6591000003")
      expect(calledTos).not.toContain("whatsapp:+6591000002")
    })

    it("message includes end time and class name", async () => {
      await sendReminderNotification({
        type: "pickup",
        subject: "Swimming",
        startTime: "14:00",
        endTime: "15:00",
        travelTimeMinutes: 15,
      })

      const body = new URLSearchParams(mockFetch.mock.calls[0][1].body as string)
      const message = body.get("Body") ?? ""
      expect(message).toContain("Swimming")
      expect(message).toContain("15:00")
    })
  })

  describe("Twilio API call", () => {
    it("sends to the correct Twilio endpoint", async () => {
      await sendReminderNotification({ type: "prep", subject: "Test", startTime: "10:00", endTime: "11:00" })

      const url = mockFetch.mock.calls[0][0] as string
      expect(url).toContain("/Accounts/ACtest/Messages.json")
    })

    it("uses Basic auth with SID:token", async () => {
      await sendReminderNotification({ type: "prep", subject: "Test", startTime: "10:00", endTime: "11:00" })

      const headers = mockFetch.mock.calls[0][1].headers as Record<string, string>
      const expected = `Basic ${Buffer.from("ACtest:authtoken").toString("base64")}`
      expect(headers["Authorization"]).toBe(expected)
    })

    it("throws when Twilio env vars are not configured", async () => {
      delete process.env.TWILIO_ACCOUNT_SID
      await expect(
        sendReminderNotification({ type: "prep", subject: "Test", startTime: "10:00", endTime: "11:00" })
      ).rejects.toThrow("Twilio env vars not configured")
    })

    it("normalizes 'From' to WhatsApp channel when env is missing prefix", async () => {
      process.env.TWILIO_WHATSAPP_FROM = "+15005550006"

      await sendReminderNotification({ type: "leave", subject: "Test", startTime: "10:00", endTime: "11:00" })

      const body = new URLSearchParams(mockFetch.mock.calls[0][1].body as string)
      expect(body.get("From")).toBe("whatsapp:+15005550006")
    })

    it("does not duplicate WhatsApp prefix when 'To' already contains it", async () => {
      await sendWhatsApp("whatsapp:+6591000001", "hello")

      const body = new URLSearchParams(mockFetch.mock.calls[0][1].body as string)
      expect(body.get("To")).toBe("whatsapp:+6591000001")
    })
  })
})

// ─── sendWeeklySummary ────────────────────────────────────────────────────────

describe("sendWeeklySummary", () => {
  it("sends 'no classes' message when occurrences list is empty", async () => {
    await sendWeeklySummary([])

    const body = new URLSearchParams(mockFetch.mock.calls[0][1].body as string)
    expect(body.get("Body")).toContain("No classes scheduled")
  })

  it("sends to admin and spouse when no occurrences", async () => {
    await sendWeeklySummary([])

    const calledTos = mockFetch.mock.calls.map((call) => {
      const body = new URLSearchParams(call[1].body as string)
      return body.get("To")
    })

    expect(calledTos).toContain("whatsapp:+6591000001")
    expect(calledTos).toContain("whatsapp:+6591000002")
  })

  it("includes all class subjects in the summary message", async () => {
    await sendWeeklySummary([
      { occurrenceDate: "2024-01-15", startTime: "09:00", endTime: "10:00", subject: "Piano", classCenterName: null, address: null, materials: null },
      { occurrenceDate: "2024-01-17", startTime: "14:00", endTime: "15:00", subject: "Math", classCenterName: null, address: null, materials: null },
    ])

    const body = new URLSearchParams(mockFetch.mock.calls[0][1].body as string)
    const message = body.get("Body") ?? ""
    expect(message).toContain("Piano")
    expect(message).toContain("Math")
  })

  it("includes start and end times in the summary", async () => {
    await sendWeeklySummary([
      { occurrenceDate: "2024-01-15", startTime: "09:00", endTime: "10:30", subject: "Ballet", classCenterName: null, address: null, materials: null },
    ])

    const body = new URLSearchParams(mockFetch.mock.calls[0][1].body as string)
    const message = body.get("Body") ?? ""
    expect(message).toContain("09:00")
    expect(message).toContain("10:30")
  })

  it("sorts occurrences by date in the summary", async () => {
    await sendWeeklySummary([
      { occurrenceDate: "2024-01-17", startTime: "14:00", endTime: "15:00", subject: "Math", classCenterName: null, address: null, materials: null },
      { occurrenceDate: "2024-01-15", startTime: "09:00", endTime: "10:00", subject: "Piano", classCenterName: null, address: null, materials: null },
    ])

    const body = new URLSearchParams(mockFetch.mock.calls[0][1].body as string)
    const message = body.get("Body") ?? ""
    // Piano (Jan 15) should appear before Math (Jan 17)
    expect(message.indexOf("Piano")).toBeLessThan(message.indexOf("Math"))
  })

  it("includes materials in the summary", async () => {
    await sendWeeklySummary([
      {
        occurrenceDate: "2024-01-15",
        startTime: "09:00",
        endTime: "10:00",
        subject: "Piano",
        classCenterName: null,
        address: null,
        materials: ["music book", "metronome"],
      },
    ])

    const body = new URLSearchParams(mockFetch.mock.calls[0][1].body as string)
    const message = body.get("Body") ?? ""
    expect(message).toContain("music book")
    expect(message).toContain("metronome")
  })
})
