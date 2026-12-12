# Skills

Ready-to-import **agent skills** for this repo. A skill is a folder with a
`SKILL.md` file (YAML front-matter + instructions) that any agent platform can
load — Gemini, Claude, ChatGPT, Kimi, Cursor, DSH, OpenClaw, etc.

| Skill | What it does |
|---|---|
| [`rankify-pdf-extract`](rankify-pdf-extract/SKILL.md) | Turns an uploaded question-paper PDF into the `UniversalPaper` JSON that `/extract` accepts. Answers the "how do I get the JSON without an API key?" question. |

## Gemini (replaces Gems — Gems are removed Dec 17, 2026)

Fastest path: open **https://ishortn.ink/gemini-gem** (owner-managed link to the
ready-made skill) and upload your PDF there. Nothing to install.

Manual path (offline / fork):

1. Download this repo (or just the `rankify-pdf-extract` folder).
2. Gemini → **Customize → Skills → Create → Create manually** is the slow path;
   the fast path is **Skills → Create → upload folder**.
3. The folder **must be named exactly** `rankify-pdf-extract` (lowercase,
   hyphens) and contain `SKILL.md` at its root.
4. In any chat, type `/rankify-pdf-extract`, attach the PDF, ask for the JSON.
5. Paste that JSON into `https://rankify-pdf2cbt.vercel.app/extract`.

> Gemini's free tier has a **32k-token context window** (1M only on paid plans),
> so on a free account feed the skill **≤ 15 pages at a time**. Skills do not yet
> work with Canvas / Deep Research, and files are not required — the PDF can just
> be attached to the message.

## Claude / ChatGPT / Kimi / OpenClaw

Upload `SKILL.md` (or paste its contents) as project/custom instructions, then
attach the PDF and ask for the JSON. Same output contract, same app.

## Which flow should I use?

| Situation | Use |
|---|---|
| No API key, paper ≤ 15 pages | this skill (paste JSON) |
| No API key, scanned PDF ≤ 20 pages | **AI Agent → MinerU OCR** in the app (no key needed) |
| Own free API key (Gemini/Groq/NVIDIA/…) | **AI Agent** in the app — page-by-page, checkpointed, no page cap |
| 100+ page paper, free Gemini | split the PDF, or use a key in the AI Agent |
