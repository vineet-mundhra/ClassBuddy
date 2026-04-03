export { auth as proxy } from "@/auth"

export const config = {
  // Protect all routes except:
  // - /auth/* (sign-in, error pages)
  // - /api/auth/* (NextAuth handlers)
  // - /api/webhook/* (Twilio webhook — has its own signature auth)
  // - /api/cron/* (Vercel cron — protected by CRON_SECRET)
  // - Next.js internals and static files
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|auth|api/auth|api/webhook|api/cron).*)",
  ],
}
