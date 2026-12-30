import '@renderer/assets/styles/index.css'
import '@renderer/assets/styles/tailwind.css'
import { createRoot } from 'react-dom/client'

import ProfileBootstrapApp from './ProfileBootstrapApp'

createRoot(document.getElementById('root')!).render(<ProfileBootstrapApp />)
