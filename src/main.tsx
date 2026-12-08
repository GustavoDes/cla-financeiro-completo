import { createRoot } from 'react-dom/client'
import Dashboard from './Dashboard'
import Admin from './Admin'
import './index.css'

const admin = location.pathname.startsWith('/admin')
createRoot(document.getElementById('root')!).render(admin ? <Admin /> : <Dashboard />)
