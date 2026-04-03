"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { format, startOfWeek, addDays } from "date-fns"
import { getSubjectColor } from "@/lib/class-colors"
import { effectiveTime, type OccurrenceWithClass } from "@/lib/types"
import { toDateString } from "@/lib/recurrence-engine"
import { ClassDetailPanel } from "./class-detail-panel"

function leaveByTime(startTime: string, travelMinutes: number): string {
  const [h, m] = startTime.split(":").map(Number)
  let total = h * 60 + m - travelMinutes
  if (total < 0) total += 24 * 60
  const lh = Math.floor(total / 60)
  const lm = total % 60
  return `${String(lh).padStart(2, "0")}:${String(lm).padStart(2, "0")}`
}

export function WeekCalendar() {
  const [weekStart, setWeekStart] = useState(() =>
    startOfWeek(new Date(), { weekStartsOn: 1 }),
  )
  const [selected, setSelected] = useState<OccurrenceWithClass | null>(null)

  const currentWeekStart = startOfWeek(new Date(), { weekStartsOn: 1 })
  const isCurrentWeek = toDateString(weekStart) === toDateString(currentWeekStart)

  const from = toDateString(weekStart)
  const to = toDateString(addDays(weekStart, 6))

  const { data: occurrences = [], isLoading, isError } = useQuery<OccurrenceWithClass[]>({
    queryKey: ["occurrences", from, to],
    queryFn: async () => {
      const response = await fetch(`/api/occurrences?from=${from}&to=${to}`)
      if (!response.ok) throw new Error("Failed to load occurrences")
      return response.json()
    },
  })

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))

  function occurrencesForDay(date: Date) {
    const ds = toDateString(date)
    return occurrences
      .filter((o) => o.occurrenceDate === ds)
      .sort((a, b) => effectiveTime(a).startTime.localeCompare(effectiveTime(b).startTime))
  }

  return (
    <div className="flex flex-col gap-5 xl:flex-row">
      {/* Calendar grid */}
      <div className="flex-1 min-w-0">
        {/* Week navigation */}
        <div className="mb-5 flex items-center justify-between gap-2">
          <button
            onClick={() => setWeekStart((d) => addDays(d, -7))}
            aria-label="Previous week"
            className="flex items-center gap-1.5 rounded-full border border-cb-border bg-cb-card px-3 py-2 text-sm text-cb-secondary transition-all hover:bg-cb-elevated hover:text-cb-text"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
              <path d="M10 12L6 8l4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Prev
          </button>

          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-cb-text">
              {format(weekStart, "d MMM")} – {format(addDays(weekStart, 6), "d MMM yyyy")}
            </p>
            {!isCurrentWeek && (
              <button
                onClick={() => setWeekStart(startOfWeek(new Date(), { weekStartsOn: 1 }))}
                className="px-2.5 py-1 text-xs font-medium text-cb-accent hover:text-white hover:bg-cb-accent border border-cb-accent/30 hover:border-cb-accent rounded-full transition-all"
              >
                Today
              </button>
            )}
          </div>

          <button
            onClick={() => setWeekStart((d) => addDays(d, 7))}
            aria-label="Next week"
            className="flex items-center gap-1.5 rounded-full border border-cb-border bg-cb-card px-3 py-2 text-sm text-cb-secondary transition-all hover:bg-cb-elevated hover:text-cb-text"
          >
            Next
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
              <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>

        {isLoading ? (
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
        ) : isError ? (
          <div className="rounded-xl border border-cb-border bg-cb-card px-4 py-3 text-sm text-cb-red">
            Could not load weekly classes.
          </div>
        ) : (
          <>
          <div className="space-y-3 sm:hidden">
            {days.map((day) => {
              const isToday = toDateString(day) === toDateString(new Date())
              const dayOccs = occurrencesForDay(day)

              return (
                <section key={toDateString(day)} className="rounded-xl border border-cb-border bg-cb-card p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <p className={`text-sm font-semibold ${isToday ? "text-cb-amber" : "text-cb-text"}`}>
                      {format(day, "EEEE, d MMM")}
                    </p>
                    <span className="text-xs text-cb-muted">{dayOccs.length} classes</span>
                  </div>

                  {dayOccs.length === 0 ? (
                    <p className="text-xs text-cb-muted">No classes</p>
                  ) : (
                    <div className="space-y-1.5">
                      {dayOccs.map((occ) => {
                        const { startTime } = effectiveTime(occ)
                        const color = getSubjectColor(occ.class.subject)
                        const cancelled = occ.status === "cancelled"

                        return (
                          <button
                            key={occ.id}
                            onClick={() => setSelected(occ)}
                            style={{ borderLeftColor: color.solid }}
                            className={`w-full rounded-xl border border-l-4 px-2.5 py-2 text-left text-xs shadow-sm transition-all ${color.bg} ${color.border} ${
                              cancelled ? "opacity-35 line-through" : ""
                            }`}
                          >
                            <span className={`block truncate text-[13px] font-bold ${color.text}`}>{occ.class.subject}</span>
                            <span className="mt-0.5 block font-semibold text-cb-secondary">{startTime}</span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </section>
              )
            })}
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="hidden min-w-[980px] grid-cols-7 gap-2 sm:grid">
            {days.map((day) => {
              const isToday = toDateString(day) === toDateString(new Date())
              const dayOccs = occurrencesForDay(day)

              return (
                <div key={toDateString(day)} className="min-h-36">
                  {/* Day header */}
                  <div className="text-center mb-3">
                    <p
                      className={`text-xs font-semibold uppercase tracking-wider mb-1.5 ${
                        isToday ? "text-cb-accent" : "text-cb-muted"
                      }`}
                    >
                      {format(day, "EEE")}
                    </p>
                    <div
                      className={`w-8 h-8 flex items-center justify-center mx-auto rounded-full text-sm font-semibold transition-all ${
                        isToday
                          ? "bg-cb-accent text-white shadow-md"
                          : "text-cb-text hover:bg-cb-card"
                      }`}
                    >
                      {format(day, "d")}
                    </div>
                  </div>

                  {/* Class pills */}
                  <div className="space-y-1.5">
                    {dayOccs.map((occ) => {
                      const { startTime } = effectiveTime(occ)
                      const color = getSubjectColor(occ.class.subject)
                      const cancelled = occ.status === "cancelled"

                      const travel = occ.class.travelTimeMinutes
                      const leaveBy =
                        travel != null && travel > 0 && occ.class.classType !== "online"
                          ? leaveByTime(startTime, travel)
                          : null

                      return (
                        <button
                          key={occ.id}
                          onClick={() => setSelected(occ)}
                          style={{ borderLeftColor: color.solid }}
                          className={`w-full rounded-xl border border-l-4 px-2.5 py-2 text-left text-xs shadow-sm transition-all hover:opacity-85 ${color.bg} ${color.border} ${
                            cancelled ? "opacity-35 line-through" : ""
                          }`}
                        >
                          <span className={`block truncate text-[13px] font-bold ${color.text}`}>
                            {occ.class.subject}
                          </span>
                          <span className="mt-0.5 block font-semibold text-cb-secondary">{startTime}</span>
                          {leaveBy && (
                            <span className="text-cb-muted block text-[10px] leading-tight" aria-label={`Leave by ${leaveBy}`}>
                              leave {leaveBy}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
            </div>
          </div>
          </>
        )}
      </div>

      {/* Detail panel */}
      {selected && (
        <div className="fixed inset-0 z-50">
          <div
            className="cb-backdrop-enter absolute inset-0 bg-black/35"
            onClick={() => setSelected(null)}
          />
          <div className="cb-drawer-enter absolute inset-y-0 right-0 w-full max-w-[460px] overflow-hidden border-l border-cb-border bg-cb-card shadow-2xl">
            <ClassDetailPanel
              occurrence={selected}
              onClose={() => setSelected(null)}
            />
          </div>
        </div>
      )}
    </div>
  )
}
