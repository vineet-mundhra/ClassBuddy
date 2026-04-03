"use client"

import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { format } from "date-fns"
import { getSubjectColor } from "@/lib/class-colors"
import { effectiveTime, type OccurrenceWithClass } from "@/lib/types"
import { ClassForm } from "./class-form"

function leaveByTime(startTime: string, travelMinutes: number): string {
  const [h, m] = startTime.split(":").map(Number)
  let total = h * 60 + m - travelMinutes
  if (total < 0) total += 24 * 60
  const lh = Math.floor(total / 60)
  const lm = total % 60
  return `${String(lh).padStart(2, "0")}:${String(lm).padStart(2, "0")}`
}

function isPhoneNumber(str: string): boolean {
  return str.replace(/\D/g, "").length >= 7
}

function waLink(phone: string): string {
  const digits = phone.replace(/\D/g, "")
  const full = digits.startsWith("65") ? digits : `65${digits}`
  return `https://wa.me/${full}`
}

function recentMonths(n: number): string[] {
  const now = new Date()
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
  })
}

function formatMonth(ym: string): string {
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
  const [y, m] = ym.split("-")
  return `${MONTHS[parseInt(m) - 1]} ${y}`
}

type FeePayment = { id: string; month: string; paidAmount: string | null; currency: string | null }

type ClassDetailPanelProps = {
  occurrence: OccurrenceWithClass
  onClose: () => void
}

const CLASS_TYPE_LABEL = {
  online: "Online",
  in_condo: "In condo",
  outside: "Outside condo",
}

const DAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

