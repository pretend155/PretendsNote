import type { PointerEvent, ReactNode } from 'react'

/** 局部收藏反光：不启动动画循环，也不捕获点击。 */
export function CollectionFoil({ children, className = '' }: { children: ReactNode; className?: string }) {
  function move(event: PointerEvent<HTMLSpanElement>) {
    if (event.currentTarget.closest('.reduce-motion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const box = event.currentTarget.getBoundingClientRect()
    event.currentTarget.style.setProperty('--foil-position', `${100 - (event.clientX - box.left) / box.width * 100}%`)
  }
  return <span className={`collection-foil ${className}`} onPointerMove={move} onPointerLeave={event => event.currentTarget.style.removeProperty('--foil-position')}>{children}</span>
}
