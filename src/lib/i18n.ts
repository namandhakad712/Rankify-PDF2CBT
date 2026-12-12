import { ref } from 'vue'
import en from './locales/en'

export type Locale = 'en' | 'hi' | 'hinglish'
type Dict = Record<string, string>

const LOCALES: Locale[] = ['en', 'hi', 'hinglish']

function initial(): Locale {
  const saved = localStorage.getItem('rankify-locale') as Locale | null
  return saved && LOCALES.includes(saved) ? saved : 'en'
}

// English ships in the main bundle; hi/hinglish are lazy chunks so an
// English-only visitor never downloads ~70 kB of translations.
const dicts: Record<Locale, Dict> = { en, hi: {}, hinglish: {} }
const loaded = new Set<Locale>(['en'])
const dictVersion = ref(0)

async function loadLocale(l: Locale): Promise<void> {
  if (l === 'en' || loaded.has(l)) return
  try {
    const mod = l === 'hi' ? await import('./locales/hi') : await import('./locales/hinglish')
    dicts[l] = mod.default
    loaded.add(l)
    dictVersion.value++
  } catch { /* keep English */ }
}

export const locale = ref<Locale>(initial())
void loadLocale(initial())

export function setLocale(l: Locale): void {
  locale.value = l
  localStorage.setItem('rankify-locale', l)
  void loadLocale(l)
}

/** Translate a key in the active locale; falls back to English, then the raw key. */
export function t(key: string): string {
  void dictVersion.value // re-render when a lazy locale finishes loading
  return dicts[locale.value][key] ?? dicts.en[key] ?? key
}
