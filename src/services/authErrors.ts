import type { ExtraKey } from '../locales/extra'

export function authProblem(error: unknown): ExtraKey {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : ''
  if (code === 'auth/network-request-failed') return 'authNetwork'
  if (code === 'auth/weak-password' || code === 'auth/password-does-not-meet-requirements') return 'authPassword'
  if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found',
    'auth/email-already-in-use', 'auth/invalid-email', 'auth/user-disabled'].includes(String(code))) return 'authCredentials'
  return 'authUnavailable'
}
