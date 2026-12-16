// Scanned-PDF handling: text-layer detection + MinerU parsing fallback.
// Text-layer PDFs are read locally by pdf.js; image-only PDFs are sent to
// MinerU and come back as Markdown, which is then chunked for the extractor.
//
// Why MinerU: it is the only OCR that is free without a token AND keeps
// formulas/tables — agent tier (20 pages) first, API tier with a token (200).
// Agent tier: ≤10 MB per file, ≤20 pages per task → we batch page ranges so a
// 60-page scan becomes three tasks instead of a hard failure.

let pdfjsLib: typeof import("pdfjs-dist") | null = null
export async function getPdfjs(): Promise<typeof import("pdfjs-dist")> {
  if (pdfjsLib) return pdfjsLib
  const mod = await import("pdfjs-dist")
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default
  if (typeof window !== "undefined") {
    // @ts-ignore — pdf.js worker wiring
    mod.GlobalWorkerOptions.workerSrc = workerUrl
  }
  pdfjsLib = mod
  return mod
}

export function needsOcr(pages: string[]): boolean {
  if (!pages.length) return true
  // Per-page check: mixed PDFs (typed cover + scanned questions) and garbled
  // text layers are common, so judge each page instead of the whole document.
  const weak = pages.filter((p) => {
    const t = p.replace(/\s/g, "")
    const alnum = (t.match(/[\p{L}\p{N}]/gu) || []).length
    return t.length < 40 || alnum / Math.max(1, t.length) < 0.5
  }).length
  return weak / pages.length >= 0.2
}

const AGENT_MAX_BYTES = 10 * 1024 * 1024
const PREMIUM_MAX_BYTES = 200 * 1024 * 1024
const AGENT_PAGES = 20
const PREMIUM_PAGES = 200

/** User-supplied MinerU token (API tier). Falls back to env key on the server. */
export function mineruToken(): string {
  try { return localStorage.getItem("rpdf2cbt-mineru-token") || "" } catch { return "" }
}
export function setMineruToken(token: string): void {
  try {
    const t = token.trim()
    if (t) localStorage.setItem("rpdf2cbt-mineru-token", t)
    else localStorage.removeItem("rpdf2cbt-mineru-token")
  } catch {}
}
function mineruHeaders(): Record<string, string> {
  const t = mineruToken()
  const h: Record<string, string> = { "Content-Type": "application/json" }
  if (t) h["X-MinerU-Token"] = t
  return h
}

function friendlyMineruError(status: number, raw: string): string {
  if (status === 429) return "MinerU free tier is rate-limited right now (no key needed, per-IP limit). Wait a minute and retry, or use the Skill flow for this paper."
  if (status === 413) return "MinerU accepts PDFs up to 10 MB. Split the paper, or use the Skill flow."
  if (/page count|pages/i.test(raw)) return "MinerU rejected a page range. Retry, or use the Skill flow for this paper."
  return `MinerU failed (${status}): ${raw.slice(0, 240)}`
}

async function submitTask(file: File, language: string, pageRange?: string, forceAgent = false): Promise<{ taskId: string; uploadUrl: string; mode: string }> {
  const r = await fetch("/api/agent/ocr", {
    method: "POST",
    headers: mineruHeaders(),
    body: JSON.stringify({ step: "submit", name: file.name || "paper.pdf", language, pageRange, forceAgent }),
  })
  const text = await r.text()
  if (!r.ok) throw new Error(friendlyMineruError(r.status, text))
  return JSON.parse(text) as { taskId: string; uploadUrl: string; mode: string }
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error("Could not read the PDF"))
    reader.onload = () => {
      const s = String(reader.result || "")
      resolve(s.slice(s.indexOf(",") + 1))
    }
    reader.readAsDataURL(file)
  })
}

