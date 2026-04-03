import { auth, signOut } from "@/auth"
import { DashboardTabs } from "@/components/dashboard-tabs"

export default async function DashboardPage() {
  const session = await auth()
  const initials = session?.user?.name
    ? session.user.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()
    : (session?.user?.email?.[0] ?? "?").toUpperCase()

  return (
    <div className="min-h-screen bg-cb-base">
      <header className="sticky top-0 z-40 border-b border-cb-navy-border bg-cb-navy backdrop-blur-xl">
        <div className="max-w-screen-xl mx-auto px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-cb-accent flex items-center justify-center shrink-0">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <rect x="2" y="3" width="12" height="2" rx="1" fill="white" />
                <rect x="2" y="7" width="12" height="2" rx="1" fill="white" />
                <rect x="2" y="11" width="8" height="2" rx="1" fill="white" />
              </svg>
            </div>
            <span className="text-white font-semibold text-sm tracking-tight">ClassBuddy</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-white/60 text-xs hidden sm:block">{session?.user?.email}</span>
            <form
              action={async () => {
                "use server"
                await signOut({ redirectTo: "/auth/signin" })
              }}
            >
              <button
                type="submit"
                className="px-3 py-1.5 text-xs text-white/70 hover:text-white rounded-lg hover:bg-white/10 border border-transparent hover:border-white/20 transition-all"
              >
                Sign out
              </button>
            </form>
            <div className="w-8 h-8 rounded-full bg-white/15 border border-white/25 flex items-center justify-center text-xs font-bold text-white">
              {initials}
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-screen-xl mx-auto px-6 py-6">
        <DashboardTabs />
      </main>
    </div>
  )
}
