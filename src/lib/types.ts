import type { Class, ClassOccurrence } from "@/db/schema"

// Occurrence as returned by the API (with class joined)
export type OccurrenceWithClass = ClassOccurrence & { class: Class }

// Effective start/end time for an occurrence (override takes precedence)
export function effectiveTime(occ: OccurrenceWithClass) {
  return {
    startTime: occ.startTime ?? occ.class.startTime,
    endTime: occ.endTime ?? occ.class.endTime,
  }
}
