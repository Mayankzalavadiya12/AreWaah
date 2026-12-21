import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { readActivity } from '../services/activity'
import { onIdTokenChanged, type User } from 'firebase/auth'
import { firebaseReady, firebaseServices } from '../services/firebase'
import { type Language, type MessageKey } from '../locales/messages'
import { type ExtraKey } from '../locales/extra'
import { useTranslation } from 'react-i18next'
import { i18n } from '../locales/i18n'

type AppState = {
  language: Language
  setLanguage: (language: Language) => void
  t: (key: MessageKey | ExtraKey) => string
  user: User | null
  authLoading: boolean
  merchant: boolean
}
const Context = createContext<AppState | null>(null)
export function AppProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('areywaah-language')
      return saved === 'hi' || saved === 'gu' ? saved : 'en'
    } catch { return 'en' }
  })
  const { t: translate } = useTranslation('translation', { i18n, lng: language })
  const [user, setUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(firebaseReady)
  const [merchant, setMerchant] = useState(false)
  useEffect(() => {
    document.documentElement.lang = language
    try { localStorage.setItem('areywaah-language', language) } catch { /* Storage may be blocked. */ }
  }, [language])
  useEffect(() => {
    if (!firebaseReady) return
    let active = true
    const unsubscribe = onIdTokenChanged(firebaseServices().auth, async current => {
      if (!active) return
      if (current) void readActivity(current).catch(() => {})
      setUser(current)
      setMerchant(false)
      try {
        const token = current ? await current.getIdTokenResult() : null
        if (active && token && firebaseServices().auth.currentUser === current) setMerchant(token.claims.merchant === true)
      } catch { /* Treat unavailable claims as unapproved. */ }
      if (active) setAuthLoading(false)
    }, () => { if (active) setAuthLoading(false) })
    return () => { active = false; unsubscribe() }
  }, [])
  return <Context.Provider value={{ language, setLanguage, t: key => translate(key), user, authLoading, merchant }}>{children}</Context.Provider>
}
export function useApp() {
  const context = useContext(Context)
  if (!context) throw new Error('AppProvider is required.')
  return context
}