export function ClassDetailPanel({ occurrence, onClose }: ClassDetailPanelProps) {
  const [editing, setEditing] = useState(false)
  const [editingNote, setEditingNote] = useState(false)
  const [noteValue, setNoteValue] = useState(occurrence.notes ?? "")
  const [savingNote, setSavingNote] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [deletingClass, setDeletingClass] = useState(false)
  const [attendance, setAttendance] = useState<"attended" | "absent" | "excused" | null>(
    (occurrence.attendanceStatus as "attended" | "absent" | "excused" | null) ?? null
  )
  const [savingAttendance, setSavingAttendance] = useState(false)
  const [rescheduleOpen, setRescheduleOpen] = useState(false)
  const [rescheduleDate, setRescheduleDate] = useState(occurrence.occurrenceDate)
  const [rescheduleStart, setRescheduleStart] = useState(effectiveTime(occurrence).startTime)
  const [rescheduleEnd, setRescheduleEnd] = useState(effectiveTime(occurrence).endTime)
  const [savingReschedule, setSavingReschedule] = useState(false)
  const [rescheduleError, setRescheduleError] = useState<string | null>(null)
  const qc = useQueryClient()

  const { class: cls } = occurrence
  const { startTime, endTime } = effectiveTime(occurrence)
  const color = getSubjectColor(cls.subject)

  async function saveNote() {
    setSavingNote(true)
    await fetch(`/api/occurrences/${occurrence.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes: noteValue }),
    })
    await qc.invalidateQueries({ queryKey: ["occurrences"] })
    setSavingNote(false)
    setEditingNote(false)
  }

  async function saveAttendance(value: "attended" | "absent" | "excused" | null) {
    setAttendance(value)
    setSavingAttendance(true)
    await fetch(`/api/occurrences/${occurrence.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ attendanceStatus: value }),
    })
    await qc.invalidateQueries({ queryKey: ["occurrences"] })
    setSavingAttendance(false)
  }

  async function submitReschedule() {
    setSavingReschedule(true)
    setRescheduleError(null)
    const res = await fetch(`/api/occurrences/${occurrence.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        occurrenceDate: rescheduleDate,
        startTime: rescheduleStart,
        endTime: rescheduleEnd,
        status: "rescheduled",
      }),
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      setRescheduleError(err?.error ?? "Could not reschedule — date may already be taken.")
      setSavingReschedule(false)
      return
    }
    await qc.invalidateQueries({ queryKey: ["occurrences"] })
    setSavingReschedule(false)
    setRescheduleOpen(false)
    onClose()
  }

  async function cancelOccurrence() {
    if (!confirm("Cancel this occurrence?")) return
    setCancelling(true)
    await fetch(`/api/occurrences/${occurrence.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "cancelled" }),
    })
    await qc.invalidateQueries({ queryKey: ["occurrences"] })
    setCancelling(false)
    onClose()
  }

  async function deleteClassSeries() {
    if (!confirm("Delete entire class series and all its sessions?")) return
    setDeletingClass(true)
    await fetch(`/api/classes/${cls.id}`, { method: "DELETE" })
    await qc.invalidateQueries({ queryKey: ["classes"] })
    await qc.invalidateQueries({ queryKey: ["occurrences"] })
    setDeletingClass(false)
    onClose()
  }

  if (editing) {
    return (
      <PanelShell onClose={onClose} title={`Edit: ${cls.subject}`}>
        <ClassForm initial={cls} onClose={() => setEditing(false)} />
      </PanelShell>
    )
  }

  return (
    <PanelShell onClose={onClose} title={cls.subject}>
      <div className="space-y-5">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-cb-secondary">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <rect x="2" y="3" width="12" height="11" rx="2" stroke="currentColor" strokeWidth="1.25" />
              <path d="M2 7h12" stroke="currentColor" strokeWidth="1.25" />
            </svg>
            <span className="text-lg">{format(new Date(occurrence.occurrenceDate + "T00:00:00"), "EEEE, MMM d, yyyy")}</span>
          </div>
          <div className="flex items-center gap-2 text-cb-secondary">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.25" />
              <path d="M8 4.5v3.7L10.7 10" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
            </svg>
            <span className="text-base font-medium">{startTime} - {endTime}</span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            onClick={() => setEditing(true)}
            className="rounded-lg border border-cb-border bg-cb-card px-2.5 py-2 text-xs font-semibold text-cb-secondary transition hover:border-cb-border-strong hover:text-cb-text"
          >
            Edit Class
          </button>
          <button
            onClick={() => setRescheduleOpen((v) => !v)}
            className="rounded-lg border border-cb-border bg-cb-card px-2.5 py-2 text-xs font-semibold text-cb-secondary transition hover:border-cb-border-strong hover:text-cb-text"
          >
            Reschedule
          </button>
          <button
            onClick={cancelOccurrence}
            disabled={cancelling || occurrence.status !== "active"}
            className="rounded-lg border border-cb-border bg-cb-card px-2.5 py-2 text-xs font-semibold text-cb-secondary transition hover:border-cb-red/50 hover:text-cb-red disabled:cursor-not-allowed disabled:opacity-50"
          >
            {cancelling ? "..." : "Cancel Session"}
          </button>
        </div>

        {rescheduleOpen && (
          <section className="rounded-xl border border-cb-border bg-cb-elevated p-4 space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-cb-muted">Reschedule this session</p>
            <div className="grid grid-cols-[1fr,1fr,1fr] gap-2">
              <div className="col-span-3 flex flex-col gap-1">
                <label className="text-xs text-cb-secondary">New date</label>
                <input
                  type="date"
                  value={rescheduleDate}
                  onChange={(e) => setRescheduleDate(e.target.value)}
                  className="w-full rounded-lg border border-cb-border bg-cb-card px-3 py-2 text-sm text-cb-text focus:outline-none focus:ring-2 focus:ring-cb-accent/50"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-cb-secondary">Start</label>
                <input
                  type="time"
                  value={rescheduleStart}
                  onChange={(e) => setRescheduleStart(e.target.value)}
                  className="w-full rounded-lg border border-cb-border bg-cb-card px-3 py-2 text-sm text-cb-text focus:outline-none focus:ring-2 focus:ring-cb-accent/50"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-cb-secondary">End</label>
                <input
                  type="time"
                  value={rescheduleEnd}
                  onChange={(e) => setRescheduleEnd(e.target.value)}
                  className="w-full rounded-lg border border-cb-border bg-cb-card px-3 py-2 text-sm text-cb-text focus:outline-none focus:ring-2 focus:ring-cb-accent/50"
                />
              </div>
              <div className="flex items-end">
                <button
                  onClick={submitReschedule}
                  disabled={savingReschedule}
                  className="w-full rounded-full bg-cb-accent px-3 py-2 text-sm font-semibold text-white transition hover:bg-cb-accent/90 disabled:opacity-50"
                >
                  {savingReschedule ? "Saving…" : "Confirm"}
                </button>
              </div>
            </div>
            {rescheduleError && (
              <p className="text-xs text-red-600">{rescheduleError}</p>
            )}
          </section>
        )}

        <section className="border-t border-cb-border pt-4">
          <h3 className="mb-3 text-2xl font-semibold text-cb-text">
            Attendance
            {savingAttendance && <span className="ml-2 text-sm font-normal text-cb-muted">Saving…</span>}
          </h3>
          <div className="flex flex-wrap gap-2">
            <AttendanceChip
              label="Attended"
              active={attendance === "attended"}
              onClick={() => saveAttendance("attended")}
            />
            <AttendanceChip
              label="Absent"
              active={attendance === "absent"}
              onClick={() => saveAttendance("absent")}
            />
            <AttendanceChip
              label="Excused"
              active={attendance === "excused"}
              onClick={() => saveAttendance("excused")}
            />
          </div>
        </section>

        <section className="border-t border-cb-border pt-4">
          <p className="mb-3 text-xs font-bold uppercase tracking-widest text-cb-muted">Class details</p>
          <div className="grid grid-cols-[120px,1fr] gap-y-2 text-sm">
            <span className="text-cb-secondary">Teacher</span>
            <span className="font-semibold text-cb-text">{cls.teacherName ?? "Not set"}</span>
            <span className="text-cb-secondary">Schedule</span>
            <span className="font-semibold text-cb-text">
              {cls.recurrenceDays && cls.recurrenceDays.length > 0
                ? cls.recurrenceDays.map((d) => DAYS_SHORT[d]).join(", ")
                : CLASS_TYPE_LABEL[cls.classType]}
            </span>
            <span className="text-cb-secondary">Type</span>
            <span className="font-semibold text-cb-text">{CLASS_TYPE_LABEL[cls.classType]}</span>
            {cls.classType !== "online" && (
              <>
                <span className="text-cb-secondary">Travel time</span>
                <span className="font-semibold text-cb-text">
                  {cls.travelTimeMinutes != null ? (
                    `${cls.travelTimeMinutes} min`
                  ) : (
                    <span className="italic text-cb-muted">Not computed</span>
                  )}
                </span>
              </>
            )}
            {cls.classCenterContact && isPhoneNumber(cls.classCenterContact) && (
              <>
                <span className="text-cb-secondary">Contact</span>
                <a
                  href={waLink(cls.classCenterContact)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-cb-accent hover:underline"
                >
                  WhatsApp
                </a>
              </>
            )}
          </div>
        </section>

        <section className="border-t border-cb-border pt-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-2xl font-semibold text-cb-text">Notes for this session</h3>
            {!editingNote && (
              <button
                onClick={() => setEditingNote(true)}
                className="text-xs font-semibold text-cb-secondary hover:text-cb-text"
              >
                Edit
              </button>
            )}
          </div>

        {editingNote ? (
          <div className="space-y-2">
            <textarea
              className="w-full px-3 py-2.5 text-sm bg-cb-elevated border border-cb-border text-cb-text rounded-xl focus:outline-none focus:ring-2 focus:ring-cb-accent/50 focus:border-cb-accent/60 h-20 resize-none transition-all"
              value={noteValue}
              onChange={(e) => setNoteValue(e.target.value)}
            />
            <div className="flex gap-2">
              <button
                onClick={saveNote}
                disabled={savingNote}
                className="px-3 py-1.5 text-xs font-medium text-white bg-cb-accent hover:bg-cb-accent/90 rounded-full shadow-sm disabled:opacity-50 transition-all"
              >
                {savingNote ? "Saving…" : "Save"}
              </button>
              <button
                onClick={() => { setEditingNote(false); setNoteValue(occurrence.notes ?? "") }}
                className="px-3 py-1.5 text-xs text-cb-secondary hover:text-cb-text rounded-lg hover:bg-cb-elevated border border-transparent hover:border-cb-border transition-all"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-cb-border bg-cb-elevated px-3 py-3">
            <p className="text-sm italic text-cb-secondary">
              {occurrence.notes || <span className="italic text-cb-muted">No note added</span>}
            </p>
          </div>
        )}
        </section>

        <div className="border-t border-cb-border pt-4">
          <button
            onClick={deleteClassSeries}
            disabled={deletingClass}
            className="w-full rounded-lg border border-cb-red/30 bg-cb-red/5 px-3 py-2.5 text-sm font-semibold text-cb-red transition hover:bg-cb-red/10 disabled:opacity-50"
          >
            {deletingClass ? "Deleting..." : "Delete Entire Class Series"}
          </button>
        </div>
      </div>
    </PanelShell>
  )
}