async function uploadFile(file: File, uploadUrl: string, language: string, pageRange?: string): Promise<void> {
  try {
    const put = await fetch(uploadUrl, { method: "PUT", body: file })
    if (put.ok) return
    throw new Error(`upload ${put.status}`)
  } catch {
    // MinerU signed URLs on aliyuncs have NO CORS headers: a normal PUT with
    // Content-Type: application/pdf triggers a preflight and is blocked.
    // A no-cors PUT with a CORS-safelisted Content-Type skips the preflight —
    // the browser sends the bytes, we get an opaque response, and the poll
    // below tells us whether the upload actually worked.
    try {
      await fetch(uploadUrl, {
        method: "PUT",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain" },
        body: file,
      })
      return
    } catch { /* fall through to server-side proxy */ }
    // Last resort: PUT from the function (signed URL already exists → separate
    // short call, body ≤ 4.5 MB so base64 files up to ~3.2 MB are fine).
    if (file.size > 3.2 * 1024 * 1024) {
      throw new Error("MinerU's upload URL blocks browser uploads (CORS) and this file is too large for the proxy fallback. Split the PDF or use the Skill flow.")
    }
    const base64 = await fileToBase64(file)
    const r = await fetch("/api/agent/ocr", {
      method: "POST",
      headers: mineruHeaders(),
      body: JSON.stringify({ step: "put", uploadUrl, base64 }),
    })
    if (!r.ok) {
      const t = await r.text()
      throw new Error(friendlyMineruError(r.status, t))
    }
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Split MinerU Markdown into page-sized chunks the extractor can eat. */
export function markdownToChunks(md: string, target = 1800): string[] {
  const clean = md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "") // drop image embeds, keep text
    .replace(/\r\n/g, "\n")
    .trim()
  const blocks = clean.split(/\n{2,}/)
  const out: string[] = []
  let buf = ""
  for (const b of blocks) {
    if ((buf + "\n\n" + b).length > target && buf) {
      out.push(buf.trim())
      buf = b
    } else {
      buf = buf ? `${buf}\n\n${b}` : b
    }
  }
  if (buf.trim()) out.push(buf.trim())
  return out.length ? out : clean ? [clean.slice(0, target)] : []
}

export interface OcrOpts {
  onNote?: (note: string) => void
  signal?: AbortSignal
  /** MinerU language pack: "en" (default), "devanagari" (Hindi/marathi), … */
  language?: string
  /** Known page count → ranges of 20/200 are submitted as separate tasks. */
  pageCount?: number
  /** Server reports MINERU_API_KEY (Vercel env) — API tier without a local token. */
  premium?: boolean
}

async function runTask(
  file: File,
  language: string,
  pageRange: string | undefined,
  label: string,
  opts: OcrOpts,
  forceAgent = false,
): Promise<string> {
  opts.onNote?.(`${label}Contacting MinerU…`)
  const { taskId, uploadUrl, mode } = await submitTask(file, language, pageRange, forceAgent)
  opts.onNote?.(`${label}Uploading PDF…`)
  await uploadFile(file, uploadUrl, language, pageRange)

  const started = Date.now()
  let wait = 2500
  while (Date.now() - started < 5 * 60 * 1000) {
    if (opts.signal?.aborted) throw new Error("cancelled")
    await sleep(wait)
    wait = Math.min(wait + 1000, 5000)
    opts.onNote?.(`${label}MinerU is reading the pages… (${Math.round((Date.now() - started) / 1000)}s)`)
    const r = await fetch("/api/agent/ocr", {
      method: "POST",
      headers: mineruHeaders(),
      body: JSON.stringify({ step: "status", taskId, mode }),
    })
    const text = await r.text()
    if (!r.ok) {
      if (r.status >= 500) continue // still converting
      throw new Error(friendlyMineruError(r.status, text))
    }
    const j = JSON.parse(text) as { state: string; markdown?: string; error?: string }
    if (j.state === "failed") throw new Error(j.error || "MinerU could not read this PDF")
    if (j.state === "done" && j.markdown) return j.markdown
  }
  throw new Error("MinerU took too long (5 min). Retry, or use the Skill flow for this paper.")
}

/** Parse a scanned/image PDF with MinerU; returns Markdown chunks. */
export async function ocrPdf(file: File, opts: OcrOpts = {}): Promise<string[]> {
  if (!file) throw new Error("No PDF to parse")
  const premium = !!opts.premium || !!mineruToken()
  const pagesPerTask = premium ? PREMIUM_PAGES : AGENT_PAGES
  // When the tier is unknown (server key may exist), still try: the proxy
  // answers with a clear error if the free tier rejects the file.
  if (premium && file.size > PREMIUM_MAX_BYTES) {
    throw new Error("MinerU API accepts PDFs up to 200 MB. Split the paper.")
  }
  const language = opts.language || "en"
  const total = Math.max(1, opts.pageCount || 0)
  const ranges: (string | undefined)[] = []
  if (total > pagesPerTask) {
    for (let start = 1; start <= total; start += pagesPerTask) {
      ranges.push(`${start}-${Math.min(start + pagesPerTask - 1, total)}`)
    }
  } else {
    ranges.push(undefined)
  }

  const runAll = async (rs: (string | undefined)[], forceAgent: boolean): Promise<string[]> => {
    const out: string[] = []
    for (let i = 0; i < rs.length; i++) {
      const range = rs[i]
      const label = range ? `Pages ${range} (${i + 1}/${rs.length}) · ` : ""
      out.push(await runTask(file, language, range, label, opts, forceAgent))
    }
    return out
  }

  let parts: string[]
  try {
    parts = await runAll(ranges, false)
  } catch (err) {
    // Premium uploads land on an Aliyun bucket without CORS → browser PUT is
    // blocked. For ≤10 MB files the free agent tier uploads directly from the
    // browser, so retry there instead of relaying through Vercel's 4.5 MB cap.
    if (!premium || file.size > AGENT_MAX_BYTES || opts.signal?.aborted) throw err
    const agentRanges: (string | undefined)[] = []
    if (total > AGENT_PAGES) {
      for (let start = 1; start <= total; start += AGENT_PAGES) agentRanges.push(`${start}-${Math.min(start + AGENT_PAGES - 1, total)}`)
    } else agentRanges.push(undefined)
    opts.onNote?.("MinerU API upload blocked in browser (CORS) — retrying on the free tier…")
    parts = await runAll(agentRanges, true)
  }
  const chunks = markdownToChunks(parts.join("\n\n"))
  if (!chunks.length) throw new Error("MinerU returned no text — is the scan readable?")
  return chunks
}
