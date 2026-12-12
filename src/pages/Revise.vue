<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppNav from '@/components/AppNav.vue'
import { useHead } from '@vueuse/head'
import { getDB } from '@/lib/db'
import { buildPaper, isAttempted, isCorrect, stemKey, type AnswerMap } from '@/lib/score'
import type { UniversalQuestion } from '@/types'
import { t } from '@/lib/i18n'
import MathText from '@/components/MathText.vue'

useHead(() => ({ title: t('revise.title') + ' — Rankify PDF2CBT' }))

interface Mistake {
  key: string
  q: UniversalQuestion
  your: string
  correct: string
  subject: string
  chapter: string
  when: number
}

const router = useRouter()
const mistakes = ref<Mistake[]>([])
const loaded = ref(false)
const subject = ref('')
const dismissed = ref<Set<string>>(new Set())

const LS_DISMISSED = 'rpdf2cbt-revise-dismissed'

function pretty(q: UniversalQuestion, a: AnswerMap[string]): string {
  if (!isAttempted(q, a)) return '—'
  if (q.type === 'msq') return (Array.isArray(a) ? a : []).map((i) => String.fromCharCode(65 + Number(i))).join(', ')
  if (q.options?.length && /^\d+$/.test(String(a))) {
    const i = Number(a) - 1
    if (q.options[i]) return String.fromCharCode(65 + i)
  }
  return String(a)
}

onMounted(async () => {
  try { dismissed.value = new Set(JSON.parse(localStorage.getItem(LS_DISMISSED) || '[]') as string[]) } catch {}
  const rows = await getDB().results.orderBy('createdAt').reverse().toArray()
  const seen = new Set<string>()
  const out: Mistake[] = []
  for (const r of rows) {
    const answers = (r.answers || {}) as AnswerMap
    for (const q of r.paper?.questions || []) {
      const k = stemKey(q.text || '')
      if (!k || seen.has(k) || dismissed.value.has(k)) continue
      seen.add(k)
      const a = answers[q.id]
      if (!isAttempted(q, a) || isCorrect(q, a)) continue
      out.push({
        key: k,
        q,
        your: pretty(q, a),
        correct: q.type === 'msq' ? (q.answers || []).map((i) => String.fromCharCode(65 + Number(i))).join(', ') : /^\d+$/.test(q.answer || '') && q.options?.length ? String.fromCharCode(65 + Number(q.answer) - 1) : q.answer,
        subject: q.subject || 'General',
        chapter: q.chapter || q.topic || '',
        when: r.createdAt,
      })
    }
  }
  mistakes.value = out
  loaded.value = true
})

const subjects = computed(() => [...new Set(mistakes.value.map((m) => m.subject))].sort())
const shown = computed(() => (subject.value ? mistakes.value.filter((m) => m.subject === subject.value) : mistakes.value))

function persistDismissed() {
  try { localStorage.setItem(LS_DISMISSED, JSON.stringify([...dismissed.value])) } catch {}
}
function dismiss(m: Mistake) {
  dismissed.value.add(m.key)
  persistDismissed()
  mistakes.value = mistakes.value.filter((x) => x.key !== m.key)
}
function dismissAll() {
  for (const m of mistakes.value) dismissed.value.add(m.key)
  persistDismissed()
  mistakes.value = []
}
function undoAll() {
  dismissed.value.clear()
  persistDismissed()
  void reload()
}
async function reload() {
  loaded.value = false
  mistakes.value = []
  await new Promise((r) => setTimeout(r, 0))
  // re-run onMounted body without remounting
  window.location.reload()
}

async function practice() {
  const qs = shown.value.map((m) => m.q)
  if (!qs.length) return
  const paper = buildPaper(`${t('revise.practiceTitle')} · ${qs.length}`, qs)
  const plain = JSON.parse(JSON.stringify(paper))
  localStorage.setItem('rpdf2cbt-current', JSON.stringify(plain))
  localStorage.setItem('rpdf2cbt-practice', '1')
  await getDB().papers.put({ id: 'current', paper: plain, updatedAt: Date.now() }).catch(() => {})
  router.push('/test')
}
</script>

