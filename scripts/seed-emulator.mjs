// Create an approved test merchant in the local Auth emulator only.
const base = 'http://127.0.0.1:9099'
const email = 'merchant@arewaah.test'
const password = 'LocalTest123!'
async function request(path, body, owner = false) {
  const response = await fetch(base + path, {
    method: 'POST', redirect: 'error',
    headers: { 'Content-Type': 'application/json', ...(owner ? { Authorization: 'Bearer owner' } : {}) },
    body: JSON.stringify(body)
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error?.message || 'Auth emulator request failed')
  return data
}
let account
try {
  account = await request('/identitytoolkit.googleapis.com/v1/accounts:signUp?key=local-emulator-key', { email, password, returnSecureToken: true })
} catch (error) {
  if (!String(error).includes('EMAIL_EXISTS')) throw error
  account = await request('/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=local-emulator-key', { email, password, returnSecureToken: true })
}
await request('/identitytoolkit.googleapis.com/v1/accounts:update?key=local-emulator-key', {
  localId: account.localId, emailVerified: true, customAttributes: JSON.stringify({ merchant: true })
}, true)
console.log('Local emulator merchant ready:', email, '/', password)
