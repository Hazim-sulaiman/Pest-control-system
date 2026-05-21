// =============================================================================
// i18n — react-i18next initialisation
//
// Reads the previously-persisted language from localStorage ('phc-lang').
// Default language: 'ar'.  Fallback: 'en' (shows English when a key is
// missing from the Arabic file).
//
// Import this module once (in Providers.tsx) to trigger the side effect.
// All components use useTranslation() — no I18nextProvider prop-drilling needed
// because initReactI18next registers i18n globally.
// =============================================================================

import i18n             from 'i18next'
import { initReactI18next } from 'react-i18next'

import ar from './locales/ar.json'
import en from './locales/en.json'

// Read persisted preference; default to Arabic
const savedLang = (localStorage.getItem('phc-lang') as 'ar' | 'en') ?? 'ar'

// Apply direction immediately — before React renders — so there's no flash
document.documentElement.dir  = savedLang === 'ar' ? 'rtl' : 'ltr'
document.documentElement.lang = savedLang

i18n
  .use(initReactI18next)
  .init({
    resources: {
      ar: { translation: ar },
      en: { translation: en },
    },
    lng:         savedLang,
    fallbackLng: 'en',          // show English when Arabic key is missing
    interpolation: {
      escapeValue: false,        // React already escapes output
    },
  })

export default i18n
