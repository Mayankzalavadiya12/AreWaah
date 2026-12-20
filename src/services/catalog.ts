import { collection, doc, getDoc, getDocs, serverTimestamp, writeBatch, type Firestore, type WriteBatch } from 'firebase/firestore'
import { emulatorMode, firebaseServices, liveWritesEnabled } from './firebase'
import { catalogPublicUrl, isCatalogReference, uploadCatalogImage } from './catalogStorage'
import { isCategory, isGarmentType, makeSlug, validStyles, type Garment, type GarmentCategory, type GarmentType, type PublicTrial, type Availability, type MerchantProfile } from '../models/catalog'

function requireWrites() {
  if (!liveWritesEnabled) throw new Error('Live writes are disabled until the Firebase schema and rules are approved.')
}
export async function listGarments(uid: string): Promise<Garment[]> {
  const { db } = firebaseServices()
  const snapshot = await getDocs(collection(db, 'merchants', uid, 'garments'))
  return snapshot.docs.map(d => ({ ...d.data(), id: d.id } as Garment))
}
export async function getPublicTrial(slug: string): Promise<PublicTrial | null> {
  if (!/^[a-f0-9]{40}$/.test(slug)) return null
  const { db } = firebaseServices()
  const snapshot = await getDoc(doc(db, 'publicTryLinks', slug))
  if (!snapshot.exists()) return null
  const data = snapshot.data()
  if (!data.active || !isGarmentType(data.type) || !validStyles(data.type, data.styles) ||
      typeof data.title !== 'string' || typeof data.imageUrl !== 'string' ||
      (!data.imageUrl.startsWith('https://firebasestorage.googleapis.com/') &&
        !isCatalogReference(data.imageUrl, data.ownerUid, slug)) || typeof data.shopName !== 'string') return null
  return data as PublicTrial
}
export interface NewGarment {
  title: string
  type: GarmentType
  category?: GarmentCategory
  styles: string[]
  image: Blob
  shopName: string
  price?: number
  sku?: string
  color?: string
  notes?: string
  availability?: Availability
  pallu?: Blob
  blouse?: Blob
}
export async function publishGarment(uid: string, input: NewGarment): Promise<string> {
  requireWrites()
  if (!input.title.trim() || input.title.length > 100 || !input.shopName.trim() || input.shopName.length > 100 ||
      !isGarmentType(input.type) || !validStyles(input.type, input.styles) ||
      (input.type === 'ready-made' && !isCategory(input.category)) ||
      input.image.type !== 'image/webp' || input.image.size > 5 * 1024 * 1024 ||
      (input.price !== undefined && (!Number.isFinite(input.price) || input.price < 0))) throw new Error('Invalid garment details.')
  const { db } = firebaseServices()
  const slug = makeSlug()
  const imagePath = `merchants/${uid}/catalog/${slug}.webp`
  const imageUrl = await uploadCatalogImage(uid, slug, input.image)
  const references: { palluImageUrl?: string; blouseImageUrl?: string } = {}
  if (input.type === 'saree') {
    if (input.pallu) references.palluImageUrl = await uploadCatalogImage(uid, makeSlug(), input.pallu)
    if (input.blouse) references.blouseImageUrl = await uploadCatalogImage(uid, makeSlug(), input.blouse)
  }
  const shared = { title: input.title.trim(), type: input.type, styles: input.styles, imageUrl, active: true, ...references,
    ...(input.type === 'ready-made' ? { category: input.category } : {}) }
  const batch = writeBatch(db)
  batch.set(doc(db, 'merchants', uid, 'garments', slug), {
    ...shared, ownerUid: uid, imagePath, slug, shopName: input.shopName.trim(), ...(input.price !== undefined ? { price: input.price } : {}),
    ...(input.sku ? { sku: input.sku.trim() } : {}), ...(input.color ? { color: input.color.trim() } : {}),
    ...(input.notes ? { notes: input.notes.trim() } : {}), ...(input.availability ? { availability: input.availability } : {}),
    createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  })
  batch.set(doc(db, 'publicTryLinks', slug), {
    ...shared, ownerUid: uid, shopName: input.shopName.trim(), updatedAt: serverTimestamp()
  })
  await attachContact(batch, db, uid, slug)
  await batch.commit()
  return slug
}
export async function revokeTrial(uid: string, id: string): Promise<void> {
  requireWrites()
  const { db } = firebaseServices()
  const batch = writeBatch(db)
  batch.update(doc(db, 'merchants', uid, 'garments', id), { active: false, updatedAt: serverTimestamp() })
  batch.update(doc(db, 'publicTryLinks', id), { active: false, updatedAt: serverTimestamp() })
  await batch.commit()
}
export async function updateGarment(uid: string, id: string, input: { title: string; type: GarmentType; category?: GarmentCategory; styles: string[]; shopName: string; price?: number | null; sku?: string | null; color?: string | null; notes?: string | null; availability?: Availability | null }): Promise<void> {
  requireWrites()
  if (!/^[a-f0-9]{40}$/.test(id) || !input.title.trim() || input.title.length > 100 ||
      !input.shopName.trim() || input.shopName.length > 100 || !isGarmentType(input.type) ||
      !validStyles(input.type, input.styles) || (input.type === 'ready-made' && !isCategory(input.category)) ||
      (input.price != null && (!Number.isFinite(input.price) || input.price < 0))) {
    throw new Error('Invalid garment details.')
  }
  const { db } = firebaseServices()
  const shared = { title: input.title.trim(), type: input.type, styles: input.styles, updatedAt: serverTimestamp(),
    category: input.type === 'ready-made' ? input.category : null }
  const batch = writeBatch(db)
  batch.update(doc(db, 'merchants', uid, 'garments', id), { ...shared, shopName: input.shopName.trim(), ...(input.price !== undefined ? { price: input.price } : {}),
    ...(input.sku !== undefined ? { sku: input.sku } : {}), ...(input.color !== undefined ? { color: input.color } : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}), ...(input.availability !== undefined ? { availability: input.availability } : {}) })
  batch.update(doc(db, 'publicTryLinks', id), { ...shared, shopName: input.shopName.trim() })
  await attachContact(batch, db, uid, id)
  await batch.commit()
}
export async function getGarment(uid: string, id: string): Promise<Garment | null> {
  if (!/^[a-f0-9]{40}$/.test(id)) return null
  const { db } = firebaseServices()
  const snapshot = await getDoc(doc(db, 'merchants', uid, 'garments', id))
  return snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } as Garment : null
}

