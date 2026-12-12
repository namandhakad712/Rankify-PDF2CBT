import type { UniversalPaper, UniversalQuestion } from "@/types"

export type AnswerMap = Record<string, string | string[] | undefined>

/** A question counts as attempted when a non-empty answer exists. */
export function isAttempted(q: UniversalQuestion, a: AnswerMap[string]): boolean {
  if (q.type === "msq") return Array.isArray(a) && a.length > 0
  return typeof a === "string" && a.trim().length > 0
}

/** Single source of truth for correctness (1-indexed MCQ, sorted MSQ, NAT/fill exact). */
export function isCorrect(q: UniversalQuestion, a: AnswerMap[string]): boolean {
  if (q.type === "msq") {
    const sel = Array.isArray(a) ? [...a].sort() : []
    const exp = [...(q.answers || [])].sort()
    return sel.length > 0 && sel.length === exp.length && sel.every((v, i) => v === exp[i])
  }
  if (Array.isArray(a)) return false
  return typeof a === "string" && a.trim().length > 0 && a.trim() === (q.answer || "").trim()
}

/** Stable identity for de-duplicating questions across papers (case/space/punct insensitive). */
export function stemKey(text: string): string {
  return (text || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .slice(0, 160)
}

export interface PaperScore {
  total: number
  correct: number
  wrong: number
  unattempted: number
  score: number
  maxMarks: number
  bySubject: Record<string, { total: number; correct: number }>
  byType: Record<string, { total: number; correct: number }>
}

export function scorePaper(paper: UniversalPaper, answers: AnswerMap): PaperScore {
  const out: PaperScore = {
    total: paper.questions.length,
    correct: 0, wrong: 0, unattempted: 0, score: 0, maxMarks: 0,
    bySubject: {}, byType: {},
  }
  for (const q of paper.questions) {
    const a = answers[q.id]
    out.maxMarks += q.marks || 0
    const subj = q.subject || "General"
    const typ = q.type || "mcq"
    out.bySubject[subj] ??= { total: 0, correct: 0 }
    out.byType[typ] ??= { total: 0, correct: 0 }
    out.bySubject[subj].total++
    out.byType[typ].total++
    if (!isAttempted(q, a)) { out.unattempted++; continue }
    if (isCorrect(q, a)) {
      out.correct++
      out.bySubject[subj].correct++
      out.byType[typ].correct++
      out.score += q.marks || 0
    } else {
      out.wrong++
      out.score -= q.negativeMarks || 0
    }
  }
  return out
}

/** Build a practice paper from a subset of questions (used by the mistake vault). */
export function buildPaper(title: string, questions: UniversalQuestion[]): UniversalPaper {
  return {
    meta: {
      title,
      exam: "Revision",
      language: null,
      durationMinutes: Math.max(5, Math.round(questions.length * 1.5)),
      totalQuestions: questions.length,
      totalMarks: questions.reduce((s, q) => s + (q.marks || 0), 0),
      instructions: null,
      createdAt: new Date().toISOString(),
      createdBy: null,
    },
    sections: [],
    questions: questions.map((q, i) => ({ ...q, id: `q-${i + 1}`, number: i + 1 })),
    source: "revise",
  }
}
