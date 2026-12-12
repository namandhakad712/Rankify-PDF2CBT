// Scanned-PDF handling: text-layer detection + MinerU parsing fallback.
// Text-layer PDFs are read locally by pdf.js; image-only PDFs are sent to
// MinerU and come back as Markdown, which is then chunked for the extractor.
//
// Why MinerU: Mistral OCR ended its free tier (paid plan required in 2026),
// MinerU's agent API needs no token and preserves formulas/tables.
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
  const totalChars = pages.reduce((s, p) => s + p.replace(/\s/g, "").length, 0)
  // ~40 meaningful chars per page is the floor for a real text layer
  return totalChars < Math.max(120, pages.length * 40)
}

const MINERU_MAX_BYTES = 10 * 1024 * 1024
const PAGES_PER_TASK = 20

function friendlyMineruError(status: number, raw: string): string {
  if (status === 429) return "MinerU free tier is rate-limited right now (no key needed, per-IP limit). Wait a minute and retry, or use the Skill flow for this paper."
  if (status === 413) return "MinerU accepts PDFs up to 10 MB. Split the paper, or use the Skill flow."
  if (/page count|pages/i.test(raw)) return "MinerU rejected a page range. Retry, or use the Skill flow for this paper."
  return `MinerU failed (${status}): ${raw.slice(0, 240)}`
}

async function submitTask(file: File, language: string, pageRange?: string): Promise<{ taskId: string; uploadUrl: string }> {
  const r = await fetch("/api/agent/ocr", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ step: "submit", name: file.name || "paper.pdf", language, pageRange }),
  })
  const text = await r.text()
  if (!r.ok) throw new Error(friendlyMineruError(r.status, text))
  return JSON.parse(text) as { taskId: string; uploadUrl: string }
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
    // Direct PUT blocked (CORS/offline) → send small files through the function
    if (file.size > 3.5 * 1024 * 1024) {
      throw new Error("Upload to MinerU was blocked and the file is too large for the proxy fallback. Try the Skill flow.")
    }
    const base64 = await fileToBase64(file)
    const r = await fetch("/api/agent/ocr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ step: "inline", name: file.name || "paper.pdf", language, pageRange, base64 }),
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
  /** Known page count → ranges of 20 are submitted as separate tasks. */
  pageCount?: number
}

async function runTask(
  file: File,
  language: string,
  pageRange: string | undefined,
  label: string,
  opts: OcrOpts,
): Promise<string> {
  opts.onNote?.(`${label}Contacting MinerU…`)
  const { taskId, uploadUrl } = await submitTask(file, language, pageRange)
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
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ step: "status", taskId }),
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
  if (file.size > MINERU_MAX_BYTES) {
    throw new Error("MinerU accepts PDFs up to 10 MB. Split the paper, or use the Skill flow (Gemini handles bigger uploads on paid plans).")
  }
  const language = opts.language || "en"
  const total = Math.max(1, opts.pageCount || 0)
  const ranges: (string | undefined)[] = []
  if (total > PAGES_PER_TASK) {
    for (let start = 1; start <= total; start += PAGES_PER_TASK) {
      ranges.push(`${start}-${Math.min(start + PAGES_PER_TASK - 1, total)}`)
    }
  } else {
    ranges.push(undefined)
  }

  const parts: string[] = []
  for (let i = 0; i < ranges.length; i++) {
    const range = ranges[i]
    const label = range ? `Pages ${range} (${i + 1}/${ranges.length}) · ` : ""
    const md = await runTask(file, language, range, label, opts)
    parts.push(md)
  }
  const chunks = markdownToChunks(parts.join("\n\n"))
  if (!chunks.length) throw new Error("MinerU returned no text — is the scan readable?")
  return chunks
}
