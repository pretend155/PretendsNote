import { useEffect, useRef } from 'react'
import { usePreferences } from '../preferences'
import type { ThemeSkinId } from '../themeSkin'

type Particle = {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  alpha: number
  phase: number
  spin: number
  hue: number
}

function createParticle(width: number, height: number, skin: ThemeSkinId, initial = false): Particle {
  if (skin === 'sakura-glass' || skin === 'maple-dusk' || skin === 'first-snow') {
    return {
      x: Math.random() * width,
      y: initial ? Math.random() * height : -20,
      vx: -0.25 + Math.random() * 0.55,
      vy: 0.35 + Math.random() * 0.55,
      size: skin === 'first-snow' ? 1.5 + Math.random() * 2.5 : 4 + Math.random() * 5.5,
      alpha: 0.28 + Math.random() * 0.34,
      phase: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.025,
      hue: skin === 'maple-dusk' ? 12 + Math.random() * 25 : 335 + Math.random() * 20,
    }
  }
  if (skin === 'starry-night' || skin === 'cyber-noir') {
    return {
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.08,
      vy: -0.05 - Math.random() * 0.12,
      size: 1 + Math.random() * 2.1,
      alpha: 0.22 + Math.random() * 0.58,
      phase: Math.random() * Math.PI * 2,
      spin: 0.015 + Math.random() * 0.025,
      hue: skin === 'cyber-noir' ? (Math.random() > 0.5 ? 175 + Math.random() * 18 : 252 + Math.random() * 28) : 215 + Math.random() * 95,
    }
  }
  if (skin === 'warm-study') {
    return {
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.16,
      vy: -0.06 - Math.random() * 0.14,
      size: 1.8 + Math.random() * 3.2,
      alpha: 0.18 + Math.random() * 0.34,
      phase: Math.random() * Math.PI * 2,
      spin: 0.01 + Math.random() * 0.018,
      hue: 28 + Math.random() * 18,
    }
  }
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    vx: (Math.random() - 0.5) * 0.22,
    vy: -0.14 - Math.random() * 0.22,
    size: 8 + Math.random() * 14,
    alpha: 0.12 + Math.random() * 0.16,
    phase: Math.random() * Math.PI * 2,
    spin: 0.008 + Math.random() * 0.016,
    hue: skin === 'summer-sky' ? 65 + Math.random() * 45 : 190 + Math.random() * 110,
  }
}

/**
 * 轻量低耗底层氛围光晕与 Canvas 粒子层，
 * 支持多套皮肤风格切换、窗口失焦自动暂停与减少动画兜底。
 */
