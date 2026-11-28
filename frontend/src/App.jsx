import { Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth'
import { WorkspaceProvider } from './workspace'
import Login from './pages/Login'
import Portal from './pages/Portal'
import PublicReport from './pages/PublicReport'
import QRRoom from './pages/QRRoom'
import './styles.css'

// Signed-in users never see the login form: they are sent to the dashboard.
function LoginRoute() {
  const { user } = useAuth()
  return user ? <Navigate to="/" replace /> : <Login />
}

function Guard() {
  const { user, loading } = useAuth()
  if (loading) return <div className="loading">Loading your workspace…</div>
  if (!user) return <Navigate to="/login" replace />
  return <WorkspaceProvider><Portal /></WorkspaceProvider>
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginRoute />} />
        <Route path="/report" element={<PublicReport />} />
        <Route path="/r/:token" element={<QRRoom />} />
        <Route path="/*" element={<Guard />} />
      </Routes>
    </AuthProvider>
  )
}
