export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
export async function readImage(file: File, preservePixels = false): Promise<{ blob: Blob; preview: string }> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPEG, PNG or WebP image.')
  if (file.size > MAX_IMAGE_BYTES) throw new Error('Image must be 10 MB or smaller.')
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff
  const isPng = [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => header[i] === v)
  const isWebp = String.fromCharCode(...header.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...header.slice(8, 12)) === 'WEBP'
  if ((file.type === 'image/jpeg' && !isJpeg) || (file.type === 'image/png' && !isPng) ||
      (file.type === 'image/webp' && !isWebp)) throw new Error('Image format does not match.')
  const bitmap = await createImageBitmap(file)
  try {
    if (bitmap.width < 128 || bitmap.height < 128 || bitmap.width * bitmap.height > 12000000) {
      throw new Error('Choose an image at least 128 × 128 pixels and no larger than 12 megapixels.')
    }
    const scale = preservePixels ? 1 : Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Image processing is unavailable in this browser.')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const encode = (quality: number) => new Promise<Blob>((resolve, reject) => canvas.toBlob(
      b => b ? resolve(b) : reject(new Error('Could not prepare image.')), preservePixels ? 'image/png' : 'image/webp', quality))
    let blob = await encode(.9)
    if (!preservePixels) {
      for (const quality of [.82, .74, .66]) {
        if (blob.size <= 1024 * 1024) break
        blob = await encode(quality)
      }
      if (blob.size > 5 * 1024 * 1024) throw new Error('Prepared image is too large.')
    }
    if (preservePixels && blob.size > 7 * 1024 * 1024) throw new Error('Photo is too large after conversion.')
    return { blob, preview: URL.createObjectURL(blob) }
  } finally { bitmap.close() }
}
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(new Error('Could not read image.'))
    reader.readAsDataURL(blob)
  })
}
