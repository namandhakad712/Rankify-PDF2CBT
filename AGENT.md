# AGENT.md — extraction contract (`UniversalPaper`)

> **What this file is:** the single source of truth for the JSON an AI must
> return from a question-paper PDF. The app's parser (`src/lib/parse.ts`),
> normalizer (`src/lib/normalize.ts`) and validator (`src/lib/validate.ts`) are
> built around it.
>
> **What changed:** this used to be a Gemini **Gem** prompt. Google replaces
> Gems with **skills** on 17 Nov 2026 and removes Gems on 17 Dec 2026, so the
> importable prompt now lives in
> [`skills/rankify-pdf-extract/SKILL.md`](skills/rankify-pdf-extract/SKILL.md)
> (front-matter + instructions, importable in Gemini/Claude/ChatGPT/DSH).
> This file keeps the full field contract; the skill is the short version.
> Code conventions live next to the code (and in `AUDIT.md` § decisions).

---

## 1. What to extract

**Input:** one question-paper PDF (text, scanned, mixed, multi-column, with or
without answer keys, diagrams and tables).

**Output:** **one JSON object** — either a full `UniversalPaper`
(`{ meta, sections, questions }`) or the minimal `{ questions: [] }`. Never an
array. Never fences. Never prose around it.

---

## 2. `UniversalPaper`

```ts
{
  meta: { title, exam, language, durationMinutes, totalQuestions, totalMarks, instructions, createdAt, createdBy },
  sections: UniversalSection[],
  questions: UniversalQuestion[]
}
```

### `meta`

| Field | Type | Required | Notes |
|---|---|---|---|
| `title` | `string` | yes | Printed title, else the filename. Min 1 char. |
| `durationMinutes` | `integer` | yes | Printed duration, else `180`. `>= 1`. |
| `totalQuestions` | `integer` | yes | Equal to `questions.length`. Validator warns on mismatch. |
| `createdAt` | `string` | yes | ISO-8601. |
| `exam` | `string \| null` | no | Free text — `"SSC"`, `"JEE"`, `"CBSE Class 10"`. Never enum-locked. |
| `language` | `string \| null` | no | `"en"`, `"hi"`, `"bilingual"`. |
| `totalMarks` | `integer \| null` | no | Sum of `marks` when computable. |
| `instructions` | `string \| null` | no | Printed instruction block. |
| `createdBy` | `string \| null` | no | `null` unless specified. |

### `sections` (`[]` for flat papers)

```ts
{ id: "sec-physics", name: "Section A — Physics", subject: "Physics", description: null }
```

`id` is a unique slug; `name`, `subject`, `description` are free strings.

### `questions` — `UniversalQuestion`

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | `string` | yes | Stable, e.g. `"q-1"`. Auto-filled if empty. |
| `number` | `integer` | yes | Display order `1..N`, unique (duplicates are blocking errors). |
| `subject` | `string \| null` | yes | Free string. No vocabulary lock. |
| `section` | `string \| null` | yes | Free — `"A"`, `"Section 1"`, `"Part-A"`. |
| `topic` | `string \| null` | yes | Free — `"Kinematics"`, `"Profit-Loss"`. |
| `chapter` | `string \| null` | no | Optional finer grouping. |
| `type` | `QuestionType` | yes | Lowercase enum — see §3. |
| `text` | `string` | yes | Full stem, LaTeX preserved. |
| `textAlt` | `string \| null` | no | Second language of a bilingual paper. |
| `options` | `string[] \| null` | depends | `>= 2` for mcq/msq/match/true-false/fill-blank/assertion-reason/passage; `null` for nat/essay. Single-line. |
| `answer` | `string` | yes | Encoding per type — see §5. `""` when unknown. |
| `answers` | `string[] \| null` | msq | 0-indexed sorted, e.g. `["0","2"]`. Else `null`. |
| `marks` | `number` | yes | Printed value, else `4`. |
| `negativeMarks` | `number` | yes | Printed value, else `1` for MCQ-type, `0` for nat/essay. |
| `hasDiagram` | `boolean` | yes | `true` when a figure belongs to the question. |
| `diagrams` | `string[] \| null` | yes | **Always `null`** from AI — the user crops figures in `/review`. Never fabricate URLs. |
| `difficulty` | `"easy"\|"medium"\|"hard"\|null` | yes | Infer or `null`. |
| `pageNo` | `integer \| null` | best effort | 1-based PDF page — powers one-click cropping. |
| `tags` | `string[]` | no | Free labels. |
| `explanation` | `string \| null` | no | Solution text near the answer key. |
| `passageId` | `string \| null` | no | Links comprehension children to the `passage` question. |
| `_imageRefs` | `string[]` | no | Hint only (`["img-q5-1.jpg"]`); the client resolves or ignores it. |

`subject`/`section`/`topic`/`chapter` are **always free strings**.

---

## 3. Question types

| Value | When |
|---|---|
| `mcq` | **Default.** Single correct with options. Also for formula answers. |
| `msq` | Explicit multi-select; requires `answers[]`. |
| `nat` | **Only** a plain number (`"42"`, `"3.14"`, `"-5"`). Never a formula. |
| `true-false` | True/False, Yes/No. |
| `fill-blank` | One blank to fill. |
| `match` | Match-the-following / matrix. |
| `assertion-reason` | Assertion & Reason (4 options). |
| `passage` | Comprehension parent; children carry `passageId`. |
| `essay` | Descriptive / long answer. |

