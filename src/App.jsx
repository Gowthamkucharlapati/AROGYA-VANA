import { lazy, Suspense, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from './services/supabaseClient'
import {
  clearUserBrowserState,
  resolveAuthenticatedAccount,
} from './utils/authSession'
import './App.css'

// Lazy-loaded layouts and authentication pages
const AdminLayout = lazy(() => import('./layouts/admin/AdminLayout'))
const SupplierLayout = lazy(() => import('./layouts/supplier/SupplierLayout'))
const CustomerLayout = lazy(() => import('./layouts/Customer/CustomerLayout'))

const Login = lazy(() => import('./pages/auth/Login'))
const Register = lazy(() => import('./pages/auth/Register'))
const SupplierRegister = lazy(() => import('./pages/auth/SupplierRegister'))

// Loading screen
function LoadingScreen() {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#f6f8f5',
        color: '#174C3C',
        fontFamily: 'Manrope, Inter, sans-serif',
        fontSize: '15px',
        fontWeight: '700',
      }}
    >
      Loading AROGYA VANA...
    </div>
  )
}

// Protected dashboard and customer routes
function ProtectedAccess({ allowedRole, children }) {
  const navigate = useNavigate()
  const location = useLocation()

  const [checking, setChecking] = useState(true)
  const [authorized, setAuthorized] = useState(false)

  useEffect(() => {
    let active = true

    const checkAccess = async () => {
      setChecking(true)
      setAuthorized(false)

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
          if (active) {
            navigate('/login', {
              replace: true,
              state: {
                from: `${location.pathname}${location.search || ''}`,
                requiredRole: allowedRole,
              },
            })
          }
          return
        }

        const account = await resolveAuthenticatedAccount(user)

        if (!account.ok) {
          await supabase.auth.signOut()
          clearUserBrowserState()

          if (active) {
            navigate('/login', {
              replace: true,
              state: {
                requiredRole: allowedRole,
                message: account.message,
              },
            })
          }
          return
        }

        if (account.role !== allowedRole) {
          if (active) {
            navigate('/login', {
              replace: true,
              state: {
                from: `${location.pathname}${location.search || ''}`,
                currentRole: account.role,
                requiredRole: allowedRole,
                message: `You are currently signed in as ${account.role}. Sign in with a ${allowedRole} account to open this page, or return to your ${account.role} dashboard.`,
              },
            })
          }
          return
        }

        if (active) {
          setAuthorized(true)
        }
      } catch (error) {
        console.error('Access verification error:', error)

        if (active) {
          navigate('/login', {
            replace: true,
            state: {
              from: `${location.pathname}${location.search || ''}`,
              requiredRole: allowedRole,
              message: 'Unable to verify your session. Please sign in again.',
            },
          })
        }
      } finally {
        if (active) {
          setChecking(false)
        }
      }
    }

    checkAccess()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && active) {
        setAuthorized(false)
        clearUserBrowserState()
        navigate('/login', { replace: true })
      }
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [allowedRole, location.pathname, location.search, navigate])

  if (checking) {
    return <LoadingScreen />
  }

  if (!authorized) {
    return null
  }

  return children
}

// Handles the main website entry point (/) and unknown routes
function RoleRedirect() {
  const navigate = useNavigate()

  useEffect(() => {
    let active = true

    const redirect = async () => {
      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser()

        if (userError || !user) {
          if (active) navigate('/login', { replace: true })
          return
        }

        const account = await resolveAuthenticatedAccount(user)

        if (!account.ok) {
          await supabase.auth.signOut()
          clearUserBrowserState()

          if (active) {
            navigate('/login', {
              replace: true,
              state: { message: account.message },
            })
          }
          return
        }

        if (active) {
          navigate(account.destination, { replace: true })
        }
      } catch (error) {
        console.error('Role redirect error:', error)

        if (active) {
          navigate('/login', { replace: true })
        }
      }
    }

    redirect()

    return () => {
      active = false
    }
  }, [navigate])

  return <LoadingScreen />
}

function App() {
  const { pathname } = useLocation()

  let currentPage

  // Central authentication pages
  if (pathname === '/login') {
    currentPage = <Login />
  } else if (pathname === '/register') {
    currentPage = <Register />
  } else if (pathname === '/supplier-register') {
    currentPage = <SupplierRegister />
  }

  // Supplier dashboard
  else if (
    pathname === '/supplier' ||
    pathname.startsWith('/supplier/')
  ) {
    currentPage = (
      <ProtectedAccess allowedRole="supplier">
        <SupplierLayout />
      </ProtectedAccess>
    )
  }

  // Admin dashboard
  else if (
    pathname === '/admin' ||
    pathname.startsWith('/admin/')
  ) {
    currentPage = (
      <ProtectedAccess allowedRole="admin">
        <AdminLayout />
      </ProtectedAccess>
    )
  }

  // Protected customer marketplace
  else if (
    pathname === '/customer' ||
    pathname.startsWith('/customer/')
  ) {
    currentPage = (
      <ProtectedAccess allowedRole="customer">
        <CustomerLayout />
      </ProtectedAccess>
    )
  }

  // Main website URL & unknown routes route via central RoleRedirect -> /login or authorized portal
  else {
    currentPage = <RoleRedirect />
  }

  return (
    <Suspense fallback={<LoadingScreen />}>
      {currentPage}
    </Suspense>
  )
}

export default App
