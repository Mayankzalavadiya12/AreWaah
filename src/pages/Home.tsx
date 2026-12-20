import { Link } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { Icon, type IconName } from '../components/Icon'
import { Reveal } from '../components/Reveal'
import hero from '../assets/hero.jpg'

export function Home() {
  const { t } = useApp()
  const steps: { icon: IconName; title: 'step1' | 'step2' | 'step3'; text: 'step1Text' | 'step2Text' | 'step3Text' }[] = [
    { icon: 'image', title: 'step1', text: 'step1Text' },
    { icon: 'user', title: 'step2', text: 'step2Text' },
    { icon: 'mirror', title: 'step3', text: 'step3Text' }
  ]
  return <>
    <section className="hero">
      <div className="hero-inner">
        <div className="hero-copy">
          <div className="eyebrow"><span />{t('tagline')}</div>
          <h1>{t('hero1')} <em>{t('hero2')}</em></h1>
          <p className="hero-description">{t('heroText')}</p>
          <div className="hero-actions">
            <Link className="button button-primary" to="/try-now">{t('tryNow')} <Icon name="arrow" /></Link>
            <Link className="button button-outline" to="/business"><Icon name="store" size={19} />{t('business')}</Link>
          </div>
          <div className="hero-assurance"><span className="assurance-icon"><Icon name="shield" size={18} /></span>{t('noAccount')}</div>
        </div>
        <div className="hero-art">
          <div className="art-line art-line-one" /><div className="art-line art-line-two" />
          <div className="photo-frame"><img src={hero} alt="Editorial photograph of a woman in an orange sari" /></div>
          <div className="art-tag"><span className="tag-dot" />{t('heroLabel')}</div>
          <div className="preview-card"><span className="preview-icon"><Icon name="mirror" size={23} /></span><div><strong>{t('preview')}</strong><small>{t('previewSub')}</small></div></div>
        </div>
      </div>
    </section>
    <section className="experience section-wrap" id="how-it-works">
      <Reveal><div className="section-heading"><div className="eyebrow"><span />{t('stepsKicker')}</div><h2>{t('stepsTitle')}</h2><p>{t('stepsText')}</p></div></Reveal>
      <div className="steps-grid">{steps.map((step, i) => <Reveal key={step.title} delay={i * 110}>
        <article className="step-card">
          <div className="step-top"><span className="step-icon"><Icon name={step.icon} size={25} /></span><span className="step-number">0{i + 1}</span></div>
          <h3>{t(step.title)}</h3><p>{t(step.text)}</p>
        </article>
      </Reveal>)}</div>
    </section>
    <div className="section-wrap business-band-wrap">
      <Reveal>
        <section className="business-band"><div className="business-band-icon"><Icon name="store" size={30} /></div>
          <div><h2>{t('businessTitle')}</h2><p>{t('businessText')}</p></div>
          <Link className="button button-dark" to="/business">{t('businessCTA')} <Icon name="arrow" /></Link>
        </section>
      </Reveal>
    </div>
  </>
}
