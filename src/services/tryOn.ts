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
export const localShop = import.meta.env.DEV && base === 'http://127.0.0.1:8000' ? base + '/v1/local-shop' : ''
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
async function createSession(signal: AbortSignal): Promise<string> {
  const response = await checked(await fetch(base + '/v1/session', {
    method: 'POST', signal, credentials: 'omit'
  }))
  return (await response.json()).token
}

export async function suggestCategory(garment: Blob, signal: AbortSignal) {
  if (!localShop) return
  const body = new FormData()
  body.set('garment', garment, 'garment.webp')
  const res = await checked(await fetch(base + '/v1/category', { method: 'POST', signal, body, credentials: 'omit' }))
  const data = await res.json()
  return isCategory(data.category) ? data.category : undefined
}

export async function reviewMask(person: Blob, consent: boolean, signal: AbortSignal, category: GarmentCategory, saree = false) {
  if (!base || !consent) throw new Error('PROVIDER_NOT_CONFIGURED')
  const token = await createSession(signal)
  const form = new FormData()
  form.set('category', saree ? 'saree' : category)
  form.set('person', person, 'person.png')
  form.set('consent', 'true')
  const response = await checked(await fetch(base + '/v1/mask', {
    method: 'POST', signal, body: form, credentials: 'omit', headers: { 'X-Session-Token': token }
  }))
  const blob = await response.blob()
  if (blob.type !== 'image/png' || !blob.size) throw new Error('ENGINE_FAILED')
  const confirmation = response.headers.get('X-Mask-Confirmation')
  if (!confirmation) throw new Error('MASK_UNCERTAIN')
  return { token, confirmation, url: URL.createObjectURL(blob) }
}

export async function generatePreview(input: {
  merchantAuth?: Record<string, string>
  quality?: 'fast' | 'quality'
  onProgress?: (value: number) => void
  sessionToken?: string
  confirmation?: string
  person: Blob
  fabric?: Blob
  onFabricPreview?: () => void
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
  const token = input.sessionToken || await createSession(input.signal)
  const form = new FormData()
  form.set('quality', input.quality || 'quality')
  if (input.confirmation) form.set('confirmation', input.confirmation)
  form.set('person', input.person, 'person.png')
  if (input.garment && !input.slug) form.set('garment', input.garment, 'garment.webp')
  if (input.fabric && input.type === 'saree') form.set('fabric', input.fabric, 'fabric.webp')
  if (input.slug) form.set('slug', input.slug)
  form.set('type', input.type); form.set('style', input.style); form.set('category', input.category)
  if (input.type === 'fabric') {
    if (input.neckline) form.set('neckline', input.neckline)
    if (input.sleeve) form.set('sleeve', input.sleeve)
    if (input.pallu) form.set('pallu', input.pallu, 'pallu.webp')
    if (input.blouse) form.set('blouse', input.blouse, 'blouse.webp')
  }
  form.set('request_id', crypto.randomUUID()); form.set('consent', 'true')
  const response = await checked(await fetch(base + '/v1/try-on', {
    method: 'POST', body: form, signal: input.signal, credentials: 'omit',
    headers: { ...input.merchantAuth, 'X-Session-Token': token }
  }))
  const job: { job_id: string; token: string } = await response.json()
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(job.job_id) || !/^[A-Za-z0-9_-]{20,100}$/.test(job.token)) throw new Error('ENGINE_FAILED')
  const path = base + '/v1/jobs/' + job.job_id
  const headers = { Authorization: 'Bearer ' + job.token }
  try {
    const deadline = Date.now() + 130000
    while (Date.now() < deadline) {
      const statusResponse = await checked(await fetch(path, { headers, signal: input.signal, cache: 'no-store', credentials: 'omit' }))
      const status: { state: string; error?: string; progress?: number; fabricPreview?: boolean } = await statusResponse.json()
      if (typeof status.progress === 'number') input.onProgress?.(status.progress)
      if (status.state === 'failed') throw new Error(status.error || 'ENGINE_FAILED')
      if (status.state === 'complete') {
        if (status.fabricPreview) input.onFabricPreview?.()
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
