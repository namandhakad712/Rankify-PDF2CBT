<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { t } from '@/lib/i18n'

// Promo for the sibling site. Dismissible, rotation respects reduced-motion.
const DISMISS_KEY = 'rpdf2cbt-promo-dismissed'
const PROMO_URL = 'https://rankify.qzz.io/?utm_source=rankify-pdf2cbt&utm_medium=banner&utm_campaign=jee-neet-pyq'

const dismissed = ref(false)
try { dismissed.value = localStorage.getItem(DISMISS_KEY) === '1' } catch {}

const slides = computed(() => [t('promo.a'), t('promo.b'), t('promo.c')])
const slide = ref(0)
let rot: number | null = null

onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  rot = window.setInterval(() => { slide.value = (slide.value + 1) % 3 }, 5200)
})
onBeforeUnmount(() => { if (rot) clearInterval(rot) })

function dismiss() {
  dismissed.value = true
  try { localStorage.setItem(DISMISS_KEY, '1') } catch {}
}
</script>

<template>
  <aside v-if="!dismissed" class="relative overflow-hidden border-y-2 border-ink/[0.09] bg-ink text-paper">
    <!-- highlighter smears, notebook-tape energy on a dark strip -->
    <div class="pointer-events-none absolute inset-0 opacity-[0.5]" aria-hidden="true">
      <span class="absolute -left-10 top-1/2 h-24 w-56 -translate-y-1/2 rounded-full bg-hlyellow/25 blur-2xl"></span>
      <span class="absolute right-8 -top-10 h-32 w-32 rounded-full bg-hlpink/20 blur-2xl"></span>
      <span class="absolute right-1/3 bottom-0 h-20 w-40 rounded-full bg-hlblue/20 blur-2xl"></span>
    </div>

    <div class="relative max-w-6xl mx-auto px-5 py-5 lg:py-6 flex flex-col lg:flex-row lg:items-center gap-4 lg:gap-8">
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-mono text-[10px] font-bold tracking-[0.28em] uppercase text-hlyellow">{{ t('promo.eyebrow') }}</span>
          <span class="hidden sm:inline h-1 w-1 rounded-full bg-paper/30"></span>
          <span class="font-mono text-[10px] tracking-wide text-paper/45">rankify.qzz.io</span>
        </div>
        <h2 class="mt-1.5 font-display font-extrabold tracking-tight text-2xl lg:text-[28px] leading-tight">
          {{ t('promo.title') }}
        </h2>
        <p class="mt-1 text-[13px] lg:text-sm text-paper/70 leading-snug min-h-[2.5em] max-w-2xl">
          {{ slides[slide] }}
        </p>
      </div>

      <div class="flex items-center gap-3 shrink-0">
        <a
          :href="PROMO_URL"
          target="_blank"
          rel="noopener"
          class="inline-flex items-center gap-2 rounded-xl bg-hlyellow px-5 py-3 text-sm font-extrabold text-ink shadow-[0_10px_25px_-12px_rgba(255,216,77,0.7)] transition-transform hover:-translate-y-0.5"
        >
          {{ t('promo.cta') }}
          <span aria-hidden="true">→</span>
        </a>
        <button class="text-paper/40 hover:text-paper/80 text-lg leading-none p-1" :title="t('promo.dismiss')" :aria-label="t('promo.dismiss')" @click="dismiss">✕</button>
      </div>
    </div>

    <div class="relative border-t border-paper/[0.08]">
      <div class="max-w-6xl mx-auto px-5 py-2 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[10px] tracking-wide text-paper/40">
        <span>✓ {{ t('promo.tag1') }}</span>
        <span>✓ {{ t('promo.tag2') }}</span>
        <span>✓ {{ t('promo.tag3') }}</span>
      </div>
    </div>
  </aside>
</template>
