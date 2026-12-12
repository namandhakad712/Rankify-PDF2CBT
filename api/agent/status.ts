// Vercel Serverless — reports which provider env keys are configured (booleans only)
import type { VercelRequest, VercelResponse } from "@vercel/node"
import { handleStatus } from "../../server/core.js"

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*")
  // CDN-cacheable: one function invocation per region per minute, not per visitor
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=3600")
  if (req.method === "OPTIONS") return res.status(204).end()
  const out = await handleStatus()
  return res.status(out.status).json(out.json)
}
