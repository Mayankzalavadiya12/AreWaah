import type { User } from 'firebase/auth'
import { localShop } from './tryOn'

export interface Activity {
  images: number
  logins: number
  lastLogin: number
  links: Record<string, number>
  sync: 'local' | 'pending' | 'synced'
}

export async function merchantHeaders(user: User | null): Promise<Record<string, string>> {
  if (!user || !localShop || import.meta.env.MODE === 'emulator') return {}
  return { Authorization: 'Bearer ' + await user.getIdToken() }
}

export async function readActivity(user: User): Promise<Activity> {
  const headers = await merchantHeaders(user)
  if (!headers.Authorization) throw new Error('Activity unavailable')
  const response = await fetch('http://127.0.0.1:8000/v1/merchant/activity', {
    method: 'POST', headers, credentials: 'omit', cache: 'no-store', redirect: 'error'
  })
  if (!response.ok) throw new Error('Activity unavailable')
  return response.json()
}
