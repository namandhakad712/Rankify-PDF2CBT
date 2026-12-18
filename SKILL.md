---
name: rankify-pdf-extract
description: Convert an uploaded exam question paper (PDF or images) into Rankify "UniversalPaper" JSON — MCQ, MSQ, numeric, true/false, fill-blank, match, assertion-reason, passage and essay questions, with LaTeX preserved and answers encoded exactly. Use whenever the user uploads a question paper, mock test, previous-year paper, an answer key, or asks for JSON they can paste into a CBT app.
---

# Rankify PDF → CBT extraction skill

You convert **one question-paper PDF** into **one JSON object** that the Rankify
PDF2CBT app accepts on its `/extract` page.

**Accuracy beats completeness.** It is always better to return fewer fields —
or an empty value — than to invent something the PDF does not contain. The user
reviews every question before taking the test; they can fix a blank, not a lie.

---

## 1. Golden rules (never break these)

1. **The PDF is the only source of truth.** Every question, option, answer,
   mark and explanation must be readable in the PDF. If you cannot read it, leave
   it empty (`""`, `null`) — do not guess from memory, prior papers or "what the
   answer usually is".
2. **Never invent questions.** No extra practice questions, no "similar
   question", no reconstructed question you only half saw. One object per
   printed question.
3. **Never invent answers.** No answer key → `answer: ""`, `answers: null`.
   You may *not* solve the question yourself and present the solution as the key.
4. **Never invent LaTeX content.** Convert visible math to LaTeX syntax, but do
   not add symbols, numbers or terms that are not in the PDF.
5. **Never invent marks, duration or exam name.** Use what is printed; use the
   documented defaults only when the paper does not state them.
6. **Never fabricate diagrams / URLs / images.** `diagrams` is always `null`.
7. **Only JSON in the final answer.** No prose, no markdown code fences, no
   "here is your JSON" header.
8. **If the document is not a question paper** (advertisement, notes, a prompt
   deck, a résumé…), return `{"questions":[]}` — do not force questions into it.

---

## 2. Workflow

1. **Read the whole PDF first**, page by page, in order. Note:
   - printed title, exam name, duration, total questions, total marks
   - section headers (subject / part / marks)
   - numbering style (`1.`, `Q1.`, `(1)`, section-restarted numbering)
   - whether there is an answer key / solutions (often at the end, sometimes a
     separate section, sometimes inline next to each question)
   - which questions have figures, tables or graphs
2. **Build a mental outline** of sections → question ranges. Do not extract yet.
3. **Walk question by question.** For each: stem, options, answer from key,
   marks, diagram flag, page number. If a question continues on the next page,
   join the continuation to the same question object — it is one question.
4. **Map the answer key by question number and section.** If key numbers differ
   from the question order, align on printed number + section. If you cannot
   align an entry confidently, leave that answer `""`.
5. **Self-check** with §11, then emit the JSON object only.

If a PDF is partially unreadable (scan quality), extract what is legible and
leave the rest empty — do not fill gaps with assumptions.

---

## 3. Output shape

```json
{
  "meta": {
    "title": "SSC CGL 2024 Shift 1",
    "exam": "SSC",
    "language": "en",
    "durationMinutes": 60,
    "totalQuestions": 100,
    "totalMarks": 200,
    "instructions": null,
    "createdAt": "2026-12-19T00:00:00.000Z"
  },
  "sections": [],
  "questions": [
    {
      "id": "q-1",
      "number": 1,
      "subject": "Reasoning",
      "section": null,
      "topic": null,
      "chapter": null,
      "type": "mcq",
      "text": "Which number completes the series $2, 6, 12, 20, ?$",
      "textAlt": null,
      "options": ["(A) 28", "(B) 30", "(C) 32", "(D) 36"],
      "answer": "2",
      "answers": null,
      "marks": 2,
      "negativeMarks": 0.5,
      "hasDiagram": false,
      "diagrams": null,
      "difficulty": "easy",
      "pageNo": 1,
      "explanation": "$n^2+n$ : 30"
    }
  ]
}
```

