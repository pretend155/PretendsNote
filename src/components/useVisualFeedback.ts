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
      const back = event.target.closest<HTMLElement>('[data-back-note], [data-back-game]')
      if (!card && !back) return
      const game = Boolean(back?.dataset.backGame || card?.matches('.galgame-library-card'))
      const detail = game ? '.artbook-visual' : '.reader-paper h1'
      const thumbnail = game ? '.galgame-poster' : 'h3'
      const source = back ? document.querySelector(detail) : card?.querySelector(thumbnail)
      const id = back?.dataset.backGame || back?.dataset.backNote
      const selector = id
        ? '[data-' + (game ? 'game' : 'note') + '-id="' + CSS.escape(id) + '"] ' + thumbnail
        : detail
      if (!source) return
      const start = source.getBoundingClientRect()
      const observer = new MutationObserver(() => {
        const target = document.querySelector(selector)
        if (!target) return
        if (back) target.scrollIntoView({ block: 'nearest', behavior: 'instant' })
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
