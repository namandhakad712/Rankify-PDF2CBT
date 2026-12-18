/// <reference types="node" />
// Shared agent-API core — used by Vercel functions (api/) AND the Vite dev
// shim (vite.config.ts). Pure Node logic, no framework types.
import fs from "node:fs"
import path from "node:path"
import zlib from "node:zlib"
import YAML from "yaml"
import OpenAI from "openai"

type YamlModel = string | { id: string; contextWindow?: number; maxTokens?: number }
type YamlProvider = {
  id: string; name?: string; endpoint: string; response?: string; priority?: number
  envKey?: string; docsUrl?: string; jsonMode?: boolean; tokenParam?: string
  contextWindow?: number; maxTokens?: number; models?: YamlModel[]
}

/** Read src/config/providers.yaml from the repo (several cwd depths for dev/prod). */
export function readProviders(): YamlProvider[] {
  const candidates = [
    path.join(process.cwd(), "src/config/providers.yaml"),
    path.join(process.cwd(), "../src/config/providers.yaml"),
    path.join(process.cwd(), "../../src/config/providers.yaml"),
  ]
  for (const p of candidates) {
    try {
      const f = YAML.parse(fs.readFileSync(p, "utf8")) as { providers?: YamlProvider[] }
      return f.providers || []
    } catch { /* next */ }
  }
  return []
}

/** Canonical base URL: strip trailing slashes AND a trailing /chat/completions. */
export function baseEndpoint(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/chat\/completions$/i, "")
    .replace(/\/+$/, "")
}

export function allowedEndpoints(): string[] {
  return readProviders().map((x) => baseEndpoint(x.endpoint))
}

