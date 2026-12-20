// Run only through the local Firebase emulators.
import { readFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { doc, collection, getDoc, getDocs, updateDoc, deleteDoc, writeBatch, serverTimestamp } from 'firebase/firestore'
import { ref, uploadBytes, getBytes, deleteObject } from 'firebase/storage'

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_STORAGE_EMULATOR_HOST) {
  throw new Error('Start the Firestore and Storage emulators before running these tests.')
}
const env = await initializeTestEnvironment({
  projectId: 'arewaah',
  firestore: { rules: await readFile('firebase/firestore.rules', 'utf8') },
  storage: { rules: await readFile('firebase/storage.rules', 'utf8') }
})
const id = randomBytes(20).toString('hex')
const imageUrl = 'https://firebasestorage.googleapis.com/v0/b/arewaah.appspot.com/o/merchants%2FmerchantA%2Fcatalog%2F' + id + '.webp?alt=media&token=test'
const a = env.authenticatedContext('merchantA', { merchant: true, email_verified: true })
const b = env.authenticatedContext('merchantB', { merchant: true, email_verified: true })
const unapproved = env.authenticatedContext('unapproved', { email_verified: true })
const anonymous = env.unauthenticatedContext()
const shared = { ownerUid: 'merchantA', title: 'Silk saree', shopName: 'Test boutique', type: 'saree',
  styles: ['Classic Nivi'], imageUrl, active: true }
