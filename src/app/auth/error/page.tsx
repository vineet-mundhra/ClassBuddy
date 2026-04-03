import Link from "next/link"

export default function AuthErrorPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-cb-base px-4">
      <div className="max-w-sm w-full bg-cb-card border border-cb-border rounded-2xl p-8 shadow-2xl shadow-black/50 text-center">
        <div className="w-12 h-12 rounded-2xl bg-cb-red/10 border border-cb-red/20 flex items-center justify-center mx-auto mb-5">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <path d="M12 9v4M12 16.5v.5" stroke="#ef4444" strokeWidth="1.75" strokeLinecap="round" />
            <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" stroke="#ef4444" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
        </div>
        <h1 className="text-xl font-bold text-cb-text">Access Denied</h1>
        <p className="mt-2 text-sm text-cb-secondary">
          Your Google account is not authorised to access ClassBuddy.
        </p>
        <Link
          href="/auth/signin"
          className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-cb-accent hover:text-cb-accent-light transition-colors"
        >
          Try a different account
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
            <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
      </div>
    </div>
  )
}
