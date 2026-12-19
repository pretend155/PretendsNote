import type { HTMLAttributes, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { usePreferences } from '../preferences'

type TiltCardProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode
  intensity?: number
}

/**
 * 轻量 3D 微倾与镜面流光卡片容器，支持全局减少动画和氛围特效开关。
 */
export function TiltCard({
  children,
  className = '',
  intensity = 4.2,
  onPointerMove,
  onPointerLeave,
  ...rest
}: TiltCardProps) {
  const { ambientEffects, reduceMotion } = usePreferences()
  const active = ambientEffects.enabled && ambientEffects.cardTilt && !reduceMotion

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    onPointerMove?.(event)
    if (!active && (!ambientEffects.enabled || !ambientEffects.glow || reduceMotion)) return
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const px = (event.clientX - rect.left) / rect.width
    const py = (event.clientY - rect.top) / rect.height
    const rx = (0.5 - py) * intensity * 2
    const ry = (px - 0.5) * intensity * 2
    event.currentTarget.style.setProperty('--tilt-rx', `${rx.toFixed(2)}deg`)
    event.currentTarget.style.setProperty('--tilt-ry', `${ry.toFixed(2)}deg`)
    event.currentTarget.style.setProperty('--tilt-gx', `${(px * 100).toFixed(1)}%`)
    event.currentTarget.style.setProperty('--tilt-gy', `${(py * 100).toFixed(1)}%`)
  }

  function handlePointerLeave(event: ReactPointerEvent<HTMLDivElement>) {
    onPointerLeave?.(event)
    event.currentTarget.style.removeProperty('--tilt-rx')
    event.currentTarget.style.removeProperty('--tilt-ry')
    event.currentTarget.style.removeProperty('--tilt-gx')
    event.currentTarget.style.removeProperty('--tilt-gy')
  }

  return (
    <div
      className={`v2-tilt-card ${active ? 'tilt-enabled' : ''} ${className}`.trim()}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      {...rest}
    >
      {children}
    </div>
  )
}