export function displayImageUrl(url: string): string {
  if (url.startsWith('supabase://')) {
    try { return catalogPublicUrl(url) } catch { return '' }
  }
  return emulatorMode ? url.replace('https://firebasestorage.googleapis.com', 'http://127.0.0.1:9199') : url
}

export async function getMerchantProfile(uid: string): Promise<MerchantProfile | null> {
  const { db } = firebaseServices()
  const snapshot = await getDoc(doc(db, 'merchants', uid))
  return snapshot.exists() ? snapshot.data() as MerchantProfile : null
}
export async function saveMerchantProfile(uid: string, profile: MerchantProfile): Promise<void> {
  requireWrites()
  if (!profile.shopName.trim() || profile.shopName.length > 100 ||
      (profile.phone !== null && !/^\+[1-9][0-9]{7,14}$/.test(profile.phone)) ||
      (profile.shareWhatsApp && !profile.phone)) throw new Error('Invalid profile.')
  const { db } = firebaseServices()
  const batch = writeBatch(db)
  batch.set(doc(db, 'merchants', uid), { ...profile, shopName: profile.shopName.trim(), updatedAt: serverTimestamp() })
  await batch.commit()
}
async function attachContact(batch: WriteBatch, db: Firestore, uid: string, id: string) {
  const profile = await getMerchantProfile(uid)
  if (profile?.shareWhatsApp && profile.phone) {
    batch.set(doc(db, 'publicShopContacts', id), { ownerUid: uid, phone: profile.phone, updatedAt: serverTimestamp() })
  }
}
export async function getPublicContact(id: string): Promise<string | null> {
  if (!/^[a-f0-9]{40}$/.test(id)) return null
  try {
    const { db } = firebaseServices()
    const snapshot = await getDoc(doc(db, 'publicShopContacts', id))
    const phone = snapshot.data()?.phone
    return typeof phone === 'string' && /^\+[1-9][0-9]{7,14}$/.test(phone) ? phone : null
  } catch { return null }
}