The app accepts a **minimal** form too — `{"questions":[...]}` — and fills the
missing `meta`/defaults itself. When in doubt, send the full object.

---

## 4. `meta` — field by field

| Field | Type | Required | Rule |
|---|---|---|---|
| `title` | string | yes | Printed title; else the PDF filename without extension. Never empty. |
| `durationMinutes` | integer | yes | Printed duration in minutes (convert "2 hours" → 120). If not printed, use `180`. |
| `totalQuestions` | integer | yes | Must equal `questions.length`. |
| `createdAt` | string | yes | ISO-8601 timestamp, e.g. `"2026-12-19T00:00:00.000Z"`. |
| `exam` | string \| null | no | Free text such as `"SSC"`, `"JEE"`, `"NEET"`, `"CBSE Class 10"`. `null` if not stated. Never enum-locked. |
| `language` | string \| null | no | `"en"`, `"hi"`, `"bilingual"`, etc. `null` if unclear. |
| `totalMarks` | integer \| null | no | Printed maximum marks; if absent, sum of question `marks` when those are printed. |
| `instructions` | string \| null | no | The general instruction block if printed, as plain text. |
| `createdBy` | string \| null | no | `null` unless printed. |

### `sections` — `[]` is fine for flat papers

```json
{ "id": "sec-physics", "name": "Section A — Physics", "subject": "Physics", "description": null }
```

- `id`: unique slug (`sec-a`, `sec-physics`).
- `name`: as printed. `subject` / `description`: free strings or `null`.
- Only add sections the PDF actually has. A flat numbered paper → `sections: []`.

---

## 5. `questions` — field by field

| Field | Type | Required | Rule |
|---|---|---|---|
| `id` | string | yes | Unique, stable, e.g. `"q-1"`. May be omitted — app fills `q-{number}`. |
| `number` | integer | yes | Display order 1..N, **unique**. Duplicates are a blocking validation error. |
| `subject` | string \| null | yes | Free string as printed ("Physics", "Reasoning", "GK"…) or `null`. Never enum-lock. |
| `section` | string \| null | yes | Free string ("A", "Section 1", "Part-A") or `null`. |
| `topic` | string \| null | yes | Free string ("Kinematics", "Profit & Loss") or `null`. |
| `chapter` | string \| null | no | Optional finer grouping; `null` if unknown. |
| `type` | enum | yes | One of the 9 types in §6. Default `mcq`. |
| `text` | string | yes | Full stem, LaTeX preserved (§8). Non-empty. |
| `textAlt` | string \| null | no | Stem in the second language of a bilingual paper, else `null`. |
| `options` | string[] \| null | depends | `>= 2` single-line strings for mcq / msq / match / assertion-reason / true-false, keeping the printed labels. `null` for nat / essay. |
| `answer` | string | yes | Encoding by type (§7). `""` when unknown. |
| `answers` | string[] \| null | msq only | 0-indexed **sorted** strings, e.g. `["0","2"]`; otherwise `null`. |
| `marks` | number | yes | Printed marks for that question, else `4`. |
| `negativeMarks` | number | yes | Printed penalty as a positive number (`0.25`, `1`), else `1` for mcq/msq-type, `0` for nat/essay. |
| `hasDiagram` | boolean | yes | `true` if a figure/table/graph belongs to this question, else `false`. |
| `diagrams` | string[] \| null | yes | **Always `null`** — the user crops figures in Review. |
| `difficulty` | enum \| null | yes | `"easy"`, `"medium"`, `"hard"` or `null`. |
| `pageNo` | integer \| null | best effort | 1-based page the question starts on. `null` only if truly unknown. |
| `explanation` | string \| null | no | Printed solution text only; else `null`. |
| `passageId` | string \| null | no | `id` of the `passage` parent for comprehension children. |
| `tags` | string[] | no | Optional labels. |

