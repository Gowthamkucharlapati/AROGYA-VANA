import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../../services/supabaseClient'
import { performLogout } from '../../utils/authSession'

// Brand asset
import logo from '../../assets/arogya-vana-logo.jpeg'

// Shared customer UI helpers
import { getCartItemCount, getCartSubtotal } from '../../utils/customerCart'
import {
  IconArrowRight,
  IconCart,
  IconChevronDown,
  IconClose,
  IconGrid,
  IconHeart,
  IconHome,
  IconLeaf,
  IconMapPin,
  IconPackage,
  IconSearch,
  IconUser
} from '../../components/customer/CustomerIcons'

// Customer pages
import Home from '../../pages/customer/Home'
import FreshToday from '../../pages/customer/FreshToday'
import Products from '../../pages/customer/Products'
import ProductDetails from '../../pages/customer/ProductDetails'
import Cart from '../../pages/customer/Cart'
import Checkout from '../../pages/customer/Checkout'
import MyOrders from '../../pages/customer/MyOrders'
import Profile from '../../pages/customer/Profile'
import Support from '../../pages/customer/Support'
import Wishlist from '../../pages/customer/Wishlist'

// Styling
import '../../styles/Customer/CustomerLayout.css'

const bottomNavigation = [
  { label: 'Home', Icon: IconHome, path: '/customer' },
  { label: 'Fresh', Icon: IconLeaf, path: '/customer/fresh-today' },
  { label: 'Categories', Icon: IconGrid, path: '/customer/products' },
  { label: 'Orders', Icon: IconPackage, path: '/customer/orders' },
  { label: 'Account', Icon: IconUser, path: '/customer/profile' }
]

function getSavedLocation() {
  try {
    const saved = localStorage.getItem('arogyaCustomerLocation')
    return saved ? JSON.parse(saved) : null
  } catch (error) {
    console.error('Unable to read saved location:', error)
    return null
  }
}

function getSavedWishlistCount() {
  try {
    const wishlist = JSON.parse(
      localStorage.getItem('arogyaCustomerWishlist') || '[]'
    )
    return Array.isArray(wishlist) ? wishlist.length : 0
  } catch (error) {
    console.error('Unable to read wishlist:', error)
    return 0
  }
}

