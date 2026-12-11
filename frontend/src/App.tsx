import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { useAuth } from './auth/useAuth'
import { AuthPage } from './pages/AuthPage'
import { FilesPage } from './pages/FilesPage'
import './App.css'
import { UploadPage } from './pages/UploadPage'
import { SharePage } from './pages/SharePage'

function HomePage() {
  const { user } = useAuth()
  return (
    <section className="home-content" aria-labelledby="home-title">
      <h1 id="home-title">Tu veux partager un fichier ?</h1>
      <Link className="home-upload" to={user ? '/ajouter' : '/connexion'} aria-label="Partager un fichier">
        <svg width="48" height="48" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 33a11 11 0 1 1 17-14 8 8 0 0 1 7 14M24 39V23m-7 7 7-7 7 7" />
        </svg>
      </Link>
    </section>
  )
}

function Layout() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const filesPage = pathname === "/mon-espace" && user
  return (
    <div className={filesPage ? "files-shell" : "app-shell"}>
      {!filesPage && <header className="site-header">
        <Link className="brand" to="/" aria-label="DataShare, accueil">
          DataShare
        </Link>
        <nav aria-label="Navigation principale">
          {user ? <Link to="/mon-espace">Mon espace</Link> : <Link to="/connexion">Se connecter</Link>}
        </nav>
      </header>}
      <main id={filesPage ? undefined : "main-content"}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/ajouter" element={<UploadPage />} />
          <Route path="/s/:token" element={<SharePage />} />
          <Route path="/connexion" element={<AuthPage key="login" mode="login" />} />
          <Route path="/inscription" element={<AuthPage key="register" mode="register" />} />
          <Route path="/mon-espace" element={<FilesPage />} />
          <Route path="*" element={<Navigate to={user ? '/mon-espace' : '/connexion'} replace />} />
        </Routes>
      </main>
      {(pathname === '/' || pathname === '/ajouter' || pathname.startsWith('/s/')) && <footer className="home-footer">Copyright DataShare® 2025</footer>}
      
    </div>
  )
}

export default function App() {
  return <BrowserRouter><AuthProvider><Layout /></AuthProvider></BrowserRouter>
}
