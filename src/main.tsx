import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Konva from 'konva'
import './index.css'
import App from './App.tsx'

// Render Konva canvases at a higher pixel density than the default so
// high-resolution source photos (e.g. Ricoh GR/RAW-derived JPEGs) stay
// crisp even when placed smaller than full-page (grids, collages, etc.),
// instead of being limited to a low-DPI screen canvas.
Konva.pixelRatio = Math.max(window.devicePixelRatio || 1, 2)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