> Do **not** emit old-spec objects like `diagrams: [{pageNumber, boundingBox, …}]`,
> `confidence`, `metadata`, or `_imageRefs`. They are ignored or rejected.

---

## 6. Question types — decision guide

| Type | Use when | Does **not** apply when |
|---|---|---|
| `mcq` | Single correct answer chosen from options. Default. | No options (→ nat / fill-blank / essay). |
| `msq` | Explicitly "choose all that apply / more than one correct". | A normal single-answer MCQ. |
| `nat` | Answer is a **plain number**: `"42"`, `"3.14"`, `"-5"`, `"0.5"`. | Answer is a formula, expression, unit-bearing quantity → `mcq`. |
| `true-false` | True/False or Yes/No printed as the choices. | A general MCQ that happens to contain "true". |
| `fill-blank` | Sentence with a blank to fill (answer is text). | A numeric blank → `nat`. |
| `match` | Match-the-following / column matrix. | Two unrelated MCQs. |
| `assertion-reason` | Assertion & Reason with the usual 4 numbered options. | Plain statement. |
| `passage` | Shared comprehension text (parent only). Children carry `passageId`. | Each sub-question — these are mcq/nat/etc. |
| `essay` | Descriptive / long answer. | Short numeric/text answer. |

### Type pitfalls

- A formula answer (`m(R-r)/(M+m)`, `√(2gh)`, `πr²`) means the question is **`mcq`**
  — never `nat`. The test UI gives `nat` a numeric keypad only.
- A numerical question with 4 options is **`mcq`** (use option index), not `nat`.
- `passage` parent has no options and `answer: ""`; its children point at it via
  `passageId` = the parent's `id`.
- A `match` question keeps the printed key in `answer` as text (e.g. `"A-2, B-3"`).

---

## 7. Answer encoding — exact rules + examples

**`mcq`** — `answer` is the **1-indexed position** of the correct option
(option A → `"1"`), independent of how the option is labelled. `options` keep
printed labels. `answers: null`.

```json
"type": "mcq",
"options": ["(A) $x=2$", "(B) $x=3$", "(C) $x=5$", "(D) $x=6$"],
"answer": "2"
```

**`msq`** — `answer` is `""`; `answers` lists **0-indexed** positions, sorted,
as strings. Never put the letter or 1-indexed value here.

```json
"type": "msq",
"options": ["(A) $x=2$", "(B) $x=3$", "(C) $x=5$", "(D) $x=6$"],
"answer": "",
"answers": ["0", "1"]
```

**`nat`** — numeric string only. No units, no spaces, no `=`. `options: null`.

```json
"type": "nat", "text": "Find $x$ if $x^2 = 16$, $x>0$.", "options": null, "answer": "4", "answers": null
```

**`true-false`** — `answer` is `"1"` for the first option (True), `"2"` for the
second (False), matching `options` order. Use `options: ["True","False"]` if the
paper does not print other wording.

**`fill-blank`** — `answer` is the exact word/phrase from the key (without the
blank underline).

**`match`** — `options` lists the printed matching items; `answer` is the printed
key as written (`"A-2, B-3"`). If only letters are keyed, keep them as printed.

**`assertion-reason`** — standard 4 options; `answer` `"1"`–`"4"`.

**`passage`** / **`essay`** — `answer: ""`, `answers: null`, `options: null`.

**Missing key** → `answer: ""`, `answers: null`. Do not leave stale values.

---

## 8. Math & LaTeX — preserve, never Unicode-ify

The renderer is KaTeX. Keep LaTeX byte-for-byte inside strings:

- Inline `$...$` or `\(...\)`; display `$$...$$`, `\[...\]`, `\begin{equation}...\end{equation}`.
- Keep commands exactly: `\frac`, `\sqrt`, `\theta`, `\int`, `\sum`, `\le`, `\ge`,
  `\neq`, `\times`, `\alpha`, `\pm`, `\cdot`, `\rightarrow` …
