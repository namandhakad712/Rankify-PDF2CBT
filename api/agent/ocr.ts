// Vercel Serverless — MinerU document parsing proxy (scanned PDFs → Markdown).
// Short calls only: submit returns a signed upload URL, status polls once.
// The browser PUTs the PDF to MinerU directly, so no 4.5 MB body limit.
export const maxDuration = 30
import type { VercelRequest, VercelResponse } from "@vercel/node"
import { handleOcrSubmit, handleOcrStatus, handleOcrInline } from "../../server/core.js"

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*")
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS")
  res.setHeader("Access-Control-Allow-Headers", "Content-Type")
  if (req.method === "OPTIONS") return res.status(204).end()
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" })

  const body = (req.body || {}) as { step?: string; name?: string; language?: string; base64?: string; taskId?: string; pageRange?: string }
  const step = body.step || "submit"
  const out = step === "status"
    ? await handleOcrStatus({ taskId: body.taskId })
    : step === "inline"
      ? await handleOcrInline({ name: body.name, base64: body.base64, language: body.language, pageRange: body.pageRange })
      : await handleOcrSubmit({ name: body.name, language: body.language, pageRange: body.pageRange })
  return res.status(out.status).json(out.json)
}