/** process.env first, then .env files (dev convenience) — quotes stripped */
export function getEnv(name: string): string {
  if (process.env[name]) return process.env[name] as string
  for (const file of [".env.local", ".env", ".env.development", ".env.development.local"]) {
    try {
      const txt = fs.readFileSync(path.join(process.cwd(), file), "utf8")
      const m = new RegExp(`^${name}\\s*=\\s*(.*)$`, "m").exec(txt)
      if (m) {
        const raw = m[1].trim().replace(/^["']|["']$/g, "")
        if (raw) return raw // blank value = not set, keep looking
      }
    } catch { /* next file */ }
  }
  return ""
}

const jsonOut = (status: number, json: unknown) => ({ status, json })

function presetMeta(p: YamlProvider) {
  return {
    id: p.id,
    name: p.name || p.id,
    endpoint: baseEndpoint(p.endpoint),
    response: p.response || "openai-completions",
    envKey: p.envKey || "",
    docsUrl: p.docsUrl,
    jsonMode: p.jsonMode !== false,
    tokenParam: p.tokenParam,
    contextWindow: p.contextWindow,
    maxTokens: p.maxTokens,
    models: (p.models || []).map((m) => typeof m === "string" ? m : m.id),
    modelsMeta: (p.models || []).map((m) => typeof m === "string"
      ? { id: m }
      : { id: m.id, contextWindow: m.contextWindow, maxTokens: m.maxTokens }),
  }
}

/** Which provider env keys are configured (booleans only — values never leave the server) */
export async function handleStatus(): Promise<{ status: number; json: unknown }> {
  const providers = readProviders()
  const presets = providers.map(presetMeta)
  const envKeys: Record<string, boolean> = {}
  for (const p of presets) if (p.envKey) envKeys[p.envKey] = !!getEnv(p.envKey)
  // OCR (MinerU) — the agent tier needs no key at all, token is optional
  envKeys.MINERU_API_KEY = !!getEnv("MINERU_API_KEY")
  return jsonOut(200, { presets, envKeys })
}

/** Real provider health — tiny GET /models per provider, cached by the client */
export async function handleHealth(): Promise<{ status: number; json: unknown }> {
  const providers = readProviders()
  const results: Record<string, { ok: boolean; hasKey: boolean; status?: number; ms?: number; error?: string }> = {}
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
  await Promise.all(providers.map(async (p) => {
    const hasKey = p.envKey ? !!getEnv(p.envKey) : true
    if (!hasKey) { results[p.id] = { ok: false, hasKey: false, error: "no key" }; return }
    const key = p.envKey ? getEnv(p.envKey) : ""
    for (let attempt = 1; attempt <= 2; attempt++) {
      const start = Date.now()
      try {
        const base = baseEndpoint(p.endpoint)
        const ctrl = new AbortController()
        const to = setTimeout(() => ctrl.abort(), 4500)
        const r = await fetch(`${base}/models`, { headers: key ? { Authorization: `Bearer ${key}` } : {}, signal: ctrl.signal })
        clearTimeout(to)
        const ms = Date.now() - start
        if (r.ok) { results[p.id] = { ok: true, hasKey: true, status: r.status, ms }; return }
        const txt = (await r.text()).slice(0, 120)
        if (r.status === 429) { results[p.id] = { ok: true, hasKey: true, status: r.status, ms }; return }
        if (r.status === 401 || r.status === 403) { results[p.id] = { ok: false, hasKey: true, status: r.status, error: txt || "key rejected", ms }; return }
        if (attempt === 2) { results[p.id] = { ok: false, hasKey: true, status: r.status, error: txt || `HTTP ${r.status}`, ms }; return }
        await sleep(1200 * attempt)
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e)
        const isTimeout = /abort|timeout/i.test(msg)
        if (attempt === 2) { results[p.id] = { ok: false, hasKey: true, error: isTimeout ? "timeout" : msg.slice(0, 120), ms: Date.now() - start }; return }
        await sleep(1200 * attempt)
      }
    }
  }))
  return jsonOut(200, { health: results })
}

export async function handleChat(opts: {
  endpoint: string; response?: string; envKey?: string; model: string
  messages: { role: string; content: string }[]
  temperature?: number; max_tokens?: number; max_completion_tokens?: number
  response_format?: unknown; tokenParam?: string; jsonMode?: boolean
  authHeader?: string
}): Promise<{ status: number; json: unknown }> {
  const endpoint = baseEndpoint(opts.endpoint)
  const presets = readProviders()
  const preset = presets.find((p) => baseEndpoint(p.endpoint) === endpoint)
  if (!preset) return jsonOut(403, { error: "Endpoint not in providers.yaml — add it to the repo file first" })

  const authHeader = opts.authHeader ?? ""
  let key = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : ""
  if (!key && opts.envKey && /^[A-Z0-9_]+$/.test(opts.envKey)) key = getEnv(opts.envKey)
  if (!key) return jsonOut(401, { error: `Missing key — set ${opts.envKey || "the env var"} on Vercel/.env.local or send Authorization header` })

  const jsonMode = opts.jsonMode ?? (preset.jsonMode !== false)
  const tokenParam = opts.tokenParam || preset.tokenParam || "max_tokens"
  const maxTokens = opts.max_completion_tokens ?? opts.max_tokens

  const client = new OpenAI({ apiKey: key, baseURL: endpoint, maxRetries: 0, timeout: 45000 })
  try {
    if ((opts.response || preset.response) === "openai-responses") {
      const instructions = opts.messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n") || undefined
      const input = opts.messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role as "user" | "assistant", content: m.content }))
      const r = await client.responses.create({ model: opts.model, instructions, input, temperature: opts.temperature ?? 0.2, max_output_tokens: Math.min(maxTokens ?? 6000, 65536) } as never)
      const text = r.output_text ?? (r as unknown as { output?: { content?: { text?: string } }[] }).output?.flatMap((o) => o.content || []).map((c) => c.text || "").join("") ?? ""
      return jsonOut(200, { content: text })
    }
    const body: Record<string, unknown> = {
      model: opts.model,
      messages: opts.messages,
      temperature: opts.temperature ?? 0.2,
      [tokenParam]: maxTokens,
    }
    if (jsonMode) body.response_format = opts.response_format ?? { type: "json_object" }
    const r = await client.chat.completions.create(body as never)
    return jsonOut(200, r)
  } catch (e: unknown) {
    const status = (e as { status?: number }).status ?? 502
    return jsonOut(status >= 400 && status < 600 ? status : 502, { error: `${status} ${e instanceof Error ? e.message : String(e)}`.slice(0, 500) })
  }
}

// ── OCR / document parsing — MinerU ──────────────────────────────────────
// MinerU "Agent" API needs no login/token: 10 MB + 20 pages, IP rate-limited.
// Flow (kept short so one serverless call never needs to live for minutes):
//   1. POST step=submit   → server asks MinerU for a signed upload URL
//   2. browser PUTs the PDF straight to that URL (no 4.5 MB body limit)
//   3. POST step=status   → server polls MinerU and returns Markdown when done
// `step=inline` exists as a fallback for tiny PDFs when the direct PUT is
// blocked by CORS: the file travels base64 through the function (<3.5 MB).
const MINERU_AGENT = "https://mineru.net/api/v1/agent"
const MINERU_API = "https://mineru.net/api/v4"

