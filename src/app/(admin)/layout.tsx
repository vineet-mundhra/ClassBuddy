import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { Providers } from "@/components/providers"

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await auth()
  if (!session) redirect("/auth/signin")

  return <Providers>{children}</Providers>
}
