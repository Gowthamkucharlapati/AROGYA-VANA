import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../services/supabaseClient'

import logo from '../../assets/arogya-vana-logo.jpeg'
import '../../styles/Admin/AdminLayout.css'
import '../../styles/Admin/AdminModernTheme.css'

import Customers from '../../pages/admin/Customers'
import Suppliers from '../../pages/admin/Suppliers'
import Products from '../../pages/admin/Products'
import Communities from '../../pages/admin/Communities'
import Categories from '../../pages/admin/categories'
import Inventory from '../../pages/admin/Inventory'
import Offers from '../../pages/admin/Offers'
import Orders from '../../pages/admin/Orders'
import Deliveries from '../../pages/admin/Deliveries'
import DeliveryCoverage from '../../pages/admin/DeliveryCoverage'
import Payments from '../../pages/admin/Payments'
import CustomerSupport from '../../pages/admin/CustomerSupport'
import Reviews from '../../pages/admin/Reviews'
import Reports from '../../pages/admin/Reports'
import Settings from '../../pages/admin/Settings'

function AdminSvg({ size = 17, children }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0, display: 'block' }}
    >
      {children}
    </svg>
  )
}

function renderAdminIcon(label) {
  switch (label) {
    case 'Dashboard':
      return (
        <AdminSvg>
          <rect x="3" y="3" width="7.5" height="8" rx="2" />
          <rect x="13.5" y="3" width="7.5" height="5" rx="2" />
          <rect x="13.5" y="11" width="7.5" height="10" rx="2" />
          <rect x="3" y="14" width="7.5" height="7" rx="2" />
        </AdminSvg>
      )
    case 'Customers':
      return (
        <AdminSvg>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </AdminSvg>
      )
    case 'Suppliers':
      return (
        <AdminSvg>
          <path d="M3 9l1.5-5h15L21 9" />
          <path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
          <path d="M5 12v8h14v-8" />
        </AdminSvg>
      )
    case 'Communities':
      return (
        <AdminSvg>
          <path d="M3 21h18" />
          <path d="M5 21V7l8-4v18" />
          <path d="M19 21V11l-6-4" />
          <path d="M9 9v.01M9 13v.01M9 17v.01" />
        </AdminSvg>
      )
    case 'Products':
      return (
        <AdminSvg>
          <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
          <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
        </AdminSvg>
      )
    case 'Categories':
      return (
        <AdminSvg>
          <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
          <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
          <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
          <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
        </AdminSvg>
      )
    case 'Inventory':
      return (
        <AdminSvg>
          <path d="m12 2 8.5 4.9v10.2L12 22l-8.5-4.9V6.9L12 2Z" />
          <path d="M12 22V12" />
          <path d="m20.5 6.9-8.5 5.1-8.5-5.1" />
        </AdminSvg>
      )
    case 'Offers & Promotions':
      return (
        <AdminSvg>
          <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42Z" />
          <circle cx="7.5" cy="7.5" r="1" fill="currentColor" />
        </AdminSvg>
      )
    case 'Orders':
      return (
        <AdminSvg>
          <circle cx="9" cy="20" r="1.5" />
          <circle cx="18" cy="20" r="1.5" />
          <path d="M2.5 3.5h2.75l2.2 11.2a1.5 1.5 0 0 0 1.47 1.2h8.98a1.5 1.5 0 0 0 1.46-1.16L21 7.5H6.2" />
        </AdminSvg>
      )
    case 'Deliveries':
      return (
        <AdminSvg>
          <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
          <path d="M15 18H9" />
          <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" />
          <circle cx="17" cy="18" r="2" />
          <circle cx="7" cy="18" r="2" />
        </AdminSvg>
      )
    case 'Delivery Coverage':
      return (
        <AdminSvg>
          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
          <circle cx="12" cy="10" r="3" />
        </AdminSvg>
      )
    case 'Payments & Refunds':
      return (
        <AdminSvg>
          <rect x="2" y="5" width="20" height="14" rx="2.5" />
          <path d="M2 10h20" />
          <path d="M6 15h4" />
        </AdminSvg>
      )
    case 'Customer Support':
      return (
        <AdminSvg>
          <path d="M4 13a8 8 0 0 1 16 0" />
          <path d="M4 13v4a2 2 0 0 0 2 2h1a1 1 0 0 0 1-1v-4a1 1 0 0 0-1-1H4Z" />
          <path d="M20 13v4a2 2 0 0 1-2 2h-1a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h3Z" />
        </AdminSvg>
      )
    case 'Reviews':
      return (
        <AdminSvg>
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </AdminSvg>
      )
    case 'Reports & Analytics':
      return (
        <AdminSvg>
          <path d="M3 3v18h18" />
          <path d="m19 9-5 5-4-4-3 3" />
        </AdminSvg>
      )
    default:
      return (
        <AdminSvg>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </AdminSvg>
      )
  }
}