function CustomerLayout() {
  const currentRoute = useLocation()
  const navigate = useNavigate()
  const path = currentRoute.pathname
  const routeParams = new URLSearchParams(currentRoute.search)
  const isOffersRoute =
    path === '/customer/products' && routeParams.get('offers') === 'true'
  const urlSearchValue = routeParams.get('search') || ''

  // LOCATION STATE
  const [selectedLocation, setSelectedLocation] = useState(getSavedLocation)
  const [locationModalOpen, setLocationModalOpen] = useState(
    () => !getSavedLocation()
  )
  const [area, setArea] = useState('')
  const [pincode, setPincode] = useState('')
  const [locationError, setLocationError] = useState('')
  const [gpsLoading, setGpsLoading] = useState(false)

  // HEADER & SEARCH STATE
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [headerSearch, setHeaderSearch] = useState(urlSearchValue)
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearchValue)
  const accountMenuRef = useRef(null)

  if (urlSearchValue !== prevUrlSearch) {
    setPrevUrlSearch(urlSearchValue)
    setHeaderSearch(urlSearchValue)
  }

  // CART & WISHLIST STATE
  const [cartCount, setCartCount] = useState(getCartItemCount)
  const [cartSubtotal, setCartSubtotal] = useState(getCartSubtotal)
  const [wishlistCount, setWishlistCount] = useState(getSavedWishlistCount)
  const [sessionProfile, setSessionProfile] = useState(null)

  useEffect(() => {
    let active = true

    const loadSessionRole = async () => {
      try {
        const {
          data: { user }
        } = await supabase.auth.getUser()

        if (!user) {
          if (active) setSessionProfile(null)
          return
        }

        const { data: profile } = await supabase
          .from('profiles')
          .select('role, full_name')
          .eq('id', user.id)
          .maybeSingle()

        if (active) {
          setSessionProfile(
            profile
              ? {
                  role: profile.role,
                  label: profile.full_name || user.email || user.phone || 'Account'
                }
              : null
          )
        }
      } catch {
        if (active) setSessionProfile(null)
      }
    }

    loadSessionRole()

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange(() => {
      loadSessionRole()
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    const handlePointerDown = event => {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(event.target)
      ) {
        setAccountMenuOpen(false)
      }
    }

    const handleKeyDown = event => {
      if (event.key === 'Escape') {
        setAccountMenuOpen(false)
        setMobileMenuOpen(false)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  const handleSessionSignOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    setAccountMenuOpen(false)
    setMobileMenuOpen(false)
    setSessionProfile(null)
    await performLogout(navigate)
  }

  useEffect(() => {
    const syncCartState = () => {
      setCartCount(getCartItemCount())
      setCartSubtotal(getCartSubtotal())
    }

    window.addEventListener('arogyaCartUpdated', syncCartState)
    window.addEventListener('storage', syncCartState)

    return () => {
      window.removeEventListener('arogyaCartUpdated', syncCartState)
      window.removeEventListener('storage', syncCartState)
    }
  }, [])

  useEffect(() => {
    const updateWishlistCount = () => {
      setWishlistCount(getSavedWishlistCount())
    }

    window.addEventListener('arogyaWishlistUpdated', updateWishlistCount)
    window.addEventListener('storage', updateWishlistCount)

    return () => {
      window.removeEventListener('arogyaWishlistUpdated', updateWishlistCount)
      window.removeEventListener('storage', updateWishlistCount)
    }
  }, [])

  const isActive = route => {
    if (route === '/customer') {
      return path === '/customer' || path === '/customer/'
    }
    return path === route || path.startsWith(`${route}/`)
  }

  const saveLocation = locationData => {
    try {
      localStorage.setItem(
        'arogyaCustomerLocation',
        JSON.stringify(locationData)
      )
      setSelectedLocation(locationData)
      setLocationModalOpen(false)
      setLocationError('')
      setGpsLoading(false)
    } catch (error) {
      console.error('Unable to save location:', error)
      setLocationError('Unable to save your location. Please try again.')
      setGpsLoading(false)
    }
  }

  const handlePincodeSubmit = event => {
    event.preventDefault()
    setLocationError('')

    const cleanedPincode = pincode.trim()
    if (!/^[1-9][0-9]{5}$/.test(cleanedPincode)) {
      setLocationError('Please enter a valid 6-digit Indian PIN code.')
      return
    }

    const cleanedArea = area.trim()
    saveLocation({
      method: 'pincode',
      pincode: cleanedPincode,
      area: cleanedArea,
      label: cleanedArea
        ? `${cleanedArea} · ${cleanedPincode}`
        : `PIN ${cleanedPincode}`,
      selectedAt: new Date().toISOString()
    })
  }

  const handleUseCurrentLocation = () => {
    setLocationError('')

    if (!navigator.geolocation) {
      setLocationError('Location detection is not supported by this browser.')
      return
    }

    setGpsLoading(true)

    navigator.geolocation.getCurrentPosition(
      position => {
        saveLocation({
          method: 'gps',
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          label: 'Current GPS Location',
          selectedAt: new Date().toISOString()
        })
      },
      error => {
        setGpsLoading(false)
        if (error.code === 1) {
          setLocationError(
            'Location permission denied. Please allow location access or enter your PIN code.'
          )
        } else if (error.code === 2) {
          setLocationError('Your location could not be detected. Please try again.')
        } else {
          setLocationError('Location request timed out. Please try again.')
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    )
  }

  const openLocationModal = () => {
    setLocationError('')
    setLocationModalOpen(true)
  }

  const closeMobileMenu = () => {
    setMobileMenuOpen(false)
  }

  const handleSearchSubmit = event => {
    event.preventDefault()
    const query = headerSearch.trim()
    closeMobileMenu()
    navigate(
      query
        ? `/customer/products?search=${encodeURIComponent(query)}`
        : '/customer/products?category=All%20Products'
    )
  }

  const showFloatingCart =
    cartCount > 0 &&
    path !== '/customer/cart' &&
    path !== '/customer/checkout'

  const renderCustomerPage = () => {
    if (path === '/customer' || path === '/customer/') return <Home />
    if (path === '/customer/fresh-today') return <FreshToday />
    if (path.startsWith('/customer/product/')) return <ProductDetails />
    if (path === '/customer/products') return <Products />
    if (path === '/customer/cart') return <Cart />
    if (path === '/customer/wishlist') return <Wishlist />
    if (path === '/customer/checkout') return <Checkout />
    if (path === '/customer/orders') return <MyOrders />
    if (path === '/customer/profile') return <Profile />
    if (path === '/customer/support') return <Support />

    return (
      <div className="customer-coming-soon">
        <h2>Page Not Found</h2>
        <p>The page you are looking for is not available.</p>
        <Link to="/customer">Return to Homepage</Link>
      </div>
    )
  }

  return (
    <div className="customer-layout">
      {sessionProfile &&
        (sessionProfile.role === 'supplier' || sessionProfile.role === 'admin') && (
          <div className="customer-role-banner" role="region" aria-label="Active workspace session">
            <span>
              Signed in as{' '}
              <strong>
                {sessionProfile.role === 'supplier' ? 'Supplier' : 'Admin'}
              </strong>{' '}
              ({sessionProfile.label}) — Customer account pages require a Customer login.
            </span>
            <div className="customer-role-banner-actions">
              <Link
                to={sessionProfile.role === 'supplier' ? '/supplier' : '/admin'}
                className="customer-role-banner-btn"
              >
                Go to {sessionProfile.role === 'supplier' ? 'Supplier' : 'Admin'} Dashboard
              </Link>
              <button
                type="button"
                className="customer-role-banner-signout"
                onClick={handleSessionSignOut}
              >
                Sign Out
              </button>
            </div>
          </div>
        )}

      {/* ======================================
          SWIGGY-INSPIRED MARKETPLACE HEADER
      ====================================== */}
      <header className="customer-header">
        <div className="marketplace-top-row">
          <div className="marketplace-brand-group">
            <Link
              to="/customer"
              className="marketplace-logo"
              onClick={closeMobileMenu}
            >
              <img src={logo} alt="AROGYA VANA" />
            </Link>

            <span className="marketplace-brand-divider" aria-hidden="true" />

            <button
              type="button"
              className="customer-location-button"
              onClick={openLocationModal}
            >
              <span className="customer-location-icon">
                <IconMapPin size={18} />
              </span>
              <span className="customer-location-text">
                <small>Delivering to</small>
                <strong>
                  {selectedLocation
                    ? selectedLocation.label
                    : 'Select delivery area'}
                </strong>
              </span>
              <span className="customer-location-arrow">
                <IconChevronDown size={16} />
              </span>
            </button>
          </div>

          <form
            className="customer-search"
            onSubmit={handleSearchSubmit}
            role="search"
          >
            <span className="customer-search-icon">
              <IconSearch size={18} />
            </span>
            <input
              type="search"
              placeholder="Search farm-fresh fruits, vegetables, staples..."
              value={headerSearch}
              onChange={event => setHeaderSearch(event.target.value)}
              aria-label="Search organic products"
            />
            {headerSearch && (
              <button
                type="button"
                className="customer-search-clear"
                onClick={() => setHeaderSearch('')}
                aria-label="Clear search"
              >
                <IconClose size={14} />
              </button>
            )}
          </form>

          <div className="customer-header-actions">
            <Link
              to="/customer/wishlist"
              className={`customer-header-action ${isActive('/customer/wishlist') ? 'active' : ''}`}
              aria-label={`Wishlist with ${wishlistCount} saved products`}
            >
              <span className="customer-action-icon">
                <IconHeart size={18} />
                {wishlistCount > 0 && (
                  <span className="customer-action-badge">
                    {wishlistCount > 99 ? '99+' : wishlistCount}
                  </span>
                )}
              </span>
              <span className="customer-action-label">Wishlist</span>
            </Link>

            <div className="customer-account-menu-wrap" ref={accountMenuRef}>
              <button
                type="button"
                className={`customer-header-action customer-account-trigger ${
                  accountMenuOpen || isActive('/customer/profile') ? 'active' : ''
                }`}
                aria-label="Account menu"
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                onClick={() => setAccountMenuOpen(previous => !previous)}
              >
                <span className="customer-action-icon">
                  <IconUser size={18} />
                </span>
                <span className="customer-action-label">
                  {sessionProfile?.label
                    ? sessionProfile.label.split(' ')[0]
                    : 'Account'}
                </span>
                <IconChevronDown size={14} />
              </button>

              {accountMenuOpen && (
                <div
                  className="customer-account-dropdown"
                  role="menu"
                  aria-label="Customer account options"
                >
                  <div className="customer-account-dropdown-head">
                    <strong>{sessionProfile?.label || 'Customer Account'}</strong>
                    <small>AROGYA VANA Customer</small>
                  </div>

                  <Link
                    to="/customer/profile"
                    role="menuitem"
                    className="customer-account-dropdown-link"
                    onClick={() => {
                      setAccountMenuOpen(false)
                      closeMobileMenu()
                    }}
                  >
                    My Profile &amp; Addresses
                  </Link>

                  <Link
                    to="/customer/orders"
                    role="menuitem"
                    className="customer-account-dropdown-link"
                    onClick={() => {
                      setAccountMenuOpen(false)
                      closeMobileMenu()
                    }}
                  >
                    My Orders
                  </Link>

                  <Link
                    to="/customer/wishlist"
                    role="menuitem"
                    className="customer-account-dropdown-link"
                    onClick={() => {
                      setAccountMenuOpen(false)
                      closeMobileMenu()
                    }}
                  >
                    Saved Wishlist
                  </Link>

                  <Link
                    to="/customer/support"
                    role="menuitem"
                    className="customer-account-dropdown-link"
                    onClick={() => {
                      setAccountMenuOpen(false)
                      closeMobileMenu()
                    }}
                  >
                    Customer Support
                  </Link>

                  <button
                    type="button"
                    role="menuitem"
                    className="customer-account-logout-btn"
                    onClick={handleSessionSignOut}
                    disabled={signingOut}
                  >
                    {signingOut ? 'Logging out...' : 'Logout'}
                  </button>
                </div>
              )}
            </div>

            <Link
              to="/customer/cart"
              className="customer-header-cart-pill"
              aria-label={`Shopping cart with ${cartCount} items`}
            >
              <IconCart size={18} />
              <span>Cart</span>
              {cartCount > 0 && (
                <span className="customer-cart-pill-count">
                  {cartCount > 99 ? '99+' : cartCount}
                </span>
              )}
            </Link>
          </div>

          <button
            type="button"
            className="customer-mobile-menu-button"
            onClick={() => setMobileMenuOpen(previous => !previous)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <IconClose size={20} /> : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            )}
          </button>
        </div>

        {/* NAVIGATION STRIP */}
        <nav
          className={`customer-navigation ${mobileMenuOpen ? 'mobile-open' : ''}`}
          aria-label="Primary customer navigation"
        >
          <div className="customer-navigation-inner">
            <Link
              to="/customer"
              className={isActive('/customer') ? 'active' : ''}
              onClick={closeMobileMenu}
            >
              Home
            </Link>

            <Link
              to="/customer/fresh-today"
              className={isActive('/customer/fresh-today') ? 'active' : ''}
              onClick={closeMobileMenu}
            >
              Fresh Today
            </Link>

            <Link
              to="/customer/products"
              className={
                (isActive('/customer/products') && !isOffersRoute) ||
                isActive('/customer/product')
                  ? 'active'
                  : ''
              }
              onClick={closeMobileMenu}
            >
              Shop by Category
            </Link>

            <Link
              to="/customer/products?offers=true"
              className={isOffersRoute ? 'active' : ''}
              onClick={closeMobileMenu}
            >
              Special Offers
            </Link>

            <Link
              to="/customer/orders"
              className={isActive('/customer/orders') ? 'active' : ''}
              onClick={closeMobileMenu}
            >
              My Orders
            </Link>

            <Link
              to="/customer/support"
              className={isActive('/customer/support') ? 'active' : ''}
              onClick={closeMobileMenu}
            >
              Support
            </Link>

            <button
              type="button"
              className="customer-nav-logout-btn"
              onClick={handleSessionSignOut}
              disabled={signingOut}
            >
              {signingOut ? 'Logging out...' : 'Logout'}
            </button>
          </div>
        </nav>
      </header>

      {/* ======================================
          CUSTOMER PAGE CONTENT
      ====================================== */}
      <main className="customer-main-content">
        {renderCustomerPage()}
      </main>

      {/* ======================================
          SWIGGY-STYLE FLOATING CART BAR
      ====================================== */}
      {showFloatingCart && (
        <div className="customer-floating-cart-wrap">
          <Link
            to="/customer/cart"
            className="customer-floating-cart"
            aria-label={`View cart with ${cartCount} items totaling ₹${cartSubtotal.toLocaleString('en-IN')}`}
          >
            <div className="floating-cart-left">
              <span className="floating-cart-icon">
                <IconCart size={18} />
              </span>
              <div className="floating-cart-details">
                <strong>
                  {cartCount} {cartCount === 1 ? 'Item' : 'Items'} · ₹
                  {cartSubtotal.toLocaleString('en-IN')}
                </strong>
                <small>Fresh organic basket ready</small>
              </div>
            </div>

            <span className="floating-cart-cta">
              <span>View Cart</span>
              <IconArrowRight size={16} />
            </span>
          </Link>
        </div>
      )}

      {/* ======================================
          EDITORIAL FOOTER
      ====================================== */}
      <footer className="customer-footer">
        <div className="customer-footer-inner">
          <div className="customer-footer-brand">
            <img src={logo} alt="AROGYA VANA" />
            <p>
              Fresh from local farms, verified organic producers, and sustainable
              communities — delivered straight to your doorstep.
            </p>
          </div>

          <div className="customer-footer-links">
            <div>
              <h4>Marketplace</h4>
              <Link to="/customer/fresh-today">Fresh Today</Link>
              <Link to="/customer/products">Shop by Category</Link>
              <Link to="/customer/products?offers=true">Special Offers</Link>
              <Link to="/customer/wishlist">Saved Wishlist</Link>
            </div>

            <div>
              <h4>Your Account</h4>
              <Link to="/customer/orders">Track My Orders</Link>
              <Link to="/customer/profile">Profile & Addresses</Link>
              <Link to="/customer/cart">Shopping Cart</Link>
              <Link to="/customer/support">Customer Support</Link>
              <button
                type="button"
                className="customer-footer-logout-btn"
                onClick={handleSessionSignOut}
                disabled={signingOut}
              >
                {signingOut ? 'Logging out...' : 'Logout'}
              </button>
            </div>
          </div>
        </div>

        <div className="customer-footer-bottom">
          <p>
            © {new Date().getFullYear()} AROGYA VANA. Fresh from Farms. Healthy
            for Communities.
          </p>
        </div>
      </footer>

      {/* ======================================
          MOBILE BOTTOM NAVIGATION
      ====================================== */}
      <nav
        className="customer-bottom-navigation"
        aria-label="Mobile quick navigation"
      >
        {bottomNavigation.map(item => {
          const NavIcon = item.Icon
          const active = isActive(item.path)

          return (
            <Link
              key={item.label}
              to={item.path}
              className={`customer-bottom-nav-item ${active ? 'active' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              <span className="customer-bottom-nav-icon">
                <NavIcon size={20} />
              </span>
              <span className="customer-bottom-nav-label">{item.label}</span>
            </Link>
          )
        })}
      </nav>

      {/* ======================================
          LOCATION SELECTION MODAL
      ====================================== */}
      {locationModalOpen && (
        <div className="customer-location-overlay">
          <div
            className="customer-location-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="customer-location-title"
          >
            <button
              type="button"
              className="customer-location-close"
              onClick={() => {
                if (selectedLocation) {
                  setLocationModalOpen(false)
                  setLocationError('')
                }
              }}
              disabled={!selectedLocation}
              aria-label="Close location popup"
            >
              <IconClose size={18} />
            </button>

            <div className="customer-location-modal-icon">
              <IconMapPin size={24} />
            </div>

            <h2 id="customer-location-title">Choose Delivery Location</h2>

            <p className="customer-location-modal-description">
              Select your community or PIN code to see local farm harvests and
              available organic suppliers near you.
            </p>

            <button
              type="button"
              className="customer-gps-button"
              onClick={handleUseCurrentLocation}
              disabled={gpsLoading}
            >
              <span className="customer-gps-icon">
                <IconMapPin size={18} />
              </span>
              <span className="customer-gps-text">
                <strong>
                  {gpsLoading
                    ? 'Detecting your location...'
                    : 'Use My Current Location'}
                </strong>
                <small>Allow GPS access for instant area detection</small>
              </span>
              <span className="customer-location-option-arrow">
                <IconArrowRight size={17} />
              </span>
            </button>

            <div className="customer-location-divider">
              <span>OR ENTER PIN CODE</span>
            </div>

            <form
              className="customer-pincode-form"
              onSubmit={handlePincodeSubmit}
            >
              <label htmlFor="customer-area">
                Area / Community <span>Optional</span>
              </label>

              <input
                id="customer-area"
                type="text"
                placeholder="e.g. Indiranagar, Green Meadows"
                value={area}
                onChange={event => setArea(event.target.value)}
              />

              <label htmlFor="customer-pincode">6-Digit PIN Code</label>

              <input
                id="customer-pincode"
                type="text"
                inputMode="numeric"
                autoComplete="postal-code"
                maxLength={6}
                placeholder="e.g. 560038"
                value={pincode}
                onChange={event => {
                  setPincode(event.target.value.replace(/\D/g, '').slice(0, 6))
                  setLocationError('')
                }}
              />

              <button type="submit" className="customer-pincode-submit">
                <span>Confirm Delivery Area</span>
                <IconArrowRight size={16} />
              </button>
            </form>

            {locationError && (
              <div className="customer-location-error" role="alert">
                {locationError}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default CustomerLayout
