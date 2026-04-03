import { createHmac } from "crypto"
import { NextResponse } from "next/server"
import { handleBotMessage } from "@/lib/bot-service"
import { logError } from "@/lib/logger"

function verifyTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
  signature: string,
): boolean {
  const sortedKeys = Object.keys(params).sort()
  const str = url + sortedKeys.map((k) => k + params[k]).join("")
  const expected = createHmac("sha1", authToken).update(str).digest("base64")
  return expected === signature
}

export async function POST(request: Request): Promise<NextResponse> {
  const authToken = process.env.TWILIO_AUTH_TOKEN
  if (!authToken) {
    return NextResponse.json({ error: "Twilio not configured" }, { status: 500 })
  }

  // Reconstruct the public URL Twilio signed (must match exactly)
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? ""
  const path = new URL(request.url).pathname
  const webhookUrl = `${appUrl}${path}`

  const signature = request.headers.get("x-twilio-signature") ?? ""

  // Parse the form-encoded body
  const rawBody = await request.text()
  const params: Record<string, string> = {}
  for (const [k, v] of new URLSearchParams(rawBody)) {
    params[k] = v
  }

  if (!verifyTwilioSignature(authToken, webhookUrl, params, signature)) {
    return new NextResponse("Forbidden", { status: 403 })
  }

  const from = params["From"] ?? ""
  const body = params["Body"] ?? ""

  // Handle async — errors are swallowed so we always return 200 to Twilio.
  // Returning non-2xx causes Twilio to retry, which would replay bot actions.
  try {
    await handleBotMessage(from, body)
  } catch (err) {
    logError("whatsapp_webhook", err, { step: "handleBotMessage" })
  }

  // Twilio requires a TwiML response even if empty
  return new NextResponse("<Response></Response>", {
    status: 200,
    headers: { "Content-Type": "text/xml" },
  })
}
