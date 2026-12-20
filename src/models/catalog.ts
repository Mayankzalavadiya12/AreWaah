export const garmentTypes = ['ready-made', 'saree', 'fabric'] as const
export type GarmentType = typeof garmentTypes[number]
export const categories = ['tops', 'bottoms', 'one-pieces'] as const
export type GarmentCategory = typeof categories[number]
export function isCategory(value: unknown): value is GarmentCategory {
  return typeof value === 'string' && (categories as readonly string[]).includes(value)
}
export const stylesByType: Record<GarmentType, readonly string[]> = {
  'ready-made': ['Standard'],
  saree: ['Gujarati seedha pallu', 'Classic Nivi', 'Bengali', 'Modern designer'],
  fabric: ['Kurta', 'Shirt', 'Formal shirt', 'Casual shirt', 'Sherwani', 'Nehru jacket', 'Blazer', 'Kurti', 'Salwar suit', 'Anarkali', 'Gown', 'Lehenga choli']
}
export interface Garment {
  id: string
  ownerUid: string
  shopName: string
  title: string
  type: GarmentType
  category?: GarmentCategory
  imagePath: string
  imageUrl: string
  styles: string[]
  slug: string
  active: boolean
  price?: number | null
  sku?: string | null
  color?: string | null
  notes?: string | null
  availability?: Availability | null
  palluImageUrl?: string
  blouseImageUrl?: string
}
export type Availability = 'available' | 'limited' | 'unavailable'
export interface MerchantProfile {
  shopName: string
  phone: string | null
  shareWhatsApp: boolean
}
export interface PublicTrial {
  title: string
  type: GarmentType
  category?: GarmentCategory
  imageUrl: string
  styles: string[]
  active: boolean
  shopName: string
  palluImageUrl?: string
  blouseImageUrl?: string
}
export function isGarmentType(value: unknown): value is GarmentType {
  return typeof value === 'string' && (garmentTypes as readonly string[]).includes(value)
}
export function validStyles(type: GarmentType, styles: unknown): styles is string[] {
  return Array.isArray(styles) && styles.length > 0 && styles.every(s => typeof s === 'string' && stylesByType[type].includes(s))
}
export function makeSlug(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(20)), b => b.toString(16).padStart(2, '0')).join('')
}
