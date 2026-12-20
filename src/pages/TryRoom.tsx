import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { ImagePicker, useSelectedImage } from '../components/ImagePicker'
import { Notice, PageHeading } from '../components/Layout'
import { Icon } from '../components/Icon'
import { categories, garmentTypes, isCategory, stylesByType, type GarmentCategory, type GarmentType, type PublicTrial } from '../models/catalog'
import { styleLabels } from '../models/styleLabels'
import { firebaseReady } from '../services/firebase'
import { displayImageUrl, getPublicContact, getPublicTrial } from '../services/catalog'
import { generatePreview, getCapabilities, type Capabilities } from '../services/tryOn'

export function TryRoom() {
  const { slug } = useParams()
  const { t } = useApp()
  const [trial, setTrial] = useState<PublicTrial | null>(null)
  const [loading, setLoading] = useState(Boolean(slug))
  const [garment, setGarment] = useSelectedImage()
  const [person, setPerson] = useSelectedImage()
  const [pallu, setPallu] = useSelectedImage()
  const [blouse, setBlouse] = useSelectedImage()
  const [contact, setContact] = useState<string | null>(null)
  const [neckline, setNeckline] = useState('round')
  const [sleeve, setSleeve] = useState('short')
  const [type, setType] = useState<GarmentType>('ready-made')
  const [style, setStyle] = useState('Standard')
  const [category, setCategory] = useState<GarmentCategory | ''>('')
  const [capabilities, setCapabilities] = useState<Capabilities>({ enabled: false, categories: [] })
  const controller = useRef<AbortController | null>(null)
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState('')
  const [view, setView] = useState<'before' | 'after'>('after')
  useEffect(() => {
    const abort = new AbortController()
    void getCapabilities(abort.signal).then(data => { if (!abort.signal.aborted) setCapabilities(data) })
    return () => { abort.abort(); controller.current?.abort() }
  }, [])
  useEffect(() => () => { if (result.startsWith('blob:')) URL.revokeObjectURL(result) }, [result])
  useEffect(() => {
    let active = true
    setTrial(null); setContact(null)
    setLoading(Boolean(slug))
    if (!slug || !firebaseReady) { setLoading(false); return }
    void getPublicContact(slug).then(phone => { if (active) setContact(phone) })
    void getPublicTrial(slug).then(data => {
      if (active && data) { setTrial(data); setType(data.type); setStyle(data.styles[0]); setCategory(isCategory(data.category) ? data.category : '') }
    }).catch(() => { /* An inaccessible link remains unavailable. */ }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [slug])
  function resetResult() { setResult(''); setError('') }
  async function generate() {
    if (!person || (!slug && !garment) || !consent || !capabilities.enabled || !firebaseReady || !category) return
    setBusy(true); resetResult()
    const abort = new AbortController()
    controller.current = abort
    try {
      const image = await generatePreview({ person: person.blob, garment: slug ? undefined : garment?.blob, slug, type, style, category, neckline, sleeve, pallu: pallu?.blob, blouse: blouse?.blob, consent, signal: abort.signal })
      if (abort.signal.aborted) URL.revokeObjectURL(image)
      else { setResult(image); setView('after') }
    } catch (e) {
      if (!abort.signal.aborted) {
        const code = e instanceof Error ? e.message : ''
        setError(code === 'QUOTA_EXHAUSTED' || code === 'ENGINE_BUSY' ? t('quotaError') :
          code === 'LINK_REVOKED' ? t('missingText') :
          code === 'UNSUPPORTED_STYLE' ? t('unsupportedStyle') :
          ['MASK_UNCERTAIN', 'ALIGNMENT_FAILED', 'FACE_PIXEL_CHECK_FAILED'].includes(code) ? t('safetyError') :
          code === 'INVALID_PHOTO' ? t('imageError') : t('error'))
      }
    }
    finally { setBusy(false) }
  }
  if (loading) return <div className="content-wrap"><Notice>{t('linkLoading')}</Notice></div>
  if (slug && !trial) return <div className="content-wrap narrow"><PageHeading title={t('missing')} description={t('missingText')} /><Link to="/" className="button button-outline">{t('back')}</Link></div>
  const styles = trial?.styles || stylesByType[type]
  const supported = capabilities.enabled && type === 'ready-made' && isCategory(category) && capabilities.categories.includes(category)
  const ready = Boolean(person && (slug ? trial : garment) && consent && firebaseReady && supported)
  return <div className="content-wrap">
    <PageHeading eyebrow={t('tagline')} title={trial?.title || t('tryTitle')} description={trial ? trial.shopName : t('tryDesc')} />
    <fieldset className="workspace-grid workspace-fieldset" disabled={busy}>
      <section className="panel">
        <div className="panel-head"><span className="panel-step-badge">01 · {t('step1')}</span></div>
        {trial ? <div className="image-picker"><h3>{t('garment')}</h3><div className="upload-zone has-image"><img src={displayImageUrl(trial.imageUrl)} alt={trial.title} /></div></div> :
          <ImagePicker label={t('garment')} image={garment} onChange={v => { setGarment(v); resetResult() }} />}
        {trial && <div className="inline-actions">
          {trial.palluImageUrl && <img className="reference-thumb" src={displayImageUrl(trial.palluImageUrl)} alt={t('pallu')} />}
          {trial.blouseImageUrl && <img className="reference-thumb" src={displayImageUrl(trial.blouseImageUrl)} alt={t('blouse')} />}
        </div>}
        {!trial && <label className="field">{t('garmentType')}
          <select value={type} onChange={e => { const value = e.target.value as GarmentType; setType(value); setStyle(stylesByType[value][0]); resetResult() }}>
            {garmentTypes.map(v => <option key={v} value={v}>{t(v === 'ready-made' ? 'ready' : v)}</option>)}
          </select>
        </label>}
        {type === 'ready-made' && !slug && <label className="field">{t('category')}
          <select value={category} onChange={e => { setCategory(isCategory(e.target.value) ? e.target.value : ''); resetResult() }}>
            <option value="">{t('selectCategory')}</option>
            {categories.map(c => <option key={c} value={c}>{t(c === 'one-pieces' ? 'onePieces' : c)}</option>)}
          </select>
        </label>}
        <label className="field">{t('style')}
          <select value={style} onChange={e => { setStyle(e.target.value); resetResult() }}>
            {styles.map(v => <option key={v} value={v}>{styleLabels[v] ? t(styleLabels[v]) : v}</option>)}
          </select>
        </label>
        {type === 'saree' && !slug && <><ImagePicker label={t('pallu')} image={pallu} onChange={setPallu} />
          <ImagePicker label={t('blouse')} image={blouse} onChange={setBlouse} /></>}
        {(type === 'saree' || type === 'fabric') && <>
          <label className="field">{t('neckline')}<select value={neckline} onChange={e => { setNeckline(e.target.value); resetResult() }}>
            {(type === 'saree' ? ['round', 'vNeck', 'boat', 'high'] : ['round', 'vNeck', 'formal', 'mandarin']).map(v => <option key={v} value={v}>{t(v as 'round' | 'vNeck' | 'boat' | 'high' | 'formal' | 'mandarin')}</option>)}
          </select></label>
          <label className="field">{t('sleeve')}<select value={sleeve} onChange={e => { setSleeve(e.target.value); resetResult() }}>
            {(['short', 'half', 'full'] as const).map(v => <option key={v} value={v}>{t(v)}</option>)}
          </select></label>
        </>}
      </section>
      <section className="panel">
        <div className="panel-head"><span className="panel-step-badge">02 · {t('step2')}</span></div>
        <ImagePicker label={t('person')} image={person} camera onChange={v => { setPerson(v); resetResult() }} />
        <p className="muted">{t('personHint')}</p>
        <label className="check-field"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />{t('consent')}</label>
        <Link className="inline-link" to="/privacy">{t('photoPrivacy')}</Link>
        {(!capabilities.enabled || !firebaseReady) && <Notice>{t('unavailable')}</Notice>}
        {capabilities.enabled && !supported && <Notice>{t('unsupportedStyle')}</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
        <button type="button" className="button button-primary full-width" disabled={!ready || busy} onClick={() => void generate()}>
          {busy && <span className="spinner" aria-hidden="true" />}
          {busy ? t('loading') : t('generate')} {!busy && <Icon name="arrow" />}
        </button>
      </section>
    </fieldset>
    {busy && <div className="generating-card" role="status" aria-live="polite">
      <strong>{t('loading')}</strong>
      <p className="muted">{t('visual')}</p>
      <div className="shimmer-bar" />
    </div>}
    {contact && trial && slug && <div className="inline-actions inquiry">
      <a className="button button-outline" target="_blank" rel="noreferrer"
        href={`https://wa.me/${contact.slice(1)}?text=${encodeURIComponent(`${trial.title} · ${style} · ${window.location.origin}/try/${slug}`)}`}>{t('inquiry')}</a>
    </div>}
    {result && person && <section className="panel result-panel">
      <h2>{t('generated')}</h2>
      <div className="segmented"><button className={view === 'before' ? 'selected' : ''} onClick={() => setView('before')}>{t('before')}</button>
        <button className={view === 'after' ? 'selected' : ''} onClick={() => setView('after')}>{t('after')}</button></div>
      <img key={view} className="result-image" src={view === 'before' ? person.preview : result} alt={t(view === 'before' ? 'before' : 'after')} />
      <p className="muted">{t('visual')}</p>
      <a className="button button-outline" href={result} download="areywaah-preview.png"><Icon name="download" />{t('download')}</a>
      <button className="text-button" onClick={() => { setPerson(null); setConsent(false); resetResult() }}>{t('clearPhoto')}</button>
    </section>}
  </div>
}
