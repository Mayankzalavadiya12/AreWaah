import { getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import { emulatorMode, firebaseServices } from './firebase'

const bucket = 'arewaah-catalog'
const prefix = `supabase://${bucket}/`
const uidPattern = /^[A-Za-z0-9_-]{1,128}$/
const pathPattern = /^merchants\/[A-Za-z0-9_-]{1,128}\/catalog\/[a-f0-9]{40}\.webp$/
const url = import.meta.env.VITE_SUPABASE_URL?.replace(/\/$/, '') || ''
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || ''

// Accept publishable keys or legacy anon JWTs. Never accept a service-role key.
function publicKey(value: string): boolean {
  if (value.startsWith('sb_publishable_')) return value.length > 20
  try {
    const part = value.split('.')[1]
    return Boolean(part && JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon')
  } catch { return false }
}
export const catalogStorageReady = emulatorMode ||
  (/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) && publicKey(key))

export function catalogReference(uid: string, slug: string): string {
  if (!uidPattern.test(uid) || !/^[a-f0-9]{40}$/.test(slug)) throw new Error('Invalid catalog reference.')
  return prefix + `merchants/${uid}/catalog/${slug}.webp`
}
export function isCatalogReference(value: unknown, uid: unknown, slug: string): value is string {
  return typeof value === 'string' && typeof uid === 'string' && uidPattern.test(uid) &&
    /^[a-f0-9]{40}$/.test(slug) && value === catalogReference(uid, slug)
}
export function catalogPublicUrl(reference: string): string {
  const path = reference.slice(prefix.length)
  if (!catalogStorageReady || !reference.startsWith(prefix) || !pathPattern.test(path) || !url) {
    throw new Error('Catalog storage is not configured.')
  }
  return `${url}/storage/v1/object/public/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`
}
export async function uploadCatalogImage(uid: string, slug: string, image: Blob): Promise<string> {
  const reference = catalogReference(uid, slug)
  const path = `merchants/${uid}/catalog/${slug}.webp`
  const { auth, storage } = firebaseServices()
  if (emulatorMode && storage) {
    const object = ref(storage, path)
    await uploadBytes(object, image, { contentType: 'image/webp' })
    return (await getDownloadURL(object)).replace('http://127.0.0.1:9199', 'https://firebasestorage.googleapis.com')
  }
  if (!catalogStorageReady || auth.currentUser?.uid !== uid) throw new Error('Catalog storage is unavailable.')
  const token = await auth.currentUser.getIdToken()
  const response = await fetch(`${url}/storage/v1/object/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`, {
    method: 'POST', redirect: 'error',
    headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'image/webp', 'x-upsert': 'false' },
    body: image
  })
  if (!response.ok) throw new Error('Catalog upload failed.')
  return reference
}
