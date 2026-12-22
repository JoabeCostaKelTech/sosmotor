import '@fontsource-variable/overpass'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './style.css'

if (window.name.startsWith('demo-')) document.documentElement.classList.add('no-celular')
createRoot(document.getElementById('root')!).render(<App />)
