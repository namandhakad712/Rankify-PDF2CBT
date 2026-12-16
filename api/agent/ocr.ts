// Vercel Serverless — MinerU document parsing proxy (scanned PDFs → Markdown).
// Premium API (200 MB / 200 pages) when a token is supplied, else the free
// agent tier (10 MB / 20 pages). Short calls only: submit returns a signed
// upload URL, status polls once; the browser PUTs the PDF to MinerU directly.
export const maxDuration = 60
import type { VercelRequest, VercelResponse } from "@vercel/node"
import { handleOcrSubmit, handleOcrStatus, handleOcrInline, handleOcrPut } from "../../server/core.js"

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*")
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS")
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-MinerU-Token")
  if (req.method === "OPTIONS") return res.status(204).end()
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" })

  const body = (req.body || {}) as { step?: string; name?: string; language?: string; base64?: string; taskId?: string; pageRange?: string; mode?: string; uploadUrl?: string; forceAgent?: boolean }
  const auth = {
    token: (req.headers["x-mineru-token"] as string) || "",
    authHeader: (req.headers.authorization as string) || "",
  }
  const step = body.step || "submit"
  const out = step === "status"
    ? await handleOcrStatus({ taskId: body.taskId, mode: body.mode, ...auth })
    : step === "put"
      ? await handleOcrPut({ uploadUrl: body.uploadUrl, base64: body.base64 })
      : step === "inline"
        ? await handleOcrInline({ name: body.name, base64: body.base64, language: body.language, pageRange: body.pageRange, ...auth })
        : await handleOcrSubmit({ name: body.name, language: body.language, pageRange: body.pageRange, forceAgent: body.forceAgent, ...auth })
  return res.status(out.status).json(out.json)
}
