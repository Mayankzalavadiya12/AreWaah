import type { GarmentCategory, GarmentType } from '../models/catalog'

export const shades = ['#982040', '#154f52', '#43265e', '#244677', '#c27625', '#22232a']
export const fabricStyles = ['Kurti', 'Anarkali', 'Gown', 'Lehenga choli', 'Salwar suit', 'Kurta', 'Shirt']
export function fabricCategory(style: string): GarmentCategory {
  return ['Gown', 'Anarkali', 'Lehenga choli', 'Salwar suit'].includes(style) ? 'one-pieces' : 'tops'
}

type Options = {
  type: GarmentType; category: GarmentCategory; style: string; shade: string; blouseShade: string
  sleeve: string; neckline: string; garment?: Blob; blouse?: Blob; pallu?: Blob
}

// Construct a flat garment reference only. The person's image is never drawn here.
export async function outfitReference(o: Options): Promise<Blob> {
  if (o.type === 'ready-made' && o.garment) return o.garment
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 960
  const c = canvas.getContext('2d')!
  c.fillStyle = '#f7f6f2'
  c.fillRect(0, 0, 640, 960)
  const sari = o.type === 'saree'
  const kurta = o.type === 'fabric' && o.style === 'Kurta'
  const long = o.category === 'one-pieces'
  const hem = long ? 902 : o.style === 'Kurti' || o.style === 'Kurta' ? 795 : 686
  async function panel(path: string, color: string, texture?: Blob, trim = false, bounds = [40, 70, 560, 820]) {
    const shape = new Path2D(path)
    c.save()
    c.clip(shape)
    c.fillStyle = color
    c.fillRect(0, 0, 640, 960)
    if (texture) {
      const img = await createImageBitmap(texture)
      // Map one complete design to each panel, including its hem and borders.
      // Mirror narrow fabric margins instead of repeating a central square.
      const [x, y, w, h] = bounds
      if (sari && texture === o.blouse) {
        c.drawImage(img, x, y, w, h)
      } else {
        c.drawImage(img, x, y, w, h)
        for (const edge of [x, x + w]) {
          c.save()
          c.translate(2 * edge, 0)
          c.scale(-1, 1)
          c.drawImage(img, x, y, w, h)
          c.restore()
        }
      }
      img.close()
    } else if (trim) {
      c.fillStyle = '#edc884'
      for (let y = 16; y < 960; y += 38) for (let x = y % 76; x < 640; x += 76) {
        c.beginPath(); c.ellipse(x, y, 3, 6, .7, 0, Math.PI * 2); c.fill()
      }
    }
    const folds = c.createLinearGradient(80, 0, 560, 0)
    for (let i = 0; i <= 24; i++) folds.addColorStop(i/24, i%2 ? '#ffffff14' : '#12051727')
    c.fillStyle = folds
    c.fillRect(0, 0, 640, 960)
    c.lineWidth = trim ? 14 : 5
    c.strokeStyle = trim ? '#dbaf64' : '#0002'
    if (trim && !texture) c.stroke(shape)
    c.restore()
  }
  const skirt = 'M200 370 L440 370 Q455 570 554 888 Q320 945 86 888 Q185 570 200 370Z'
  if (o.category === 'bottoms') {
    await panel('M190 165 H450 L552 870 Q320 940 88 870Z', o.shade, undefined, true)
  } else {
    const neck = o.neckline === 'mandarin' ? 'Q320 173 390 95' : o.neckline === 'vNeck' ? 'L320 209 L390 95' :
      o.neckline === 'boat' ? 'Q320 140 390 95' : o.neckline === 'high' ? 'L260 70 H380 L390 95' : 'Q320 242 390 95'
    const length = { short: 275, half: 365, full: 558 }[o.sleeve] || 275
    const separate = sari || o.style === 'Lehenga choli'
    const width = o.style === 'Gown' || o.style === 'Anarkali' ? 82 : long ? 133 : 169
    const end = separate ? 356 : hem
    const body = kurta
      ? 'M250 95 ' + neck + ' L484 123 L601 '+length+' L513 '+(length+22)+' L458 258 L466 790 Q320 812 174 790 L182 258 L127 '+(length+22)+' L39 '+length+' L156 123Z'
      : 'M250 95 ' + neck + ' L496 135 L603 '+length+' L517 '+(length+32)+' L466 249 L436 346 L'+(640-width)+' '+end+' Q320 '+(end+38)+' '+width+' '+end+' L204 346 L174 249 L123 '+(length+32)+' L37 '+length+' L144 135Z'
    await panel(body, sari ? o.blouseShade : o.shade, sari ? o.blouse : o.garment, o.type !== 'ready-made', [36, 90, 568, Math.max(length+32, end+20)-90])
    if (kurta) {
      if (o.neckline === 'mandarin') {
        await panel('M250 95 L252 63 Q320 91 388 63 L390 95 Q320 173 250 95Z', o.shade, o.garment, false, [250, 63, 140, 72])
      }
      const start = o.neckline === 'vNeck' ? 210 : o.neckline === 'round' ? 169 : 135
      c.fillStyle = '#180e1733'
      c.fillRect(309, start, 22, 145)
      c.fillStyle = '#f4dbad'
      for (let i = 0; i < 4; i++) {
        c.beginPath(); c.arc(320, start + 17 + i * 36, 4, 0, Math.PI * 2); c.fill()
      }
    }
    if (separate) await panel(skirt, o.shade, o.garment, true, [86, 370, 468, 548])
    if (sari) {
      c.save()
      if (o.style === 'Gujarati seedha pallu') { c.translate(640,0); c.scale(-1,1) }
      const drape = o.pallu || o.garment
      await panel('M395 92 L488 127 L539 742 L428 774Z', o.shade, drape, true, [395, 92, 144, 682])
      // Wrap the fabric across the torso and tuck it into the waist.
      await panel('M187 327 Q316 280 395 92 L488 127 Q441 260 449 410 Q313 462 184 432Z',
        o.shade, drape, true, [184, 92, 304, 354])
      c.restore()
    }
  }
  return new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('INVALID_PHOTO')), 'image/webp', .95))
}