export function AmbientBackdrop() {
  const { themeSkin, ambientEffects, reduceMotion } = usePreferences()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const particlesActive = ambientEffects.enabled && ambientEffects.particles && !reduceMotion

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !particlesActive) return
    const context = canvas.getContext('2d')
    if (!context) return

    let width = window.innerWidth
    let height = window.innerHeight
    let dpr = Math.min(window.devicePixelRatio || 1, 2)
    const count = { low: 12, normal: 30, high: 60 }[ambientEffects.quality]
    const interval = 1000 / { low: 20, normal: 40, high: 60 }[ambientEffects.quality]
    let previous = 0
    let particles: Particle[] = []
    let rafId = 0
    let meteorTimer = 0
    let meteor: { x: number; y: number; vx: number; vy: number; life: number } | null = null

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.floor(width * dpr))
      canvas.height = Math.max(1, Math.floor(height * dpr))
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      particles = Array.from({ length: count }, () => createParticle(width, height, themeSkin, true))
    }

    resize()
    window.addEventListener('resize', resize)

    const tick = (time: number) => {
      if (document.hidden || !document.hasFocus()) return
      if (time - previous < interval - 1) {
        rafId = window.requestAnimationFrame(tick)
        return
      }
      previous = time
      context.clearRect(0, 0, width, height)

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i]
        p.phase += p.spin

        if (themeSkin === 'sakura-glass' || themeSkin === 'maple-dusk' || themeSkin === 'first-snow') {
          p.x += p.vx + Math.sin(p.phase) * 0.25
          p.y += p.vy
          if (p.y > height + 24 || p.x < -30 || p.x > width + 30) {
            particles[i] = createParticle(width, height, themeSkin, false)
            continue
          }
          context.save()
          context.translate(p.x, p.y)
          context.rotate(p.phase * 1.4)
          context.fillStyle = `hsla(${p.hue}, 78%, 78%, ${p.alpha})`
          context.beginPath()
          if (themeSkin === 'first-snow') {
            context.fillStyle = 'rgba(225, 242, 255, ' + (p.alpha + 0.25) + ')'
            context.strokeStyle = 'rgba(110, 160, 214, 0.5)'
            context.arc(0, 0, p.size, 0, Math.PI * 2)
            context.stroke()
          } else if (themeSkin === 'maple-dusk') {
            context.fillStyle = 'hsla(' + p.hue + ', 84%, 53%, ' + p.alpha + ')'
            context.scale(p.size, p.size)
            context.moveTo(0, -1)
            context.lineTo(.25, -.31)
            context.lineTo(.83, -.6)
            context.lineTo(.56, .03)
            context.lineTo(1, .32)
            context.lineTo(.09, .55)
            context.lineTo(0, 1)
            context.lineTo(-.09, .55)
            context.lineTo(-1, .32)
            context.lineTo(-.56, .03)
            context.lineTo(-.83, -.6)
            context.lineTo(-.25, -.31)
          } else {
            context.moveTo(0, -p.size * 0.7)
            context.bezierCurveTo(p.size * 0.85, -p.size * 0.4, p.size * 0.75, p.size * 0.75, 0, p.size)
            context.bezierCurveTo(-p.size * 0.75, p.size * 0.75, -p.size * 0.85, -p.size * 0.4, 0, -p.size * 0.7)
          }
          context.fill()
          context.restore()
        } else if (themeSkin === 'starry-night' || themeSkin === 'cyber-noir' || themeSkin === 'warm-study') {
          p.x += p.vx + (themeSkin === 'warm-study' ? Math.sin(p.phase) * 0.18 : 0)
          p.y += p.vy
          if (p.y < -12) p.y = height + 10
          if (p.x < -12) p.x = width + 10
          if (p.x > width + 12) p.x = -10
          const twinkle = p.alpha * (0.52 + 0.48 * Math.sin(p.phase * 1.7))
          context.fillStyle = `hsla(${p.hue}, ${themeSkin === 'warm-study' ? 88 : 84}%, ${themeSkin === 'warm-study' ? 76 : 84}%, ${twinkle})`
          context.beginPath()
          context.arc(p.x, p.y, p.size, 0, Math.PI * 2)
          context.fill()
        } else {
          p.x += p.vx + Math.cos(p.phase) * 0.14
          p.y += p.vy
          if (p.y < -32) {
            p.y = height + 30
            p.x = Math.random() * width
          }
          const pulse = p.alpha * (0.65 + 0.35 * Math.sin(p.phase))
          const grad = context.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size)
          if (themeSkin === 'summer-sky') {
            grad.addColorStop(0, 'rgba(228, 255, 142, ' + pulse * 3.5 + ')')
            grad.addColorStop(0.18, 'rgba(124, 204, 47, ' + pulse + ')')
          } else grad.addColorStop(0, `hsla(${p.hue}, 85%, 78%, ${pulse})`)
          grad.addColorStop(1, `hsla(${p.hue}, 85%, 78%, 0)`)
          context.fillStyle = grad
          context.beginPath()
          context.arc(p.x, p.y, p.size, 0, Math.PI * 2)
          context.fill()
        }
      }

      if (themeSkin === 'starry-night' || themeSkin === 'cyber-noir') {
        meteorTimer += 1
        if (!meteor && meteorTimer > 260 && Math.random() < 0.015) {
          meteorTimer = 0
          meteor = {
            x: width * (0.25 + Math.random() * 0.65),
            y: height * (0.05 + Math.random() * 0.25),
            vx: -7.5,
            vy: 3.4,
            life: 1,
          }
        }
        if (meteor) {
          const grad = context.createLinearGradient(
            meteor.x,
            meteor.y,
            meteor.x - meteor.vx * 11,
            meteor.y - meteor.vy * 11,
          )
          grad.addColorStop(0, `rgba(246, 224, 255, ${meteor.life * 0.75})`)
          grad.addColorStop(1, 'rgba(130, 175, 255, 0)')
          context.strokeStyle = grad
          context.lineWidth = 1.6
          context.beginPath()
          context.moveTo(meteor.x, meteor.y)
          context.lineTo(meteor.x - meteor.vx * 11, meteor.y - meteor.vy * 11)
          context.stroke()
          meteor.x += meteor.vx
          meteor.y += meteor.vy
          meteor.life -= 0.025
          if (meteor.life <= 0) meteor = null
        }
      }

      rafId = window.requestAnimationFrame(tick)
    }

    const resume = () => {
      window.cancelAnimationFrame(rafId)
      rafId = window.requestAnimationFrame(tick)
    }
    resume()
    window.addEventListener('focus', resume)
    document.addEventListener('visibilitychange', resume)
    return () => {
      window.removeEventListener('focus', resume)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('resize', resize)
      window.cancelAnimationFrame(rafId)
    }
  }, [particlesActive, themeSkin, ambientEffects.quality])

  if (!ambientEffects.enabled) return null

  return (
    <>
      <div className={`v2-ambient-backdrop skin-${themeSkin}`} aria-hidden="true">
        <div className="v2-aurora-orb orb-1" />
        <div className="v2-aurora-orb orb-2" />
        <div className="v2-aurora-orb orb-3" />
      </div>
      {particlesActive && <canvas ref={canvasRef} className="v2-ambient-canvas" aria-hidden="true" />}
    </>
  )
}
