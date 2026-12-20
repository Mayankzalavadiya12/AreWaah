import { Link } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { PageHeading } from '../components/Layout'
import { Icon } from '../components/Icon'
export function Info({ privacy = false, terms = false }: { privacy?: boolean; terms?: boolean }) {
  const { t } = useApp()
  return <div className="content-wrap narrow">
    <PageHeading title={t(terms ? 'termsTitle' : privacy ? 'privacyTitle' : 'helpTitle')} eyebrow={t(terms ? 'terms' : privacy ? 'privacy' : 'help')} />
    <article className="panel prose"><p>{t(terms ? 'termsText' : privacy ? 'privacyText' : 'helpText')}</p><p>{t(terms ? 'termsMore' : privacy ? 'privacyMore' : 'helpMore')}</p>
      <p className="muted">{t('visual')}</p>
      <Link to="/" className="button button-outline">{t('back')} <Icon name="arrow" /></Link>
    </article>
  </div>
}
export function NotFound() {
  const { t } = useApp()
  return <div className="content-wrap narrow"><PageHeading title={t('missing')} description={t('missingText')} />
    <Link to="/" className="button button-primary">{t('back')}</Link></div>
}
