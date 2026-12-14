import { lazy, Suspense, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from './services/supabaseClient'
import './App.css'

// Lazy-loaded layouts and authentication pages
const AdminLayout = lazy(() => import('./layouts/admin/AdminLayout'))
const SupplierLayout = lazy(() => import('./layouts/supplier/SupplierLayout'))
const CustomerLayout = lazy(() => import('./layouts/Customer/CustomerLayout'))

const Login = lazy(() => import('./pages/auth/Login'))
const Register = lazy(() => import('./pages/auth/Register'))

// Customer pages that require login
const CUSTOMER_PROTECTED_PATHS = [
  '/customer/checkout',
  '/customer/orders',
  '/customer/profile',
  '/customer/support',
]

// Loading screen
function LoadingScreen() {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#f0f5f0',
        color: '#174C3C',
        fontSize: '15px',
        fontWeight: '600',
      }}
    >
      Loading AROGYA VANA...
    </div>
  )
}

// Check whether a customer route requires authentication
function isProtectedCustomerPath(pathname) {
  return CUSTOMER_PROTECTED_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  )
}

// Protected dashboard and customer pages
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
              state: { from: location.pathname },
            })
          }
          return
        }

        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('role, status')
          .eq('id', user.id)
          .maybeSingle()

        if (profileError || !profile) {
          await supabase.auth.signOut()

          if (active) {
            navigate('/login', { replace: true })
          }
          return
        }

        if (profile.status !== 'active') {
          await supabase.auth.signOut()

          if (active) {
            navigate('/login', { replace: true })
          }
          return
        }

        if (profile.role !== allowedRole) {
          if (active) {
            navigate('/login', {
              replace: true,
              state: {
                from: location.pathname,
                currentRole: profile.role,
                requiredRole: allowedRole,
                message: `You are currently signed in as ${profile.role}. Sign in with a ${allowedRole} account to open this page, or return to your ${profile.role} dashboard.`
              }
            })
          }
          return
        }

        // Additional supplier approval check
        if (allowedRole === 'supplier') {
          const { data: supplier, error: supplierError } = await supabase
            .from('suppliers')
            .select('status, is_active')
            .eq('user_id', user.id)
            .maybeSingle()

          if (
            supplierError ||
            !supplier ||
            supplier.status !== 'approved' ||
            supplier.is_active !== true
          ) {
            if (active) {
              navigate('/login', {
                replace: true,
                state: {
                  message: 'Your supplier account is not approved or active.',
                },
              })
            }
            return
          }
        }

        if (active) {
          setAuthorized(true)
        }
      } catch (error) {
        console.error('Access verification error:', error)

        if (active) {
          navigate('/login', { replace: true })
        }
      } finally {
        if (active) {
          setChecking(false)
        }
      }
    }

    checkAccess()

    return () => {
      active = false
    }
  }, [allowedRole, location.pathname, navigate])

  if (checking) {
    return <LoadingScreen />
  }

  if (!authorized) {
    return null
  }

  return children
}

// Redirect users according to their database role
function getDashboardPath(role) {
  switch (role) {
    case 'admin':
      return '/admin'

    case 'supplier':
      return '/supplier'

    case 'customer':
      return '/customer'

    default:
      return '/login'
  }
}

// Handles the homepage/root route
function RoleRedirect() {
  const navigate = useNavigate()

  useEffect(() => {
    let active = true

    const redirect = async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser()

        if (!user) {
          if (active) navigate('/customer', { replace: true })
          return
        }

        const { data: profile, error } = await supabase
          .from('profiles')
          .select('role, status')
          .eq('id', user.id)
          .maybeSingle()

        if (error || !profile || profile.status !== 'active') {
          if (active) navigate('/login', { replace: true })
          return
        }

        if (active) {
          navigate(getDashboardPath(profile.role), {
            replace: true,
          })
        }
      } catch (error) {
        console.error('Role redirect error:', error)

        if (active) {
          navigate('/customer', { replace: true })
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

  // Authentication pages
  if (pathname === '/login') {
    currentPage = <Login />
  } else if (pathname === '/register') {
    currentPage = <Register />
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

  // Customer website
  else if (
    pathname === '/customer' ||
    pathname.startsWith('/customer/')
  ) {
    if (isProtectedCustomerPath(pathname)) {
      currentPage = (
        <ProtectedAccess allowedRole="customer">
          <CustomerLayout />
        </ProtectedAccess>
      )
    } else {
      // Public browsing without login
      currentPage = <CustomerLayout />
    }
  }

  // Root route
  else if (pathname === '/') {
    currentPage = <RoleRedirect />
  }

  // Unknown route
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