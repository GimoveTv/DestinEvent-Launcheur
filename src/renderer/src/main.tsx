import '@fontsource/chakra-petch/latin-600.css'
import '@fontsource/chakra-petch/latin-700-italic.css'
import '@fontsource/work-sans/latin-400.css'
import '@fontsource/work-sans/latin-600.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './style.css'

createRoot(document.getElementById('racine')!).render(<App />)