/** Minimal zip reader for MinerU's premium result (full.md lives inside). */
function unzipEntry(buf: Buffer, match: (name: string) => boolean): string {
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) !== 0x06054b50) continue
    const cdOffset = buf.readUInt32LE(i + 16)
    let p = cdOffset
    while (p + 46 <= buf.length && buf.readUInt32LE(p) === 0x02014b50) {
      const method = buf.readUInt16LE(p + 10)
      const csize = buf.readUInt32LE(p + 20)
      const nlen = buf.readUInt16LE(p + 28)
      const elen = buf.readUInt16LE(p + 30)
      const clen = buf.readUInt16LE(p + 32)
      const lho = buf.readUInt32LE(p + 42)
      const name = buf.subarray(p + 46, p + 46 + nlen).toString("utf8")
      if (match(name)) {
        const lnlen = buf.readUInt16LE(lho + 26)
        const lelen = buf.readUInt16LE(lho + 28)
        const start = lho + 30 + lnlen + lelen
        const data = buf.subarray(start, start + csize)
        return (method === 0 ? data : zlib.inflateRawSync(data)).toString("utf8")
      }
      p += 46 + nlen + elen + clen
    }
  }
  return ""
}

function mineruToken(opts: { token?: string; authHeader?: string }): string {
  const h = (opts.authHeader || "").trim()
  if (h.startsWith("Bearer ")) return h.slice(7).trim()
  if (opts.token) return opts.token.trim()
  return getEnv("MINERU_API_KEY")
}

/** Premium API: 200 MB / 200 pages, vlm pipeline, zip result with full.md. */
async function mineruPremiumSubmit(name: string, token: string, language: string, pageRange?: string) {
  const file: Record<string, unknown> = { name, is_ocr: true }
  if (pageRange) file.page_ranges = pageRange
  const { status, json } = await mineruJson(`${MINERU_API}/file-urls/batch`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ files: [file], model_version: "vlm", language, enable_formula: true, enable_table: true }),
  })
  const data = (json.data || {}) as { batch_id?: string; file_urls?: string[] }
  if (status !== 200 || !data.batch_id || !data.file_urls?.[0]) {
    const msg = String(json.msg || json.code || "unknown")
    throw new Error(`MinerU API submit failed (${status}): ${msg}`)
  }
  return { taskId: data.batch_id, uploadUrl: data.file_urls[0] }
}

async function mineruJson(url: string, init: RequestInit): Promise<{ status: number; json: Record<string, unknown> }> {
  const r = await fetch(url, init)
  const text = await r.text()
  let j: Record<string, unknown> = {}
  try { j = JSON.parse(text) as Record<string, unknown> } catch { j = { msg: text.slice(0, 300) } }
  return { status: r.status, json: j }
}

