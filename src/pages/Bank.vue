<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppNav from '@/components/AppNav.vue'
import { useHead } from '@vueuse/head'
import { parsePastedJSON } from '@/lib/parse'
import { getDB } from '@/lib/db'
import { buildPaper, stemKey } from '@/lib/score'
import type { UniversalQuestion } from '@/types'
import { t } from '@/lib/i18n'

useHead(() => ({ title: t('bank.title') + ' — Rankify PDF2CBT' }))

const router = useRouter()
const questions = ref<UniversalQuestion[]>([])
const sources = ref<{ name: string; count: number; dupes: number; error?: string }[]>([])
const busy = ref(false)
const mergedPaper = computed(() => (questions.value.length ? buildPaper(t('bank.mergedTitle'), questions.value) : null))

async function onFiles(e: Event) {
  const input = e.target as HTMLInputElement
  const files = [...(input.files || [])]
  if (!files.length) return
  busy.value = true
  const seen = new Set(questions.value.map((q) => stemKey(q.text)))
  for (const f of files) {
    try {
      const text = await f.text()
      const parsed = parsePastedJSON(text)
      if (!parsed.paper) {
        sources.value.push({ name: f.name, count: 0, dupes: 0, error: parsed.error || 'invalid JSON' })
        continue
      }
      let added = 0
      let dupes = 0
      for (const q of parsed.paper.questions) {
        const k = stemKey(q.text)
        if (!k || seen.has(k)) { dupes++; continue }
        seen.add(k)
        questions.value.push(q)
        added++
      }
      sources.value.push({ name: f.name, count: added, dupes })
    } catch (err) {
      sources.value.push({ name: f.name, count: 0, dupes: 0, error: String(err) })
    }
  }
  busy.value = false
  input.value = ''
}

const bySubject = computed(() => {
  const m: Record<string, number> = {}
  for (const q of questions.value) m[q.subject || 'General'] = (m[q.subject || 'General'] || 0) + 1
  return Object.entries(m).sort((a, b) => b[1] - a[1])
})

async function openInReview() {
  if (!mergedPaper.value) return
  const plain = JSON.parse(JSON.stringify(mergedPaper.value))
  localStorage.setItem('rpdf2cbt-review', JSON.stringify(plain))
  await getDB().papers.put({ id: 'review', paper: plain, updatedAt: Date.now() }).catch(() => {})
  router.push('/review')
}

function download() {
  if (!mergedPaper.value) return
  const blob = new Blob([JSON.stringify(mergedPaper.value, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `rankify-question-bank-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1200)
}

function reset() {
  questions.value = []
  sources.value = []
}
</script>

<template>
  <div class="min-h-screen bg-paper text-ink font-sans pt-28 pb-16">
    <AppNav />
    <div class="max-w-3xl mx-auto px-5">
      <button class="text-sm font-medium text-ink/50 hover:text-ink transition-colors" @click="router.push('/extract')">{{ t('common.backHome') }}</button>

      <div class="mt-5 flex items-center gap-2">
        <span class="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-ink/10 bg-white text-[13px] font-semibold text-ink/70">
          <span class="h-2 w-2 rounded-full bg-hlblue"></span>{{ t('bank.badge') }}
        </span>
      </div>
      <h1 class="text-4xl md:text-5xl font-display font-extrabold tracking-tight mt-3">{{ t('bank.title') }}</h1>
      <p class="text-ink/60 mt-2 max-w-xl text-[16px] leading-relaxed">{{ t('bank.sub') }}</p>

      <label class="mt-8 block rounded-2xl border-2 border-dashed border-ink/15 bg-white/60 p-8 text-center cursor-pointer hover:border-pen/50 hover:bg-pen/[0.03] transition-colors">
        <input type="file" accept="application/json,.json" multiple class="hidden" @change="onFiles" />
        <div class="text-3xl">🗂️</div>
        <div class="mt-2 font-display font-bold text-lg">{{ busy ? t('bank.reading') : t('bank.choose') }}</div>
        <div class="mt-1 text-xs text-ink/45 font-mono">{{ t('bank.chooseHint') }}</div>
      </label>

      <div v-if="sources.length" class="mt-5 rounded-2xl bg-white ring-1 ring-ink/[0.06] p-4">
        <div class="font-mono text-[10px] font-bold tracking-wider text-ink/45 mb-2">{{ t('bank.files') }}</div>
        <ul class="space-y-1.5">
          <li v-for="s in sources" :key="s.name" class="flex items-start gap-2 text-[13px]">
            <span class="min-w-0 break-all flex-1">{{ s.name }}</span>
            <span v-if="s.error" class="text-redmargin shrink-0">{{ s.error }}</span>
            <span v-else class="text-ink/50 shrink-0 font-mono">+{{ s.count }}<template v-if="s.dupes"> · {{ s.dupes }} ×</template></span>
          </li>
        </ul>
      </div>

      <div v-if="questions.length" class="mt-5 rounded-2xl bg-white p-5 ring-1 ring-ink/[0.06] shadow-[0_14px_40px_-18px_rgba(35,32,58,0.28)]">
        <div class="flex flex-wrap items-baseline gap-2">
          <div class="font-display font-extrabold text-3xl">{{ questions.length }}</div>
          <div class="text-sm text-ink/55">{{ t('bank.merged') }}</div>
        </div>
        <div class="mt-3 flex flex-wrap gap-1.5">
          <span v-for="[s, n] in bySubject" :key="s" class="px-2.5 py-1 rounded-full bg-paper border border-ink/10 text-[11px] font-semibold text-ink/60">{{ s }} · {{ n }}</span>
        </div>
        <div class="mt-4 flex flex-wrap gap-2">
          <button class="min-h-[44px] px-5 py-2.5 rounded-xl bg-pen text-white text-sm font-bold" @click="openInReview">{{ t('bank.open') }} →</button>
          <button class="min-h-[44px] px-4 py-2.5 rounded-xl border-2 border-ink/12 text-sm font-semibold text-ink/70 hover:text-ink" @click="download">{{ t('bank.download') }}</button>
          <button class="min-h-[44px] px-4 py-2.5 rounded-xl border-2 border-ink/12 text-sm font-semibold text-ink/70 hover:text-ink" @click="reset">{{ t('bank.reset') }}</button>
        </div>
      </div>
    </div>
  </div>
</template>
