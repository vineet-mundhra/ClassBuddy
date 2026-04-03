"use client"

import { useEffect, useRef, useState } from "react"
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query"
import { addDays, format } from "date-fns"
import type { Class } from "@/db/schema"
import { toDateString } from "@/lib/recurrence-engine"
import { getSubjectColor } from "@/lib/class-colors"
import { effectiveTime, type OccurrenceWithClass } from "@/lib/types"
import { WeekCalendar } from "./week-calendar"
import { ClassList } from "./class-list"
import { ClassForm } from "./class-form"

type Section = "today" | "week" | "classes" | "payments" | "history"

export function DashboardTabs() {
  const [section, setSection] = useState<Section>("today")
  const [addingNew, setAddingNew] = useState(false)
  const qc = useQueryClient()

  return (
    <div className="space-y-4 pb-20 sm:pb-0">
      <div className="rounded-2xl border border-cb-border bg-cb-card p-3">
        <div className="hidden flex-wrap gap-2 sm:flex">
          <ActionButton onClick={() => setAddingNew(true)}>Add class</ActionButton>
          <ActionButton onClick={() => setSection("payments")}>Record payment</ActionButton>
          <ActionButton onClick={() => setSection("week")}>Add make-up</ActionButton>
          <ActionButton onClick={() => setSection("history")}>Add note</ActionButton>
        </div>
        <p className="text-xs text-cb-muted sm:hidden">Quick actions are pinned at the bottom.</p>
      </div>

      <div className="flex gap-1 overflow-x-auto rounded-xl border border-cb-border bg-cb-card p-1">
        <TabButton active={section === "today"} onClick={() => setSection("today")}>Today</TabButton>
        <TabButton active={section === "week"} onClick={() => setSection("week")}>This week</TabButton>
        <TabButton active={section === "classes"} onClick={() => setSection("classes")}>Classes</TabButton>
        <TabButton active={section === "payments"} onClick={() => setSection("payments")}>Payments</TabButton>
        <TabButton active={section === "history"} onClick={() => setSection("history")}>History</TabButton>
      </div>

      {section === "today" && <TodayAgenda onOpenWeek={() => setSection("week")} />}
      {section === "week" && <WeekCalendar />}
      {section === "classes" && <ClassList showAddButton={false} />}
      {section === "payments" && <PaymentsPanel />}
      {section === "history" && <HistoryPanel />}

      {addingNew && (
        <FormModal title="New class" onClose={() => setAddingNew(false)}>
          <ClassForm
            onClose={() => {
              setAddingNew(false)
              qc.invalidateQueries({ queryKey: ["occurrences"] })
            }}
          />
        </FormModal>
      )}

      <div className="fixed inset-x-0 bottom-3 z-40 px-4 sm:hidden">
        <div className="mx-auto flex max-w-screen-sm items-center justify-between gap-2 rounded-2xl border border-cb-border bg-cb-card/95 p-2 shadow-xl backdrop-blur">
          <MobileAction onClick={() => setAddingNew(true)} label="Add" />
          <MobileAction onClick={() => setSection("week")} label="Make-up" />
          <MobileAction onClick={() => setSection("payments")} label="Payment" />
          <MobileAction onClick={() => setSection("history")} label="Note" />
        </div>
      </div>
    </div>
  )
}

