import { createRoot } from 'react-dom/client'
import App from './App'
import { recordMusicDiagnostic } from './musicDiagnostics'
import './styles.css'
import './visual-refresh.css'
import './music-immersive.css'
import './music-library-refresh.css'
import './music-effects.css'
import './reader-annotations.css'
import './interface-polish.css'
import './artbook-design.css'
import '@xyflow/react/dist/style.css'
import './knowledge-maps.css'
import './ui-v2.css'
import './home-layout.css'
import './ui-v3-polish.css'

window.addEventListener('error', (event) => {
  recordMusicDiagnostic('window-error', {
    message: event.message || 'unknown window error',
    source: event.filename || null,
    line: event.lineno || 0,
  })
})

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason instanceof Error ? event.reason.message : String(event.reason || 'unknown rejection')
  recordMusicDiagnostic('unhandled-rejection', { message: reason.slice(0, 500) })
})

createRoot(document.getElementById('root')!).render(<App />)
