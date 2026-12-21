import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { QRCodeSVG } from 'qrcode.react'
import { useApp } from '../context/AppContext'
import { Notice, PageHeading } from '../components/Layout'
import { Icon } from '../components/Icon'
import { Reveal } from '../components/Reveal'
import { ImagePicker, useSelectedImage } from '../components/ImagePicker'
import { firebaseReady, firebaseServices, liveWritesEnabled } from '../services/firebase'
import { readActivity, type Activity } from '../services/activity'
import { localShop } from '../services/tryOn'
import { authProblem } from '../services/authErrors'
import { catalogStorageReady as storageReady } from '../services/catalogStorage'
import { displayImageUrl, getGarment, getMerchantProfile, listGarments, publishGarment, revokeTrial, saveMerchantProfile, updateGarment } from '../services/catalog'
import { categories, garmentTypes, isCategory, stylesByType, type Garment, type GarmentCategory, type GarmentType, type Availability } from '../models/catalog'
import { styleLabels } from '../models/styleLabels'

export function Business() {
  const { t, user } = useApp()
  const pillars = [
    { icon: 'grid' as const, title: t('catalog'), text: t('emptyText') },
    { icon: 'upRight' as const, title: t('share'), text: t('businessText') },
    { icon: 'mirror' as const, title: t('showroom'), text: t('showroomHelp') }
  ]
  return <div className="content-wrap">
    <PageHeading eyebrow={t('business')} title={t('businessHeading')} description={t('businessDesc')} />
    <div className="panel business-intro"><span className="step-icon"><Icon name="store" size={28} /></span>
      <h2>{t('catalog')}</h2><p>{t('businessText')}</p>
      <Link className="button button-primary" to={user ? '/dashboard' : '/login'}>{t(user ? 'openDashboard' : 'merchantSignIn')} <Icon name="arrow" /></Link>
      <Link className="button button-outline showroom-link" to="/showroom">{t('showroom')}</Link>
    </div>
    <div className="business-pillars">
      {pillars.map((pillar, i) => (
        <Reveal key={pillar.title} delay={i * 100}>
          <article className="pillar-card">
            <span className="step-icon"><Icon name={pillar.icon} size={22} /></span>
            <h3>{pillar.title}</h3>
            <p>{pillar.text}</p>
          </article>
        </Reveal>
      ))}
    </div>
  </div>
}
export function Login() {
  const { t, user } = useApp()
  const navigate = useNavigate()
  const [register, setRegister] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!firebaseReady) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { auth } = firebaseServices()
      if (register) {
        const credential = await createUserWithEmailAndPassword(auth, email.trim(), password)
        try {
          await sendEmailVerification(credential.user)
          setNotice(t('verify'))
        } catch { setNotice(t('verificationFailed')) }
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password)
        navigate('/dashboard')
      }
      setPassword('')
    } catch (error) { setError(t(authProblem(error))) }
    finally { setBusy(false) }
  }
  async function resetPassword() {
    if (!firebaseReady || !email.trim()) { setError(t('required')); return }
    setBusy(true); setError(''); setNotice('')
    try {
      await sendPasswordResetEmail(firebaseServices().auth, email.trim())
      setNotice(t('resetSent'))
    } catch (error) { setError(t(authProblem(error))) }
    finally { setBusy(false) }
  }
  if (user && !notice && !busy) return <Navigate to="/dashboard" replace />
  return <div className="content-wrap narrow">
    <PageHeading eyebrow={t('business')} title={t(register ? 'createAccount' : 'merchantSignIn')} description={t('loginDesc')} />
    <form className="panel form-stack" onSubmit={e => void submit(e)}>
      {!firebaseReady && <Notice>{t('configMissing')}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      {notice && <Notice tone="success">{notice}</Notice>}
      {notice && user && <Link className="inline-link" to="/dashboard">{t('openDashboard')}</Link>}
      <label className="field">{t('email')}<input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label className="field">{t('password')}<input type="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 6 : undefined} required value={password} onChange={e => setPassword(e.target.value)} /></label>
      <button className="button button-primary" disabled={!firebaseReady || busy}>{busy ? t('loading') : t(register ? 'createAccount' : 'login')} <Icon name="arrow" /></button>
      {!register && <button className="text-button" type="button" disabled={!firebaseReady || busy} onClick={() => void resetPassword()}>{t('resetPassword')}</button>}
      <button className="text-button" type="button" onClick={() => { setRegister(!register); setError('') }}>{t(register ? 'haveAccount' : 'newAccount')}</button>
    </form>
  </div>
}

