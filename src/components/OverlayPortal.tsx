import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

type OverlayPortalProps = {
  children: ReactNode
  lockScroll?: boolean
}

/**
 * 将全屏弹窗、确认遮罩与灯箱统一挂载至 document.body，
 * 避免被带有动画/transform 的页面容器截断 position: fixed 包含块。
 */
export function OverlayPortal({ children, lockScroll = false }: OverlayPortalProps) {
  useEffect(() => {
    if (!lockScroll || typeof document === 'undefined') return
    const page = document.querySelector<HTMLElement>('.page')
    const previousOverflow = page?.style.overflow ?? ''
    if (page) {
      page.style.overflow = 'hidden'
    }
    return () => {
      if (page) {
        page.style.overflow = previousOverflow
      }
    }
  }, [lockScroll])

  if (typeof document === 'undefined') return null
  return createPortal(children, document.body)
}
