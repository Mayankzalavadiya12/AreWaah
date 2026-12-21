import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AppProvider } from './context/AppContext'
import { Layout } from './components/Layout'
import { Home } from './pages/Home'
import { LocalShop } from './pages/LocalShop'
import { localShop } from './services/tryOn'
import { TryRoom } from './pages/TryRoom'
import { Business, Dashboard, GarmentEditor, Login, StoreProfile } from './pages/Business'
import { Info, NotFound } from './pages/Info'
import { Showroom } from './pages/Showroom'
import './styles/app.css'
function ScrollManager() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (hash === '#how-it-works') document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' })
    else window.scrollTo(0, 0)
  }, [pathname, hash])
  return null
}
createRoot(document.getElementById('root')!).render(
  <StrictMode><BrowserRouter><AppProvider><ScrollManager />
    <Routes><Route element={<Layout />}>
      <Route index element={<Home />} />
      {localShop && <Route path="local-shop" element={<LocalShop />} />}
      <Route path="try-now" element={<TryRoom />} />
      <Route path="try/:slug" element={<TryRoom />} />
      <Route path="showroom" element={<Showroom />} />
      <Route path="showroom/:slug" element={<Showroom />} />
      <Route path="business" element={<Business />} />
      <Route path="login" element={<Login />} />
      <Route path="dashboard" element={<Dashboard />} />
      <Route path="dashboard/profile" element={<StoreProfile />} />
      <Route path="dashboard/catalog/new" element={<GarmentEditor />} />
      <Route path="dashboard/catalog/:id/edit" element={<GarmentEditor />} />
      <Route path="terms" element={<Info terms />} />
      <Route path="mirror" element={<Showroom />} />
      <Route path="mirror/:slug" element={<Showroom />} />
      <Route path="privacy" element={<Info privacy />} />
      <Route path="help" element={<Info />} />
      <Route path="*" element={<NotFound />} />
    </Route></Routes>
  </AppProvider></BrowserRouter></StrictMode>
)
