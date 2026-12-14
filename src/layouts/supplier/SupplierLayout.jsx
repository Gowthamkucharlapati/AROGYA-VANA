import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../services/supabaseClient'

import logo from '../../assets/arogya-vana-logo.jpeg'

import Dashboard from '../../pages/supplier/Dashboard'
import MyProducts from '../../pages/supplier/MyProducts'
import Inventory from '../../pages/supplier/Inventory'
import Orders from '../../pages/supplier/Orders'
import Offers from '../../pages/supplier/Offers'
import CustomerReviews from '../../pages/supplier/CustomerReviews'
import Earnings from '../../pages/supplier/Earnings'
import StoreProfile from '../../pages/supplier/StoreProfile'
import Support from '../../pages/supplier/Support'
import DeliveryAreas from '../../pages/supplier/DeliveryAreas'

import '../../styles/Supplier/SupplierLayout.css'
import '../../styles/Supplier/SupplierModernTheme.css'

function NavSvg({ size = 18, children }) {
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

function renderMenuIcon(label) {
  switch (label) {
    case 'Dashboard':
      return (
        <NavSvg size={17}>
          <rect x="3" y="3" width="7.5" height="8" rx="2" />
          <rect x="13.5" y="3" width="7.5" height="5" rx="2" />
          <rect x="13.5" y="11" width="7.5" height="10" rx="2" />
          <rect x="3" y="14" width="7.5" height="7" rx="2" />
        </NavSvg>
      )
    case 'My Products':
      return (
        <NavSvg size={17}>
          <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
          <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
        </NavSvg>
      )
    case 'Inventory':
      return (
        <NavSvg size={17}>
          <path d="m12 2 8.5 4.9v10.2L12 22l-8.5-4.9V6.9L12 2Z" />
          <path d="M12 22V12" />
          <path d="m20.5 6.9-8.5 5.1-8.5-5.1" />
        </NavSvg>
      )
    case 'Orders':
      return (
        <NavSvg size={17}>
          <circle cx="9" cy="20" r="1.5" />
          <circle cx="18" cy="20" r="1.5" />
          <path d="M2.5 3.5h2.75l2.2 11.2a1.5 1.5 0 0 0 1.47 1.2h8.98a1.5 1.5 0 0 0 1.46-1.16L21 7.5H6.2" />
        </NavSvg>
      )
    case 'Offers & Discounts':
      return (
        <NavSvg size={17}>
          <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42Z" />
          <circle cx="7.5" cy="7.5" r="1" fill="currentColor" />
        </NavSvg>
      )
    case 'Customer Reviews':
      return (
        <NavSvg size={17}>
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </NavSvg>
      )
    case 'Earnings':
      return (
        <NavSvg size={17}>
          <path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h14v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5" />
          <path d="M16 14h.01" />
        </NavSvg>
      )
    case 'Supplier Profile':
      return (
        <NavSvg size={17}>
          <path d="M3 9l1.5-5h15L21 9" />
          <path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
          <path d="M5 12v8h14v-8" />
        </NavSvg>
      )
    case 'Delivery Areas':
      return (
        <NavSvg size={17}>
          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
          <circle cx="12" cy="10" r="3" />
        </NavSvg>
      )
    default:
      return (
        <NavSvg size={17}>
          <path d="M4 13a8 8 0 0 1 16 0" />
          <path d="M4 13v4a2 2 0 0 0 2 2h1a1 1 0 0 0 1-1v-4a1 1 0 0 0-1-1H4Z" />
          <path d="M20 13v4a2 2 0 0 1-2 2h-1a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h3Z" />
        </NavSvg>
      )
  }
}

const formatNotificationTime = dateValue => {
  if (!dateValue) return 'Just now'
  const date = new Date(dateValue)
  if (Number.isNaN(date.getTime())) return 'Just now'

  const diffMs = Date.now() - date.getTime()
  const diffMinutes = Math.floor(diffMs / 60000)

  if (diffMinutes < 1) return 'Just now'
  if (diffMinutes < 60) return `${diffMinutes} min ago`

  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours} hr ago`

  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  })
}

const formatSupplierStatus = supplier => {
  if (!supplier) return 'Supplier'
  if (supplier.status === 'approved') {
    return supplier.is_active ? 'Approved · Active' : 'Approved · Inactive'
  }
  if (supplier.status === 'pending') return 'Pending Approval'
  if (supplier.status === 'rejected') return 'Rejected'
  if (supplier.status === 'suspended') return 'Suspended'
  return 'Supplier'
}

function SupplierLayout() {
  const navigate = useNavigate()

  const [activePage, setActivePage] = useState('Dashboard')
  const [menuOpen, setMenuOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)

  const [currentUser, setCurrentUser] = useState(null)
  const [supplier, setSupplier] = useState(null)
  const [notifications, setNotifications] = useState([])
  const [notificationsLoading, setNotificationsLoading] = useState(true)
  const [notificationsError, setNotificationsError] = useState('')
  const [signingOut, setSigningOut] = useState(false)

  useEffect(() => {
    let isMounted = true

    const loadLayoutData = async () => {
      setNotificationsError('')

      try {
        const {
          data: { user },
          error: authError
        } = await supabase.auth.getUser()

        if (authError || !user) {
          if (isMounted) {
            navigate('/login', { replace: true })
          }
          return
        }

        const [
          { data: supplierData, error: supplierError },
          { data: notificationRows, error: notificationError }
        ] = await Promise.all([
          supabase
            .from('suppliers')
            .select('id, business_name, contact_person, email, status, is_active')
            .eq('user_id', user.id)
            .maybeSingle(),
          supabase
            .from('notifications')
            .select('id, type, title, message, is_read, created_at')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(25)
        ])

        if (!isMounted) return

        setCurrentUser(user)

        if (!supplierError && supplierData) {
          setSupplier(supplierData)
        }

        if (notificationError) {
          setNotificationsError(
            notificationError.message || 'Unable to load notifications.'
          )
          setNotifications([])
        } else {
          setNotifications(
            (notificationRows || []).map(row => ({
              id: row.id,
              type: row.type,
              title: row.title,
              message: row.message,
              time: formatNotificationTime(row.created_at),
              read: Boolean(row.is_read)
            }))
          )
        }
      } catch (error) {
        if (isMounted) {
          setNotificationsError(error.message || 'Unable to load workspace data.')
        }
      } finally {
        if (isMounted) {
          setNotificationsLoading(false)
        }
      }
    }

    loadLayoutData()

    return () => {
      isMounted = false
    }
  }, [navigate])

  const unreadCount = notifications.filter(
    notification => !notification.read
  ).length

  const menuItems = [
    'Dashboard',
    'My Products',
    'Inventory',
    'Orders',
    'Offers & Discounts',
    'Customer Reviews',
    'Earnings',
    'Supplier Profile',
    'Delivery Areas',
    'Support'
  ]

  const navigateTo = page => {
    setActivePage(page)
    setMenuOpen(false)
    setProfileOpen(false)
    setNotificationsOpen(false)
  }

  const markAsRead = async id => {
    if (!currentUser) return

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', id)
      .eq('user_id', currentUser.id)

    if (error) {
      setNotificationsError(error.message || 'Unable to mark notification as read.')
      return
    }

    setNotifications(previous =>
      previous.map(notification =>
        notification.id === id
          ? { ...notification, read: true }
          : notification
      )
    )
  }

  const markAllAsRead = async () => {
    if (!currentUser || unreadCount === 0) return

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', currentUser.id)
      .eq('is_read', false)

    if (error) {
      setNotificationsError(error.message || 'Unable to mark notifications as read.')
      return
    }

    setNotifications(previous =>
      previous.map(notification => ({
        ...notification,
        read: true
      }))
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

  const displayName =
    supplier?.business_name ||
    supplier?.contact_person ||
    currentUser?.email ||
    'Supplier Store'

  const displayStatus = formatSupplierStatus(supplier)
  const avatarLetter = displayName.charAt(0).toUpperCase()

  const renderPage = () => {
    switch (activePage) {
      case 'Dashboard':
        return <Dashboard onNavigate={navigateTo} />
      case 'My Products':
        return <MyProducts />
      case 'Inventory':
        return <Inventory />
      case 'Orders':
        return <Orders />
      case 'Offers & Discounts':
        return <Offers />
      case 'Customer Reviews':
        return <CustomerReviews />
      case 'Earnings':
        return <Earnings />
      case 'Supplier Profile':
        return <StoreProfile />
      case 'Delivery Areas':
        return <DeliveryAreas />
      case 'Support':
        return <Support />
      default:
        return (
          <div className="supplier-placeholder">
            <h2>Page Not Found</h2>
            <p>Please select a valid section from the navigation menu.</p>
          </div>
        )
    }
  }

  return (
    <div className="supplier-app">
      {/* FULL-WIDTH SIGNATURE FOREST HEADER */}
      <header className="supplier-header">
        <div className="supplier-header-left">
          <button
            type="button"
            className="supplier-menu-button"
            onClick={() => setMenuOpen(previous => !previous)}
            aria-label="Toggle navigation"
            aria-expanded={menuOpen}
          >
            <NavSvg size={20}>
              <path d="M4 6h16M4 12h16M4 18h16" />
            </NavSvg>
          </button>

          <div
            className="supplier-brand"
            onClick={() => navigateTo('Dashboard')}
            role="button"
            tabIndex={0}
            onKeyDown={e => {
              if (e.key === 'Enter') navigateTo('Dashboard')
            }}
          >
            <div className="supplier-logo-box">
              <img src={logo} alt="AROGYA VANA" />
            </div>

            <div className="supplier-brand-text">
              <h1>AROGYA VANA</h1>
              <span>SUPPLIER WORKSPACE</span>
            </div>
          </div>
        </div>

        <div className="supplier-header-center">
          <span className="supplier-online-dot" />
          <span>SUPPLIER WORKSPACE</span>
          <span className="supplier-header-divider">/</span>
          <strong>{activePage}</strong>
        </div>

        <div className="supplier-header-right">
          {/* NOTIFICATIONS */}
          <div className="supplier-popover-anchor">
            <button
              type="button"
              className="supplier-notification-button"
              aria-label={`Notifications, ${unreadCount} unread`}
              aria-expanded={notificationsOpen}
              onClick={() => {
                setNotificationsOpen(previous => !previous)
                setProfileOpen(false)
              }}
            >
              <NavSvg size={19}>
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </NavSvg>
              {unreadCount > 0 && (
                <span className="supplier-notif-badge">{unreadCount}</span>
              )}
            </button>

            {notificationsOpen && (
              <div
                className="supplier-notif-dropdown"
                role="dialog"
                aria-label="Notifications"
              >
                <div className="supplier-notif-header">
                  <div>
                    <h3>Notifications</h3>
                    <p>
                      {unreadCount > 0
                        ? `${unreadCount} unread notifications`
                        : 'You are all caught up'}
                    </p>
                  </div>
                  {unreadCount > 0 && (
                    <button type="button" onClick={markAllAsRead}>
                      Mark all read
                    </button>
                  )}
                </div>

                <div className="supplier-notif-body">
                  {notificationsLoading ? (
                    <p className="supplier-notif-state">Loading notifications...</p>
                  ) : notificationsError ? (
                    <p className="supplier-notif-state error">
                      {notificationsError}
                    </p>
                  ) : notifications.length === 0 ? (
                    <div className="supplier-notif-empty">
                      <strong>No notifications yet</strong>
                      <p>New order and inventory updates will appear here.</p>
                    </div>
                  ) : (
                    notifications.map(notification => (
                      <div
                        key={notification.id}
                        className={`supplier-notif-item ${
                          notification.read ? 'read' : 'unread'
                        }`}
                      >
                        <div className="supplier-notif-content">
                          <strong>{notification.title}</strong>
                          <p>{notification.message}</p>
                          <small>{notification.time}</small>
                        </div>
                        {!notification.read && (
                          <button
                            type="button"
                            onClick={() => markAsRead(notification.id)}
                            aria-label={`Mark ${notification.title} as read`}
                          >
                            Mark read
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* PROFILE */}
          <div className="supplier-popover-anchor">
            <button
              type="button"
              className="supplier-profile-button"
              onClick={() => {
                setProfileOpen(previous => !previous)
                setMenuOpen(false)
                setNotificationsOpen(false)
              }}
              aria-expanded={profileOpen}
            >
              <span className="supplier-avatar">{avatarLetter}</span>
              <span className="supplier-profile-details">
                <strong>{displayName}</strong>
                <small>{displayStatus}</small>
              </span>
              <span className="supplier-profile-arrow" aria-hidden="true">
                <NavSvg size={15}>
                  <path d="m6 9 6 6 6-6" />
                </NavSvg>
              </span>
            </button>

            {profileOpen && (
              <div className="supplier-profile-dropdown">
                <strong>{displayName}</strong>
                <span>{displayStatus}</span>
                {currentUser?.email && <span>{currentUser.email}</span>}

                <button
                  type="button"
                  onClick={() => navigateTo('Supplier Profile')}
                >
                  Supplier Profile →
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={signingOut}
                  className="supplier-dropdown-logout"
                >
                  {signingOut ? 'Signing Out...' : 'Sign Out'}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* MOBILE DRAWER BACKDROP */}
      {menuOpen && (
        <div
          className="supplier-mobile-overlay"
          onClick={() => setMenuOpen(false)}
        />
      )}

      {/* SIDEBAR BELOW HEADER */}
      <aside className={`supplier-sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="supplier-sidebar-heading">
          <span>SUPPLIER MANAGEMENT</span>
        </div>

        <nav
          className="supplier-navigation"
          aria-label="Supplier workspace navigation"
        >
          {menuItems.map(item => (
            <button
              key={item}
              type="button"
              className={`supplier-nav-item ${
                activePage === item ? 'active' : ''
              }`}
              onClick={() => navigateTo(item)}
              aria-current={activePage === item ? 'page' : undefined}
            >
              <span className="supplier-nav-left">
                {renderMenuIcon(item)}
                <span>{item}</span>
              </span>
              {activePage === item && (
                <span className="supplier-nav-indicator" />
              )}
            </button>
          ))}
        </nav>

        <div className="supplier-sidebar-footer">
          <p>AROGYA VANA</p>
          <span>{displayName}</span>

          <div className="supplier-sidebar-footer-actions">
            <Link to="/customer" className="supplier-storefront-link">
              Storefront
            </Link>
            <button
              type="button"
              className="supplier-sidebar-logout"
              onClick={handleLogout}
              disabled={signingOut}
            >
              {signingOut ? '...' : 'Sign Out'}
            </button>
          </div>
        </div>
      </aside>

      {/* MAIN WORKSPACE */}
      <main className="supplier-main-content">{renderPage()}</main>
    </div>
  )
}

export default SupplierLayout
