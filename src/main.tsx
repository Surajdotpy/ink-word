import { createRoot } from 'react-dom/client'
import { App } from './App'
import { styleSheet } from './model'
import './fonts.css'
import './styles.css'

const css = document.createElement('style')
css.textContent = styleSheet()
document.head.append(css)
createRoot(document.getElementById('root')!).render(<App />)
