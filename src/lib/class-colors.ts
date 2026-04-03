// Deterministic color assignment per subject name.
// Warm palette aligned with the navy/orange design theme.
const PALETTE = [
  { bg: "bg-orange-100", text: "text-orange-900", border: "border-orange-300", solid: "#f97316" },
  { bg: "bg-amber-100", text: "text-amber-900", border: "border-amber-300", solid: "#d97706" },
  { bg: "bg-rose-100", text: "text-rose-900", border: "border-rose-300", solid: "#e11d48" },
  { bg: "bg-indigo-100", text: "text-indigo-900", border: "border-indigo-300", solid: "#4338ca" },
  { bg: "bg-violet-100", text: "text-violet-900", border: "border-violet-300", solid: "#7c3aed" },
  { bg: "bg-blue-100", text: "text-blue-900", border: "border-blue-300", solid: "#1d4ed8" },
  { bg: "bg-sky-100", text: "text-sky-900", border: "border-sky-300", solid: "#0284c7" },
  { bg: "bg-stone-200", text: "text-stone-900", border: "border-stone-400", solid: "#57534e" },
]

function hashString(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0
  }
  return hash
}

export function getSubjectColor(subject: string) {
  return PALETTE[hashString(subject) % PALETTE.length]
}
