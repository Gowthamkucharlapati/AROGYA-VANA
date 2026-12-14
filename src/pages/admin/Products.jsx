import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../services/supabaseClient'

const formatModerationLabel = (moderationStatus) => {
  switch ((moderationStatus || '').toLowerCase()) {
    case 'approved':
      return 'Approved'
    case 'rejected':
      return 'Rejected'
    case 'suspended':
      return 'Suspended'
    case 'pending':
    default:
      return 'Pending'
  }
}

const formatPublicationLabel = (status) => {
  switch ((status || '').toLowerCase()) {
    case 'published':
      return 'Published'
    case 'inactive':
      return 'Inactive'
    case 'draft':
    default:
      return 'Draft'
  }
}

const getStatusBadgeClass = (product) => {
  const mod = (product.moderation_status || 'pending').toLowerCase()
  if (mod === 'pending') return 'status-pending'
  if (mod === 'rejected') return 'status-rejected'
  if (mod === 'suspended') return 'status-suspended'
  if (Number(product.stock_quantity || 0) === 0) return 'status-out-of-stock'
  return 'status-active'
}

const getDisplayStatusText = (product) => {
  const mod = (product.moderation_status || 'pending').toLowerCase()
  if (mod !== 'approved') return formatModerationLabel(mod)
  if (Number(product.stock_quantity || 0) === 0) return 'Out of Stock'
  if ((product.status || '').toLowerCase() !== 'published') {
    return `${formatPublicationLabel(product.status)} (Approved)`
  }
  return 'Approved'
}