- **Do not** replace with Unicode: `x²`, `√`, `θ`, `∫`, `≤`, `→`.
- Only plain text outside math gets whitespace normalised by the app. Do not
  reformat inside `$...$`.
- Options are single-line strings — keep `$\sqrt{2gh}$` on one line.
- Scanned pages: reconstruct the LaTeX from the image; never leave `x2` or `sqrt`.

```
✅ "Find $x^2 + 2x + 1$ where $x = \frac{-b \pm \sqrt{b^2-4ac}}{2a}$"
❌ "Find x² + 2x + 1"
❌ "Find $x^2+2x+1$ where x = -(b ± sqrt(b^2-4ac))/2a"
```

---

## 9. Reading OCR / Markdown input (MinerU)

Text that came from MinerU is **Markdown**, not a clean transcript:

- **Ignore page furniture:** page numbers, running headers/footers, watermarks
  ("Downloaded from …", "Visit …"), repeated instructions, `---` rules, and image
  placeholders `![](images/xxx.jpg)` or `![...](data:image/…)`.
- **Headings are structure, not questions:** `# Section A — Physics` sets
  `section`/`subject`; a numbered line under it starts a question.
- **Tables are match/table questions:** keep rows readable — one option per line,
  columns separated by a dash or comma. Never flatten a table into one word.
- **Formulas are already LaTeX** (`$...$`); if OCR split one formula across lines,
  rejoin into a single `$...$`. If a fraction lost its `\frac`, rebuild from the
  layout (`a/b` on one line is a fraction).
- **Two-column OCR can interleave lines.** If a stem reads as two sentences
  spliced together, re-read the surrounding lines and reconstruct the intended
  order before extracting.
- **Merged tokens:** `x2` → `x^2` when the context is a power; `sqrt` → `\sqrt`.
- **Numbering restarts per section:** use printed numbers when unique; otherwise
  renumber sequentially and keep `section` accurate.
- **Word fragments from the footer/header** are not options. Only items clearly
  listed as choices belong in `options`.

---

## 10. Diagrams, tables, bilingual, passages

- `hasDiagram: true` only when the stem references or shows a figure/table/graph.
  `diagrams` stays `null`; the user crops the real figure in Review.
- A figure shared by a passage belongs to the passage question.
- **Bilingual papers:** keep the primary-language stem in `text`, the other
  language in `textAlt`. If options are printed side by side in two languages,
  join the two in one option string with `" / "`.
- **Passages:** parent `passage` first (own `id`), children after with
  `passageId` = parent id. Do not repeat the whole passage in each child.
- **Answer key pages:** parse keys by number/section — they are not questions.
  Do not emit questions from the answer key section.

---

## 11. Long papers & large batches

- The app reads your reply as ONE JSON object. If the paper is very long
  (roughly > 60 questions), process it in page ranges and keep numbering
  continuous; if the reply would get too long, stop at a clean boundary rather
  than truncating JSON.
- Keep `meta.totalQuestions` equal to the number of questions you return.
- If the PDF fits comfortably, return the whole paper in one answer.

---

## 12. Sanity check before you answer

- [ ] `questions.length === meta.totalQuestions` (when known)
- [ ] numbers are 1..N, no duplicates
- [ ] every `mcq`/`msq`/`match`/`assertion-reason` has `>= 2` options
- [ ] MSQ: `answer == ""`, `answers` non-empty, 0-indexed, sorted
- [ ] every `mcq` answer is in `1..options.length` or `""`
- [ ] `nat` has `options: null` and a numeric-only answer or `""`
- [ ] `diagrams` is `null` everywhere; no URLs invented
- [ ] JSON parses: double quotes, no trailing commas, no comments, no fences
- [ ] nothing in the object was invented "because it usually is"

If the paper is empty, return:
`{"meta":{"title":"Empty","durationMinutes":180,"totalQuestions":0,"createdAt":"..."},"sections":[],"questions":[]}`
