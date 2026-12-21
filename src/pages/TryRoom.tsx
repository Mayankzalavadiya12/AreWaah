import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { merchantHeaders } from '../services/activity'
import { useApp } from '../context/AppContext'
import { ImagePicker, useSelectedImage } from '../components/ImagePicker'
import { Notice, PageHeading } from '../components/Layout'
import { Icon } from '../components/Icon'
import { isCategory, type GarmentCategory, type GarmentType, type PublicTrial } from '../models/catalog'
import { outfitReference, shades, fabricStyles, fabricCategory } from '../utils/outfit'
import { styleLabels } from '../models/styleLabels'
import { firebaseReady } from '../services/firebase'
import { displayImageUrl, getPublicContact, getPublicTrial } from '../services/catalog'
import { generatePreview, suggestCategory, localShop, reviewMask, getCapabilities, type Capabilities } from '../services/tryOn'

export function TryRoom() {
  const { slug } = useParams()
  return <TrialSession key={slug} slug={slug} />
}

function TrialSession({ slug }: { slug?: string }) {
  const { t, user } = useApp()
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
  const [category, setCategory] = useState<GarmentCategory | ''>('tops')
  const [quality, setQuality] = useState<'fast' | 'quality'>('fast')
  const [progress, setProgress] = useState(0)
  const [blouseShade, setBlouseShade] = useState('')
  const [shade, setShade] = useState(shades[0])
  const [reference, setReference] = useSelectedImage()
  const [suggestion, setSuggestion] = useState('')
  const [detecting, setDetecting] = useState(false)
  const detection = useRef<AbortController | null>(null)
  useEffect(() => () => detection.current?.abort(), [])
  useEffect(() => {
    let active = true
    setReference(null)
    if (slug || !category || (type === 'ready-made' && garment)) return
    void outfitReference({ type, category, style, shade, blouseShade, neckline, sleeve, garment: garment?.blob,
      blouse: blouse?.blob, pallu: pallu?.blob }).then(blob => {
      if (active) setReference({ blob, preview: URL.createObjectURL(blob) })
    }).catch(() => { if (active) setError(t('imageError')) })
    return () => { active = false }
  }, [slug, category, type, style, shade, blouseShade, neckline, sleeve, garment, blouse, pallu, setReference, t])
  const [capabilities, setCapabilities] = useState<Capabilities>({ enabled: false, categories: [] })
  const controller = useRef<AbortController | null>(null)
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [mask, setMask] = useState<{ token: string; confirmation: string; url: string } | null>(null)
  useEffect(() => () => { if (mask) URL.revokeObjectURL(mask.url) }, [mask])
  const [fabricPreview, setFabricPreview] = useState(false)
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
    if (localShop && slug && /^local-[a-f0-9]{40}$/.test(slug)) {
      const url = localShop + '/' + slug
      void fetch(url, { cache: 'no-store' }).then(async response => {
        if (!response.ok) return
        const { title, shopName } = await response.json()
        if (!active) return
        setCategory('tops')
        setTrial({ title, shopName, imageUrl: url + '/image', active: true, styles: ['Standard'], type: 'ready-made', category: 'tops' })
      }).catch(() => {}).finally(() => { if (active) setLoading(false) })
      return () => { active = false }
    }
    if (!slug || !firebaseReady) { setLoading(false); return }
    void getPublicContact(slug).then(phone => { if (active) setContact(phone) })
    void getPublicTrial(slug).then(data => {
      if (active && data) { setTrial(data); setType(data.type); setStyle(data.styles[0]); setCategory(isCategory(data.category) ? data.category : '') }
    }).catch(() => { /* An inaccessible link remains unavailable. */ }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [slug])
  function resetResult() { setMask(null); setResult(''); setError('') }
  function choose(value: GarmentType, target: GarmentCategory) {
    detection.current?.abort()
    setDetecting(false)
    setSuggestion('')
    setType(value)
    if (value === 'saree') setQuality('quality')
    setCategory(target)
    setStyle(value === 'fabric' ? fabricStyles[0] : value === 'saree' ? 'Classic Nivi' : 'Standard')
    setNeckline('round')
    setSleeve('short')
    resetResult()
  }
  async function detect(blob: Blob) {
    detection.current?.abort()
    const abort = new AbortController()
    detection.current = abort
    setDetecting(true)
    try {
      const match = await suggestCategory(blob, abort.signal)
      if (abort.signal.aborted) return
      if (match) setCategory(match)
      setSuggestion(t(match ? 'autoHint' : 'manualHint'))
    } catch { if (!abort.signal.aborted) setSuggestion(t('manualHint')) }
    finally { if (!abort.signal.aborted) setDetecting(false) }
  }
  const kurta = !slug && type === 'fabric' && style === 'Kurta'
  async function generate(reviewOnly = false) {
    if (!person || !ready || busy || !category) return
    setFabricPreview(false)
    setProgress(0); setBusy(true); setResult(''); setError('')
    const abort = new AbortController()
    controller.current = abort
    try {
      const checked = mask ?? await reviewMask(person.blob, consent, abort.signal, kurta ? 'kurta' : type === 'saree' ? 'saree' : category)
      if (abort.signal.aborted) {
        if (!mask) URL.revokeObjectURL(checked.url)
        return
      }
      if (reviewOnly) {
        setMask(checked)
        return
      }
      if (!mask) URL.revokeObjectURL(checked.url)
      setProgress(1)
      const image = await generatePreview({ fabric: garment?.blob, onFabricPreview: () => setFabricPreview(true), merchantAuth: slug ? undefined : await merchantHeaders(user), sessionToken: checked.token, confirmation: checked.confirmation, person: person.blob, garment: slug ? undefined : source?.blob, slug, type: kurta ? 'fabric' : type === 'saree' ? 'saree' : 'ready-made', style: kurta ? 'Kurta' : 'Standard', category, quality, onProgress: setProgress, consent, signal: abort.signal })
      if (abort.signal.aborted) URL.revokeObjectURL(image)
      else { setMask(null); setResult(image); setView('after') }
    } catch (e) {
      if (!abort.signal.aborted) {
        setMask(null)
        const code = e instanceof Error ? e.message : ''
        setError(code === 'QUOTA_EXHAUSTED' || code === 'ENGINE_BUSY' ? t('quotaError') :
          code === 'LINK_REVOKED' ? t('missingText') :
          code === 'UNSUPPORTED_STYLE' ? t('unsupportedStyle') :
          type === 'saree' && code === 'ALIGNMENT_FAILED' ? t('sareeFitError') :
          ['MASK_UNCERTAIN', 'ALIGNMENT_FAILED', 'FACE_PIXEL_CHECK_FAILED'].includes(code) ? t('safetyError') :
          code === 'INVALID_PHOTO' ? t('imageError') : t('error'))
      }
    }
    finally { setProgress(0); setBusy(false) }
  }
  if (loading) return <div className="content-wrap"><Notice>{t('linkLoading')}</Notice></div>
  if (slug && !trial) return <div className="content-wrap narrow"><PageHeading title={t('missing')} description={t('missingText')} /><Link to="/" className="button button-outline">{t('back')}</Link></div>
  const source = type === 'ready-made' && garment ? garment : reference
  const supported = capabilities.enabled && (!trial || (type === 'ready-made' && style === 'Standard')) && isCategory(category) && capabilities.categories.includes(category)
  const ready = Boolean(person && (slug ? trial : source) && consent && supported && !detecting)
  const choices = [
    ['ready-made', 'tops', 'tops'], ['ready-made', 'one-pieces', 'dress'],
    ['saree', 'one-pieces', 'sareeSet'], ['fabric', 'tops', 'mensKurta'], ['fabric', 'tops', 'fabric'], ['ready-made', 'bottoms', 'bottoms']
  ] as const
  return <div className="content-wrap">
    <PageHeading eyebrow={t('tagline')} title={trial?.title || t('tryTitle')} description={trial ? trial.shopName : t('tryDesc')} />
    {localShop && !slug && <Link className="inline-link" to="/local-shop">{t('localShop')}</Link>}
    {slug?.startsWith('local-') && <Notice>{t('localHint')}</Notice>}
    <fieldset className="workspace-grid workspace-fieldset" disabled={busy}>
      <section className="panel">
        <div className="panel-head"><span className="panel-step-badge">01 · {t('step1')}</span></div>
        {trial ? <div className="image-picker"><h3>{t('garment')}</h3><div className="upload-zone has-image"><img src={localShop && slug?.startsWith('local-') ? trial.imageUrl : displayImageUrl(trial.imageUrl)} alt={trial.title} /></div></div> :
          <>
            <div className="outfit-options" aria-label={t('garmentType')}>
              {choices.map(([kind, target, label]) => <button type="button" key={label}
                aria-pressed={type === kind && (kind === 'fabric' ? (style === 'Kurta') === (label === 'mensKurta') : category === target)}
                onClick={() => {
                  choose(kind, target)
                  if (label === 'mensKurta') {
                    setQuality('quality'); setStyle('Kurta'); setNeckline('mandarin'); setSleeve('full')
                  }
                }}>{t(label)}</button>)}
            </div>
            <p className="muted">{t(kurta ? 'kurtaHint' : type === 'ready-made' ? 'optionalHint' : type === 'saree' ? 'sariHint' : 'swatchHint')}</p>
            <ImagePicker label={t(type === 'ready-made' ? 'garment' : type)} image={garment} onChange={v => {
              detection.current?.abort(); setDetecting(false); setSuggestion('')
              setGarment(v); resetResult()
              if (v && type === 'ready-made' && localShop) void detect(v.blob)
            }} />
            {(detecting || suggestion) && <p role="status">{detecting ? t('detecting') : suggestion}</p>}
            {type !== 'ready-made' && <label className="field">{t('style')}
              <select value={style} onChange={e => {
                setStyle(e.target.value)
                if (e.target.value === 'Kurta') setQuality('quality')
                setNeckline(e.target.value === 'Kurta' ? 'mandarin' : 'round')
                setSleeve(e.target.value === 'Kurta' ? 'full' : 'short')
                if (type === 'fabric') setCategory(fabricCategory(e.target.value))
                resetResult()
              }}>
                {(type === 'fabric' ? fabricStyles : ['Classic Nivi', 'Gujarati seedha pallu']).map(v =>
                  <option key={v} value={v}>{t(styleLabels[v])}</option>)}
              </select>
            </label>}
          </>}
        {type === 'saree' && !slug && <><ImagePicker label={t('pallu')} image={pallu} onChange={v => { setPallu(v); resetResult() }} />
          <ImagePicker label={t('blouse')} image={blouse} onChange={v => { setBlouse(v); resetResult() }} /></>}
        {!trial && (type === 'saree' || type === 'fabric' || (!garment && category !== 'bottoms')) && <>
          <label className="field">{t('neckline')}<select value={neckline} onChange={e => { setNeckline(e.target.value); resetResult() }}>
            {(style === 'Kurta' ? ['mandarin', 'round', 'vNeck'] : ['round', 'vNeck', 'boat', 'high']).map(v => <option key={v} value={v}>{t(v as 'round' | 'vNeck' | 'boat' | 'high' | 'formal' | 'mandarin')}</option>)}
          </select></label>
          <label className="field">{t('sleeve')}<select value={sleeve} onChange={e => { setSleeve(e.target.value); resetResult() }}>
            {(['short', 'half', 'full'] as const).map(v => <option key={v} value={v}>{t(v)}</option>)}
          </select></label>
        </>}
        {!trial && reference && <div className="outfit-reference">
          <img src={reference.preview} alt={t('designRef')} />
          <div><strong>{t(garment ? 'designRef' : 'sampleRef')}</strong>
            <p>{t('refHint')}</p>
            {!garment && <div className="shade-list">{shades.map(color =>
              <button type="button" key={color} aria-label={color} aria-pressed={shade === color}
                style={{backgroundColor: color}} onClick={() => { setShade(color); resetResult() }} />)}</div>}
            {type === 'saree' && !blouse && <>
              <strong>{t('blouseColour')}</strong>
              <div className="shade-list">
                <button type="button" className="match-fabric" aria-pressed={!blouseShade}
                  onClick={() => { setBlouseShade(''); resetResult() }}>{t('matchFabric')}</button>
                {shades.map(color =>
                <button type="button" key={color} aria-label={t('blouseColour') + ' ' + color} aria-pressed={blouseShade === color}
                  style={{backgroundColor: color}} onClick={() => { setBlouseShade(color); resetResult() }} />)}</div>
            </>}
          </div>
        </div>}
      </section>
      <section className="panel portrait-panel">
        <div className="panel-head"><span className="panel-step-badge">02 · {t('step2')}</span></div>
        <ImagePicker label={t('person')} image={person} camera onChange={v => { setPerson(v); setConsent(false); resetResult() }} />
        <p className="muted">{t('personHint')}</p>
        <fieldset className="preview-settings">
          <legend>{t('previewMode')}</legend>
          <div className="mode-picker">
          {(['fast', 'quality'] as const).map(v => <button key={v} type="button" aria-pressed={quality === v}
            onClick={() => setQuality(v)}>
            <Icon name={v === 'fast' ? 'clock' : 'spark'} size={19} />
            <span>{t(v)}<small>{v === 'fast' ? '7' : '20'} {t('steps')}</small></span>
            <span className="mode-mark">{quality === v && <Icon name="check" size={13} />}</span>
          </button>)}
          </div>
        </fieldset>
        <div className="photo-consent">
        <label className="check-field"><input type="checkbox" checked={consent} onChange={e => { setConsent(e.target.checked); resetResult() }} />{t('consent')}</label>
        <Link className="inline-link" to="/privacy" target="_blank" rel="noopener"><Icon name="lock" size={14} />{t('photoPrivacy')}<Icon name="upRight" size={14} /></Link>
        </div>
        {!capabilities.enabled && <Notice>{t('unavailable')}</Notice>}
        {capabilities.enabled && (type !== 'ready-made' || category) && !supported && <Notice>{t('unsupportedStyle')}</Notice>}
        {mask && <div aria-live="polite">
          <img className="result-image" src={mask.url} alt={t(kurta ? 'kurtaHint' : type === 'saree' ? 'sareeMaskHint' : 'maskHint')} />
          <p>{t(kurta ? 'kurtaHint' : type === 'saree' ? 'sareeMaskHint' : 'maskHint')}</p>
          <button type="button" className="button button-outline" onClick={resetResult}>{t('cancel')}</button>
        </div>}
        {error && <Notice tone="error">{error}</Notice>}
        <button type="button" className="button button-primary full-width" disabled={!ready || busy} onClick={() => void generate()}>
          {busy && <span className="spinner" aria-hidden="true" />}
          {busy ? (progress > 0 ? t('rendering') + ' · ' + progress + '%' : t('loading')) : mask ? t('confirmMask') : t('generate')} {!busy && <Icon name="arrow" />}
        </button>
        {!mask && !busy && ready && <button type="button" className="text-button review-area"
          onClick={() => void generate(true)}>{t('checkMask')}</button>}
      </section>
    </fieldset>
    {busy && <div className="generating-card" role="status" aria-live="polite">
      <strong>{progress > 0 ? t('rendering') + ' · ' + progress + '%' : t('loading')}</strong>
      <p className="muted">{t('visual')}</p>
      {progress > 0 ? <progress className="render-progress" max={100} value={progress} /> : <div className="shimmer-bar" />}
      <button type="button" className="button button-outline" onClick={() => controller.current?.abort()}>{t('cancel')}</button>
    </div>}
    {contact && trial && slug && <div className="inline-actions inquiry">
      <a className="button button-outline" target="_blank" rel="noreferrer"
        href={`https://wa.me/${contact.slice(1)}?text=${encodeURIComponent(`${trial.title} · ${style} · ${window.location.origin}/try/${slug}`)}`}>{t('inquiry')}</a>
    </div>}
    {result && person && <section className="panel result-panel">
      <h2>{t('generated')}</h2>
      <div className="segmented"><button className={view === 'before' ? 'selected' : ''} onClick={() => setView('before')}>{t('before')}</button>
        <button className={view === 'after' ? 'selected' : ''} onClick={() => setView('after')}>{t('after')}</button></div>
      {fabricPreview && view === 'after' && <p role="status">{t('fabricPreviewNote')}</p>}
      <img key={view} className="result-image" src={view === 'before' ? person.preview : result} alt={t(view === 'before' ? 'before' : 'after')} />
      <p className="muted">{t('visual')}</p>
      <a className="button button-outline" href={result} download="areywaah-preview.png"><Icon name="download" />{t('download')}</a>
      <button className="text-button" onClick={() => { setPerson(null); setConsent(false); resetResult() }}>{t('clearPhoto')}</button>
    </section>}
  </div>
}