function AttendanceChip({
  label,
  active,
  onClick,
}: {
  label: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg border px-3 py-1.5 text-sm font-semibold transition ${
        active
          ? "border-cb-green bg-cb-green text-white"
          : "border-cb-border bg-cb-card text-cb-secondary hover:border-cb-border-strong hover:text-cb-text"
      }`}
    >
      {label}
    </button>
  )
}

function FeeTracker({
  classId,
  feeAmount,
  currency,
}: {
  classId: string
  feeAmount: string
  currency: string
}) {
  const qc = useQueryClient()
  const months = recentMonths(4)

  const { data: payments = [] } = useQuery<FeePayment[]>({
    queryKey: ["fee-payments", classId],
    queryFn: () => fetch(`/api/fee-payments?classId=${classId}`).then((r) => r.json()),
  })

  const paidMonths = new Set(payments.map((p) => p.month))

  async function toggle(month: string) {
    if (paidMonths.has(month)) {
      const payment = payments.find((p) => p.month === month)!
      await fetch(`/api/fee-payments/${payment.id}`, { method: "DELETE" })
    } else {
      await fetch("/api/fee-payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classId, month, paidAmount: feeAmount, currency }),
      })
    }
    await qc.invalidateQueries({ queryKey: ["fee-payments", classId] })
  }

  return (
    <div className="mt-5 pt-4 border-t border-cb-border">
      <p className="text-xs font-medium text-cb-secondary mb-3">Fee payments</p>
      <div className="flex flex-wrap gap-2">
        {months.map((month) => {
          const paid = paidMonths.has(month)
          return (
            <button
              key={month}
              onClick={() => toggle(month)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all ${
                paid
                  ? "bg-cb-green/10 text-cb-green border-cb-green/30 hover:bg-cb-green/20"
                  : "bg-cb-elevated text-cb-secondary border-cb-border hover:border-cb-border-strong hover:text-cb-text"
              }`}
            >
              {paid && (
                <svg width="10" height="10" viewBox="0 0 12 12" fill="none" className="shrink-0">
                  <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
              {formatMonth(month)}
            </button>
          )
        })}
      </div>
      <p className="text-[10px] text-cb-muted mt-2">
        {currency} {parseFloat(feeAmount).toFixed(2)} / month · tap to toggle
      </p>
    </div>
  )
}

