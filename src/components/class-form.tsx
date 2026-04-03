"use client"

import { useEffect, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import type { Class } from "@/db/schema"

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

type ClassFormProps = {
  initial?: Class
  onClose: () => void
}

type FormStep = "basics" | "schedule" | "location" | "fees" | "notes"

export function ClassForm({ initial, onClose }: ClassFormProps) {
  const qc = useQueryClient()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [materialInput, setMaterialInput] = useState("")
  const [step, setStep] = useState<FormStep>("basics")
  const [showAdvanced, setShowAdvanced] = useState(Boolean(initial))

  const [form, setForm] = useState({
    subject: initial?.subject ?? "",
    teacherName: initial?.teacherName ?? "",
    classCenterName: initial?.classCenterName ?? "",
    classCenterContact: initial?.classCenterContact ?? "",
    classType: initial?.classType ?? "outside",
    address: initial?.address ?? "",
    postalCode: initial?.postalCode ?? "",
    recurrenceType: initial?.recurrenceType ?? "weekly",
    recurrenceDays: initial?.recurrenceDays ?? [],
    startTime: initial?.startTime ?? "15:00",
    endTime: initial?.endTime ?? "16:00",
    materials: initial?.materials ?? [],
    feeAmount: initial?.feeAmount ?? "",
    feeDueDay: initial?.feeDueDay ?? "",
    notes: initial?.notes ?? "",
  })

  const [postalState, setPostalState] = useState<"idle" | "loading" | "found" | "error">("idle")

  useEffect(() => {
    if (form.classType !== "outside" || form.postalCode.length !== 6) {
      setPostalState("idle")
      return
    }
    setPostalState("loading")
    let cancelled = false
    fetch(`/api/location/lookup?postal=${form.postalCode}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
      .then((data: { address: string }) => {
        if (cancelled) return
        setForm((f) => ({ ...f, address: data.address }))
        setPostalState("found")
      })
      .catch(() => {
        if (!cancelled) setPostalState("error")
      })
    return () => {
      cancelled = true
    }
  }, [form.postalCode, form.classType])

  function toggleDay(day: number) {
    setForm((f) => ({
      ...f,
      recurrenceDays: f.recurrenceDays.includes(day)
        ? f.recurrenceDays.filter((d) => d !== day)
        : [...f.recurrenceDays, day],
    }))
  }

  function addMaterial() {
    const trimmed = materialInput.trim()
    if (!trimmed || form.materials.includes(trimmed)) return
    setForm((f) => ({ ...f, materials: [...f.materials, trimmed] }))
    setMaterialInput("")
  }

  function removeMaterial(m: string) {
    setForm((f) => ({ ...f, materials: f.materials.filter((x) => x !== m) }))
  }

  function nextStep() {
    const order: FormStep[] = ["basics", "schedule", "location", "fees", "notes"]
    const idx = order.indexOf(step)
    if (idx < order.length - 1) setStep(order[idx + 1])
  }

  function prevStep() {
    const order: FormStep[] = ["basics", "schedule", "location", "fees", "notes"]
    const idx = order.indexOf(step)
    if (idx > 0) setStep(order[idx - 1])
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)

    if ((form.recurrenceType === "specific_days" || form.recurrenceType === "weekly") && form.recurrenceDays.length === 0) {
      setError("Please select at least one day for this recurrence.")
      setSaving(false)
      return
    }

    if (form.startTime >= form.endTime) {
      setError("End time must be after start time.")
      setSaving(false)
      return
    }

    try {
      const url = initial ? `/api/classes/${initial.id}` : "/api/classes"
      const method = initial ? "PATCH" : "POST"

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          feeAmount: form.feeAmount || undefined,
          postalCode: form.postalCode || undefined,
        }),
      })

      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        setError(body.error?.formErrors?.[0] ?? "Failed to save class")
        setSaving(false)
        return
      }

      await qc.invalidateQueries({ queryKey: ["classes"] })
      await qc.invalidateQueries({ queryKey: ["occurrences"] })
      onClose()
    } catch {
      setError("Network error. Please try again.")
      setSaving(false)
    }
  }

  const showAddress = form.classType === "outside"
  const showDays =
    form.recurrenceType === "specific_days" || form.recurrenceType === "weekly"

  const stepLabel: Record<FormStep, string> = {
    basics: "Basics",
    schedule: "Schedule",
    location: "Location & Travel",
    fees: "Fees",
    notes: "Notes",
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="rounded-xl border border-cb-border bg-cb-elevated/50 px-3 py-2.5 text-xs text-cb-secondary">
        Step: <span className="font-semibold text-cb-text">{stepLabel[step]}</span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(["basics", "schedule", "location", "fees", "notes"] as FormStep[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStep(s)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              step === s
                ? "border-cb-accent bg-cb-accent text-white"
                : "border-cb-border bg-cb-elevated text-cb-secondary hover:text-cb-text"
            }`}
          >
            {stepLabel[s]}
          </button>
        ))}
      </div>

      {step === "basics" && (
        <section className="space-y-4">
          <Field label="Subject *">
            <input
              required
              className={inputCls}
              placeholder="e.g. Mathematics"
              value={form.subject}
              onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
            />
          </Field>

          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Teacher name">
              <input
                className={inputCls}
                placeholder="e.g. Ms Smith"
                value={form.teacherName}
                onChange={(e) => setForm((f) => ({ ...f, teacherName: e.target.value }))}
              />
            </Field>
            <Field label="Class center">
              <input
                className={inputCls}
                placeholder="e.g. Home"
                value={form.classCenterName}
                onChange={(e) => setForm((f) => ({ ...f, classCenterName: e.target.value }))}
              />
            </Field>
          </div>

          <Field label="Class type *">
            <select
              className={inputCls}
              value={form.classType}
              onChange={(e) => setForm((f) => ({ ...f, classType: e.target.value as typeof f.classType }))}
            >
              <option value="online">Online (at home)</option>
              <option value="in_condo">In condo</option>
              <option value="outside">Outside condo</option>
            </select>
          </Field>
        </section>
      )}

      {step === "schedule" && (
        <section className="space-y-4">
          <Field label="Recurrence *">
            <select
              className={inputCls}
              value={form.recurrenceType}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  recurrenceType: e.target.value as typeof f.recurrenceType,
                  recurrenceDays: [],
                }))
              }
            >
              <option value="daily">Daily (every day)</option>
              <option value="specific_days">Specific days of the week</option>
              <option value="weekly">Weekly (same day each week)</option>
            </select>
          </Field>

          {showDays && (
            <div>
              <p className="mb-2 text-xs font-medium text-cb-secondary">Days</p>
              <div className="flex flex-wrap gap-1.5">
                {DAYS.map((name, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => toggleDay(i)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
                      form.recurrenceDays.includes(i)
                        ? "border-cb-accent bg-cb-accent text-white shadow-sm"
                        : "border-cb-border bg-cb-elevated text-cb-secondary hover:border-cb-border-strong hover:text-cb-text"
                    }`}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Start time *">
              <input
                required
                type="time"
                className={inputCls}
                value={form.startTime}
                onChange={(e) => setForm((f) => ({ ...f, startTime: e.target.value }))}
              />
            </Field>
            <Field label="End time *">
              <input
                required
                type="time"
                className={inputCls}
                value={form.endTime}
                onChange={(e) => setForm((f) => ({ ...f, endTime: e.target.value }))}
              />
            </Field>
          </div>
        </section>
      )}

      {step === "location" && (
        <section className="space-y-4">
          {showAddress ? (
            <div className="grid gap-3 md:grid-cols-3">
              <div className="md:col-span-2">
                <Field label="Address">
                  <input
                    className={inputCls}
                    value={form.address}
                    onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                  />
                </Field>
              </div>
              <Field label="Postal code">
                <input
                  className={inputCls}
                  maxLength={6}
                  pattern="\d{6}"
                  value={form.postalCode}
                  onChange={(e) => setForm((f) => ({ ...f, postalCode: e.target.value }))}
                />
                {postalState === "loading" && (
                  <p className="mt-1 text-xs text-cb-muted">Looking up address…</p>
                )}
                {postalState === "found" && (
                  <p className="mt-1 text-xs text-cb-green">Address auto-filled</p>
                )}
                {postalState === "error" && (
                  <p className="mt-1 text-xs text-cb-red">Postal code not found</p>
                )}
              </Field>
            </div>
          ) : (
            <p className="rounded-xl border border-cb-border bg-cb-elevated/60 px-3 py-2 text-sm text-cb-secondary">
              Location details are optional for online and in-condo classes.
            </p>
          )}

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="rounded-lg border border-cb-border px-3 py-1.5 text-xs font-medium text-cb-secondary transition hover:border-cb-border-strong hover:text-cb-text"
          >
            {showAdvanced ? "Hide advanced details" : "Show advanced details"}
          </button>

          {showAdvanced && (
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="Center contact">
                <input
                  className={inputCls}
                  placeholder="e.g. 91234567"
                  value={form.classCenterContact}
                  onChange={(e) => setForm((f) => ({ ...f, classCenterContact: e.target.value }))}
                />
              </Field>
            </div>
          )}
        </section>
      )}

      {step === "fees" && (
        <section className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Fee (SGD)">
              <input
                type="number"
                step="0.01"
                className={inputCls}
                value={form.feeAmount}
                onChange={(e) => setForm((f) => ({ ...f, feeAmount: e.target.value }))}
              />
            </Field>
            <Field label="Fee due">
              <input
                className={inputCls}
                placeholder="e.g. 1st of month"
                value={form.feeDueDay}
                onChange={(e) => setForm((f) => ({ ...f, feeDueDay: e.target.value }))}
              />
            </Field>
          </div>
        </section>
      )}

      {step === "notes" && (
        <section className="space-y-4">
          <div>
            <p className="mb-2 text-xs font-medium text-cb-secondary">Materials to bring</p>
            <div className="mb-2.5 flex gap-2">
              <input
                className={`${inputCls} flex-1`}
                placeholder="e.g. Math textbook"
                value={materialInput}
                onChange={(e) => setMaterialInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    addMaterial()
                  }
                }}
              />
              <button
                type="button"
                onClick={addMaterial}
                className="rounded-xl border border-cb-border bg-cb-elevated px-3 py-2 text-sm font-medium text-cb-secondary transition-all hover:bg-cb-border-strong hover:text-cb-text"
              >
                Add
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {form.materials.map((m) => (
                <span
                  key={m}
                  className="flex items-center gap-1.5 rounded-lg border border-cb-border bg-cb-elevated px-3 py-1.5 text-sm text-cb-secondary"
                >
                  {m}
                  <button
                    type="button"
                    onClick={() => removeMaterial(m)}
                    aria-label={`Remove ${m}`}
                    className="ml-0.5 text-base leading-none text-cb-muted transition-colors hover:text-cb-red"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>

          <Field label="Notes">
            <textarea
              className={`${inputCls} h-20 resize-none`}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </Field>
        </section>
      )}

      {error && (
        <p role="alert" aria-live="assertive" className="text-sm text-cb-red bg-cb-red/10 border border-cb-red/20 rounded-xl px-4 py-3">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-3 pt-3 border-t border-cb-border">
        <button
          type="button"
          onClick={prevStep}
          disabled={step === "basics"}
          className="px-4 py-2.5 text-sm text-cb-secondary hover:text-cb-text rounded-xl hover:bg-cb-elevated border border-transparent hover:border-cb-border transition-all disabled:opacity-40"
        >
          Back
        </button>

        {step !== "notes" && (
          <button
            type="button"
            onClick={nextStep}
            className="px-4 py-2.5 text-sm font-medium text-cb-text rounded-full bg-cb-elevated border border-cb-border hover:border-cb-border-strong transition-all"
          >
            Next
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2.5 text-sm text-cb-secondary hover:text-cb-text rounded-xl hover:bg-cb-elevated border border-transparent hover:border-cb-border transition-all"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 text-sm font-medium text-white bg-cb-accent hover:bg-cb-accent/90 rounded-full transition-all shadow-lg shadow-cb-accent/20 disabled:opacity-50"
        >
          {saving ? "Saving…" : initial ? "Save changes" : "Create class"}
        </button>
      </div>
    </form>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-cb-secondary mb-1.5">{label}</label>
      {children}
    </div>
  )
}

const inputCls =
  "w-full px-3 py-2.5 text-sm bg-cb-elevated border border-cb-border text-cb-text placeholder:text-cb-muted rounded-xl focus:outline-none focus:ring-2 focus:ring-cb-accent/50 focus:border-cb-accent/60 transition-all"
