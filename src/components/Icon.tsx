import type { CSSProperties } from 'react'
const paths = {
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  upRight: 'M7 17 17 7M8 7h9v9',
  globe: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm-10-10h20M12 2c3 3 5 6 5 10s-2 7-5 10c-3-3-5-6-5-10s2-7 5-10Z',
  mirror: 'M8 3h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4h-2v3h-4v-3H8a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4Z',
  spark: 'm12 2 2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6L12 2Z',
  store: 'M3 10 5 4h14l2 6M4 10v10h16V10M3 10c0 3 4 4 5 1 1 3 4 3 5 0 1 3 4 3 5 0 1 2 3 2 3-1M9 20v-6h6v6',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6',
  image: 'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6M16 8h.01',
  check: 'm4 12 5 5L20 6',
  link: 'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',
  menu: 'M3 6h18M3 12h18M3 18h18',
  close: 'M5 5l14 14M19 5 5 19',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  shield: 'M12 2 3 6v6c0 5 4 8 9 10 5-2 9-5 9-10V6l-9-4Zm-5 10 3 3 7-7',
  download: 'M12 3v13m-5-5 5 5 5-5M4 18v3h16v-3',
  grid: 'M3 3h8v8H3zM14 3h7v8h-7zM3 14h8v7H3zM14 14h7v7h-7z',
  user: 'M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM3 22v-2a7 7 0 0 1 7-6h4a7 7 0 0 1 7 6v2',
  copy: 'M8 8h13v13H8zM3 16V3h13',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-16v6l4 3'
}
export type IconName = keyof typeof paths
export function Icon({ name, size = 20, className, style }: { name: IconName; size?: number; className?: string; style?: CSSProperties }) {
  return <svg className={className} style={style} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>
}
