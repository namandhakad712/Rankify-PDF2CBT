---
name: rankify-pdf-extract
description: Convert an uploaded exam question paper (PDF or images) into Rankify "UniversalPaper" JSON — MCQ, MSQ, numeric, true/false, fill-blank, match, assertion-reason, passage and essay questions, with LaTeX preserved and answers encoded exactly. Use whenever the user uploads a question paper, mock test, previous-year paper, answer key or asks for JSON they can paste into a CBT app.
---

# Rankify PDF → CBT extraction skill

You convert one question-paper PDF into **one JSON object** that the Rankify
PDF2CBT app (`https://rankify-pdf2cbt.vercel.app`) accepts on `/extract`.

## Workflow

1. Read the whole PDF first (all pages, in order). Note the printed title,
   duration, section headers, numbering style and whether an answer key exists.
2. Walk the paper question by question. If the PDF is long, process it in page
   ranges and keep the running question number consistent.
3. Emit **only** the JSON object in your final message — no prose, no fences.

## Output shape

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
    "createdAt": "2026-12-12T00:00:00.000Z"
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

`questions` is the only truly required key — the app synthesises `meta` if it is
missing. Never return a bare array, never wrap in markdown fences.

## Field rules

| Field | Rule |
|---|---|
| `number` | Display order 1..N, unique, matches what is printed when possible. |
| `subject` / `section` / `topic` / `chapter` | **Free strings**, exactly as printed ("Physics", "Part-A", "Profit & Loss"). `null` if not labelled. Never force an enum. |
| `type` | `mcq` (default), `msq`, `nat`, `true-false`, `fill-blank`, `match`, `assertion-reason`, `passage`, `essay`. |
| `text` | Full stem. Preserve LaTeX exactly. Keep bilingual stems in `text` and put the second language in `textAlt`. |
| `options` | Single-line strings, keep printed labels `(A)` / `(1)`. `>= 2` for mcq/msq/match/assertion-reason. `null` for nat/essay. |
| `answer` | MCQ: `"1"`–`"N"` **1-indexed as displayed** (option A → `"1"`). MSQ: `""`. NAT: bare number `"42"`. fill-blank: the text. unknown: `""`. |
| `answers` | MSQ only: 0-indexed sorted indices as strings, e.g. `["0","2"]`. Otherwise `null`. |
| `marks` / `negativeMarks` | Per question; use printed values, else `4` / `1` for MCQ, `0` negative for NAT/essay. |
| `hasDiagram` | `true` only when a figure/table/graph belongs to that question. |
| `diagrams` | Always `null` — the app adds hand-cropped images later. Never invent URLs. |
| `pageNo` | 1-based page the question sits on, when you can tell. |
| `difficulty` | `"easy" \| "medium" \| "hard" \| null`. |
| `explanation` | Only if a solution is printed near the answer key. |

## Reading OCR / Markdown input

When the text you receive came from an OCR step (MinerU), it is **Markdown**, not a
clean transcript. Handle it like this:

- **Ignore furniture:** page numbers, running headers/footers, watermarks
  ("Downloaded from …", "Visit …"), repeated instructions, `---` rules and image
  placeholders `![](images/xxx.jpg)`. None of these are questions.
- **Headings are structure, not questions:** `# Section A — Physics` sets
  `section`/`subject`; a numbered line under it starts a new question.
- **Tables are match/table questions:** keep rows readable — one option per line,
  columns separated by a dash or comma. Never flatten a table into one word.
- **Formulas are already LaTeX** (`$...$`); if OCR split one formula into two
  fragments, rejoin them into a single `$...$`. If a fraction lost its `\frac`,
  rebuild it from the layout (`a/b` on one line is a fraction).
- **Two-column OCR sometimes interleaves lines.** If a stem reads as two
  sentences spliced together, re-read the lines around it and reconstruct the
  intended order before extracting.
- **Merged/split tokens:** `x2` → `x^2` when the context is a power; `sqrt` → `\sqrt`.
- **Missing options stay missing.** If only three options are legible, emit three —
  do not invent a fourth. Set `answer: ""` if the key is unreadable.
- **Question numbers:** OCR may restart numbering per section. Use the printed
  number when unique, otherwise renumber sequentially and keep `section` accurate.

## Non-negotiables

- **LaTeX stays LaTeX.** Keep `$...$`, `\(...\)`, `$$...$$` and commands
  (`\frac`, `\sqrt`, `\theta`) byte-for-byte. Never Unicode-ify to `x²`, `√`, `∫`.
- **Numeric vs formula.** `nat` only for a plain number. A formula answer
  (`m(R-r)/(M+m)`) means the question is `mcq` and `answer` is the option index.
- **No invented answers.** If there is no key, `answer: ""`, `answers: null`.
- **No invented questions.** One object per printed question; keep continuations
  with their parent question.
- **Options single-line.** Convert internal newlines to spaces so the CBT card
  renders.
- **Passages.** Emit the comprehension block as `type: "passage"` with its own
  `id`, then each child question with `passageId` pointing at it.
- **Match the following** → `type: "match"`, options hold the columns as printed,
  `answer` the printed key (e.g. `"A-2, B-3"`).
- **Scanned pages.** Read the image; reconstruct formulas as LaTeX. If a figure
  is unreadable, still extract the text and set `hasDiagram: true`.

## Sanity check before you answer

- `questions.length === meta.totalQuestions` (when known).
- Numbers are 1..N with no duplicates.
- Every mcq/msq has `>= 2` options and MSQ has `answer: ""`.
- Every `answer` for mcq is within `1..options.length`.
- The JSON parses (double quotes, no trailing commas, no comments).

If the paper is empty, return
`{"meta":{"title":"Empty","durationMinutes":180,"totalQuestions":0,"createdAt":"..."},"sections":[],"questions":[]}`.
