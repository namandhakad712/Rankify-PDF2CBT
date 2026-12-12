import type { UniversalPaper, UniversalQuestion } from "@/types"

/** Shared test fixture — one clean MCQ question. */
export function q(over: Partial<UniversalQuestion> = {}): UniversalQuestion {
  return {
    id: "q-1",
    number: 1,
    subject: "Physics",
    section: null,
    topic: null,
    type: "mcq",
    text: "Find $x$",
    options: ["(A) 1", "(B) 2"],
    answer: "1",
    answers: null,
    marks: 4,
    negativeMarks: 1,
    hasDiagram: false,
    diagrams: null,
    difficulty: null,
    ...over,
  }
}

/** Wrap questions in a valid UniversalPaper envelope. */
export function paper(questions: UniversalQuestion[]): UniversalPaper {
  return {
    meta: {
      title: "Test paper",
      durationMinutes: 60,
      totalQuestions: questions.length,
      createdAt: "2026-12-12T00:00:00.000Z",
    },
    sections: [],
    questions,
  }
}
