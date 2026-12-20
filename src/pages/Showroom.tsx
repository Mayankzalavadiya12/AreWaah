import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { Notice } from '../components/Layout'
import { TryRoom } from './TryRoom'

export function Showroom() {
  const { t } = useApp()
  const { slug } = useParams()
  const { state } = useLocation()
  const [session, setSession] = useState(0)
  const [error, setError] = useState(false)
  const [warning, setWarning] = useState(false)
  const [activity, setActivity] = useState(0)
  // Slides are supplied by the merchant dashboard. Each link is still read
  // individually under the public link rules.
  const slides: string[] = Array.isArray(state?.slides)
    ? [...new Set<string>((state.slides as unknown[]).filter((s): s is string => typeof s === 'string' && /^[a-f0-9]{40}$/.test(s)))].slice(0, 100)
    : []
  const index = slug ? slides.indexOf(slug) : -1
  useEffect(() => {
    const timer = window.setTimeout(() => setWarning(true), 5 * 60 * 1000)
    const touch = () => { if (!warning) setActivity(v => v + 1) }
    window.addEventListener('pointerdown', touch)
    window.addEventListener('keydown', touch)
    return () => { window.clearTimeout(timer); window.removeEventListener('pointerdown', touch); window.removeEventListener('keydown', touch) }
  }, [activity, warning, session])
  useEffect(() => {
    if (!warning) return
    const timer = window.setTimeout(() => { setSession(v => v + 1); setWarning(false) }, 30 * 1000)
    return () => window.clearTimeout(timer)
  }, [warning])
  async function fullscreen() {
    try {
      if (!document.documentElement.requestFullscreen) throw new Error('Fullscreen unavailable')
      await document.documentElement.requestFullscreen()
      setError(false)
    } catch { setError(true) }
  }
  function reset() {
    if (window.confirm(t('confirmReset'))) { setSession(value => value + 1); setWarning(false) }
  }
  return <div className="showroom">
    <div className="showroom-toolbar content-wrap">
      <div><h2>{t('showroom')}</h2><p className="muted">{t('showroomHelp')}</p></div>
      <div className="inline-actions">
        <button className="button button-outline" onClick={() => void fullscreen()}>{t('fullscreen')}</button>
        <button className="button button-primary" onClick={reset}>{t('resetSession')}</button>
      </div>
      {index >= 0 && slides.length > 1 && <nav className="inline-actions" aria-label={t('garment')}>
        <Link className="button button-outline" state={{ slides }} to={`/showroom/${slides[(index + slides.length - 1) % slides.length]}`}>{t('previous')}</Link>
        <Link className="button button-outline" state={{ slides }} to={`/showroom/${slides[(index + 1) % slides.length]}`}>{t('next')}</Link>
      </nav>}
      {warning && <div className="inline-actions" role="alert"><p>{t('idleWarning')}</p>
        <button className="button button-outline" onClick={() => { setWarning(false); setActivity(v => v + 1) }}>{t('keepSession')}</button></div>}
      {error && <Notice tone="error">{t('error')}</Notice>}
    </div>
    <div className="page-transition" key={`${slug || 'personal'}-${session}`}>
      <TryRoom />
    </div>
  </div>
}
