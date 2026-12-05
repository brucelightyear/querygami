import { useCallback, useEffect, useRef, useState } from 'react'

export interface View {
  x: number
  y: number
  zoom: number
}

const MIN = 0.2
const MAX = 3
const clamp = (z: number) => Math.min(MAX, Math.max(MIN, z))

/** Zoom, déplacement et ajustement d'un contenu dans une fenêtre d'affichage. */
export function usePanZoom() {
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const [view, setView] = useState<View>({ x: 16, y: 16, zoom: 1 })
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null)

  const zoomAt = useCallback((factor: number, cx?: number, cy?: number) => {
    setView((v) => {
      const vp = viewportRef.current
      const px = cx ?? (vp ? vp.clientWidth / 2 : 0)
      const py = cy ?? (vp ? vp.clientHeight / 2 : 0)
      const zoom = clamp(v.zoom * factor)
      const k = zoom / v.zoom
      return { zoom, x: px - (px - v.x) * k, y: py - (py - v.y) * k }
    })
  }, [])

  const fit = useCallback(() => {
    const vp = viewportRef.current
    const ct = contentRef.current
    if (!vp || !ct) return
    const w = ct.offsetWidth
    const h = ct.offsetHeight
    if (!w || !h) return
    const margin = 24
    const zoom = clamp(Math.min((vp.clientWidth - margin * 2) / w, (vp.clientHeight - margin * 2) / h, 1.25))
    setView({
      zoom,
      x: Math.max(margin, (vp.clientWidth - w * zoom) / 2),
      y: Math.max(margin, (vp.clientHeight - h * zoom) / 2),
    })
  }, [])

  const reset = useCallback(() => setView({ x: 16, y: 16, zoom: 1 }), [])

  useEffect(() => {
    const vp = viewportRef.current
    if (!vp) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = vp.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey) {
        zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top)
      } else {
        const dx = e.shiftKey ? e.deltaY : e.deltaX
        const dy = e.shiftKey ? 0 : e.deltaY
        setView((v) => ({ ...v, x: v.x - dx, y: v.y - dy }))
      }
    }
    vp.addEventListener('wheel', onWheel, { passive: false })
    return () => vp.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) < 4) return
    if (!d.moved) {
      d.moved = true
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    }
    setView((v) => ({ ...v, x: d.vx + dx, y: d.vy + dy }))
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (d?.moved) {
      ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
      // Empêche le clic qui suit un déplacement de sélectionner une cellule.
      const stop = (ev: Event) => {
        ev.stopPropagation()
        window.removeEventListener('click', stop, true)
      }
      window.addEventListener('click', stop, true)
      setTimeout(() => window.removeEventListener('click', stop, true), 0)
    }
  }

  return {
    viewportRef,
    contentRef,
    view,
    zoomIn: () => zoomAt(1.2),
    zoomOut: () => zoomAt(1 / 1.2),
    reset,
    fit,
    handlers: { onPointerDown, onPointerMove, onPointerUp },
  }
}
