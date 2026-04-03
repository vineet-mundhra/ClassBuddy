"use client"

import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { getSubjectColor } from "@/lib/class-colors"
import type { Class } from "@/db/schema"
import { ClassForm } from "./class-form"
import { FormModal } from "./dashboard-tabs"

const CLASS_TYPE_LABEL = {
  online: "Online",
  in_condo: "In condo",
  outside: "Outside",
}

const RECURRENCE_LABEL = {
  daily: "Daily",
  specific_days: "Specific days",
  weekly: "Weekly",
}

const DAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

type ClassListProps = {
  showAddButton?: boolean
}

export function ClassList({ showAddButton = true }: ClassListProps) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState<Class | null>(null)
  const [addingNew, setAddingNew] = useState(false)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)

  const { data: classes = [], isLoading, isError } = useQuery<Class[]>({
    queryKey: ["classes"],
    queryFn: async () => {
      const response = await fetch("/api/classes")
      if (!response.ok) throw new Error("Failed to load classes")
      return response.json()
    },
  })

  async function deleteClass(id: string) {
    if (!confirm("Delete this class and all its occurrences?")) return
    setDeleting(id)
    try {
      const res = await fetch(`/api/classes/${id}`, { method: "DELETE" })
      if (!res.ok) {
        throw new Error("Delete failed")
      }
      await qc.invalidateQueries({ queryKey: ["classes"] })
      await qc.invalidateQueries({ queryKey: ["occurrences"] })
    } catch {
      alert("Could not delete class. Please try again.")
    } finally {
      setDeleting(null)
    }
  }

  const feeTotals = Object.entries(
    classes.reduce<Record<string, number>>((acc, cls) => {
      if (!cls.feeAmount) return acc
      const amount = Number(cls.feeAmount)
      if (Number.isNaN(amount)) return acc
      const curr = cls.feeCurrency ?? "SGD"
      acc[curr] = (acc[curr] ?? 0) + amount
      return acc
    }, {}),
  )

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="flex gap-1.5">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="w-1.5 h-1.5 rounded-full bg-cb-accent animate-bounce"
              style={{ animationDelay: `${i * 0.15}s` }}
            />
          ))}
        </div>
      </div>
    )
  }

  if (isError) {
    return (
      <div className="rounded-2xl border border-cb-border bg-cb-card p-4">
        <p className="text-sm text-cb-red">Failed to load classes.</p>
      </div>
    )
  }

  return (
    <div>
      {showAddButton && (
        <div className="mb-4 flex justify-end">
          <button
            onClick={() => setAddingNew(true)}
            className="flex items-center gap-2 rounded-full bg-cb-accent px-4 py-2 text-sm font-medium text-white shadow-lg shadow-cb-accent/20 transition-all hover:bg-cb-accent/90"
          >
            <span className="text-base font-light leading-none">+</span>
            Add class
          </button>
        </div>
      )}

      {classes.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-14 h-14 rounded-2xl bg-cb-card border border-cb-border flex items-center justify-center mb-4">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <path d="M12 5v14M5 12h14" stroke="#4a5c85" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </div>
          <p className="text-cb-secondary font-medium mb-1">No classes yet</p>
          <p className="text-cb-muted text-sm">Add your first class to get started</p>
        </div>
      ) : (
        <>
          {feeTotals.length > 0 && (
            <div className="flex items-center gap-3 mb-4 px-4 py-3 bg-cb-card border border-cb-border rounded-2xl">
              <div className="w-8 h-8 rounded-xl bg-cb-elevated border border-cb-border flex items-center justify-center shrink-0">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                  <circle cx="8" cy="8" r="6" stroke="#4a5c85" strokeWidth="1.25" />
                  <path d="M8 5v6M6 6.5h2.5a1.5 1.5 0 1 1 0 3H6" stroke="#4a5c85" strokeWidth="1.25" strokeLinecap="round" />
                </svg>
              </div>
              <div>
                <p className="text-xs text-cb-muted mb-0.5">Monthly total</p>
                <p className="text-sm font-semibold text-cb-text">
                  {feeTotals.map(([curr, amt]) => `${curr} ${amt.toFixed(2)}`).join("  +  ")}
                </p>
              </div>
            </div>
          )}

          <div className="space-y-3">
            {classes.map((cls) => {
              const color = getSubjectColor(cls.subject)
              const days = cls.recurrenceDays?.map((d) => DAYS_SHORT[d]).join(", ")
              const isExpanded = expanded === cls.id

              return (
                <article key={cls.id} className="rounded-2xl border border-cb-border bg-cb-surface p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="mb-1.5 flex items-center gap-2">
                        <span
                          style={{ borderLeftColor: color.solid }}
                          className={`inline-flex items-center border-l-2 pl-2.5 text-base font-semibold ${color.text}`}
                        >
                          {cls.subject}
                        </span>
                        <span className="inline-flex items-center rounded-lg border border-cb-border bg-cb-elevated px-2 py-1 text-xs font-medium text-cb-secondary">
                          {CLASS_TYPE_LABEL[cls.classType]}
                        </span>
                      </div>

                      <p className="text-sm text-cb-secondary">
                        {RECURRENCE_LABEL[cls.recurrenceType]}
                        {days ? <span className="ml-1 text-cb-muted">({days})</span> : ""}
                      </p>
                      <p className="mt-1 text-xs font-medium tracking-tight text-cb-text">
                        {cls.startTime} - {cls.endTime}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setExpanded(isExpanded ? null : cls.id)}
                        aria-expanded={isExpanded}
                        aria-controls={`details-${cls.id}`}
                        className="rounded-full border border-cb-border px-3 py-1.5 text-xs font-medium text-cb-secondary transition hover:border-cb-border-strong hover:text-cb-text"
                      >
                        {isExpanded ? "Less" : "Details"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing(cls)}
                        className="rounded-full border border-cb-accent/30 px-3 py-1.5 text-xs font-medium text-cb-accent transition hover:border-cb-accent hover:bg-cb-accent hover:text-white"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteClass(cls.id)}
                        disabled={deleting === cls.id}
                        className="rounded-full border border-cb-red/20 px-3 py-1.5 text-xs font-medium text-cb-red/80 transition hover:border-cb-red hover:bg-cb-red hover:text-white disabled:opacity-40"
                      >
                        {deleting === cls.id ? "..." : "Delete"}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div id={`details-${cls.id}`} className="mt-3 grid gap-3 border-t border-cb-border pt-3 text-sm md:grid-cols-2">
                      <InfoItem label="Teacher" value={cls.teacherName ?? "Not set"} />
                      <InfoItem label="Center" value={cls.classCenterName ?? "Not set"} />
                      <InfoItem
                        label="Fee"
                        value={cls.feeAmount ? `${cls.feeCurrency ?? "SGD"} ${cls.feeAmount}` : "Not set"}
                      />
                      <InfoItem label="Due" value={cls.feeDueDay ?? "Not set"} />
                      <InfoItem
                        label="Materials"
                        value={cls.materials && cls.materials.length > 0 ? cls.materials.join(", ") : "None"}
                      />
                      <InfoItem
                        label="Address"
                        value={cls.address ? `${cls.address}${cls.postalCode ? ` (${cls.postalCode})` : ""}` : "Not set"}
                      />
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        </>
      )}

      {(addingNew || editing) && (
        <FormModal
          title={editing ? `Edit: ${editing.subject}` : "Add new class"}
          onClose={() => { setAddingNew(false); setEditing(null) }}
        >
          <ClassForm
            initial={editing ?? undefined}
            onClose={() => { setAddingNew(false); setEditing(null) }}
          />
        </FormModal>
      )}
    </div>
  )
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="mb-0.5 text-xs font-medium text-cb-muted">{label}</p>
      <p className="text-sm text-cb-secondary">{value}</p>
    </div>
  )
}
