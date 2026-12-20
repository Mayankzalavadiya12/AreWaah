import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { Icon } from './Icon'
import logo from '../assets/logo.png'
import { emulatorMode } from '../services/firebase'
import type { Language } from '../locales/messages'

export function Brand() {
  return <Link to="/" className="brand" aria-label="AreyWaah home"><img src={logo} alt="AreyWaah" /></Link>
}
export function Layout() {
  const { t, language, setLanguage, user } = useApp()
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const { pathname } = useLocation()
  const close = () => setMenuOpen(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  return <div className="app-shell">
    <a href="#main" className="skip-link">{t('skip')}</a>
    {emulatorMode && <div className="emulator-banner">{t('localMode')}</div>}
    <header className={`site-header ${scrolled ? 'is-scrolled' : ''}`}>
      <div className="header-inner">
        <div onClick={close}><Brand /></div>
        <nav className={`main-nav ${menuOpen ? 'is-open' : ''}`} aria-label="Main navigation" key={pathname}>
          <NavLink to="/" end onClick={close}>{t('home')}</NavLink>
          <Link to="/#how-it-works" onClick={close}>{t('how')}</Link>
          <NavLink to="/business" onClick={close}>{t('business')}</NavLink>
          <Link className="mobile-signin" to={user ? '/dashboard' : '/login'} onClick={close}>{t(user ? 'dashboard' : 'signIn')}</Link>
        </nav>
        <div className="header-actions">
          <label className="language-select"><Icon name="globe" size={17} /><span className="sr-only">{t('language')}</span>
            <select value={language} onChange={e => setLanguage(e.target.value as Language)}>
              <option value="en">English</option><option value="hi">हिन्दी</option><option value="gu">ગુજરાતી</option>
            </select>
          </label>
          <Link className="header-login" to={user ? '/dashboard' : '/login'}>{t(user ? 'dashboard' : 'signIn')} <Icon name="upRight" size={15} /></Link>
          <button className="menu-toggle" type="button" aria-label={t('menu')} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><Icon name={menuOpen ? 'close' : 'menu'} /></button>
        </div>
      </div>
    </header>
    <main id="main"><div className="page-transition" key={pathname}><Outlet /></div></main>
    <footer className="site-footer">
      <div className="footer-inner"><div><Brand /><p>{t('footer')}</p></div>
        <div className="footer-links"><Link to="/privacy">{t('privacy')}</Link><Link to="/terms">{t('terms')}</Link><Link to="/help">{t('help')}</Link><Link to="/business">{t('business')}</Link></div>
      </div>
      <div className="footer-note">© {new Date().getFullYear()} AreyWaah · {t('visual')}</div>
    </footer>
  </div>
}
export function PageHeading({ eyebrow, title, description }: { eyebrow?: string; title: string; description?: string }) {
  return <div className="page-heading">{eyebrow && <div className="eyebrow"><span />{eyebrow}</div>}<h1>{title}</h1>{description && <p>{description}</p>}</div>
}
export function Notice({ children, tone = 'info' }: { children: React.ReactNode; tone?: 'info' | 'error' | 'success' }) {
  return <div role={tone === 'error' ? 'alert' : 'status'} className={`notice notice-${tone}`}>{children}</div>
}
