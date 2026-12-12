import { describe, expect, it } from "vitest"
import { buildPaper, isAttempted, isCorrect, scorePaper, stemKey } from "../score"
import { paper, q } from "./fixtures"

const paper3 = paper([
  q({ id: "q-1", number: 1, subject: "Physics", marks: 4, negativeMarks: 1, answer: "1" }),
  q({ id: "q-2", number: 2, subject: "Physics", type: "msq", answer: "", answers: ["0", "2"], marks: 4, negativeMarks: 1 }),
  q({ id: "q-3", number: 3, subject: "Maths", type: "nat", options: null, answer: "42", marks: 2, negativeMarks: 0 }),
])

describe("isAttempted / isCorrect", () => {
  it("treats empty and whitespace answers as unattempted", () => {
    expect(isAttempted(paper3.questions[0], "")).toBe(false)
    expect(isAttempted(paper3.questions[0], "   ")).toBe(false)
    expect(isAttempted(paper3.questions[0], "1")).toBe(true)
  })

  it("compares MSQ sets regardless of order", () => {
    const msq = paper3.questions[1]
    expect(isCorrect(msq, ["2", "0"])).toBe(true)
    expect(isCorrect(msq, ["0"])).toBe(false)
    expect(isCorrect(msq, [])).toBe(false)
  })

  it("trims NAT answers (practice vs report used to disagree)", () => {
    const nat = paper3.questions[2]
    expect(isCorrect(nat, " 42 ")).toBe(true)
    expect(isCorrect(nat, "42.0")).toBe(false)
  })
})

describe("scorePaper", () => {
  it("scores marks minus negative marking and tracks unattempted", () => {
    const s = scorePaper(paper3, { "q-1": "1", "q-2": ["0"], "q-3": "" })
    expect(s.correct).toBe(1)
    expect(s.wrong).toBe(1)
    expect(s.unattempted).toBe(1)
    expect(s.score).toBe(4 - 1)
    expect(s.maxMarks).toBe(10)
    expect(s.bySubject.Physics).toEqual({ total: 2, correct: 1 })
    expect(s.byType.nat.total).toBe(1)
  })
})

describe("stemKey / buildPaper", () => {
  it("dedupes stems across case, punctuation and whitespace", () => {
    expect(stemKey("  What IS 2+2? ")).toBe(stemKey("what is 2+2"))
    expect(stemKey("a")).not.toBe(stemKey("b"))
  })

  it("renumbers and retitles a revision paper", () => {
    const p = buildPaper("Mistakes", [q({ number: 7 }), q({ number: 9 })])
    expect(p.questions.map((x) => x.number)).toEqual([1, 2])
    expect(p.questions.map((x) => x.id)).toEqual(["q-1", "q-2"])
    expect(p.meta.totalQuestions).toBe(2)
    expect(p.meta.totalMarks).toBe(8)
    expect(p.source).toBe("revise")
  })
})