export function Dashboard() {
  const { t, user, authLoading, merchant } = useApp()
  const [items, setItems] = useState<Garment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [verificationStatus, setVerificationStatus] = useState('')
  const [sharing, setSharing] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [search, setSearch] = useState('')
  const [revision, setRevision] = useState(0)
  const uid = user?.uid
  const [metrics, setMetrics] = useState<{uid: string; data: Activity | null}>()
  const stats = metrics?.uid === uid ? metrics?.data : undefined
  useEffect(() => {
    if (!user || !localShop) return
    let active = true
    const update = () => {
      if (document.hidden) return
      void readActivity(user).then(data => {
        if (active) setMetrics({uid: user.uid, data})
      }).catch(() => { if (active) setMetrics({uid: user.uid, data: null}) })
    }
    update()
    const timer = setInterval(update, 30000)
    window.addEventListener('focus', update)
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', update) }
  }, [user, revision])
  useEffect(() => {
    let alive = true
    if (!uid || !merchant || !user?.emailVerified) { setLoading(false); return }
    setLoading(true)
    void listGarments(uid).then(data => { if (alive) setItems(data) }).catch(() => { if (alive) setError('load') }).finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [uid, merchant, user?.emailVerified, revision])
  async function revoke(id: string) {
    if (!uid || !window.confirm(t('confirmRevoke'))) return
    try { await revokeTrial(uid, id); setSharing(null); setRevision(v => v + 1) }
    catch { setError('revoke') }
  }
  async function copyLink(id: string) {
    try { await navigator.clipboard.writeText(`${window.location.origin}/try/${id}`); setCopied(true) }
    catch { setError('copy') }
  }
  async function refreshAccess() {
    if (!user) return
    try { await user.reload(); await user.getIdToken(true); setRevision(v => v + 1) }
    catch { setError('refresh') }
  }
  async function logout() {
    try { await signOut(firebaseServices().auth) } catch { setError('logout') }
  }
  async function resendVerification() {
    if (!user || user.emailVerified) return
    setVerificationStatus(''); setError('')
    try { await sendEmailVerification(user); setVerificationStatus(t('verificationSent')) }
    catch (error) { setError(t(authProblem(error))) }
  }
  if (authLoading) return <div className="content-wrap"><Notice>{t('loading')}</Notice></div>
  if (!user) return <Navigate to="/login" replace />
  const allowed = merchant && user.emailVerified
  const filtered = items.filter(item => item.title.toLowerCase().includes(search.toLowerCase()))
  return <div className="content-wrap">
    <PageHeading eyebrow={t('business')} title={t('dashboard')} description={t('businessDesc')} />
    <div className="dashboard-stack">
      <div className="account-bar">
        <div className="account-identity">
          <span className="account-avatar"><Icon name="user" size={18} /></span>
          <span className="account-email">{user.email}</span>
        </div>
        <button className="button button-outline" onClick={() => void logout()}>{t('logout')}</button>
      </div>
      {localShop && <section className="panel">
        <h2>{t('activity')}</h2>
        {stats ? <>
          <div className="activity-grid">
            <div>{t('imagesMade')}<strong>{stats.images}</strong></div>
            <div>{t('logins')}<strong>{stats.logins}</strong></div>
            <div>{t('lastLogin')}<strong>{new Date(stats.lastLogin * 1000).toLocaleString()}</strong></div>
          </div>
          <p className="muted">{t(stats.sync === 'synced' ? 'cloudSynced' : stats.sync === 'pending' ? 'syncPending' : 'localOnly')}</p>
        </> : <Notice>{t(stats === null ? 'activityError' : 'loading')}</Notice>}
      </section>}
      {!allowed && (
        <section className="panel verification-panel">
          <div className="verification-head">
            <span className="step-icon"><Icon name={user.emailVerified ? 'clock' : 'lock'} size={22} /></span>
            <Notice>{t(user.emailVerified ? 'merchantPending' : 'emailPending')}</Notice>
          </div>
          <div className="inline-actions">
            <button className="button button-primary" onClick={() => void refreshAccess()}>{t('refreshAccess')} <Icon name="arrow" /></button>
            {!user.emailVerified && <button className="button button-outline" onClick={() => void resendVerification()}>{t('resendVerification')}</button>}
          </div>
        </section>
      )}
      {verificationStatus && <Notice tone="success">{verificationStatus}</Notice>}
      {!liveWritesEnabled && <Notice>{t('writesOff')}</Notice>}
      {error && <Notice tone="error">{t('error')}</Notice>}
    </div>
    {allowed && <>
      <div className="section-toolbar"><h2>{t('catalog')}</h2>
        {liveWritesEnabled && <Link className="button button-outline" to="/dashboard/profile">{t('profile')}</Link>}
        {liveWritesEnabled && storageReady && <Link className="button button-primary" to="/dashboard/catalog/new">{t('add')} <Icon name="arrow" /></Link>}
      </div>
      <label className="field search-field">{t('search')}<input type="search" value={search} onChange={e => setSearch(e.target.value)} /></label>
      {loading ? <Notice>{t('loading')}</Notice> : items.length === 0 ? <div className="empty-state"><span className="step-icon"><Icon name="grid" /></span><h2>{t('empty')}</h2><p>{t('emptyText')}</p></div> :
        filtered.length === 0 ? <Notice>{t('noResults')}</Notice> : <div className="catalog-grid">{filtered.map(item => <article className="catalog-card" key={item.id}>
          <img src={displayImageUrl(item.imageUrl)} alt={item.title} />
          <div className="catalog-body"><span className={`status ${item.active ? 'active' : ''}`}>{t(item.active ? 'active' : 'revoked')}</span>
            <h3>{item.title}</h3>
            {stats && <p>{t('imagesMade')} · {stats.links[item.id] || 0}</p>}
            <div className="inline-actions">
              {item.active && <button className="button button-outline" onClick={() => { setSharing(sharing === item.id ? null : item.id); setCopied(false) }}>{t('share')}</button>}
              {item.active && liveWritesEnabled && <Link className="button button-outline" to={`/dashboard/catalog/${item.id}/edit`}>{t('edit')}</Link>}
              {item.active && liveWritesEnabled && <button className="text-button danger" onClick={() => void revoke(item.id)}>{t('revoke')}</button>}
            </div>
            {sharing === item.id && item.active && <div className="share-box">
              <QRCodeSVG value={`${window.location.origin}/try/${item.id}`} size={132} />
              <a className="inline-link" href={`/try/${item.id}`} target="_blank" rel="noreferrer">{t('previewLink')}</a>
              <Link className="inline-link" to={`/showroom/${item.id}`} state={{ slides: items.filter(i => i.active).map(i => i.id) }}>{t('showroom')}</Link>
              <a className="inline-link" target="_blank" rel="noreferrer"
                href={`https://wa.me/?text=${encodeURIComponent(`${window.location.origin}/try/${item.id}`)}`}>{t('shareWhatsApp')}</a>
              <button className="text-button" onClick={() => void copyLink(item.id)}><Icon name="copy" size={16} />{t(copied ? 'copied' : 'copy')}</button>
            </div>}
          </div>
        </article>)}</div>}
    </>}
  </div>
}

export function GarmentEditor() {
  const { id } = useParams()
  const { t, user, authLoading, merchant } = useApp()
  const navigate = useNavigate()
  const [image, setImage] = useSelectedImage()
  const [pallu, setPallu] = useSelectedImage()
  const [blouse, setBlouse] = useSelectedImage()
  const [sku, setSku] = useState('')
  const [color, setColor] = useState('')
  const [notes, setNotes] = useState('')
  const [availability, setAvailability] = useState<Availability | ''>('')
  const [hasReferences, setHasReferences] = useState(false)
  const [preview, setPreview] = useState(false)
  const [title, setTitle] = useState('')
  const [shop, setShop] = useState('')
  const [price, setPrice] = useState('')
  const [type, setType] = useState<GarmentType>('ready-made')
  const [category, setCategory] = useState<GarmentCategory | ''>('')
  const [styles, setStyles] = useState<string[]>(['Standard'])
  const [loading, setLoading] = useState(Boolean(id))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [found, setFound] = useState(!id)
  const uid = user?.uid
  useEffect(() => {
    let active = true
    if (!id || !uid || !merchant) { setLoading(false); return }
    setLoading(true)
    void getGarment(uid, id).then(item => {
      if (!active) return
      if (!item || !item.active) { setError(true); return }
      setTitle(item.title); setShop(item.shopName || ''); setType(item.type); setStyles(item.styles)
      setSku(item.sku || ''); setColor(item.color || ''); setNotes(item.notes || '')
      setAvailability(item.availability || ''); setHasReferences(Boolean(item.palluImageUrl || item.blouseImageUrl))
      setCategory(isCategory(item.category) ? item.category : '')
      setPrice(item.price == null ? '' : String(item.price)); setFound(true)
    }).catch(() => { if (active) setError(true) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id, uid, merchant])
  useEffect(() => {
    let active = true
    if (!id && uid && merchant) void getMerchantProfile(uid).then(profile => {
      if (active && profile) setShop(current => current || profile.shopName)
    }).catch(() => {})
    return () => { active = false }
  }, [id, uid, merchant])
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!uid || !merchant || !user?.emailVerified || !liveWritesEnabled || !styles.length ||
      (type === 'ready-made' && !category) || (!id && !image)) return
    setBusy(true); setError(false)
    const details = { title, shopName: shop, type, styles, ...(type === 'ready-made' && category ? { category } : {}),
      ...(price !== '' ? { price: Number(price) } : {}),
      sku: sku.trim(), color: color.trim(), notes: notes.trim(), ...(availability ? { availability } : {}) }
    try {
      if (id) await updateGarment(uid, id, { ...details, price: price === '' ? null : Number(price), availability: availability || null })
      else if (image) await publishGarment(uid, { ...details, image: image.blob,
        ...(type === 'saree' && pallu ? { pallu: pallu.blob } : {}),
        ...(type === 'saree' && blouse ? { blouse: blouse.blob } : {}) })
      navigate('/dashboard')
    } catch { setError(true) }
    finally { setBusy(false) }
  }
  if (authLoading || loading) return <div className="content-wrap"><Notice>{t('loading')}</Notice></div>
  if (!user) return <Navigate to="/login" replace />
  if (!merchant || !user.emailVerified || !liveWritesEnabled || !storageReady) return <div className="content-wrap narrow"><Notice>{t(!merchant || !user.emailVerified ? 'pending' : 'writesOff')}</Notice></div>
  return <div className="content-wrap narrow">
    <PageHeading eyebrow={t('catalog')} title={t(id ? 'edit' : 'add')} />
    <form className="panel form-stack" onSubmit={e => void submit(e)}>
      {error && <Notice tone="error">{t('error')}</Notice>}
      {!id && <ImagePicker label={t('garment')} image={image} onChange={setImage} />}
      <label className="field">{t('title')}<input required maxLength={100} value={title} onChange={e => setTitle(e.target.value)} /></label>
      <label className="field">{t('shop')}<input required maxLength={100} value={shop} onChange={e => setShop(e.target.value)} /></label>
      <label className="field">{t('price')}<input type="number" min="0" step="0.01" value={price} onChange={e => setPrice(e.target.value)} /></label>
      <label className="field">{t('garmentType')}<select disabled={hasReferences} value={type} onChange={e => {
        const next = e.target.value as GarmentType; setType(next); setStyles([stylesByType[next][0]])
      }}>{garmentTypes.map(v => <option key={v} value={v}>{t(v === 'ready-made' ? 'ready' : v)}</option>)}</select></label>
      {type === 'saree' && !id && <><ImagePicker label={t('pallu')} image={pallu} onChange={setPallu} />
        <ImagePicker label={t('blouse')} image={blouse} onChange={setBlouse} /></>}
      <label className="field">{t('sku')}<input maxLength={80} value={sku} onChange={e => setSku(e.target.value)} /></label>
      <label className="field">{t('color')}<input maxLength={100} value={color} onChange={e => setColor(e.target.value)} /></label>
      <label className="field">{t('notes')}<textarea maxLength={1000} value={notes} onChange={e => setNotes(e.target.value)} /></label>
      <label className="field">{t('availability')}<select value={availability} onChange={e => setAvailability(e.target.value as Availability | '')}>
        <option value="">—</option><option value="available">{t('available')}</option><option value="limited">{t('limited')}</option>
        <option value="unavailable">{t('unavailableStock')}</option></select></label>
      {type === 'ready-made' && <label className="field">{t('category')}
        <select required value={category} onChange={e => setCategory(isCategory(e.target.value) ? e.target.value : '')}>
          <option value="">{t('selectCategory')}</option>
          {categories.map(c => <option key={c} value={c}>{t(c === 'one-pieces' ? 'onePieces' : c)}</option>)}
        </select>
      </label>}
      <fieldset className="style-options"><legend>{t('supported')}</legend>
        {stylesByType[type].map(style => <label className="check-field" key={style}><input type="checkbox" checked={styles.includes(style)}
          onChange={e => setStyles(e.target.checked ? [...styles, style] : styles.filter(s => s !== style))} />{t(styleLabels[style])}</label>)}
      </fieldset>
      {!styles.length && <p className="field-error">{t('chooseStyle')}</p>}
      {!id && <button className="button button-outline" type="button" disabled={!image || !title.trim() || !shop.trim() || !styles.length}
        onClick={() => setPreview(!preview)}>{t('previewListing')}</button>}
      {preview && image && <article className="panel listing-preview">
        <img src={image.preview} alt={title} /><h2>{title}</h2><p>{shop}</p>
        <p>{styles.map(s => styleLabels[s] ? t(styleLabels[s]) : s).join(' · ')}</p>
        {price && <p>₹{price}</p>}
        <div className="inline-actions">{pallu && type === 'saree' && <img className="reference-thumb" src={pallu.preview} alt={t('pallu')} />}
          {blouse && type === 'saree' && <img className="reference-thumb" src={blouse.preview} alt={t('blouse')} />}</div>
      </article>}
      <div className="inline-actions"><button className="button button-primary" disabled={busy || !styles.length || !found || (type === 'ready-made' && !category) || (!id && !image)}>
        {busy ? t(id ? 'saving' : 'publishing') : t(id ? 'save' : 'publish')} <Icon name="arrow" /></button>
        <Link className="button button-outline" to="/dashboard">{t('cancel')}</Link></div>
    </form>
  </div>
}

export function StoreProfile() {
  const { t, user, merchant, authLoading } = useApp()
  const [shopName, setShopName] = useState('')
  const [phone, setPhone] = useState('')
  const [share, setShare] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<'saved' | 'error' | ''>('')
  const uid = user?.uid
  useEffect(() => {
    let active = true
    if (!uid || !merchant) { setLoading(false); return }
    void getMerchantProfile(uid).then(profile => {
      if (active && profile) { setShopName(profile.shopName); setPhone(profile.phone || ''); setShare(profile.shareWhatsApp) }
    }).catch(() => { if (active) setStatus('error') }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [uid, merchant])
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!uid || !merchant || !user?.emailVerified || !liveWritesEnabled) return
    setBusy(true); setStatus('')
    try { await saveMerchantProfile(uid, { shopName, phone: phone.trim() || null, shareWhatsApp: share }); setStatus('saved') }
    catch { setStatus('error') }
    finally { setBusy(false) }
  }
  if (authLoading || loading) return <div className="content-wrap"><Notice>{t('loading')}</Notice></div>
  if (!user) return <Navigate to="/login" replace />
  if (!merchant || !user.emailVerified || !liveWritesEnabled) return <div className="content-wrap"><Notice>{t(!merchant || !user.emailVerified ? 'pending' : 'writesOff')}</Notice></div>
  return <div className="content-wrap narrow">
    <PageHeading title={t('profile')} description={t('profileDesc')} />
    <form className="panel form-stack" onSubmit={e => void save(e)}>
      {status && <Notice tone={status === 'error' ? 'error' : 'success'}>{t(status === 'error' ? 'error' : 'save')}</Notice>}
      <label className="field">{t('shop')}<input required maxLength={100} value={shopName} onChange={e => setShopName(e.target.value)} /></label>
      <label className="field">{t('phone')}<input type="tel" pattern="[+][1-9][0-9]{7,14}" required={share} value={phone} onChange={e => setPhone(e.target.value)} /></label>
      <label className="check-field"><input type="checkbox" checked={share} onChange={e => setShare(e.target.checked)} />{t('shareContact')}</label>
      <p className="muted">{t('contactHint')}</p>
      <div className="inline-actions"><button className="button button-primary" disabled={busy}>{t(busy ? 'saving' : 'save')}</button>
        <Link className="button button-outline" to="/dashboard">{t('cancel')}</Link></div>
    </form>
  </div>
}
