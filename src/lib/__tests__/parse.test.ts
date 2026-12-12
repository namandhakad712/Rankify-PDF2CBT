import { describe, expect, it } from "vitest"
import { parsePastedJSON } from "../parse"

const MINIMAL = JSON.stringify({
  questions: [
    {
      number: 1,
      text: "Solve $x^2 = 4$",
      type: "mcq",
      options: ["(A) $2$", "(B) $4$"],
      answer: "1",
    },
  ],
})

describe("parsePastedJSON", () => {
  it("accepts a minimal { questions: [] } payload and fills defaults", () => {
    const r = parsePastedJSON(MINIMAL)
    expect(r.ok).toBe(true)
    const q = r.paper!.questions[0]
    expect(q.id).toBe("q-1")
    expect(q.marks).toBe(4)
    expect(q.negativeMarks).toBe(1)
    expect(q.subject).toBeNull()
    expect(r.paper!.meta.totalQuestions).toBe(1)
  })

  it("strips markdown fences and surrounding prose", () => {
    const fenced = "```json\n" + MINIMAL + "\n```"
    expect(parsePastedJSON(fenced).ok).toBe(true)
    expect(parsePastedJSON("Here you go:\n" + MINIMAL + "\nDone.").ok).toBe(true)
  })

  it("repairs trailing commas via jsonrepair", () => {
    const broken = MINIMAL.replace('"1"]}', '"1"],}')
    expect(parsePastedJSON(broken).ok).toBe(true)
  })

  it("keeps LaTeX byte-for-byte and collapses plain whitespace only", () => {
    const latex = "$\\frac{a}{b} + \\sqrt{2}$"
    const r = parsePastedJSON(JSON.stringify({ questions: [{ number: 1, text: `Find   ${latex}\n\nnow`, options: ["(A) 1", "(B) 2"], answer: "1" }] }))
    const text = r.paper!.questions[0].text
    expect(text).toContain(latex)
    expect(text).not.toContain("\n\n")
  })

  it("collapses newlines inside options (single-line cards)", () => {
    const r = parsePastedJSON(JSON.stringify({ questions: [{ number: 1, text: "q", options: ["(A) a\nb", "(B) c"], answer: "2" }] }))
    expect(r.paper!.questions[0].options![0]).not.toContain("\n")
  })

  it("returns errors for invalid JSON and for validation-blocking papers", () => {
    expect(parsePastedJSON("{not json").ok).toBe(false)
    const noTitle = JSON.stringify({ meta: { title: "", durationMinutes: 10, totalQuestions: 1, createdAt: "x" }, sections: [], questions: [{ number: 1, text: "q", options: ["a", "b"], answer: "1" }] })
    const r = parsePastedJSON(noTitle)
    expect(r.ok).toBe(false)
    expect(r.issues?.some((i) => i.severity === "error")).toBe(true)
  })
})