async function mineruSubmit(fileName: string, language = "en", pageRange?: string): Promise<{ taskId: string; uploadUrl: string }> {
  const body: Record<string, unknown> = {
    file_name: fileName,
    language,
    is_ocr: true,
    enable_formula: true,
    enable_table: true,
  }
  if (pageRange) body.page_range = pageRange
  const { status, json } = await mineruJson(`${MINERU_AGENT}/parse/file`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const data = (json.data || {}) as { task_id?: string; file_url?: string }
  if (status !== 200 || !data.task_id || !data.file_url) {
    throw new Error(`MinerU submit failed (${status}): ${String(json.msg || json.code || "unknown")}`)
  }
  return { taskId: data.task_id, uploadUrl: data.file_url }
}

export async function handleOcrSubmit(opts: { name?: string; language?: string; pageRange?: string; token?: string; authHeader?: string; forceAgent?: boolean }): Promise<{ status: number; json: unknown }> {
  const token = opts.forceAgent ? "" : mineruToken(opts)
  try {
    if (token) {
      const { taskId, uploadUrl } = await mineruPremiumSubmit(opts.name || "paper.pdf", token, opts.language || "en", opts.pageRange)
      return jsonOut(200, { taskId, uploadUrl, mode: "premium" as const })
    }
    const { taskId, uploadUrl } = await mineruSubmit(opts.name || "paper.pdf", opts.language || "en", opts.pageRange)
    return jsonOut(200, { taskId, uploadUrl, mode: "agent" as const })
  } catch (e) {
    return jsonOut(502, { error: e instanceof Error ? e.message : String(e) })
  }
}

export async function handleOcrInline(opts: { name?: string; base64?: string; language?: string; pageRange?: string; token?: string; authHeader?: string }): Promise<{ status: number; json: unknown }> {
  const b64 = String(opts.base64 || "")
  if (!b64) return jsonOut(400, { error: "base64 file required" })
  const bytes = Buffer.from(b64, "base64")
  const token = mineruToken(opts)
  if (!token && bytes.byteLength > 10 * 1024 * 1024) return jsonOut(413, { error: "MinerU agent tier accepts ≤10 MB — add a MinerU token or split the PDF" })
  try {
    const { taskId, uploadUrl } = token
      ? await mineruPremiumSubmit(opts.name || "paper.pdf", token, opts.language || "en", opts.pageRange)
      : await mineruSubmit(opts.name || "paper.pdf", opts.language || "en", opts.pageRange)
    const put = await fetch(uploadUrl, { method: "PUT", body: bytes })
    if (!put.ok) return jsonOut(502, { error: `MinerU upload failed (${put.status})` })
    return jsonOut(200, { taskId, mode: token ? "premium" : "agent" })
  } catch (e) {
    return jsonOut(502, { error: e instanceof Error ? e.message : String(e) })
  }
}

/** Step 3b: PUT the PDF from the function (premium OSS URLs reject browser CORS). */
export async function handleOcrPut(opts: { uploadUrl?: string; base64?: string }): Promise<{ status: number; json: unknown }> {
  const url = String(opts.uploadUrl || "")
  if (!/^https:\/\/([a-z0-9.-]+\.)?(aliyuncs\.com|openxlab\.org\.cn)\//i.test(url)) {
    return jsonOut(400, { error: "uploadUrl host not allowed" })
  }
  const bytes = Buffer.from(String(opts.base64 || ""), "base64")
  if (!bytes.length) return jsonOut(400, { error: "base64 required" })
  try {
    const put = await fetch(url, { method: "PUT", body: bytes })
    if (!put.ok) return jsonOut(502, { error: `MinerU upload failed (${put.status})` })
    return jsonOut(200, { ok: true })
  } catch (e) {
    return jsonOut(502, { error: e instanceof Error ? e.message : String(e) })
  }
}

export async function handleOcrStatus(opts: { taskId?: string; mode?: string; token?: string; authHeader?: string }): Promise<{ status: number; json: unknown }> {
  const taskId = String(opts.taskId || "").trim()
  if (!taskId) return jsonOut(400, { error: "taskId required" })
  try {
    if (opts.mode === "premium") {
      const token = mineruToken(opts)
      if (!token) return jsonOut(401, { error: "MinerU token required for premium tasks" })
      const { status, json } = await mineruJson(`${MINERU_API}/extract-results/batch/${encodeURIComponent(taskId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (status !== 200) return jsonOut(502, { error: `MinerU status failed (${status})` })
      const data = (json.data || {}) as { extract_result?: { state?: string; full_zip_url?: string; err_msg?: string }[] }
      const item = data.extract_result?.[0]
      if (!item) return jsonOut(200, { state: "pending" })
      if (item.state === "failed") return jsonOut(200, { state: "failed", error: item.err_msg || "MinerU parse failed" })
      if (item.state !== "done" || !item.full_zip_url) return jsonOut(200, { state: item.state || "pending" })
      const zip = Buffer.from(await (await fetch(item.full_zip_url)).arrayBuffer())
      const md = unzipEntry(zip, (n) => n.endsWith("full.md"))
      if (!md) return jsonOut(502, { error: "MinerU zip had no full.md" })
      return jsonOut(200, { state: "done", markdown: md })
    }
    const { status, json } = await mineruJson(`${MINERU_AGENT}/parse/${encodeURIComponent(taskId)}`, { method: "GET" })
    const data = (json.data || {}) as { state?: string; markdown_url?: string; err_msg?: string }
    if (status !== 200) return jsonOut(502, { error: `MinerU status failed (${status})` })
    if (data.state === "failed") return jsonOut(200, { state: "failed", error: data.err_msg || "MinerU parse failed" })
    if (data.state !== "done" || !data.markdown_url) return jsonOut(200, { state: data.state || "pending" })
    // Pull the Markdown here: the CDN link is not guaranteed to allow browser CORS.
    const md = await fetch(data.markdown_url)
    if (!md.ok) return jsonOut(502, { error: `MinerU markdown download failed (${md.status})` })
    return jsonOut(200, { state: "done", markdown: await md.text() })
  } catch (e) {
    return jsonOut(502, { error: e instanceof Error ? e.message : String(e) })
  }
}
