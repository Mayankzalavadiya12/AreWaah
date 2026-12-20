import { describe, expect, it } from 'vitest'
import { authProblem } from '../src/services/authErrors'

describe('authentication messages', () => {
  it('distinguishes connectivity and password errors', () => {
    expect(authProblem({ code: 'auth/network-request-failed' })).toBe('authNetwork')
    expect(authProblem({ code: 'auth/weak-password' })).toBe('authPassword')
  })
  it('uses a common message for credential failures and a safe fallback', () => {
    expect(authProblem({ code: 'auth/user-not-found' })).toBe('authCredentials')
    expect(authProblem({ code: 'auth/wrong-password' })).toBe('authCredentials')
    expect(authProblem(null)).toBe('authUnavailable')
  })
})
