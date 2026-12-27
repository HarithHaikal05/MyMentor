import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/manrope';
import './index.css'
import App from './App.jsx'
import './styles/portal.css';
import './portal/portal-theme.css';
import { installTabAuthFetch } from './services/tabAuth.js'
import { initTheme } from './lib/theme.js'

initTheme()
installTabAuthFetch()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