**Priority rule:** a formula answer (`m(R-r)/(M+m)`, `√(2gh)`) makes the question
`mcq` — the test UI only offers a numeric keypad for `nat`.

---

## 4. Math & LaTeX — preserve, never Unicode-ify

The renderer is KaTeX, so keep LaTeX verbatim inside strings:

- Inline `$...$`, `\(...\)`; block `$$...$$`, `\[...\]`, `\begin{equation}`.
- Keep commands: `\frac`, `\sqrt`, `\theta`, `\int`, `\sum`, `\le`, `\ge`, `\neq`, `\times`, `\alpha`.
- Do **not** emit `x²`, `√`, `θ`, `∫`. `normalizeText` tokenises `$...$` and leaves it byte-for-byte; only plain text gets whitespace collapsed.
- Options are single-line — keep `$\sqrt{2gh}$` on one line.

```
✅ "Find $x^2 + 2x + 1$ where $x = \frac{-b \pm \sqrt{b^2-4ac}}{2a}$"
❌ "Find x² + 2x + 1"
```

Scanned pages: reconstruct the LaTeX from the image; do not leave `x2`/`sqrt`.

**OCR / Markdown input (MinerU):** OCR output is Markdown, so ignore page
furniture (numbers, running headers, watermarks, repeated instructions,
`![](images/…)` placeholders), treat `#` headings as sections rather than
questions, keep tables row-per-line, and rejoin formulas the OCR split across
lines. Full guidance: `skills/rankify-pdf-extract/SKILL.md` → "Reading OCR /
Markdown input".

---

## 5. Answer encoding

| Type | `answer` | `answers` | `options` |
|---|---|---|---|
| `mcq` | `"1"`–`"N"`, 1-indexed as displayed (A → `"1"`) | `null` | `>= 2`, labels as printed |
| `msq` | `""` (must be empty) | 0-indexed sorted strings | `>= 2` |
| `nat` | simple number | `null` | `null` |
| `true-false` | `"1"`/`"2"` matching option order | `null` | `["True","False"]` or as printed |
| `fill-blank` | the answer text | `null` | `null` or clue options |
| `match` | printed key, e.g. `"A-2, B-3"` | `null` | `>= 2` |
| `assertion-reason` | `"1"`–`"4"` | `null` | standard 4 options |
| `passage`/`essay` | `""` | `null` | `null` |

No answer key in the PDF → `answer: ""`, `answers: null`, no hallucination.

---

## 6. Diagrams

- `hasDiagram: true` only when the stem references or shows a figure/table/graph.
- `diagrams: null` always; optional `_imageRefs` hint. The user crops the real
  figure in `/review` (pdf.js canvas, drag a box → data URL).
- Old `{pageNumber,boundingBox,label,type}` objects are **deprecated**.

---

## 7. Validation (`src/lib/validate.ts`)

**Errors — block the flow:**

- empty `meta.title`
- empty `questions`
- empty `q.text`
- duplicate `q.number`
- mcq/msq/match with `< 2` options
- msq with `answer !== ""`
- msq with empty `answers[]`

**Warnings — yellow, proceed:**

- `totalQuestions !== questions.length`
- mcq `answer` outside `1..N`
- `nat` with options
- `hasDiagram: true` with no `diagrams`/`_imageRefs`
- other soft mismatches

`parsePastedJSON` accepts full `UniversalPaper` **or** `{ questions: [] }`,
strips fences/prose, repairs JSON, fills missing
`id/number/marks/negativeMarks/hasDiagram/diagrams/difficulty`, preserves math.

---

## 8. Output rules

1. Return a JSON object — not an array, not markdown.
2. Top keys `meta`, `sections`, `questions` (minimal `questions` is enough).
3. No ```` ```json ```` fences, no prose before/after.
4. Valid JSON: double quotes, no trailing commas, no comments.
5. LaTeX preserved; options single-line.
6. Empty paper: `{"meta":{"title":"Empty","durationMinutes":180,"totalQuestions":0,"createdAt":"..."},"sections":[],"questions":[]}`
7. Do not emit old-spec `confidence`/`metadata` keys.
8. Preserve printed option labels, keep `subject` free-form, infer `section` only
   when printed.

---

## 9. Minimal example

```json
{
  "questions": [
    {
      "id": "q-1",
      "number": 1,
      "subject": "Physics",
      "section": null,
      "topic": "Kinematics",
      "type": "mcq",
      "text": "A body moves with velocity $v = \\sqrt{2gh}$. Find $x^2 + 2x + 1$ where $x = 2$.",
      "options": ["(A) $5$", "(B) $2\\pi\\sqrt{M/K}$", "(C) $x^2 + y^2 = r^2$", "(D) $10$"],
      "answer": "1",
      "answers": null,
      "marks": 4,
      "negativeMarks": 1,
      "hasDiagram": false,
      "diagrams": null,
      "difficulty": null
    }
  ]
}
```