function publish(context, uid = 'merchantA', url = imageUrl) {
  const db = context.firestore()
  const batch = writeBatch(db)
  batch.set(doc(db, 'merchants', uid, 'garments', id), {
    ...shared, imageUrl: url, ownerUid: uid, imagePath: 'merchants/' + uid + '/catalog/' + id + '.webp',
    slug: id, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  })
  batch.set(doc(db, 'publicTryLinks', id), { ...shared, imageUrl: url, ownerUid: uid, updatedAt: serverTimestamp() })
  return batch.commit()
}
try {
  await assertFails(publish(unapproved, 'unapproved'))
  await assertFails(publish(anonymous))
  await assertFails(publish(a, 'merchantA', 'https://firebasestorage.googleapis.com/v0/b/arewaah.appspot.com/o/another-object'))
  const pilotId = randomBytes(20).toString('hex')
  function publishPilot(context, imageOwner) {
    const db = context.firestore()
    const imageUrl = 'supabase://arewaah-catalog/merchants/' + imageOwner + '/catalog/' + pilotId + '.webp'
    const batch = writeBatch(db)
    batch.set(doc(db, 'merchants', 'merchantA', 'garments', pilotId), {
      ...shared, imageUrl, imagePath: 'merchants/merchantA/catalog/' + pilotId + '.webp',
      slug: pilotId, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    })
    batch.set(doc(db, 'publicTryLinks', pilotId), { ...shared, imageUrl, updatedAt: serverTimestamp() })
    return batch.commit()
  }
  await assertFails(publishPilot(a, 'merchantB'))
  await assertFails(publishPilot(b, 'merchantA'))
  await assertSucceeds(publishPilot(a, 'merchantA'))
  await assertSucceeds(getDoc(doc(anonymous.firestore(), 'publicTryLinks', pilotId)))
  const categoryId = randomBytes(20).toString('hex')
  const categoryUrl = 'supabase://arewaah-catalog/merchants/merchantA/catalog/' + categoryId + '.webp'
  const categoryBatch = writeBatch(a.firestore())
  categoryBatch.set(doc(a.firestore(), 'merchants', 'merchantA', 'garments', categoryId), {
    ...shared, type: 'ready-made', styles: ['Standard'], category: 'tops', imageUrl: categoryUrl,
    imagePath: 'merchants/merchantA/catalog/' + categoryId + '.webp', slug: categoryId,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  })
  categoryBatch.set(doc(a.firestore(), 'publicTryLinks', categoryId), {
    ...shared, type: 'ready-made', styles: ['Standard'], category: 'tops', imageUrl: categoryUrl, updatedAt: serverTimestamp()
  })
  await assertSucceeds(categoryBatch.commit())
  await assertFails(updateDoc(doc(a.firestore(), 'publicTryLinks', categoryId), {
    category: 'bottoms', updatedAt: serverTimestamp()
  }))
  await assertSucceeds(publish(a))
  await assertSucceeds(getDoc(doc(anonymous.firestore(), 'publicTryLinks', id)))
  await assertFails(getDocs(collection(anonymous.firestore(), 'publicTryLinks')))
  await assertFails(getDoc(doc(b.firestore(), 'merchants', 'merchantA', 'garments', id)))
  await assertFails(updateDoc(doc(b.firestore(), 'publicTryLinks', id), { title: 'Changed', updatedAt: serverTimestamp() }))
  await assertFails(updateDoc(doc(a.firestore(), 'publicTryLinks', id), { title: 'Unpaired update', updatedAt: serverTimestamp() }))
  await assertFails(deleteDoc(doc(a.firestore(), 'publicTryLinks', id)))
  const storagePath = 'merchants/merchantA/catalog/' + id + '.webp'
  const bytes = new Uint8Array([82, 73, 70, 70])
  await assertFails(uploadBytes(ref(anonymous.storage(), storagePath), bytes, { contentType: 'image/webp' }))
  await assertFails(uploadBytes(ref(b.storage(), storagePath), bytes, { contentType: 'image/webp' }))
  await assertFails(uploadBytes(ref(a.storage(), storagePath), bytes, { contentType: 'text/plain' }))
  await assertSucceeds(uploadBytes(ref(a.storage(), storagePath), bytes, { contentType: 'image/webp' }))
  await assertFails(uploadBytes(ref(a.storage(), storagePath), bytes, { contentType: 'image/webp' }))
  await assertSucceeds(getBytes(ref(anonymous.storage(), storagePath)))
  await assertFails(deleteObject(ref(a.storage(), storagePath)))
  const db = a.firestore()
  const edit = writeBatch(db)
  edit.update(doc(db, 'merchants', 'merchantA', 'garments', id), { title: 'Edited saree', updatedAt: serverTimestamp() })
  edit.update(doc(db, 'publicTryLinks', id), { title: 'Edited saree', updatedAt: serverTimestamp() })
  await assertSucceeds(edit.commit())
  const batch = writeBatch(db)
  batch.update(doc(db, 'merchants', 'merchantA', 'garments', id), { active: false, updatedAt: serverTimestamp() })
  batch.update(doc(db, 'publicTryLinks', id), { active: false, updatedAt: serverTimestamp() })
  await assertSucceeds(batch.commit())
  await assertFails(getDoc(doc(anonymous.firestore(), 'publicTryLinks', id)))
  await assertSucceeds(getDoc(doc(a.firestore(), 'publicTryLinks', id)))
  const profileRef = doc(db, 'merchants', 'merchantA')
  const profile = { shopName: 'Test boutique', phone: '+919876543210', shareWhatsApp: true, updatedAt: serverTimestamp() }
  await assertFails(updateDoc(doc(b.firestore(), 'merchants', 'merchantA'), profile))
  await assertSucceeds(writeBatchProfile(db, profile))
  function writeBatchProfile(database, data) {
    const write = writeBatch(database)
    write.set(doc(database, 'merchants', 'merchantA'), data)
    return write.commit()
  }
  const contactId = randomBytes(20).toString('hex')
  const referenceId = randomBytes(20).toString('hex')
  const refUrl = 'supabase://arewaah-catalog/merchants/merchantA/catalog/' + contactId + '.webp'
  const refUrl2 = 'supabase://arewaah-catalog/merchants/merchantA/catalog/' + referenceId + '.webp'
  const withContact = writeBatch(db)
  const contactShared = { ...shared, imageUrl: refUrl, palluImageUrl: refUrl2 }
  withContact.set(doc(db, 'merchants', 'merchantA', 'garments', contactId), {
    ...contactShared, imagePath: 'merchants/merchantA/catalog/' + contactId + '.webp', slug: contactId,
    sku: 'PRIVATE-SKU', notes: 'Private notes', availability: 'available',
    createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  })
  withContact.set(doc(db, 'publicTryLinks', contactId), { ...contactShared, updatedAt: serverTimestamp() })
  withContact.set(doc(db, 'publicShopContacts', contactId), {
    ownerUid: 'merchantA', phone: profile.phone, updatedAt: serverTimestamp()
  })
  await assertSucceeds(withContact.commit())
  const fabricId = randomBytes(20).toString('hex')
  const fabricUrl = 'supabase://arewaah-catalog/merchants/merchantA/catalog/' + fabricId + '.webp'
  const fabricShared = { ...shared, type: 'fabric', styles: ['Formal shirt', 'Blazer', 'Salwar suit', 'Gown'], imageUrl: fabricUrl }
  const fabricBatch = writeBatch(db)
  fabricBatch.set(doc(db, 'merchants', 'merchantA', 'garments', fabricId), {
    ...fabricShared, imagePath: 'merchants/merchantA/catalog/' + fabricId + '.webp', slug: fabricId,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  })
  fabricBatch.set(doc(db, 'publicTryLinks', fabricId), { ...fabricShared, updatedAt: serverTimestamp() })
  await assertSucceeds(fabricBatch.commit())
  const publicLink = await assertSucceeds(getDoc(doc(anonymous.firestore(), 'publicTryLinks', contactId)))
  if ('notes' in publicLink.data() || 'sku' in publicLink.data()) throw new Error('Private metadata leaked')
  await assertSucceeds(getDoc(doc(anonymous.firestore(), 'publicShopContacts', contactId)))
  await assertFails(getDoc(doc(b.firestore(), 'merchants', 'merchantA')))
  await assertSucceeds(updateDoc(profileRef, { shareWhatsApp: false, updatedAt: serverTimestamp() }))
  await assertFails(getDoc(doc(anonymous.firestore(), 'publicShopContacts', contactId)))
  await assertSucceeds(getDoc(doc(anonymous.firestore(), 'publicTryLinks', contactId)))
  await assertFails(updateDoc(doc(b.firestore(), 'publicShopContacts', contactId), {
    phone: '+919999999999', updatedAt: serverTimestamp()
  }))
  console.log('Firestore and Storage authorization, publication, and revocation checks passed.')
} finally {
  await env.cleanup()
}