<template>
  <div class="min-h-screen bg-paper text-ink font-sans pt-28 pb-16">
    <AppNav />
    <div class="max-w-3xl mx-auto px-5">
      <button class="text-sm font-medium text-ink/50 hover:text-ink transition-colors" @click="router.push('/extract')">{{ t('common.backHome') }}</button>

      <div class="mt-5 flex items-center gap-2">
        <span class="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-ink/10 bg-white text-[13px] font-semibold text-ink/70">
          <span class="h-2 w-2 rounded-full bg-redmargin"></span>{{ t('revise.badge') }}
        </span>
      </div>
      <h1 class="text-4xl md:text-5xl font-display font-extrabold tracking-tight mt-3">{{ t('revise.title') }}</h1>
      <p class="text-ink/60 mt-2 max-w-xl text-[16px] leading-relaxed">{{ t('revise.sub') }}</p>

      <div v-if="loaded && !mistakes.length" class="mt-10 rounded-2xl border-2 border-dashed border-ink/15 bg-white/60 p-10 text-center">
        <div class="text-4xl">🎉</div>
        <p class="mt-3 font-display font-bold text-xl">{{ t('revise.empty') }}</p>
        <p class="mt-1 text-sm text-ink/55">{{ t('revise.emptySub') }}</p>
        <div class="mt-5 flex flex-wrap gap-2 justify-center">
          <button class="min-h-[44px] px-5 py-2.5 rounded-xl bg-pen text-white text-sm font-bold" @click="router.push('/extract')">{{ t('revise.emptyCta') }}</button>
          <button v-if="dismissed.size" class="min-h-[44px] px-5 py-2.5 rounded-xl border-2 border-ink/12 text-sm font-bold text-ink/70" @click="undoAll">{{ t('revise.undo') }}</button>
        </div>
      </div>

      <div v-else-if="mistakes.length" class="mt-8 space-y-5">
        <div class="flex flex-wrap items-center gap-2">
          <button v-for="s in subjects" :key="s" @click="subject = subject === s ? '' : s" :class="['min-h-[36px] px-3.5 py-1.5 rounded-full border text-xs font-bold transition-colors', subject === s ? 'bg-pen text-white border-pen' : 'bg-white border-ink/12 text-ink/60 hover:border-ink/30']">{{ s }}</button>
          <button v-if="subject" class="min-h-[36px] px-3 py-1.5 rounded-full text-xs font-semibold text-ink/45 hover:text-ink" @click="subject = ''">{{ t('revise.allSubjects') }}</button>
        </div>

        <div class="rounded-2xl bg-white p-4 lg:p-5 ring-1 ring-ink/[0.06] shadow-[0_14px_40px_-18px_rgba(35,32,58,0.28)] flex flex-wrap items-center gap-3">
          <div class="font-display font-extrabold text-2xl">{{ shown.length }}</div>
          <div class="text-sm text-ink/60 min-w-0 flex-1">{{ t('revise.count') }}</div>
          <button class="min-h-[44px] px-5 py-2.5 rounded-xl bg-pen text-white text-sm font-bold disabled:opacity-50" :disabled="!shown.length" @click="practice">{{ t('revise.practice') }} →</button>
          <button class="min-h-[44px] px-4 py-2.5 rounded-xl border-2 border-ink/12 text-sm font-semibold text-ink/60 hover:text-ink" @click="dismissAll">{{ t('revise.clear') }}</button>
        </div>

        <div class="space-y-3">
          <article v-for="m in shown" :key="m.key" class="rounded-2xl bg-white p-4 lg:p-5 ring-1 ring-ink/[0.06]">
            <div class="flex items-start gap-3">
              <div class="min-w-0 flex-1">
                <div class="font-mono text-[10px] uppercase tracking-wider text-ink/40 mb-1 break-words">{{ m.subject }}<template v-if="m.chapter"> · {{ m.chapter }}</template></div>
                <div class="text-[15px] leading-relaxed break-words"><MathText :text="m.q.text" /></div>
                <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                  <span class="text-redmargin font-semibold">{{ t('revise.your') }}: {{ m.your }}</span>
                  <span class="text-green-700 font-semibold">{{ t('revise.correct') }}: {{ m.correct }}</span>
                </div>
                <div v-if="m.q.explanation" class="mt-2 text-[13px] text-ink/55 break-words">{{ m.q.explanation }}</div>
              </div>
              <button class="shrink-0 w-8 h-8 rounded-lg hover:bg-ink/5 grid place-items-center text-ink/40 hover:text-ink" :title="t('revise.dismiss')" @click="dismiss(m)">✕</button>
            </div>
          </article>
        </div>
      </div>
    </div>
  </div>
</template>
