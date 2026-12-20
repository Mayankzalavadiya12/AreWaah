import { isCategory, type GarmentCategory, type GarmentType } from '../models/catalog'

function apiOrigin(): string {
  try {
    const url = new URL(import.meta.env.VITE_API_BASE_URL || '')
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/') return ''
    if (url.protocol !== 'https:' && !(import.meta.env.DEV && url.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(url.hostname))) return ''
    return url.origin
  } catch { return '' }
}
const base = apiOrigin()
export interface Capabilities { enabled: boolean; categories: GarmentCategory[] }
export async function getCapabilities(signal: AbortSignal): Promise<Capabilities> {
  const disabled = { enabled: false, categories: [] }
  if (!base) return disabled
  try {
    const response = await fetch(base + '/v1/capabilities', { signal, cache: 'no-store', credentials: 'omit' })
    if (!response.ok) return disabled
    const data = await response.json()
    return { enabled: data.enabled === true && Array.isArray(data.categories),
      categories: Array.isArray(data.categories) ? data.categories.filter(isCategory) : [] }
  } catch { return disabled }
}
const errorCodes = new Set(['INVALID_PHOTO', 'LINK_REVOKED', 'UNSUPPORTED_STYLE', 'MASK_UNCERTAIN',
  'ALIGNMENT_FAILED', 'FACE_PIXEL_CHECK_FAILED', 'QUOTA_EXHAUSTED', 'ENGINE_BUSY', 'ENGINE_TIMEOUT',
  'PROVIDER_NOT_CONFIGURED'])
async function checked(response: Response): Promise<Response> {
  if (response.ok) return response
  let code = 'ENGINE_FAILED'
  try { const data = await response.json(); if (errorCodes.has(data.detail)) code = data.detail } catch { /* Safe fallback. */ }
  throw new Error(code)
}
export async function generatePreview(input: {
  person: Blob
  garment?: Blob
  slug?: string
  type: GarmentType
  style: string
  category: GarmentCategory
  neckline?: string
  sleeve?: string
  pallu?: Blob
  blouse?: Blob
  consent: boolean
  signal: AbortSignal
}): Promise<string> {
  if (!base || !input.consent || (!input.garment && !input.slug)) throw new Error('PROVIDER_NOT_CONFIGURED')
  const sessionResponse = await checked(await fetch(base + '/v1/session', {
    method: 'POST', signal: input.signal, credentials: 'omit'
  }))
  const session: { token: string } = await sessionResponse.json()
  const form = new FormData()
  form.set('person', input.person, 'person.png')
  if (input.garment && !input.slug) form.set('garment', input.garment, 'garment.webp')
  if (input.slug) form.set('slug', input.slug)
  form.set('type', input.type); form.set('style', input.style); form.set('category', input.category)
  if (input.type !== 'ready-made') {
    if (input.neckline) form.set('neckline', input.neckline)
    if (input.sleeve) form.set('sleeve', input.sleeve)
    if (input.pallu) form.set('pallu', input.pallu, 'pallu.webp')
    if (input.blouse) form.set('blouse', input.blouse, 'blouse.webp')
  }
  form.set('request_id', crypto.randomUUID()); form.set('consent', 'true')
  const response = await checked(await fetch(base + '/v1/try-on', {
    method: 'POST', body: form, signal: input.signal, credentials: 'omit',
    headers: { 'X-Session-Token': session.token }
  }))
  const job: { job_id: string; token: string } = await response.json()
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(job.job_id) || !/^[A-Za-z0-9_-]{20,100}$/.test(job.token)) throw new Error('ENGINE_FAILED')
  const path = base + '/v1/jobs/' + job.job_id
  const headers = { Authorization: 'Bearer ' + job.token }
  try {
    const deadline = Date.now() + 130000
    while (Date.now() < deadline) {
      const statusResponse = await checked(await fetch(path, { headers, signal: input.signal, cache: 'no-store', credentials: 'omit' }))
      const status: { state: string; error?: string } = await statusResponse.json()
      if (status.state === 'failed') throw new Error(status.error || 'ENGINE_FAILED')
      if (status.state === 'complete') {
        const result = await checked(await fetch(path + '/result', { headers, signal: input.signal, cache: 'no-store', credentials: 'omit' }))
        const blob = await result.blob()
        if (blob.type !== 'image/png' || blob.size > 50 * 1024 * 1024) throw new Error('ENGINE_FAILED')
        return URL.createObjectURL(blob)
      }
      await new Promise(resolve => setTimeout(resolve, 1000))
      if (input.signal.aborted) throw new DOMException('Aborted', 'AbortError')
    }
    throw new Error('ENGINE_TIMEOUT')
  } finally {
    // Best effort deletion. Server expiry also removes abandoned jobs.
    void fetch(path, { method: 'DELETE', headers, credentials: 'omit', keepalive: true }).catch(() => {})
  }
}
