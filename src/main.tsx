import { createRoot } from 'react-dom/client'
import Dashboard from './Dashboard'
import Admin from './Admin'
import Consulta from './Consulta'
import './index.css'

const rota = location.pathname
const Pagina = rota.startsWith('/admin') ? Admin : rota.startsWith('/consulta') ? Consulta : Dashboard
createRoot(document.getElementById('root')!).render(<Pagina />)