const formatCurrency = (amount) => {
  const numeric = Number(amount || 0)
  return `₹${numeric.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

const formatDateTime = (dateValue) => {
  if (!dateValue) return '—'
  const date = new Date(dateValue)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const formatOrderStatus = (status) => {
  switch ((status || '').toLowerCase()) {
    case 'placed':
      return 'Placed'
    case 'confirmed':
      return 'Confirmed'
    case 'packing':
      return 'Packing'
    case 'ready_for_delivery':
      return 'Ready for Delivery'
    case 'out_for_delivery':
      return 'Out for Delivery'
    case 'delivered':
      return 'Delivered'
    case 'cancelled':
      return 'Cancelled'
    case 'rejected':
      return 'Rejected'
    default:
      return status || 'Unknown'
  }
}

function AdminLayout() {
  const navigate = useNavigate()

  const headerRef = useRef(null)

  const [menuOpen, setMenuOpen] = useState(false)
  const [activePage, setActivePage] = useState('Dashboard')
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)

  const [currentUser, setCurrentUser] = useState(null)
  const [adminProfile, setAdminProfile] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authError, setAuthError] = useState('')
  const [signingOut, setSigningOut] = useState(false)

  const [notifications, setNotifications] = useState([])
  const [notificationsError, setNotificationsError] = useState('')
  const [updatingNotificationId, setUpdatingNotificationId] = useState(null)

  const [dashboardLoading, setDashboardLoading] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)

  const [metrics, setMetrics] = useState({
    totalOrders: { value: null, error: '' },
    totalCustomers: { value: null, error: '' },
    activeSuppliers: { value: null, error: '' },
    activeProducts: { value: null, error: '' },
    pendingSuppliers: { value: null, error: '' },
    openTickets: { value: null, error: '' },
  })

  const [orderBreakdown, setOrderBreakdown] = useState({
    today: null,
    awaitingAcceptance: null,
    preparing: null,
    outForDelivery: null,
    delivered: null,
    cancelledOrRejected: null,
    error: '',
  })

  const [recentOrders, setRecentOrders] = useState([])
  const [recentOrdersError, setRecentOrdersError] = useState('')

  const [pendingApplications, setPendingApplications] = useState([])
  const [pendingApplicationsError, setPendingApplicationsError] = useState('')

  const [lowStockProducts, setLowStockProducts] = useState([])
  const [lowStockError, setLowStockError] = useState('')

  const menuItems = [
    'Dashboard',
    'Customers',
    'Suppliers',
    'Communities',
    'Products',
    'Categories',
    'Inventory',
    'Offers & Promotions',
    'Orders',
    'Deliveries',
    'Delivery Coverage',
    'Payments & Refunds',
    'Customer Support',
    'Reviews',
    'Reports & Analytics',
    'Settings',
  ]

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        navigate('/login', { replace: true })
      }
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [navigate])

  useEffect(() => {
    let isMounted = true

    const loadAdminWorkspace = async () => {
      setAuthError('')

      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser()

        if (userError || !user) {
          if (isMounted) {
            navigate('/login', { replace: true })
          }
          return
        }

        const [profileRes, adminCheckRes] = await Promise.all([
          supabase
            .from('profiles')
            .select('id, full_name, phone, role, status, avatar_url, created_at')
            .eq('id', user.id)
            .maybeSingle(),
          supabase.rpc('is_admin'),
        ])

        if (!isMounted) return

        const profile = profileRes.data
        const isMissingRpc =
          adminCheckRes.error &&
          (adminCheckRes.error.code === '42883' ||
            adminCheckRes.error.code === 'PGRST202' ||
            (adminCheckRes.error.message || '').toLowerCase().includes('is_admin'))

        if (profileRes.error || !profile) {
          if (isMounted) {
            navigate('/login', {
              replace: true,
              state: {
                requiredRole: 'admin',
                message: 'Admin profile could not be verified. Please sign in with an administrator account.',
              },
            })
          }
          return
        }

        if (profile.status !== 'active' || profile.role !== 'admin') {
          if (isMounted) {
            navigate('/login', {
              replace: true,
              state: {
                requiredRole: 'admin',
                message: `Admin access denied for role "${profile.role || 'unknown'}". Sign in with an active admin account.`,
              },
            })
          }
          return
        }

        if (!isMissingRpc && (adminCheckRes.error || adminCheckRes.data !== true)) {
          if (isMounted) {
            navigate('/login', {
              replace: true,
              state: {
                requiredRole: 'admin',
                message:
                  adminCheckRes.error?.message ||
                  'Database admin check (is_admin) returned false for this account.',
              },
            })
          }
          return
        }

        if (isMissingRpc) {
          setAuthError(
            'Database helper function is_admin() was not found remotely; verified via active admin profile.'
          )
        }

        setCurrentUser(user)
        setAdminProfile(profile)
        setAuthLoading(false)

        const startOfToday = new Date()
        startOfToday.setHours(0, 0, 0, 0)
        const startOfTodayIso = startOfToday.toISOString()

        const [
          totalOrdersRes,
          totalCustomersRes,
          activeSuppliersRes,
          activeProductsRes,
          pendingSuppliersCountRes,
          openTicketsRes,
          todayOrdersRes,
          placedOrdersRes,
          preparingOrdersRes,
          outForDeliveryOrdersRes,
          deliveredOrdersRes,
          cancelledOrdersRes,
          recentOrdersRes,
          pendingAppsListRes,
          productsStockRes,
          notificationsRes,
        ] = await Promise.allSettled([
          supabase.from('orders').select('id', { count: 'exact', head: true }),
          supabase
            .from('profiles')
            .select('id', { count: 'exact', head: true })
            .eq('role', 'customer'),
          supabase
            .from('suppliers')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'approved')
            .eq('is_active', true),
          supabase
            .from('products')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'published')
            .eq('moderation_status', 'approved'),
          supabase
            .from('suppliers')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'pending'),
          supabase
            .from('support_tickets')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'open'),
          supabase
            .from('orders')
            .select('id', { count: 'exact', head: true })
            .gte('created_at', startOfTodayIso),
          supabase
            .from('orders')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'placed'),
          supabase
            .from('orders')
            .select('id', { count: 'exact', head: true })
            .in('status', ['confirmed', 'packing', 'ready_for_delivery']),
          supabase
            .from('orders')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'out_for_delivery'),
          supabase
            .from('orders')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'delivered'),
          supabase
            .from('orders')
            .select('id', { count: 'exact', head: true })
            .in('status', ['cancelled', 'rejected']),
          supabase
            .from('orders')
            .select('id, order_number, status, total_amount, payment_method, created_at')
            .order('created_at', { ascending: false })
            .limit(6),
          supabase
            .from('suppliers')
            .select('id, business_name, contact_person, city, state, created_at')
            .eq('status', 'pending')
            .order('created_at', { ascending: false })
            .limit(5),
          supabase
            .from('products')
            .select(
              'id, name, stock_quantity, low_stock_threshold, status, supplier_id, suppliers(business_name)'
            )
            .neq('status', 'inactive'),
          supabase
            .from('notifications')
            .select('id, type, title, message, is_read, created_at')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(20),
        ])

        if (!isMounted) return

        const readCount = (settled) => {
          if (settled.status !== 'fulfilled') {
            return { value: null, error: 'Query failed.' }
          }
          if (settled.value.error) {
            return {
              value: null,
              error: settled.value.error.message || 'Unable to load metric.',
            }
          }
          return { value: settled.value.count ?? 0, error: '' }
        }

        setMetrics({
          totalOrders: readCount(totalOrdersRes),
          totalCustomers: readCount(totalCustomersRes),
          activeSuppliers: readCount(activeSuppliersRes),
          activeProducts: readCount(activeProductsRes),
          pendingSuppliers: readCount(pendingSuppliersCountRes),
          openTickets: readCount(openTicketsRes),
        })

        const todayCount = readCount(todayOrdersRes)
        const placedCount = readCount(placedOrdersRes)
        const preparingCount = readCount(preparingOrdersRes)
        const outCount = readCount(outForDeliveryOrdersRes)
        const deliveredCount = readCount(deliveredOrdersRes)
        const cancelledCount = readCount(cancelledOrdersRes)

        const firstOrderError =
          todayCount.error ||
          placedCount.error ||
          preparingCount.error ||
          outCount.error ||
          deliveredCount.error ||
          cancelledCount.error ||
          ''

        setOrderBreakdown({
          today: todayCount.value,
          awaitingAcceptance: placedCount.value,
          preparing: preparingCount.value,
          outForDelivery: outCount.value,
          delivered: deliveredCount.value,
          cancelledOrRejected: cancelledCount.value,
          error: firstOrderError,
        })

        if (recentOrdersRes.status === 'fulfilled' && !recentOrdersRes.value.error) {
          setRecentOrders(recentOrdersRes.value.data || [])
          setRecentOrdersError('')
        } else {
          setRecentOrders([])
          setRecentOrdersError(
            recentOrdersRes.status === 'fulfilled'
              ? recentOrdersRes.value.error?.message || 'Unable to load recent orders.'
              : 'Unable to load recent orders.'
          )
        }

        if (
          pendingAppsListRes.status === 'fulfilled' &&
          !pendingAppsListRes.value.error
        ) {
          setPendingApplications(pendingAppsListRes.value.data || [])
          setPendingApplicationsError('')
        } else {
          setPendingApplications([])
          setPendingApplicationsError(
            pendingAppsListRes.status === 'fulfilled'
              ? pendingAppsListRes.value.error?.message ||
                  'Unable to load pending supplier applications.'
              : 'Unable to load pending supplier applications.'
          )
        }

        if (
          productsStockRes.status === 'fulfilled' &&
          !productsStockRes.value.error
        ) {
          const lowStock = (productsStockRes.value.data || [])
            .filter((item) => {
              const threshold =
                item.low_stock_threshold !== null &&
                item.low_stock_threshold !== undefined
                  ? Number(item.low_stock_threshold)
                  : 5
              return Number(item.stock_quantity || 0) <= threshold
            })
            .sort(
              (a, b) =>
                Number(a.stock_quantity || 0) - Number(b.stock_quantity || 0)
            )
            .slice(0, 6)

          setLowStockProducts(lowStock)
          setLowStockError('')
        } else {
          setLowStockProducts([])
          setLowStockError(
            productsStockRes.status === 'fulfilled'
              ? productsStockRes.value.error?.message ||
                  'Unable to load inventory alerts.'
              : 'Unable to load inventory alerts.'
          )
        }

        if (
          notificationsRes.status === 'fulfilled' &&
          !notificationsRes.value.error
        ) {
          setNotifications(notificationsRes.value.data || [])
          setNotificationsError('')
        } else {
          setNotifications([])
          setNotificationsError(
            notificationsRes.status === 'fulfilled'
              ? notificationsRes.value.error?.message ||
                  'Unable to load notifications.'
              : 'Unable to load notifications.'
          )
        }
      } catch (error) {
        if (isMounted) {
          setAuthError(error.message || 'Unable to verify admin workspace.')
        }
      } finally {
        if (isMounted) {
          setAuthLoading(false)
          setDashboardLoading(false)
        }
      }
    }

    loadAdminWorkspace()

    return () => {
      isMounted = false
    }
  }, [navigate, refreshKey])

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (headerRef.current && !headerRef.current.contains(event.target)) {
        setNotificationsOpen(false)
        setProfileOpen(false)
      }
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setNotificationsOpen(false)
        setProfileOpen(false)
        setMenuOpen(false)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  const unreadNotificationsCount = notifications.filter(
    (item) => !item.is_read
  ).length

  const navigateTo = (page) => {
    setActivePage(page)
    setMenuOpen(false)
    setNotificationsOpen(false)
    setProfileOpen(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleMarkNotificationRead = async (notificationId) => {
    if (!currentUser) return
    setUpdatingNotificationId(notificationId)

    try {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', notificationId)
        .eq('user_id', currentUser.id)

      if (error) {
        setNotificationsError(error.message || 'Unable to update notification.')
        return
      }

      setNotifications((previous) =>
        previous.map((item) =>
          item.id === notificationId ? { ...item, is_read: true } : item
        )
      )
    } finally {
      setUpdatingNotificationId(null)
    }
  }

  const handleMarkAllRead = async () => {
    if (!currentUser || unreadNotificationsCount === 0) return

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', currentUser.id)
      .eq('is_read', false)

    if (error) {
      setNotificationsError(error.message || 'Unable to mark notifications as read.')
      return
    }

    setNotifications((previous) =>
      previous.map((item) => ({ ...item, is_read: true }))
    )
  }

  const handleLogout = async () => {
    if (signingOut) return
    setSigningOut(true)
    setProfileOpen(false)
    try {
      await supabase.auth.signOut()
    } finally {
      navigate('/login', { replace: true })
    }
  }

  const adminDisplayName =
    adminProfile?.full_name?.trim() || currentUser?.email || 'Admin Account'

  const adminRoleLabel = adminProfile?.role ? 'Verified Admin' : 'Admin'
  const avatarLetter = adminDisplayName.charAt(0).toUpperCase()

  const formatMetricValue = (metric) => {
    if (dashboardLoading && metric.value === null) return '...'
    if (metric.value === null) return '—'
    return metric.value
  }

  const renderMetricError = (errorText) => {
    if (!errorText) return null
    return (
      <span style={{ display: 'block', marginTop: '6px', color: '#a33b32', fontSize: '11px' }}>
        {errorText}
      </span>
    )
  }

  const renderPage = () => {
    switch (activePage) {
      case 'Customers':
        return <Customers />
      case 'Suppliers':
        return <Suppliers />
      case 'Communities':
        return <Communities />
      case 'Products':
        return <Products />
      case 'Categories':
        return <Categories />
      case 'Inventory':
        return <Inventory />
      case 'Offers & Promotions':
        return <Offers />
      case 'Orders':
        return <Orders />
      case 'Deliveries':
        return <Deliveries />
      case 'Delivery Coverage':
        return <DeliveryCoverage />
      case 'Payments & Refunds':
        return <Payments />
      case 'Customer Support':
        return <CustomerSupport />
      case 'Reviews':
        return <Reviews />
      case 'Reports & Analytics':
        return <Reports />
      case 'Settings':
        return <Settings />
      default: {
        const kpiCards = [
          {
            label: 'Total Orders',
            metric: metrics.totalOrders,
            page: 'Orders',
            iconKey: 'Orders',
          },
          {
            label: 'Total Customers',
            metric: metrics.totalCustomers,
            page: 'Customers',
            iconKey: 'Customers',
          },
          {
            label: 'Active Suppliers',
            metric: metrics.activeSuppliers,
            page: 'Suppliers',
            iconKey: 'Suppliers',
          },
          {
            label: 'Active Products',
            metric: metrics.activeProducts,
            page: 'Products',
            iconKey: 'Products',
          },
          {
            label: 'Pending Suppliers',
            metric: metrics.pendingSuppliers,
            page: 'Suppliers',
            iconKey: 'Deliveries',
          },
          {
            label: 'Open Support Tickets',
            metric: metrics.openTickets,
            page: 'Customer Support',
            iconKey: 'Customer Support',
          },
        ]

        return (
          <div className="admin-dashboard-shell">
            <div className="dashboard-heading">
              <div>
                <span className="admin-page-eyebrow">PLATFORM OVERVIEW</span>
                <h1>Dashboard Overview</h1>
                <p>
                  Welcome back, {adminDisplayName}. Live marketplace operations
                  across AROGYA VANA.
                </p>
              </div>
              <button
                type="button"
                className="admin-refresh-btn"
                onClick={() => {
                  setDashboardLoading(true)
                  setRefreshKey((prev) => prev + 1)
                }}
                disabled={dashboardLoading}
              >
                <AdminSvg size={15}>
                  <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                  <path d="M21 3v6h-6" />
                </AdminSvg>
                <span>{dashboardLoading ? 'Refreshing...' : 'Refresh Data'}</span>
              </button>
            </div>

            {authError && (
              <div className="admin-notice-banner" role="alert">
                <strong>Workspace Verification Notice:</strong> {authError}
              </div>
            )}

            {/* KPI METRICS */}
            <section className="summary-grid" aria-label="Platform metrics">
              {kpiCards.map((card) => (
                <button
                  type="button"
                  key={card.label}
                  className="summary-card"
                  onClick={() => navigateTo(card.page)}
                >
                  <div className="admin-kpi-top">
                    <p>{card.label}</p>
                    <span className="admin-kpi-icon">
                      {renderAdminIcon(card.iconKey)}
                    </span>
                  </div>
                  <h2>{formatMetricValue(card.metric)}</h2>
                  {renderMetricError(card.metric.error)}
                </button>
              ))}
            </section>

            {/* SALES & ORDER BREAKDOWN */}
            <section className="orders-overview" aria-label="Order status overview">
              <div className="admin-section-title-row">
                <h2>Sales &amp; Order Overview</h2>
                <span>Live order pipeline</span>
              </div>

              {orderBreakdown.error && (
                <p style={{ color: '#a33b32', fontSize: '12px', marginBottom: '12px' }}>
                  Some order breakdown counts could not be loaded: {orderBreakdown.error}
                </p>
              )}

              <div className="orders-grid">
                <button
                  type="button"
                  className="order-card tone-today"
                  onClick={() => navigateTo('Orders')}
                >
                  <p>Today&apos;s Orders</p>
                  <h3>
                    {dashboardLoading && orderBreakdown.today === null
                      ? '...'
                      : orderBreakdown.today ?? '—'}
                  </h3>
                </button>

                <button
                  type="button"
                  className="order-card tone-pending"
                  onClick={() => navigateTo('Orders')}
                >
                  <p>Awaiting Acceptance</p>
                  <h3>
                    {dashboardLoading && orderBreakdown.awaitingAcceptance === null
                      ? '...'
                      : orderBreakdown.awaitingAcceptance ?? '—'}
                  </h3>
                </button>

                <button
                  type="button"
                  className="order-card tone-preparing"
                  onClick={() => navigateTo('Orders')}
                >
                  <p>Preparing</p>
                  <h3>
                    {dashboardLoading && orderBreakdown.preparing === null
                      ? '...'
                      : orderBreakdown.preparing ?? '—'}
                  </h3>
                </button>

                <button
                  type="button"
                  className="order-card tone-transit"
                  onClick={() => navigateTo('Orders')}
                >
                  <p>Out for Delivery</p>
                  <h3>
                    {dashboardLoading && orderBreakdown.outForDelivery === null
                      ? '...'
                      : orderBreakdown.outForDelivery ?? '—'}
                  </h3>
                </button>

                <button
                  type="button"
                  className="order-card tone-delivered"
                  onClick={() => navigateTo('Orders')}
                >
                  <p>Delivered</p>
                  <h3>
                    {dashboardLoading && orderBreakdown.delivered === null
                      ? '...'
                      : orderBreakdown.delivered ?? '—'}
                  </h3>
                </button>

                <button
                  type="button"
                  className="order-card tone-cancelled"
                  onClick={() => navigateTo('Orders')}
                >
                  <p>Cancelled / Rejected</p>
                  <h3>
                    {dashboardLoading && orderBreakdown.cancelledOrRejected === null
                      ? '...'
                      : orderBreakdown.cancelledOrRejected ?? '—'}
                  </h3>
                </button>
              </div>
            </section>

            {/* 2-COLUMN WORKSPACE */}
            <div className="admin-dashboard-grid">
              {/* LEFT: RECENT ORDERS */}
              <section className="recent-activity" aria-label="Recent orders">
                <div className="admin-card-head">
                  <div>
                    <h2>Recent Orders</h2>
                    <p>Latest customer orders placed on the marketplace.</p>
                  </div>
                  <button
                    type="button"
                    className="admin-card-link-btn"
                    onClick={() => navigateTo('Orders')}
                  >
                    View All →
                  </button>
                </div>

                {dashboardLoading && recentOrders.length === 0 ? (
                  <div className="activity-list">
                    <div className="activity-item">
                      <p>Loading recent orders...</p>
                      <span>Please wait</span>
                    </div>
                  </div>
                ) : recentOrdersError ? (
                  <div className="activity-list">
                    <div className="activity-item">
                      <p>{recentOrdersError}</p>
                      <button
                        type="button"
                        className="admin-card-link-btn"
                        onClick={() => {
                          setDashboardLoading(true)
                          setRefreshKey((prev) => prev + 1)
                        }}
                      >
                        Retry
                      </button>
                    </div>
                  </div>
                ) : recentOrders.length === 0 ? (
                  <div className="activity-list">
                    <div className="activity-item">
                      <p>No customer orders have been placed yet.</p>
                      <span>Empty</span>
                    </div>
                  </div>
                ) : (
                  <div className="activity-list">
                    {recentOrders.map((order) => (
                      <div key={order.id} className="activity-item">
                        <div className="admin-recent-order-left">
                          <strong>{order.order_number}</strong>
                          <small>
                            {formatCurrency(order.total_amount)} ·{' '}
                            {(order.payment_method || '').toUpperCase()} ·{' '}
                            {formatDateTime(order.created_at)}
                          </small>
                        </div>
                        <span
                          className={`admin-status-badge status-${(
                            order.status || 'unknown'
                          ).toLowerCase()}`}
                        >
                          {formatOrderStatus(order.status)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* RIGHT: QUICK ACTIONS + ALERTS */}
              <div className="admin-dashboard-side">
                <section className="quick-actions">
                  <h2>Quick Actions</h2>

                  <div className="actions-grid">
                    <button
                      type="button"
                      className="action-button"
                      onClick={() => navigateTo('Suppliers')}
                    >
                      {renderAdminIcon('Suppliers')}
                      <span>Manage Suppliers</span>
                    </button>

                    <button
                      type="button"
                      className="action-button"
                      onClick={() => navigateTo('Orders')}
                    >
                      {renderAdminIcon('Orders')}
                      <span>Manage Orders</span>
                    </button>

                    <button
                      type="button"
                      className="action-button"
                      onClick={() => navigateTo('Products')}
                    >
                      {renderAdminIcon('Products')}
                      <span>Moderate Products</span>
                    </button>

                    <button
                      type="button"
                      className="action-button"
                      onClick={() => navigateTo('Customers')}
                    >
                      {renderAdminIcon('Customers')}
                      <span>Manage Customers</span>
                    </button>
                  </div>
                </section>

                <section
                  className="notifications-alerts"
                  aria-label="Pending supplier applications and low-stock alerts"
                >
                  <h2>Pending Applications &amp; Alerts</h2>

                  <div className="alert-list">
                    {pendingApplicationsError ? (
                      <div className="alert-item">
                        <p>{pendingApplicationsError}</p>
                        <span className="admin-alert-pill tone-danger">Error</span>
                      </div>
                    ) : pendingApplications.length > 0 ? (
                      pendingApplications.map((application) => (
                        <button
                          key={application.id}
                          type="button"
                          className="alert-item admin-alert-link"
                          onClick={() => navigateTo('Suppliers')}
                        >
                          <p>
                            Supplier application:{' '}
                            <strong>{application.business_name}</strong>
                            {application.city ? ` (${application.city})` : ''}
                          </p>
                          <span className="admin-alert-pill tone-warning">
                            Pending Review
                          </span>
                        </button>
                      ))
                    ) : (
                      <div className="alert-item">
                        <p>No pending supplier applications.</p>
                        <span className="admin-alert-pill tone-healthy">Clear</span>
                      </div>
                    )}

                    {lowStockError ? (
                      <div className="alert-item">
                        <p>{lowStockError}</p>
                        <span className="admin-alert-pill tone-danger">Error</span>
                      </div>
                    ) : lowStockProducts.length > 0 ? (
                      lowStockProducts.map((product) => {
                        const threshold =
                          product.low_stock_threshold !== null &&
                          product.low_stock_threshold !== undefined
                            ? product.low_stock_threshold
                            : 5
                        const supplierName = product.suppliers?.business_name
                        const isOut = Number(product.stock_quantity || 0) === 0
                        return (
                          <button
                            key={product.id}
                            type="button"
                            className="alert-item admin-alert-link"
                            onClick={() => navigateTo('Inventory')}
                          >
                            <p>
                              Low stock: <strong>{product.name}</strong>
                              {supplierName ? ` (${supplierName})` : ''} —{' '}
                              {product.stock_quantity} left (min {threshold})
                            </p>
                            <span
                              className={`admin-alert-pill ${
                                isOut ? 'tone-danger' : 'tone-warning'
                              }`}
                            >
                              {isOut ? 'Out of Stock' : 'Low Stock'}
                            </span>
                          </button>
                        )
                      })
                    ) : (
                      <div className="alert-item">
                        <p>No active products are below their stock threshold.</p>
                        <span className="admin-alert-pill tone-healthy">Healthy</span>
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </div>
          </div>
        )
      }
    }
  }

  if (authLoading) {
    return (
      <div className="admin-layout">
        <main className="admin-content">
          <div className="dashboard-heading">
            <div>
              <h1>Verifying Admin Access</h1>
              <p>Loading your AROGYA VANA administrator workspace...</p>
            </div>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="admin-layout">
      {/* FULL-WIDTH FOREST HEADER */}
      <header className="admin-header" ref={headerRef}>
        <div className="admin-header-inner">
          <div className="header-brand-group">
            <button
              type="button"
              className="menu-button"
              aria-label="Toggle navigation menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(!menuOpen)}
            >
              <AdminSvg size={20}>
                <path d="M4 6h16M4 12h16M4 18h16" />
              </AdminSvg>
            </button>

            <div
              className="header-brand"
              onClick={() => navigateTo('Dashboard')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter') navigateTo('Dashboard')
              }}
            >
              <div className="header-logo-box">
                <img src={logo} alt="AROGYA VANA" className="admin-logo" />
              </div>

              <div className="header-brand-text">
                <h1>AROGYA VANA</h1>
                <span>ADMIN CONTROL CENTER</span>
              </div>
            </div>
          </div>

          <div className="header-workspace">
            <span className="workspace-indicator" />
            <span>ADMIN WORKSPACE</span>
            <span className="workspace-divider">/</span>
            <strong>{activePage}</strong>
          </div>

          <div className="header-actions">
            <button
              type="button"
              className={`header-icon-button ${
                notificationsOpen ? 'active' : ''
              }`}
              aria-label={`Notifications, ${unreadNotificationsCount} unread`}
              aria-expanded={notificationsOpen}
              onClick={() => {
                setNotificationsOpen(!notificationsOpen)
                setProfileOpen(false)
              }}
            >
              <AdminSvg size={19}>
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </AdminSvg>
              {unreadNotificationsCount > 0 && (
                <span className="admin-notif-badge">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              className={`header-profile-button ${profileOpen ? 'active' : ''}`}
              aria-label="Admin profile"
              aria-expanded={profileOpen}
              onClick={() => {
                setProfileOpen(!profileOpen)
                setNotificationsOpen(false)
              }}
            >
              <span className="profile-avatar">{avatarLetter}</span>

              <span className="profile-details">
                <strong>{adminDisplayName}</strong>
                <small>{adminRoleLabel}</small>
              </span>

              <span className="profile-arrow" aria-hidden="true">
                <AdminSvg size={15}>
                  <path d="m6 9 6 6 6-6" />
                </AdminSvg>
              </span>
            </button>
          </div>

          {/* NOTIFICATION POPUP */}
          {notificationsOpen && (
            <div className="header-dropdown">
              <h3>Notifications ({unreadNotificationsCount} unread)</h3>

              {notificationsError ? (
                <p>{notificationsError}</p>
              ) : notifications.length === 0 ? (
                <p>No notifications yet. New system updates will appear here.</p>
              ) : (
                <>
                  <div className="admin-notif-scroll">
                    {notifications.map((item) => (
                      <div key={item.id} className="admin-notif-row">
                        <p>
                          <strong>{item.title}</strong>
                          {!item.is_read ? ' (Unread)' : ''}
                          <br />
                          {item.message}
                          <br />
                          <small>{formatDateTime(item.created_at)}</small>
                        </p>
                        {!item.is_read && (
                          <button
                            type="button"
                            onClick={() => handleMarkNotificationRead(item.id)}
                            disabled={updatingNotificationId === item.id}
                          >
                            {updatingNotificationId === item.id
                              ? 'Marking...'
                              : 'Mark read'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  {unreadNotificationsCount > 0 && (
                    <button type="button" onClick={handleMarkAllRead}>
                      Mark All as Read
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {/* PROFILE POPUP */}
          {profileOpen && (
            <div className="header-dropdown profile-dropdown">
              <h3>{adminDisplayName}</h3>
              <p>{currentUser?.email || adminRoleLabel}</p>
              {adminProfile?.phone && <p>{adminProfile.phone}</p>}

              <div className="admin-dropdown-btn-row">
                <button type="button" onClick={() => navigateTo('Settings')}>
                  Settings →
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={signingOut}
                  className="admin-dropdown-signout"
                >
                  {signingOut ? 'Signing Out...' : 'Sign Out'}
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* MOBILE DRAWER OVERLAY */}
      {menuOpen && (
        <div className="drawer-overlay" onClick={() => setMenuOpen(false)} />
      )}

      {/* SIDEBAR BELOW HEADER */}
      <aside className={`admin-drawer ${menuOpen ? 'open' : ''}`}>
        <div className="sidebar-heading">
          <span>ADMIN MANAGEMENT</span>
        </div>

        <nav aria-label="Admin navigation">
          {menuItems.map((item) => (
            <button
              key={item}
              type="button"
              className={`nav-item ${activePage === item ? 'active' : ''}`}
              aria-current={activePage === item ? 'page' : undefined}
              onClick={() => navigateTo(item)}
            >
              <span className="admin-nav-left">
                {renderAdminIcon(item)}
                <span>{item}</span>
              </span>

              {activePage === item && <span className="nav-active-indicator" />}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <p>AROGYA VANA</p>
          <span>{adminDisplayName}</span>
          <div className="admin-sidebar-footer-actions">
            <Link to="/customer" className="admin-storefront-link">
              Storefront
            </Link>
            <button
              type="button"
              className="admin-sidebar-logout"
              onClick={handleLogout}
              disabled={signingOut}
            >
              {signingOut ? '...' : 'Sign Out'}
            </button>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="admin-content">{renderPage()}</main>
    </div>
  )
}

export default AdminLayout
