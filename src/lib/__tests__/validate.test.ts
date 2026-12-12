import { describe, expect, it } from "vitest"
import { validatePaper } from "../validate"
import { paper, q } from "./fixtures"

describe("validatePaper", () => {
  it("accepts a clean paper", () => {
    expect(validatePaper(paper([q()]))).toEqual([])
  })

  it("blocks a missing title and zero questions", () => {
    const p = paper([])
    p.meta.title = ""
    const fields = validatePaper(p).filter((i) => i.severity === "error").map((i) => i.field)
    expect(fields).toContain("meta.title")
    expect(fields).toContain("questions")
  })

  it("blocks empty text and duplicate numbers", () => {
    const issues = validatePaper(paper([q({ text: " " }), q({ id: "q-2" })]))
    expect(issues.some((i) => i.field === "text" && i.severity === "error")).toBe(true)
    expect(issues.some((i) => i.field === "number" && i.severity === "error")).toBe(true)
  })

  it("requires two options for mcq/msq/match", () => {
    for (const type of ["mcq", "msq", "match"] as const) {
      const issues = validatePaper(paper([q({ type, options: ["only one"], answers: ["0"], answer: "" })]))
      expect(issues.some((i) => i.field === "options" && i.severity === "error")).toBe(true)
    }
  })

  it("enforces the MSQ answer encoding", () => {
    const issues = validatePaper(paper([q({ type: "msq", answer: "1", answers: [] })]))
    expect(issues.some((i) => i.field === "answer" && i.severity === "error")).toBe(true)
    expect(issues.some((i) => i.field === "answers" && i.severity === "error")).toBe(true)
  })

  it("warns (not blocks) on count mismatch, NAT options and diagram-less figures", () => {
    const p = paper([q({ type: "nat", options: ["x"], answer: "42", hasDiagram: true })])
    p.meta.totalQuestions = 5
    const issues = validatePaper(p)
    expect(issues.every((i) => i.severity === "warning")).toBe(true)
    expect(issues.map((i) => i.field)).toEqual(expect.arrayContaining(["meta.totalQuestions", "options", "hasDiagram"]))
  })
})