function Products() {
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [moderationFilter, setModerationFilter] = useState('all')

  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [selectedProduct, setSelectedProduct] = useState(null)

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [updatingId, setUpdatingId] = useState(null)
  const [noteAction, setNoteAction] = useState(null) // { productId, targetStatus, note }
  const [actionMessage, setActionMessage] = useState('')
  const [actionError, setActionError] = useState('')

  const toastTimerRef = useRef(null)

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    let isMounted = true

    const loadProductsData = async () => {
      setLoading(true)
      setLoadError('')

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
          throw new Error('Please sign in as an administrator to moderate products.')
        }

        const [profileRes, adminCheckRes] = await Promise.all([
          supabase
            .from('profiles')
            .select('role, status')
            .eq('id', user.id)
            .maybeSingle(),
          supabase.rpc('is_admin'),
        ])

        if (
          profileRes.error ||
          !profileRes.data ||
          profileRes.data.role !== 'admin' ||
          profileRes.data.status !== 'active' ||
          adminCheckRes.error ||
          adminCheckRes.data !== true
        ) {
          throw new Error('Administrator authorization is required to manage products.')
        }

        const [productsRes, categoriesRes] = await Promise.all([
          supabase
            .from('products')
            .select(
              'id, supplier_id, category_id, name, description, price, old_price, unit, stock_quantity, low_stock_threshold, images, status, moderation_status, moderation_note, created_at, updated_at, suppliers(id, business_name, status, is_active), categories(id, name)'
            )
            .order('created_at', { ascending: false }),
          supabase
            .from('categories')
            .select('id, name, is_active')
            .order('name', { ascending: true }),
        ])

        if (productsRes.error) {
          throw new Error(productsRes.error.message || 'Unable to load products.')
        }

        if (!isMounted) return

        setProducts(productsRes.data || [])
        setCategories(categoriesRes.data || [])
      } catch (err) {
        if (isMounted) {
          setLoadError(err.message || 'Failed to load products.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadProductsData()

    return () => {
      isMounted = false
    }
  }, [refreshKey])

  const showFeedback = (message) => {
    setActionMessage(message)
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = setTimeout(() => {
      setActionMessage('')
    }, 3500)
  }

  const updateModeration = async (product, nextModerationStatus, note = '') => {
    setUpdatingId(product.id)
    setActionError('')
    setActionMessage('')

    try {
      const payload = {
        moderation_status: nextModerationStatus,
      }

      if (nextModerationStatus === 'approved') {
        payload.moderation_note = note.trim() || null
      } else if (nextModerationStatus === 'rejected' || nextModerationStatus === 'suspended') {
        payload.moderation_note =
          note.trim() ||
          (nextModerationStatus === 'rejected'
            ? 'Rejected by administrator.'
            : 'Suspended by administrator.')
      } else if (note.trim()) {
        payload.moderation_note = note.trim()
      }

      const { error } = await supabase
        .from('products')
        .update(payload)
        .eq('id', product.id)

      if (error) {
        throw new Error(error.message || 'Unable to update product moderation.')
      }

      setNoteAction(null)
      showFeedback(
        `${product.name} moderation status updated to ${formatModerationLabel(
          nextModerationStatus
        )}.`
      )
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setActionError(err.message || 'Failed to update product moderation.')
    } finally {
      setUpdatingId(null)
    }
  }

  const filteredProducts = products.filter((product) => {
    const supplierName = product.suppliers?.business_name || ''
    const categoryName = product.categories?.name || 'Uncategorized'
    const modStatus = (product.moderation_status || 'pending').toLowerCase()

    const query = search.trim().toLowerCase()
    const matchesSearch =
      !query ||
      `${product.name} ${product.id} ${supplierName} ${categoryName}`
        .toLowerCase()
        .includes(query)

    const matchesCategory =
      categoryFilter === 'All' || categoryName === categoryFilter

    const matchesModeration =
      moderationFilter === 'all' || modStatus === moderationFilter

    return matchesSearch && matchesCategory && matchesModeration
  })

  const summary = [
    {
      label: 'Total Products',
      value: products.length,
      icon: '▦',
    },
    {
      label: 'Approved Products',
      value: products.filter(
        (p) => (p.moderation_status || '').toLowerCase() === 'approved'
      ).length,
      icon: '✓',
    },
    {
      label: 'Pending Review',
      value: products.filter(
        (p) => (p.moderation_status || 'pending').toLowerCase() === 'pending'
      ).length,
      icon: '◷',
    },
    {
      label: 'Suspended Products',
      value: products.filter(
        (p) => (p.moderation_status || '').toLowerCase() === 'suspended'
      ).length,
      icon: '⊘',
    },
  ]

  if (loading && products.length === 0) {
    return (
      <div className="page-container products-page">
        <div className="dashboard-heading products-heading">
          <div>
            <h1>Product Management</h1>
            <p>Loading product catalog for moderation...</p>
          </div>
        </div>
        <section className="products-section">
          <div className="products-empty-state">
            <span>◷</span>
            <h3>Loading products</h3>
            <p>Fetching supplier product listings and categories...</p>
          </div>
        </section>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="page-container products-page">
        <div className="dashboard-heading products-heading">
          <div>
            <h1>Product Management</h1>
            <p>Review, monitor and manage products listed by suppliers.</p>
          </div>
        </div>
        <section className="products-section">
          <div className="products-empty-state" role="alert">
            <span>⊘</span>
            <h3>Unable to load products</h3>
            <p>{loadError}</p>
            <button
              type="button"
              className="product-approve-button"
              onClick={() => setRefreshKey((prev) => prev + 1)}
            >
              Retry
            </button>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="page-container products-page">
      {/* Page heading */}
      <div className="dashboard-heading products-heading">
        <div>
          <h1>Product Management</h1>
          <p>Review, monitor and manage products listed by suppliers.</p>
        </div>
        <span className="products-total-label">
          {products.length} Products
        </span>
      </div>

      {/* Summary cards */}
      <section className="products-summary">
        {summary.map((item) => (
          <div className="products-summary-card" key={item.label}>
            <div className="products-summary-icon">{item.icon}</div>
            <div>
              <p>{item.label}</p>
              <h2>{item.value}</h2>
            </div>
          </div>
        ))}
      </section>

      {/* Product listing */}
      <section className="products-section">
        <div className="products-section-heading">
          <div>
            <h2>All Products</h2>
            <p>Manage product listings, publication state, and moderation status.</p>
          </div>
          <span className="products-result-count">
            {filteredProducts.length} results
          </span>
        </div>

        {actionMessage && (
          <p
            className="product-status status-active"
            style={{ marginBottom: '14px' }}
            role="status"
          >
            {actionMessage}
          </p>
        )}

        {actionError && (
          <p
            className="product-status status-rejected"
            style={{ marginBottom: '14px' }}
            role="alert"
          >
            {actionError}
          </p>
        )}

        {/* Search and filters */}
        <div className="products-toolbar">
          <input
            className="products-search"
            type="text"
            placeholder="Search products, ID or supplier..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search products"
          />

          <select
            className="products-filter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
          >
            <option value="All">All Categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.name}>
                {cat.name}
              </option>
            ))}
          </select>

          <select
            className="products-filter"
            value={moderationFilter}
            onChange={(e) => setModerationFilter(e.target.value)}
            aria-label="Filter by moderation status"
          >
            <option value="all">All Moderation States</option>
            <option value="pending">Pending Review</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>

        {/* Product cards */}
        <div className="products-list">
          {filteredProducts.map((product) => {
            const images = Array.isArray(product.images) ? product.images : []
            const primaryImage = images[0] || '/placeholder-product.svg'
            const supplierName = product.suppliers?.business_name || 'Unknown Supplier'
            const categoryName = product.categories?.name || 'Uncategorized'
            const modStatus = (product.moderation_status || 'pending').toLowerCase()
            const pubLabel = formatPublicationLabel(product.status)
            const isBusy = updatingId === product.id
            const isNoting = noteAction?.productId === product.id

            return (
              <article className="product-admin-card" key={product.id}>
                <div className="product-admin-main">
                  <img
                    className="product-admin-image"
                    src={primaryImage}
                    alt={product.name}
                    onError={(e) => {
                      e.currentTarget.src = '/placeholder-product.svg'
                    }}
                  />

                  <div className="product-admin-info">
                    <h3>{product.name}</h3>
                    <p className="product-admin-id">
                      {product.id} • Listing: {pubLabel}
                    </p>
                    <p>{supplierName}</p>

                    <div className="product-admin-meta">
                      <span>{categoryName}</span>
                      <span>
                        ₹{product.price}
                        {product.unit ? ` / ${product.unit}` : ''}
                      </span>
                      <span>{product.stock_quantity} in stock</span>
                    </div>
                  </div>
                </div>

                <div className="product-admin-actions">
                  <span className={`product-status ${getStatusBadgeClass(product)}`}>
                    {getDisplayStatusText(product)}
                  </span>

                  <button
                    type="button"
                    className="product-view-button"
                    onClick={() =>
                      setSelectedProduct(
                        selectedProduct === product.id ? null : product.id
                      )
                    }
                  >
                    {selectedProduct === product.id
                      ? 'Hide Details'
                      : 'View Details'}
                  </button>

                  {modStatus === 'pending' && (
                    <>
                      <button
                        type="button"
                        className="product-approve-button"
                        disabled={isBusy}
                        onClick={() => updateModeration(product, 'approved')}
                      >
                        {isBusy ? 'Saving...' : 'Approve'}
                      </button>

                      <button
                        type="button"
                        className="product-reject-button"
                        disabled={isBusy}
                        onClick={() =>
                          setNoteAction(
                            isNoting && noteAction.targetStatus === 'rejected'
                              ? null
                              : {
                                  productId: product.id,
                                  targetStatus: 'rejected',
                                  note: product.moderation_note || '',
                                }
                          )
                        }
                      >
                        Reject
                      </button>
                    </>
                  )}

                  {modStatus === 'approved' && (
                    <button
                      type="button"
                      className="product-suspend-button"
                      disabled={isBusy}
                      onClick={() =>
                        setNoteAction(
                          isNoting && noteAction.targetStatus === 'suspended'
                            ? null
                            : {
                                productId: product.id,
                                targetStatus: 'suspended',
                                note: product.moderation_note || '',
                              }
                        )
                      }
                    >
                      Suspend
                    </button>
                  )}

                  {modStatus === 'suspended' && (
                    <button
                      type="button"
                      className="product-approve-button"
                      disabled={isBusy}
                      onClick={() => updateModeration(product, 'approved')}
                    >
                      {isBusy ? 'Saving...' : 'Restore'}
                    </button>
                  )}

                  {modStatus === 'rejected' && (
                    <>
                      <button
                        type="button"
                        className="product-approve-button"
                        disabled={isBusy}
                        onClick={() => updateModeration(product, 'approved')}
                      >
                        {isBusy ? 'Saving...' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        className="product-view-button"
                        disabled={isBusy}
                        onClick={() => updateModeration(product, 'pending')}
                      >
                        Review Again
                      </button>
                    </>
                  )}
                </div>

                {isNoting && (
                  <div className="product-admin-details">
                    <div className="product-detail-content" style={{ width: '100%' }}>
                      <h4>
                        {noteAction.targetStatus === 'rejected'
                          ? 'Reject Product with Moderation Note'
                          : 'Suspend Product with Moderation Note'}
                      </h4>
                      <input
                        className="products-search"
                        type="text"
                        placeholder="Provide moderation note for the supplier..."
                        value={noteAction.note}
                        onChange={(e) =>
                          setNoteAction((prev) => ({
                            ...prev,
                            note: e.target.value,
                          }))
                        }
                        disabled={isBusy}
                      />
                      <div
                        className="product-admin-actions"
                        style={{ marginTop: '12px' }}
                      >
                        <button
                          type="button"
                          className={
                            noteAction.targetStatus === 'rejected'
                              ? 'product-reject-button'
                              : 'product-suspend-button'
                          }
                          disabled={isBusy}
                          onClick={() =>
                            updateModeration(
                              product,
                              noteAction.targetStatus,
                              noteAction.note
                            )
                          }
                        >
                          {isBusy
                            ? 'Submitting...'
                            : noteAction.targetStatus === 'rejected'
                              ? 'Confirm Reject'
                              : 'Confirm Suspend'}
                        </button>
                        <button
                          type="button"
                          className="product-view-button"
                          disabled={isBusy}
                          onClick={() => setNoteAction(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Expanded product details */}
                {selectedProduct === product.id && (
                  <div className="product-admin-details">
                    <div className="product-detail-image-wrapper">
                      <img
                        src={primaryImage}
                        alt={product.name}
                        onError={(e) => {
                          e.currentTarget.src = '/placeholder-product.svg'
                        }}
                      />
                    </div>

                    <div className="product-detail-content">
                      <h4>Product Information</h4>

                      <div className="product-detail-grid">
                        <p>
                          <strong>Product:</strong> {product.name}
                        </p>
                        <p>
                          <strong>Product ID:</strong> {product.id}
                        </p>
                        <p>
                          <strong>Supplier:</strong> {supplierName}
                        </p>
                        <p>
                          <strong>Category:</strong> {categoryName}
                        </p>
                        <p>
                          <strong>Price:</strong> ₹{product.price}
                          {product.old_price ? ` (MRP ₹${product.old_price})` : ''}
                        </p>
                        <p>
                          <strong>Available Stock:</strong> {product.stock_quantity}{' '}
                          {product.unit || ''}
                        </p>
                        <p>
                          <strong>Publication Status:</strong> {pubLabel}
                        </p>
                        <p>
                          <strong>Moderation Status:</strong>{' '}
                          {formatModerationLabel(modStatus)}
                        </p>
                        {product.moderation_note && (
                          <p>
                            <strong>Moderation Note:</strong>{' '}
                            {product.moderation_note}
                          </p>
                        )}
                        {product.description && (
                          <p>
                            <strong>Description:</strong> {product.description}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </article>
            )
          })}
        </div>

        {filteredProducts.length === 0 && (
          <div className="products-empty-state">
            <span>⌕</span>
            <h3>No products found</h3>
            <p>
              {products.length === 0
                ? 'No supplier products have been listed yet.'
                : 'Try changing your search, category, or moderation filter.'}
            </p>
          </div>
        )}
      </section>
    </div>
  )
}

export default Products
