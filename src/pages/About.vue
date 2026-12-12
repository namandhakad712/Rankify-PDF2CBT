<script setup lang="ts">
import { onMounted, onBeforeUnmount } from 'vue'
import AppNav from '@/components/AppNav.vue'
import { useHead } from "@vueuse/head"
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'
import { t } from '@/lib/i18n'
import { SKILL_URL } from '@/config/links'

gsap.registerPlugin(ScrollTrigger, SplitText)
useHead(() => ({ title: t("about.docTitle") + " — Rankify PDF2CBT" }))

let ctx: gsap.Context | null = null

onMounted(() => {
  ctx = gsap.context(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return

    // Hero entrance
    gsap.from('.about-eyebrow', { y: 20, opacity: 0, duration: 0.6, ease: 'power3.out' })
    gsap.from('.about-title', { y: 40, opacity: 0, duration: 0.8, delay: 0.1, ease: 'power4.out' })
    gsap.from('.about-sub', { y: 20, opacity: 0, duration: 0.7, delay: 0.25, ease: 'power3.out' })

    // Highlighter sweep on title
    const hl = document.querySelector('.about-title .hl-bg')
    if (hl) {
      gsap.fromTo(hl, { scaleX: 0 }, {
        scaleX: 1, duration: 0.6, ease: 'power3.inOut',
        scrollTrigger: { trigger: hl.parentElement, start: 'top 85%', once: true }
      })
    }

    // Staggered card entrance
    ScrollTrigger.batch('.about-card', {
      onEnter: batch => gsap.from(batch, { y: 40, opacity: 0, duration: 0.7, stagger: 0.1, ease: 'power3.out' }),
      start: 'top 90%',
      once: true
    })

    // Signoff text
    gsap.from('.about-signoff', { y: 20, opacity: 0, duration: 0.6, ease: 'power2.out',
      scrollTrigger: { trigger: '.about-signoff', start: 'top 90%', once: true }
    })
  })
})

onBeforeUnmount(() => { ctx?.revert() })
</script>

<template>
  <div class="min-h-screen bg-paper text-ink font-sans pt-24 lg:pt-28 pb-16 overflow-x-hidden">
    <AppNav />
    <div class="max-w-3xl mx-auto px-5 min-w-0">
      <a href="/" class="inline-flex min-h-[40px] items-center text-sm font-medium text-ink/50 hover:text-ink transition-colors">{{ t('common.backHome') }}</a>

      <div class="font-mono text-[11px] uppercase tracking-[0.3em] text-ink/45 mb-2 mt-4 break-words about-eyebrow">{{ t('about.eyebrow') }}</div>
      <h1 class="text-3xl lg:text-4xl md:text-6xl font-display font-extrabold tracking-tight break-words about-title">{{ t('about.h1a') }}<span class="relative inline-block">{{ t('about.h1b') }}<span class="absolute inset-x-[-4px] inset-y-[16%] -z-10 rounded-sm bg-hlyellow hl-bg"></span></span>{{ t('about.h1c') }}</h1>
      <p class="mt-4 text-[15px] lg:text-[16px] text-ink/60 leading-relaxed max-w-xl break-words about-sub">{{ t('about.sub') }}</p>

      <div class="mt-8 lg:mt-10 grid gap-6">
        <div class="about-card relative rounded-lg bg-white p-4 lg:p-7 shadow-[0_14px_40px_-18px_rgba(35,32,58,0.28)] ring-1 ring-ink/[0.06] overflow-hidden" style="transform: rotate(-0.4deg)">
          <div class="tape" aria-hidden="true"></div>
          <h2 class="font-display font-bold text-lg lg:text-xl tracking-tight break-words">{{ t('about.q1.title') }}</h2>
          <p class="mt-2 text-[15px] text-ink/65 leading-relaxed break-words">{{ t('about.q1.a') }}<a :href="SKILL_URL" target="_blank" rel="noopener" class="text-pen underline decoration-wavy underline-offset-2 break-all">skill JSON paste</a> · <a href="https://chatgpt.com" target="_blank" rel="noopener" class="text-pen underline decoration-wavy underline-offset-2">ChatGPT</a>{{ t('about.q1.b') }}</p>
        </div>

        <div class="about-card relative rounded-lg bg-white p-4 lg:p-7 shadow-[0_14px_40px_-18px_rgba(35,32,58,0.28)] ring-1 ring-ink/[0.06] overflow-hidden" style="transform: rotate(0.4deg)">
          <div class="tape" aria-hidden="true"></div>
          <h2 class="font-display font-bold text-lg lg:text-xl tracking-tight break-words">{{ t('about.q2.title') }}</h2>
          <p class="mt-2 text-[15px] text-ink/65 leading-relaxed break-words">{{ t('about.q2.a') }}{{ t('about.q2.b') }}</p>
        </div>

        <div class="about-card relative rounded-lg bg-white p-4 lg:p-7 shadow-[0_14px_40px_-18px_rgba(35,32,58,0.28)] ring-1 ring-ink/[0.06] overflow-hidden" style="transform: rotate(-0.3deg)">
          <div class="tape" aria-hidden="true"></div>
          <h2 class="font-display font-bold text-lg lg:text-xl tracking-tight break-words">{{ t('about.q3.title') }}</h2>
          <p class="mt-2 text-[15px] text-ink/65 leading-relaxed break-words">{{ t('about.q3.a') }}</p>
        </div>

        <div class="about-card relative rounded-lg bg-white p-4 lg:p-7 shadow-[0_14px_40px_-18px_rgba(35,32,58,0.28)] ring-1 ring-ink/[0.06] overflow-hidden" style="transform: rotate(0.5deg)">
          <div class="tape" aria-hidden="true"></div>
          <h2 class="font-display font-bold text-lg lg:text-xl tracking-tight break-words">{{ t('about.q4.title') }}</h2>
          <p class="mt-2 text-[15px] text-ink/65 leading-relaxed break-words">{{ t('about.q4.a') }}<a href="https://github.com/sponsors/namandhakad712" target="_blank" class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-ink text-white text-xs font-bold hover:bg-ink/90 transition-colors">♥ GitHub Sponsors</a>{{ t('about.q4.b') }}<a href="https://polyformproject.org/licenses/noncommercial/1.0.0" class="text-pen underline decoration-wavy underline-offset-2 break-all">PolyForm Noncommercial 1.0.0</a>{{ t('about.q4.c') }}</p>
          <p class="mt-3 text-xs text-ink/45">Open on <a href="https://github.com/namandhakad712/Rankify-PDF2CBT" class="text-pen underline">GitHub</a> · Built with Vite + Vue + Tailwind + Dexie + pdfjs-dist.</p>
        </div>
      </div>

      <p class="mt-10 font-hand text-xl lg:text-2xl text-ink/50 -rotate-1 break-words about-signoff">{{ t('about.signoff') }}</p>
    </div>
  </div>
</template>

<style scoped>
.tape {
  position: absolute;
  top: -26px;
  left: 50%;
  width: 260px;
  height: 66px;
  max-width: 92%;
  transform: translateX(-50%) rotate(-1.8deg);
  background: url('/images/notebook/tape-washi.webp') center/contain no-repeat;
  filter: drop-shadow(0 4px 10px rgba(35,32,58,0.12));
}
@media (max-width: 390px) {
  .tape { width: 190px; height: 50px; top: -20px; }
}
</style>
