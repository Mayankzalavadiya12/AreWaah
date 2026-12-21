import { useState } from 'react'
import { Link } from 'react-router-dom'
import { merchantHeaders } from '../services/activity'
import { useApp } from '../context/AppContext'
import { ImagePicker, useSelectedImage } from '../components/ImagePicker'
import { Notice, PageHeading } from '../components/Layout'
import { localShop } from '../services/tryOn'

export function LocalShop() {
  const { t, user } = useApp()
  const [image, setImage] = useSelectedImage()
  const [listing, setListing] = useState<{slug: string; secret: string} | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const path = '/try/' + listing?.slug
  async function submit(form: HTMLFormElement) {
    if (!image || busy) return
    setBusy(true)
    setMessage('')
    try {
      const body = new FormData(form)
      body.set('garment', image.blob, 'top.webp')
      const response = listing
        ? await fetch(localShop + '/' + listing.slug, { method: 'DELETE', headers: {Authorization: 'Bearer ' + listing.secret} })
        : await fetch(localShop, { method: 'POST', headers: await merchantHeaders(user), body })
      if (!response.ok && !(listing && response.status === 404)) throw new Error()
      if (listing) {
        setListing(null)
        setImage(null)
        setMessage(t('revoked'))
      } else setListing(await response.json())
    } catch { setMessage(t('error')) }
    finally { setBusy(false) }
  }
  return <div className="content-wrap narrow">
    <PageHeading title={t('localShop')} description={t('localHint')} />
    <form className="panel" onSubmit={e => { e.preventDefault(); void submit(e.currentTarget) }}>
      <fieldset className="workspace-fieldset" disabled={busy || !!listing}>
        <ImagePicker label={t('tops')} image={image} onChange={setImage} />
        <label className="field">{t('shop')}<input required name="shop" maxLength={80} /></label>
        <label className="field">{t('title')}<input required name="title" maxLength={100} /></label>
      </fieldset>
      {listing && <div className="inline-actions">
        <Link className="button button-primary" target="_blank" rel="noopener" to={path}>{t('previewListing')}</Link>
        <button type="button" className="button button-outline" onClick={() => void navigator.clipboard.writeText(location.origin + path).then(() => setMessage(t('copied')), () => setMessage(location.origin + path))}>{t('copy')}</button>
      </div>}
      <button disabled={busy || !image} className={'button ' + (listing ? 'button-outline' : 'button-primary')}>
        {busy ? t('loading') : listing ? t('revoke') : t('publish')}
      </button>
      {message && <Notice>{message}</Notice>}
    </form>
  </div>
}
