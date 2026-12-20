import { initializeApp, getApps, type FirebaseApp } from 'firebase/app'
import { getAuth, connectAuthEmulator, type Auth } from 'firebase/auth'
import { getFirestore, connectFirestoreEmulator, type Firestore } from 'firebase/firestore'
import { getStorage, connectStorageEmulator, type FirebaseStorage } from 'firebase/storage'

const env = import.meta.env
export const emulatorMode = env.DEV && env.MODE === 'emulator'
const config = emulatorMode ? {
  apiKey: 'local-emulator-key',
  authDomain: 'arewaah.firebaseapp.com',
  projectId: 'arewaah',
  storageBucket: 'arewaah.appspot.com',
  appId: '1:123456789:web:local'
} : {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  appId: env.VITE_FIREBASE_APP_ID
}
export const firebaseReady = Boolean(config.apiKey && config.authDomain && config.appId && config.projectId === 'arewaah')
const allowedBuckets = ['arewaah.appspot.com', 'arewaah.firebasestorage.app']
export const storageReady = emulatorMode && firebaseReady && allowedBuckets.includes(config.storageBucket || '')
export const liveWritesEnabled = firebaseReady && (emulatorMode || env.VITE_ENABLE_LIVE_WRITES === 'true')
type Services = { app: FirebaseApp; auth: Auth; db: Firestore; storage: FirebaseStorage | null }
let services: Services | undefined
export function firebaseServices(): Services {
  if (!firebaseReady) throw new Error('Firebase is not configured for project arewaah.')
  if (services) return services
  const app = getApps()[0] || initializeApp(config)
  if (app.options.projectId !== 'arewaah') throw new Error('Unexpected Firebase project.')
  const auth = getAuth(app)
  const db = getFirestore(app)
  const storage = storageReady ? getStorage(app) : null
  if (emulatorMode) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    connectFirestoreEmulator(db, '127.0.0.1', 8080)
    if (storage) connectStorageEmulator(storage, '127.0.0.1', 9199)
  }
  services = { app, auth, db, storage }
  return services
}