function TodayAgenda({ onOpenWeek }: { onOpenWeek: () => void }) {
  const today = toDateString(new Date())
  const { data: occs = [], isError } = useQuery<OccurrenceWithClass[]>({
    queryKey: ["occurrences", today, today],
    queryFn: async () => {
      const response = await fetch(`/api/occurrences?from=${today}&to=${today}`)
      if (!response.ok) throw new Error("Failed to load today agenda")
      return response.json()
    },
  })

  const active = occs.filter((o) => o.status !== "cancelled").sort((a, b) =>
    effectiveTime(a).startTime.localeCompare(effectiveTime(b).startTime),
  )

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-cb-border bg-cb-card px-4 py-3.5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="h-1.5 w-1.5 rounded-full bg-cb-amber" />
            <span className="text-xs font-semibold uppercase tracking-wider text-cb-secondary">Today</span>
            <span className="text-xs text-cb-muted">{format(new Date(), "EEEE, d MMM")}</span>
          </div>
          <button
            onClick={onOpenWeek}
            className="rounded-full border border-cb-border px-2.5 py-1 text-xs text-cb-secondary transition hover:border-cb-border-strong hover:text-cb-text"
          >
            Week view
          </button>
        </div>

        {isError ? (
          <p className="text-sm text-cb-red">Could not load today agenda.</p>
        ) : active.length === 0 ? (
          <p className="text-sm italic text-cb-muted">No classes today</p>
        ) : (
          <div className="space-y-2.5">
            {active.map((occ, idx) => {
              const color = getSubjectColor(occ.class.subject)
              const { startTime } = effectiveTime(occ)
              const now = new Date()
              const nowMinutes = now.getHours() * 60 + now.getMinutes()
              const [sh, sm] = startTime.split(":").map(Number)
              const classMinutes = sh * 60 + sm
              const isNext = idx === 0 && classMinutes >= nowMinutes
              return (
                <div
                  key={occ.id}
                  style={{ borderLeftColor: color.solid }}
                  className="flex items-center justify-between gap-3 rounded-xl border border-cb-border bg-cb-elevated/60 px-3 py-2.5"
                >
                  <div className="min-w-0 border-l-2 pl-2.5" style={{ borderLeftColor: color.solid }}>
                    <p className={`truncate text-sm font-semibold ${color.text}`}>{occ.class.subject}</p>
                    <p className="text-xs text-cb-secondary">{startTime} · {occ.class.teacherName ?? "Teacher not set"}</p>
                  </div>
                  {isNext && (
                    <span className="rounded-lg border border-cb-amber/40 bg-cb-amber/15 px-2 py-1 text-[11px] font-semibold text-cb-amber">
                      Next up
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      <WeekCalendar />
    </div>
  )
}

type FeePayment = { id: string; month: string }

function PaymentsPanel() {
  const month = format(new Date(), "yyyy-MM")
  const qc = useQueryClient()
  const [submittingFor, setSubmittingFor] = useState<string | null>(null)

  const { data: classes = [], isLoading, isError } = useQuery<Class[]>({
    queryKey: ["classes"],
    queryFn: async () => {
      const response = await fetch("/api/classes")
      if (!response.ok) throw new Error("Failed to load classes")
      return response.json()
    },
  })

  const paymentQueries = useQueries({
    queries: classes.map((cls) => ({
      queryKey: ["fee-payments", cls.id],
      queryFn: async () => {
        const response = await fetch(`/api/fee-payments?classId=${cls.id}`)
        if (!response.ok) throw new Error("Failed to load fee payments")
        return response.json() as Promise<FeePayment[]>
      },
    })),
  })

  const paymentsByClassId = classes.reduce<Record<string, FeePayment[]>>((acc, cls, idx) => {
    acc[cls.id] = paymentQueries[idx]?.data ?? []
    return acc
  }, {})

  async function markPaid(cls: Class) {
    if (submittingFor) return
    setSubmittingFor(cls.id)
    try {
      const res = await fetch("/api/fee-payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classId: cls.id,
          month,
          paidAmount: cls.feeAmount ?? undefined,
          currency: cls.feeCurrency ?? "SGD",
        }),
      })

      if (!res.ok && res.status !== 409) {
        throw new Error("Failed to record payment")
      }

      await qc.invalidateQueries({ queryKey: ["fee-payments", cls.id] })
    } finally {
      setSubmittingFor(null)
    }
  }

  if (isLoading) {
    return <PanelLoading />
  }

  if (isError) {
    return (
      <div className="rounded-2xl border border-cb-border bg-cb-card p-4 text-sm text-cb-red">
        Could not load payments.
      </div>
    )
  }

  return (
    <div className="rounded-2xl border border-cb-border bg-cb-card p-4">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-cb-text">Monthly fees</h3>
        <span className="text-xs text-cb-muted">{format(new Date(), "MMMM yyyy")}</span>
      </div>

      <div className="space-y-2.5">
        {classes.filter((c) => !!c.feeAmount).map((cls) => {
          const payments = paymentsByClassId[cls.id] ?? []
          const paid = payments.some((p) => p.month === month)
          return (
            <div key={cls.id} className="flex items-center justify-between gap-3 rounded-xl border border-cb-border bg-cb-elevated/50 px-3 py-2.5">
              <div>
                <p className="text-sm font-semibold text-cb-text">{cls.subject}</p>
                <p className="text-xs text-cb-secondary">
                  {cls.feeCurrency ?? "SGD"} {cls.feeAmount}
                </p>
              </div>
              <button
                onClick={() => markPaid(cls)}
                disabled={paid || submittingFor === cls.id}
                className="rounded-lg border border-cb-border px-3 py-1.5 text-xs font-medium text-cb-secondary transition hover:border-cb-border-strong hover:text-cb-text disabled:cursor-not-allowed disabled:opacity-50"
              >
                {paid ? "Paid" : submittingFor === cls.id ? "Saving..." : "Mark paid"}
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function HistoryPanel() {
  const today = new Date()
  const from = toDateString(addDays(today, -45))
  const to = toDateString(today)
  const { data: occs = [], isLoading, isError } = useQuery<OccurrenceWithClass[]>({
    queryKey: ["occurrences", from, to, "history"],
    queryFn: async () => {
      const response = await fetch(`/api/occurrences?from=${from}&to=${to}`)
      if (!response.ok) throw new Error("Failed to load history")
      return response.json()
    },
  })

  if (isLoading) {
    return <PanelLoading />
  }

  if (isError) {
    return (
      <div className="rounded-2xl border border-cb-border bg-cb-card p-4 text-sm text-cb-red">
        Could not load session history.
      </div>
    )
  }

  const rows = occs
    .filter((o) => o.occurrenceDate < toDateString(today))
    .sort((a, b) => `${b.occurrenceDate}${effectiveTime(b).startTime}`.localeCompare(`${a.occurrenceDate}${effectiveTime(a).startTime}`))
    .slice(0, 20)

  return (
    <div className="rounded-2xl border border-cb-border bg-cb-card p-4">
      <h3 className="mb-3 text-sm font-semibold text-cb-text">Recent sessions</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-cb-muted">No recent sessions yet.</p>
      ) : (
        <div className="space-y-2.5">
          {rows.map((occ) => {
            const color = getSubjectColor(occ.class.subject)
            const { startTime } = effectiveTime(occ)
            return (
              <div key={occ.id} className="rounded-xl border border-cb-border bg-cb-elevated/50 px-3 py-2.5">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className={`text-sm font-semibold ${color.text}`}>{occ.class.subject}</p>
                  <span className="text-xs text-cb-muted">{occ.occurrenceDate}</span>
                </div>
                <p className="text-xs text-cb-secondary">{startTime} · {occ.status}</p>
                {occ.notes && <p className="mt-1.5 text-xs text-cb-text/85">{occ.notes}</p>}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function PanelLoading() {
  return (
    <div className="flex items-center justify-center rounded-2xl border border-cb-border bg-cb-card py-12">
      <div className="flex gap-1.5">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-1.5 w-1.5 animate-bounce rounded-full bg-cb-accent"
            style={{ animationDelay: `${i * 0.15}s` }}
          />
        ))}
      </div>
    </div>
  )
}

function ActionButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className="rounded-full border border-cb-border bg-cb-elevated px-3 py-2 text-sm font-medium text-cb-text transition hover:border-cb-border-strong"
    >
      {children}
    </button>
  )
}

function MobileAction({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex-1 rounded-xl border border-cb-border bg-cb-elevated px-2 py-2 text-xs font-semibold text-cb-text"
    >
      {label}
    </button>
  )
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      className={`flex min-w-fit items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium transition-all ${
        active
          ? "bg-cb-accent text-white shadow-sm border border-cb-accent"
          : "text-cb-secondary hover:text-cb-text"
      }`}
    >
      {children}
    </button>
  )
}

export function FormModal({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose()
      }
    }

    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    document.addEventListener("keydown", onKeyDown)

    return () => {
      document.removeEventListener("keydown", onKeyDown)
      document.body.style.overflow = prevOverflow
    }
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-14 px-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative bg-cb-card border border-cb-border rounded-2xl shadow-2xl w-full max-w-xl max-h-[84vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-cb-border sticky top-0 bg-cb-card z-10">
          <h2 className="text-base font-semibold text-cb-text">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Close dialog"
            className="w-8 h-8 flex items-center justify-center text-cb-secondary hover:text-cb-text hover:bg-cb-elevated rounded-lg transition-all"
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
              <path d="M12 4L4 12M4 4l8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
      </div>
    </div>
  )
}
