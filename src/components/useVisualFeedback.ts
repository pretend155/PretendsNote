import { useEffect } from 'react'
import type { AmbientEffectsSettings } from '../themeSkin'

export function useVisualFeedback(effects: AmbientEffectsSettings, reduced: boolean) {
  useEffect(() => {
    if (!effects.enabled || reduced) return
    let cancelPending: (() => void) | undefined

    function feedback(event: MouseEvent) {
      cancelPending?.()
      if (!(event.target instanceof Element) || matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const control = event.target.closest('button, a, [role="link"]')
      if (effects.clicks && control && event.detail && !control.closest('.titlebar')) {
        const ring = document.createElement('div')
        ring.className = 'click-wave'
        ring.style.left = event.clientX + 'px'
        ring.style.top = event.clientY + 'px'
        ring.style.color = getComputedStyle(control).getPropertyValue('--primary')
        document.body.append(ring)
        const wave = ring.animate([{ scale: .3, opacity: .85 }, { scale: 1.7, opacity: 0 }], {
          duration: 360, easing: 'ease-out'
        })
        wave.onfinish = () => ring.remove()
      }
      if (!effects.transitions || event.target.closest('.note-card-menu')) return
      const card = event.target.closest('.galgame-library-card, .note-card')
      if (!card) return
      const game = card.matches('.galgame-library-card')
      const source = card.querySelector(game ? '.galgame-poster' : 'h3')
      if (!source) return
      const start = source.getBoundingClientRect()
      const observer = new MutationObserver(() => {
        const target = document.querySelector(game ? '.artbook-visual' : '.reader-paper h1')
        if (!target) return
        const end = target.getBoundingClientRect()
        if (!end.width || !end.height) return
        cancelPending?.()
        const scale = game ? start.width / end.width : start.height / end.height
        const move = 'translate(' + (start.left - end.left) + 'px,' + (start.top - end.top) + 'px)'
        target.animate([
          { transform: move + ' scale(' + scale + ')', transformOrigin: 'top left', opacity: .5 },
          { transform: 'none', transformOrigin: 'top left', opacity: 1 },
        ], { duration: 330, easing: 'cubic-bezier(.22,.8,.28,1)' })
      })
      observer.observe(document.querySelector('.page') ?? document.body, { childList: true, subtree: true })
      const timer = window.setTimeout(() => observer.disconnect(), 1500)
      cancelPending = () => {
        observer.disconnect()
        window.clearTimeout(timer)
      }
    }
    document.addEventListener('click', feedback, true)
    return () => {
      cancelPending?.()
      document.removeEventListener('click', feedback, true)
    }
  }, [effects, reduced])
}
