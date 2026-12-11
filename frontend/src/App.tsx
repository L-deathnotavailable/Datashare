import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { useAuth } from './auth/useAuth'
import { AuthPage } from './pages/AuthPage'
import { SharePage } from './pages/SharePage'
import { FilesPage } from './pages/FilesPage'
import './App.css'

function Layout() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const filesPage = pathname === "/mon-espace" && user
  return (
    <div className={filesPage ? "files-shell" : "app-shell"}>
      {!filesPage && <header className="site-header">
        <Link className="brand" to={user ? '/mon-espace' : '/connexion'} aria-label="DataShare, accueil">
          DataShare
        </Link>
        <nav aria-label="Navigation principale">
          {user ? <Link to="/mon-espace">Mon espace</Link> : <Link to="/connexion">Se connecter</Link>}
        </nav>
      </header>}
      <main id={filesPage ? undefined : "main-content"}>
        <Routes>
          <Route path="/s/:token" element={<SharePage />} />
          <Route path="/connexion" element={<AuthPage key="login" mode="login" />} />
          <Route path="/inscription" element={<AuthPage key="register" mode="register" />} />
          <Route path="/mon-espace" element={<FilesPage />} />
          <Route path="*" element={<Navigate to={user ? '/mon-espace' : '/connexion'} replace />} />
        </Routes>
      </main>
      
    </div>
  )
}

export default function App() {
  return <BrowserRouter><AuthProvider><Layout /></AuthProvider></BrowserRouter>
}
