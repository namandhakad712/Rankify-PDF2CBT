<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

// Deliberately NOT the notebook design system — this is the sister site's
// purple/white language so it reads as an ad, not as part of Rankify.
const URL = 'https://rankify.qzz.io/?utm_source=rankify-pdf2cbt&utm_medium=popup&utm_campaign=jee-neet'
const KEY = 'rpdf2cbt-qzz-popup'
const MAX_PER_DAY = 2

const open = ref(false)
let ready: number | null = null
let rot: number | null = null

type Seen = { day: string; count: number }
function today() { return new Date().toISOString().slice(0, 10) }
function loadSeen(): Seen {
  try { return JSON.parse(localStorage.getItem(KEY) || '{"day":"","count":0}') as Seen } catch { return { day: '', count: 0 } }
}
function markSeen() {
  const s = loadSeen()
  const day = today()
  const count = s.day === day ? s.count + 1 : 1
  try { localStorage.setItem(KEY, JSON.stringify({ day, count })) } catch {}
}

const lines = [
  'JEE/NEET toppers don’t scroll PDFs. They sit CBTs.',
  'Your PDF is not a mock test. Yet.',
  'NTA won’t scroll a PDF for you.',
  'Free JEE/NEET mocks. Timer, palette, negative marking.',
  'One CBT a day beats ten PDFs a week.',
]
const line = ref(0)

onMounted(() => {
  const seen = loadSeen()
  const count = seen.day === today() ? seen.count : 0
  if (count >= MAX_PER_DAY) return
  ready = window.setTimeout(() => { open.value = true; markSeen() }, 1200)
  rot = window.setInterval(() => { line.value = (line.value + 1) % lines.length }, 3800)
})
onBeforeUnmount(() => {
  if (ready) clearTimeout(ready)
  if (rot) clearInterval(rot)
})
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-[300] grid place-items-center p-4" style="background: rgba(23, 12, 48, 0.55); backdrop-filter: blur(6px);" @click.self="open = false">
      <div
        class="relative w-full max-w-md overflow-hidden rounded-3xl shadow-2xl"
        style="background: linear-gradient(160deg, #ffffff 0%, #f6f1ff 55%, #ede4ff 100%); color: #241b3d; font-family: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif;"
        role="dialog" aria-modal="true" aria-label="Free JEE NEET CBT mocks"
      >
        <div class="pointer-events-none absolute inset-0" aria-hidden="true">
          <span class="absolute -right-10 -top-12 h-40 w-40 rounded-full" style="background: radial-gradient(circle, rgba(139,92,246,.35), transparent 70%);"></span>
          <span class="absolute -left-12 bottom-10 h-36 w-36 rounded-full" style="background: radial-gradient(circle, rgba(167,139,250,.32), transparent 70%);"></span>
        </div>

        <div class="relative p-6 sm:p-7">
          <div class="flex items-center justify-between gap-3">
            <span class="inline-flex items-center gap-2 rounded-full px-3 py-1 text-[10px] font-bold tracking-[0.18em] uppercase" style="background: rgba(109,40,217,.10); color: #6d28d9;">
              rankify.qzz.io
            </span>
            <button class="h-8 w-8 grid place-items-center rounded-full transition-colors" style="color: rgba(36,27,61,.45)" aria-label="Close" @click="open = false">✕</button>
          </div>

          <h2 class="mt-4 text-[26px] leading-[1.15] font-extrabold tracking-tight" style="font-family: ui-sans-serif, system-ui, sans-serif;">
            Crack JEE &amp; NEET with
            <span style="background: linear-gradient(90deg,#7c3aed,#a855f7); -webkit-background-clip: text; background-clip: text; color: transparent;">exact CBT</span>
            practice.
          </h2>

          <p class="mt-2 text-[13px] leading-relaxed" style="color: rgba(36,27,61,.68); min-height: 2.6em;">
            {{ lines[line] }}
          </p>

          <div class="mt-4 grid grid-cols-2 gap-2">
            <div class="rounded-xl px-3 py-2" style="background: rgba(255,255,255,.75); border: 1px solid rgba(109,40,217,.12);">
              <div class="text-[10px] font-bold uppercase tracking-wider" style="color:#8b5cf6;">Free</div>
              <div class="text-[12px] font-semibold mt-0.5">JEE / NEET papers</div>
            </div>
            <div class="rounded-xl px-3 py-2" style="background: rgba(255,255,255,.75); border: 1px solid rgba(109,40,217,.12);">
              <div class="text-[10px] font-bold uppercase tracking-wider" style="color:#8b5cf6;">NTA-style</div>
              <div class="text-[12px] font-semibold mt-0.5">timer · palette · −½</div>
            </div>
          </div>

          <a
            :href="URL" target="_blank" rel="noopener"
            class="mt-5 flex items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-[14px] font-bold text-white transition-transform hover:-translate-y-0.5"
            style="background: linear-gradient(90deg,#7c3aed,#a855f7); box-shadow: 0 14px 30px -14px rgba(124,58,237,.75);"
          >
            Start a free JEE/NEET mock →
          </a>

          <button class="mt-3 w-full text-[11px] font-semibold" style="color: rgba(36,27,61,.38)" @click="open = false">
            I’ll grind PDFs for now
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
