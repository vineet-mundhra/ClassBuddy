import NextAuth from "next-auth"
import Google from "next-auth/providers/google"

const allowedEmails = (process.env.ADMIN_EMAILS ?? "")
  .split(",")
  .map((e) => e.trim())
  .filter(Boolean)

export const { auth, handlers, signIn, signOut } = NextAuth({
  providers: [Google],
  callbacks: {
    signIn({ user }) {
      if (!user.email) return false
      return allowedEmails.includes(user.email)
    },
    authorized({ auth: session }) {
      return !!session
    },
  },
  pages: {
    signIn: "/auth/signin",
    error: "/auth/error",
  },
})
