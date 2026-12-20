import { createInstance } from 'i18next'
import { initReactI18next } from 'react-i18next'
import { en, hi, gu } from './messages'
import { extra } from './extra'

export const i18n = createInstance()
void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: { ...en, ...extra.en } },
    hi: { translation: { ...hi, ...extra.hi } },
    gu: { translation: { ...gu, ...extra.gu } },
  },
  lng: 'en',
  fallbackLng: 'en',
  initAsync: false,
  interpolation: { escapeValue: false },
})
