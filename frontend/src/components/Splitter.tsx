import { useState } from 'react'
import { useT } from '../i18n/useT'

/** Séparateur vertical redimensionnable (souris et clavier). */
export function Splitter({ width, onChange, min = 240, max = 1200 }: { width: number; onChange: (w: number) => void; min?: number; max?: number }) {
  const t = useT()
  const [dragging, setDragging] = useState(false)
  const clamp = (w: number) => Math.min(Math.min(max, window.innerWidth - 360), Math.max(min, w))
  return (
    <div
      className="splitter no-print"
      role="separator"
      aria-orientation="vertical"
      aria-label={t.app.resizeEditor}
      aria-valuenow={Math.round(width)}
      tabIndex={0}
      data-dragging={dragging}
      onPointerDown={(e) => {
        e.preventDefault()
        const startX = e.clientX
        const startW = width
        setDragging(true)
        const move = (ev: PointerEvent) => onChange(clamp(startW + ev.clientX - startX))
        const up = () => {
          setDragging(false)
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', up)
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') onChange(clamp(width - 24))
        if (e.key === 'ArrowRight') onChange(clamp(width + 24))
      }}
    />
  )
}