function MakeUpScheduler({ classId }: { classId: string }) {
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState(() => {
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    return tomorrow.toISOString().slice(0, 10)
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const qc = useQueryClient()

  async function schedule() {
    setSaving(true)
    setError(null)
    const res = await fetch("/api/occurrences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ classId, occurrenceDate: date, status: "rescheduled" }),
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      setError(body.error ?? "Failed to schedule make-up")
      setSaving(false)
      return
    }
    await qc.invalidateQueries({ queryKey: ["occurrences"] })
    setOpen(false)
    setSaving(false)
  }

  return (
    <div className="mt-5 pt-4 border-t border-cb-border">
      {!open ? (
        <button
          onClick={() => setOpen(true)}
          className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-cb-amber hover:text-white hover:bg-cb-amber/80 bg-cb-amber/10 border border-cb-amber/30 hover:border-cb-amber/60 rounded-xl transition-all w-full justify-center"
        >
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
            <rect x="2" y="3" width="12" height="11" rx="2" stroke="currentColor" strokeWidth="1.25" />
            <path d="M2 7h12" stroke="currentColor" strokeWidth="1.25" />
            <path d="M8 10V13M6.5 11.5h3" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
          </svg>
          Schedule make-up session
        </button>
      ) : (
        <div className="space-y-3">
          <p className="text-xs font-medium text-cb-secondary">Make-up date</p>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full px-3 py-2.5 text-sm bg-cb-elevated border border-cb-border text-cb-text rounded-xl focus:outline-none focus:ring-2 focus:ring-cb-accent/50 focus:border-cb-accent/60 transition-all"
          />
          {error && <p className="text-xs text-cb-red">{error}</p>}
          <div className="flex gap-2">
            <button
              onClick={schedule}
              disabled={saving}
              className="flex-1 px-3 py-2 text-xs font-medium text-white bg-cb-accent hover:bg-cb-accent/90 rounded-xl shadow-sm disabled:opacity-50 transition-all"
            >
              {saving ? "Scheduling…" : "Confirm"}
            </button>
            <button
              onClick={() => { setOpen(false); setError(null) }}
              className="px-3 py-2 text-xs text-cb-secondary hover:text-cb-text rounded-xl hover:bg-cb-elevated border border-transparent hover:border-cb-border transition-all"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function SessionHistory({ classId, currentId }: { classId: string; currentId: string }) {
  const [open, setOpen] = useState(false)
  const { data: history = [], isLoading } = useQuery<OccurrenceWithClass[]>({
    queryKey: ["occurrences", "history", classId],
    queryFn: () =>
      fetch(`/api/occurrences?classId=${classId}`).then((r) => r.json()),
    enabled: open,
  })

  const past = history.filter((o) => o.id !== currentId)

  return (
    <div className="mt-5 pt-4 border-t border-cb-border">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 text-xs font-medium text-cb-secondary hover:text-cb-text transition-colors w-full"
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 16 16"
          fill="none"
          className={`shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
        >
          <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Past sessions
        {past.length > 0 && (
          <span className="ml-auto text-cb-muted font-normal">{past.length}</span>
        )}
      </button>

      {open && (
        <div className="mt-3 space-y-1.5 max-h-52 overflow-y-auto">
          {isLoading ? (
            <div className="flex gap-1.5 py-2 pl-1">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="w-1.5 h-1.5 rounded-full bg-cb-accent animate-bounce"
                  style={{ animationDelay: `${i * 0.15}s` }}
                />
              ))}
            </div>
          ) : past.length === 0 ? (
            <p className="text-xs text-cb-muted italic pl-1 py-1">No past sessions yet</p>
          ) : (
            past.map((occ) => {
              const { startTime } = effectiveTime(occ)
              return (
                <div
                  key={occ.id}
                  className={`px-3 py-2.5 rounded-xl border border-cb-border bg-cb-elevated/50 text-xs ${
                    occ.status === "cancelled" ? "opacity-50" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-cb-text font-medium">
                      {format(new Date(occ.occurrenceDate + "T00:00:00"), "EEE, d MMM yyyy")}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-cb-secondary">{startTime}</span>
                      {occ.status !== "active" && (
                        <span className="px-1.5 py-0.5 rounded-md bg-cb-red/10 text-cb-red border border-cb-red/20 text-[10px]">
                          {occ.status}
                        </span>
                      )}
                    </div>
                  </div>
                  {occ.notes && (
                    <p className="text-cb-muted mt-1.5 whitespace-pre-line">{occ.notes}</p>
                  )}
                </div>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}

function PanelShell({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-5 py-4 border-b border-cb-navy-border bg-cb-navy">
        <h2 className="text-base font-semibold text-white truncate">{title}</h2>
        <button
          onClick={onClose}
          className="w-8 h-8 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 rounded-lg transition-all"
          aria-label="Close"
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
            <path d="M12 4L4 12M4 4l8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start gap-3">
      <dt className="text-xs font-medium text-cb-secondary w-20 shrink-0 pt-0.5">{label}</dt>
      <dd className="text-sm text-cb-text break-words min-w-0">{value}</dd>
    </div>
  )
}
