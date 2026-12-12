# Audit — December 2026

> One-off record of a repo-wide drift audit: what was broken, what the platform
> changed underneath us, and what was fixed. Keep this as the "why" behind the
> current shape of `providers.yaml`, `skills/`, and the OCR path.

---

## TL;DR

The app still worked, but three foundations had moved underneath it:

1. **Gemini Gems are gone.** Google froze Gems on **17 Nov 2026** and removes
   them on **17 Dec 2026**; they become importable **skills** (`SKILL.md`). The
   public Gem link (`ishortn.ink/gemini-gem`) was the primary onboarding path
   and is now dead weight.
2. **Free Gemini is 32K context**, not 1M (1M is Pro/Ultra only). The old copy
   "GEM handles 100+ pages, no key" stopped being true for free accounts.
3. **Mistral OCR left the free tier** (402 / code 2314 without paid credits) and
   the OCR serverless function had been deleted while the client kept calling
   it. Half the provider list also pointed at retired model IDs.

Everything user-facing that depended on those three facts was fixed, plus the
bugs that audit turned up in the extract → review → test → results path.

---

## Platform facts used (checked 2026-12-12)

| Fact | Source |
|---|---|
| Gems → skills migration; Gems read-only 17 Nov 2026, removed 17 Dec 2026 | [Google Help](https://support.google.com/gemini/answer/18560919), [9to5Google](https://9to5google.com/2026/09/27/gemini-gems-skills) |
| Skills are `SKILL.md` + optional files (100 MB), importable by upload, invoked with `/` | same Google Help page |
| Free Gemini document context = 32,000 tokens; 1M only on AI Plus/Pro/Ultra | [Gemini limits breakdown](https://androidexperto.com/geminis-free-tier-can-analyze-documents-but-the-32k-context-window-matters) |
| Gemini API has an OpenAI-compatible endpoint and free Flash-Lite/Flash models | [ai.google.dev OpenAI compat](https://ai.google.dev/gemini-api/docs/openai) |
| Mistral free plan has no API usage; Leanstral 1.5 / Medium 3.1 retired | [Mistral tier docs](https://docs.mistral.ai/deployment/ai-studio/tier), [models](https://docs.mistral.ai/models) |
| Groq free: 30 RPM / 1,000 RPD but **8K TPM / 200K TPD**; `max_completion_tokens` needed | [Groq limits](https://console.groq.com/docs/rate-limits), [reasoning](https://console.groq.com/docs/reasoning) |
| MinerU has a **no-login** agent API: 10 MB / 20 pages, Markdown out, IP rate-limited | [MinerU API docs](https://mineru.net/apiManage/docs) |
| NVIDIA NIM free: 40 RPM / 10,000 RPD; inputs may be recorded | [NVIDIA forum](https://forums.developer.nvidia.com/t/credit-rate-limit-increase-request-build-nvidia-com-free-tier-1-000-5-000-credits-40-200-rpm/388265) |
| `api.atria-asi.ai` is 503; live host is `discovery-api.intern-ai.org.cn` | live probe |

---

## Drift that was breaking users

| # | Symptom | Root cause | Fix |
|---|---|---|---|
| 1 | "Gemini GEM" links 404 / dead onboarding | Gems removed | New `skills/rankify-pdf-extract/SKILL.md` + `skills/README.md`; all UI copy/links now point there (`src/config/links.ts`) |
| 2 | Scanned PDF → `OCR proxy failed: 404` | `src/lib/ocr.ts` posted to `/api/agent/ocr`, deleted in the "5→4 functions" commit; `vercel.json` still listed it | MinerU proxy restored as `api/agent/ocr.ts` (submit → signed upload → status), client rewritten in `src/lib/ocr.ts` |
| 3 | Agent 404s on Groq/Agnes **through the proxy** | YAML endpoints included `/chat/completions`, then `new OpenAI({ baseURL })` appended it again | Endpoint contract is now "base URL only"; `server/core.ts` + `providers/index.ts` strip a trailing path defensively |
| 4 | Agent defaulted to a keyless niche provider (Atria, priority 1) | Priorities said 1 = "default" and the client took `providerList[0]` | Priorities rebuilt (Gemini → NVIDIA → OpenRouter → Groq → …); client now picks the first **ready** preset and re-picks when env status arrives |
| 5 | Groq replies truncated at 1024 tokens | `max_tokens` is ignored by gpt-oss; it needs `max_completion_tokens` | `tokenParam` field in `providers.yaml`, handled in both proxy and direct paths |
| 6 | Agnes/Poolside could 400 on every call | `response_format: json_object` was sent unconditionally to providers that don't document it | `jsonMode: false` per provider; both call paths respect it |
| 7 | "Use my key" shown for presets, but impossible (and preset cards greyed out without env keys) | Presets were read-only and `presetReady()` only checked env vars | Preset BYOK: key saved in `localStorage` (`rpdf2cbt-preset-keys-v1`), preset becomes ready, request goes direct |
| 8 | Old "Report" showed every question skipped | `db.results` never stored `answers`; `Extract.vue` rebuilt with `answers: {}` | `Result` now stores `answers/status/timeSpent/bookmarks/timeLeft`; `Test.vue` writes them (with clone + await) |
| 9 | Draft/review changes lost on reload; attempts missing from "Previous tests" | Vue reactive `Proxy` passed to IndexedDB (DataCloneError), errors swallowed | Clone before `put/add` in `Review.vue` + `Test.vue`, errors logged |
| 10 | Timer hit 00:00 and kept accepting answers | No auto-submit | Auto-submit at 0:00, `submitted` guard, empty-paper guard |
| 11 | Some pages silently skipped ("0 questions found") | `isQuestionLike()` had hardcoded genetics/exam tokens (`MENDELISM`, `PI0…`) | Generic numbered-question/option heuristics |
| 12 | Timed-out page requests kept burning quota | `Promise.race` timer never cleared | `clearTimeout` in `finally` |
| 13 | Privacy page claimed keys are "memory-only" | They are persisted in localStorage | Copy corrected in all three languages |

Also fixed: `vercel.json` vs `export const maxDuration` mismatch, `.env.example`
key names (`INFERX`/`OPENCODE_CUSTOM`/`MISTRAL` vs the YAML), orphaned
`api/agent/ocr.ts` declaration, font preloads served as stylesheets
(`index.html`), landing FAQ JSON-LD still naming the Gem flow.

---

## Providers — what ships now

`src/config/providers.yaml` was rebuilt against live model catalogs:

| Priority | Provider | Why | Free-tier reality |
|---|---|---|---|
| 1 | Google Gemini | 1M context, JSON mode, best chunking | Free Flash models, no card; limits unpublished; free prompts may train |
| 2 | NVIDIA NIM | 10k RPD, 1M-context GLM | Phone verification; inputs may be recorded |
| 3 | OpenRouter | one key → many `:free` models | 20 RPM / 50 RPD (1,000 with one-time $10) |
| 4 | Groq | excellent strict JSON | 8K TPM / 200K TPD — ~20 chunk calls/day |
| 5 | Agnes AI | 512K trial model | quota undocumented, no `response_format` |
| 6 | OpenCode Zen | free models | daily cap unpublished |
| 7 | Poolside | 262K `is_free` coding models | quota unpublished, thinking on by default |
| 8 | Atria / InternLM | kept for parity | China-hosted, no documented free tier |

**Mistral is removed** (no free API tier in 2026; OCR moved to MinerU).
`MinerU` is not a chat provider — it is only the scanned-PDF parser behind
`/api/agent/ocr`.

---

## Sustainability / betterment — recommended next

1. **Do not ship server API keys by default.** Every preset can work with a
   user key (`localStorage`). A public `GEMINI_API_KEY` on Vercel is a free-tier
   drain and a slow-motion bill; if you do want a "no key" server path, add
   per-IP rate limiting and a daily quota counter before advertising it.
2. **Skill distribution is the zero-key funnel.** Publish the skill and paste its
   share link into `SKILL_SHARE_URL` (`src/config/links.ts`) so the UI stops
   pointing at the repo folder. A published skill can be used by free accounts
   (`/rankify-pdf-extract`), which is the only genuinely free, no-key path left.
3. **Be honest about page limits in the product, not just the docs:** free Gemini
   ≈15 pages/chat, MinerU 20 pages/10 MB, Groq ≈20 chunk calls/day. The app now
   says this; keep it that way.
4. **Test the JSON contract, not just the build.** `parse.ts` / `validate.ts` /
   `agentExtract.mergeChunkResults` are pure functions — Vitest + a couple of
   fixture papers (typed, scanned, bilingual, answer-key-less) would catch most
   of the regressions this audit found.
5. **Kill the remaining hardcoded English** in `Home.vue`/`Extract.vue` (i18n keys
   exist but are unused), otherwise the Hindi UI keeps drifting.
6. **Decide on `src/types/schema.json`.** Nothing imports it; `AGENT.md` is now
   the contract and `src/types/index.ts` the runtime shape. Either generate it
   from the types or delete it.
7. **Cache smarter.** Per-page results are checkpointed, but `ocr` re-parses a
   PDF on every retry; MinerU returns a `task_id` that could be cached by file
   hash to make resumes free.
8. **Watch the model-ID treadmill.** Every entry in `providers.yaml` has a
   `docsUrl`; a monthly 10-minute check (or a CI job hitting `/v1/models` with
   the owner's keys) prevents another round of retired-model 404s.

---

## Verification

- `pnpm exec vue-tsc -b --noEmit` — clean.
- `pnpm build` — clean (PWA 116 precache entries).
- Manual checks: provider selection with/without env keys, preset BYOK, Skill
  tab copy, MinerU errors (429/413/page-limit), results persistence clone.
  Live provider calls need real keys — those were verified via docs/live
  `/models` probes, not by spending quota.

---

## Round 2 — optimization, navigation, provider (2026-12-12)

| Change | Why | Effect |
|---|---|---|
| Removed the dead `gsap` import in `AppNav.vue` | It pulled GSAP into **every** route | GSAP is now a marketing-page chunk only |
| Extract/Review/Test animations → Web Animations API | Those pages only used 1–3 one-liners | Extract/Test/Review chunks are GSAP-free |
| Results lazily imports GSAP + ScrollTrigger after paint | Score count-up / bars / confetti are worth keeping | `/results` paints before the animation library arrives |
| `i18n.ts` split: English inline, `hi`/`hinglish` lazy | 106 kB chunk on every page for an English-first audience | i18n chunk **106.6 kB → 28.5 kB** (32.3 → 10.6 kB gzip); `hi` 12.4 kB / `hinglish` 10.6 kB gzip load on demand |
| Mobile nav menu | Guide/About/Privacy were `hidden md:flex` — unreachable on phones | Menu button + panel; desktop nav trimmed to Guide/About |
| vLLM-SR preset (priority 1) | 1M context, frontier-model router, free key | `https://app.vllm-sr.ai/v1` · `vllm-sr/norn-1`, `vllm-sr/auto` · 32k out · `VLLM_SR_API_KEY` |
| `.gitignore` hardened | `.vscode`, `.dsh-vision-router`, `.playwright-cli`, `opencode.json` were tracked/noise | Untracked + ignored; `dist/`, `temp/` stay out |
| `AGENTS.md` deleted | Repo conventions don't need a second rulebook | This file is the record; code comments carry the invariants |

**vLLM-SR caveats (read before advertising it):** free keys are for *research and
evaluation only* (commercial use not permitted), and every request/response is
logged and may be used to train models — never send student PII. 429s carry
`Retry-After`; the existing per-page failover handles them. Docs:
<https://app.vllm-sr.ai/docs>.

### Next up — students & teachers (prioritized)

| # | Idea | Who | Effort | Why it matters |
|---|---|---|---|---|
| 1 | **Resume an in-progress test** (the `papers.state` shape already exists but is unused) | Student | S | Refresh/crash today loses the attempt |
| 2 | **Mistake vault** — auto-collect wrong questions into a "Revise" deck, retry + simple spaced repetition | Student | M | Turns one test into a study loop; highest retention lever |
| 3 | **Class share without a server** — encode the paper in the URL fragment, or a `.json` file drop; import-by-URL already exists | Teacher | S | Hand a test to 40 students with one link, still no upload |
| 4 | **Question bank**: merge multiple paper JSONs, dedupe by stem, tag by chapter | Teacher | M | Reuse questions across papers instead of re-extracting |
| 5 | **Proctor-lite**: fullscreen lock, tab-switch counter stored with the attempt, optional time-per-question cap | Teacher | S | Enough signal for practice tests without surveillance |
| 6 | **First-run wizard**: three tiles (Skill JSON · free API key · scanned PDF→MinerU) | Both | S | The current Extract page asks users to choose before they understand |
| 7 | **Provider health auto-failover from Settings** — one "find a working model" button | Both | S | Free tiers die weekly; make recovery one click |
| 8 | **Vitest fixtures** for `parse` / `validate` / `mergeChunkResults` | Maintainer | S | This audit's bug class is exactly what unit tests catch |
| 9 | **Finish i18n** — Home/Extract still hardcode English strings that already have keys | Both | S | Hindi UI currently half-translates |
| 10 | **Optional server key with per-IP quota** (only if a true no-key demo is a goal) | Maintainer | M | Otherwise BYOK + skill is the sustainable model |

UI simplicity rules that follow from this audit: one primary CTA per screen, the
provider modal behind an "Advanced" affordance, step numbers on Extract
(1 upload → 2 extract → 3 review), and never show a control that cannot work
(no OCR toggle without a working OCR path, no greyed-out provider without a
"Use my key" escape hatch).

---

## Round 3 — student & teacher features (2026-12-12)

| Feature | Where | How it works |
|---|---|---|
| **Resume an interrupted test** | `Test.vue`, `db.papers.state` | answers/status/position/remaining time are snapshotted (debounced on answer change + every 15 s); restored on mount with a "resumed" banner; cleared on submit |
| **Mistake vault** | `/revise`, `src/lib/score.ts` | every wrong question from every stored attempt, deduped by `stemKey`, latest attempt wins; dismiss per item (localStorage) or practice the whole set as a paper |
| **Question bank** | `/bank` | drop multiple paper JSONs → parsed with the same `parsePastedJSON` → duplicate stems dropped → open in Review or export |
| **Proctor-lite** | `Test.vue` → `Result.proctor` → `/results` | counts tab switches + fullscreen exits, stored with the attempt and shown on the report; live chip in the test header |
| **First-run wizard** | `Extract.vue` | three lanes (skill / own API key / scanned) instead of two unexplained tabs; dismissal stored in `rpdf2cbt-onboarded` |
| **Find a working model** | Settings | health-checks presets and jumps to the first ready+healthy one, else explains what to do |
| **Unit tests** | `src/lib/__tests__/*` | 18 Vitest cases for `parse` / `validate` / `score` (MSQ ordering, NAT trim, LaTeX preservation, dedupe, negative marking); CI runs `pnpm test` |

Scoring now has one implementation (`src/lib/score.ts`) instead of three slightly
different copies in `Results.vue`, `Test.vue` and `Results` exports — the exact
class of bug that made practice say "correct" and the report say "wrong".

Follow-ups not done: spaced repetition intervals (vault is currently "wrong on
the latest attempt"), per-teacher paper collections, and proctor-lite UI in the
printed report.

---

## Round 4 — CBT completeness, MinerU depth, Vercel budget, promo (2026-12-12)

| Area | Change |
|---|---|
| Provider | vLLM-SR ships **`vllm-sr/auto` only** (the router picks the model; `norn-1` removed from the preset) |
| CBT answer inputs | fill-blank gets a text field, essay a textarea (both persisted with the attempt). Before this, those two types rendered **no input at all**; MCQ/MSQ/NAT/match/AR already worked |
| MinerU | page ranges: >20-page files are submitted as sequential 20-page tasks instead of failing; `page_range` passed through the proxy; OCR language selector (`en`, `devanagari`, `ch`, `latin`) |
| MinerU polling | backoff 2.5 s → 5 s (fewer function invocations per scan) |
| Vercel free tier | CDN `s-maxage` on `status` (300 s) and `health` (120 s); client-side 1 h env-status cache; audited invocation paths (see README table) |
| Skill | new "Reading OCR / Markdown input" section: ignore page furniture, headings are sections, tables row-per-line, rejoin split formulas, never invent missing options |
| Promo | dismissible `PromoBanner` on Home for **rankify.qzz.io** (UTM-tagged, rotating JEE/NEET copy, reduced-motion aware) |
| i18n | en/hi/hinglish key parity restored (614 keys each); added promo/essay/OCR-language/new-pro-tip strings |
| Guides | Getting Started pro-tips now cover resume, mistake vault and question bank |

Not done / next: MSQ partial marking (deliberately all-or-nothing until a marking
scheme is chosen), proctor counters in the printed PDF, MinerU premium tier
(200 pages, zip output) behind `MINERU_API_KEY`, and spaced-repetition intervals
in the vault.
