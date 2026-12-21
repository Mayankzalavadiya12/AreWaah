import { useEffect, useRef, useState } from 'react'
import { useApp } from '../context/AppContext'
import { Icon } from './Icon'
import { readImage } from '../utils/images'
export type SelectedImage = { blob: Blob; preview: string }
export function useSelectedImage() {
  const [image, setImage] = useState<SelectedImage | null>(null)
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.preview) }, [image])
  return [image, setImage] as const
}
export function ImagePicker({ label, image, onChange, camera = false }: {
  label: string; image: SelectedImage | null; onChange: (image: SelectedImage | null) => void; camera?: boolean
}) {
  const { t } = useApp()
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  useEffect(() => {
    if (video.current && stream) video.current.srcObject = stream
    return () => { stream?.getTracks().forEach(track => track.stop()) }
  }, [stream])
  async function select(file?: File) {
    if (!file) return
    setError('')
    try {
      const result = await readImage(file, camera)
      if (mounted.current) onChange(result)
      else URL.revokeObjectURL(result.preview)
    } catch { if (mounted.current) setError(t('imageError')) }
    if (input.current) input.current.value = ''
  }
  async function startCamera() {
    setError('')
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable')
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false })
      if (!mounted.current) { media.getTracks().forEach(track => track.stop()); return }
      setStream(media)
    } catch { setError(t('cameraError')) }
  }
  function capture() {
    if (!video.current?.videoWidth) return
    const canvas = document.createElement('canvas')
    canvas.width = video.current.videoWidth
    canvas.height = video.current.videoHeight
    canvas.getContext('2d')?.drawImage(video.current, 0, 0)
    canvas.toBlob(blob => {
      if (blob && mounted.current) void select(new File([blob], 'capture.jpg', { type: 'image/jpeg' }))
      setStream(null)
    }, 'image/jpeg', 0.95)
  }
  return <div className="image-picker">
    <h3>{label}</h3>
    {stream ? <div className="camera-view">
      <video ref={video} autoPlay muted playsInline />
      <div className="inline-actions"><button className="button button-primary" type="button" onClick={capture}>{t('capture')}</button>
      <button className="button button-outline" type="button" onClick={() => setStream(null)}>{t('cancel')}</button></div>
    </div> : <>
      <button className={`upload-zone ${image ? 'has-image' : ''} ${dragging ? 'is-dragging' : ''}`} type="button" onClick={() => input.current?.click()}
        onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (!dragging) setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files.length === 1) void select(e.dataTransfer.files[0]) }}>
        {image ? <img src={image.preview} alt={label} /> : <><span className="upload-icon"><Icon name="upload" size={24} /></span><strong>{t('upload')}</strong><small>{t('photoHint')}</small></>}
        {image && <span className="change-label">{t('change')}</span>}
      </button>
      {(camera || image) && <div className="photo-tools">
        {image && <button className="text-button" type="button" onClick={() => onChange(null)}><Icon name="close" size={16} />{t('removeImage')}</button>}
        {camera && <button className="text-button camera-button" type="button" onClick={() => void startCamera()}><Icon name="camera" size={18} />{t('camera')}</button>}
      </div>}
    </>}
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} onChange={e => void select(e.target.files?.[0])} />
    {error && <p className="field-error" role="alert">{error}</p>}
  </div>
}
