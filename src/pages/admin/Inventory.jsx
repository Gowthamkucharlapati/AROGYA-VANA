import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../services/supabaseClient'

function getStockStatus(product) {
  if (product.stock <= 0) return 'Out of Stock'
  if (product.stock <= product.threshold) return 'Low Stock'
  return 'In Stock'
}

function Inventory() {
  const [inventory, setInventory] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [selectedProduct, setSelectedProduct] = useState(null)

  const [stockDraft, setStockDraft] = useState('')
  const [savingStock, setSavingStock] = useState(false)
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

    const loadInventory = async () => {
      setLoading(true)
      setLoadError('')

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
          throw new Error('Please sign in as an administrator to view inventory.')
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
          throw new Error('Administrator authorization is required to view inventory.')
        }

        const { data, error } = await supabase
          .from('products')
          .select(
            'id, name, unit, stock_quantity, low_stock_threshold, status, moderation_status, suppliers(id, business_name), categories(id, name)'
          )
          .order('stock_quantity', { ascending: true })

        if (error) {
          throw new Error(error.message || 'Unable to load product inventory.')
        }

        const mapped = (data || []).map((row) => ({
          id: row.id,
          name: row.name,
          supplier: row.suppliers?.business_name || 'Unknown Supplier',
          category: row.categories?.name || 'Uncategorized',
          stock: Number(row.stock_quantity ?? 0),
          threshold: Number(row.low_stock_threshold ?? 5),
          unit: row.unit || 'unit',
          listingStatus: row.status,
          moderationStatus: row.moderation_status,
        }))

        if (isMounted) {
          setInventory(mapped)
        }
      } catch (err) {
        if (isMounted) {
          setLoadError(err.message || 'Failed to load inventory.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadInventory()

    return () => {
      isMounted = false
    }
  }, [refreshKey])

  const showToast = (message) => {
    setActionMessage(message)
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = setTimeout(() => {
      setActionMessage('')
    }, 3500)
  }

  const handleSaveStockCorrection = async (event) => {
    event.preventDefault()
    if (!selectedProduct) return

    const parsed = Number(stockDraft)
    if (
      stockDraft === '' ||
      Number.isNaN(parsed) ||
      !Number.isInteger(parsed) ||
      parsed < 0
    ) {
      setActionError('Stock quantity must be a non-negative whole number.')
      return
    }

    setSavingStock(true)
    setActionError('')
    setActionMessage('')

    try {
      const { error } = await supabase
        .from('products')
        .update({ stock_quantity: parsed })
        .eq('id', selectedProduct.id)

      if (error) {
        throw new Error(error.message || 'Unable to update product stock.')
      }

      showToast(`Stock for "${selectedProduct.name}" updated to ${parsed} ${selectedProduct.unit}.`)
      setSelectedProduct(null)
      setStockDraft('')
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setActionError(err.message || 'Failed to update stock quantity.')
    } finally {
      setSavingStock(false)
    }
  }

  const inStockCount = inventory.filter(
    (product) => getStockStatus(product) === 'In Stock'
  ).length

  const lowStockCount = inventory.filter(
    (product) => getStockStatus(product) === 'Low Stock'
  ).length

  const outOfStockCount = inventory.filter(
    (product) => getStockStatus(product) === 'Out of Stock'
  ).length

  const filteredInventory = inventory.filter((product) => {
    const query = search.trim().toLowerCase()
    const matchesSearch =
      !query ||
      `${product.name} ${product.id} ${product.supplier} ${product.category}`
        .toLowerCase()
        .includes(query)

    const matchesStatus =
      statusFilter === 'All' || getStockStatus(product) === statusFilter

    return matchesSearch && matchesStatus
  })

  if (loading && inventory.length === 0) {
    return (
      <div className="page-container">
        <div className="page-heading">
          <div>
            <h2>Inventory Management</h2>
            <p>Loading product stock across suppliers...</p>
          </div>
        </div>
        <div className="data-section">
          <p className="no-suppliers">Fetching inventory from products...</p>
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="page-container">
        <div className="page-heading">
          <div>
            <h2>Inventory Management</h2>
            <p>Monitor product stock and availability across suppliers.</p>
          </div>
        </div>
        <div className="data-section">
          <p className="no-suppliers" role="alert">
            {loadError}
          </p>
          <button
            type="button"
            className="view-button"
            onClick={() => setRefreshKey((prev) => prev + 1)}
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="page-container">
      <div className="page-heading">
        <div>
          <h2>Inventory Management</h2>
          <p>Monitor product stock and availability across suppliers.</p>
        </div>
        <button
          type="button"
          className="view-button"
          onClick={() => setRefreshKey((prev) => prev + 1)}
          disabled={loading}
        >
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      <div className="customer-summary">
        <div className="summary-card">
          <span>Total Products</span>
          <h3>{inventory.length}</h3>
        </div>

        <div className="summary-card">
          <span>In Stock</span>
          <h3>{inStockCount}</h3>
        </div>

        <div className="summary-card">
          <span>Low Stock</span>
          <h3>{lowStockCount}</h3>
        </div>

        <div className="summary-card">
          <span>Out of Stock</span>
          <h3>{outOfStockCount}</h3>
        </div>
      </div>

      <div className="data-section">
        <h3>Product Inventory</h3>

        {actionMessage && (
          <p
            className="status approved"
            style={{ display: 'inline-block', marginBottom: '14px' }}
            role="status"
          >
            {actionMessage}
          </p>
        )}

        <input
          className="search-input"
          type="text"
          placeholder="Search product, supplier, category or product ID..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search inventory"
        />

        <div className="inventory-filters">
          {['All', 'In Stock', 'Low Stock', 'Out of Stock'].map((status) => (
            <button
              key={status}
              type="button"
              className={`inventory-filter ${
                statusFilter === status ? 'selected' : ''
              }`}
              onClick={() => setStatusFilter(status)}
            >
              {status}
            </button>
          ))}
        </div>

        {filteredInventory.length === 0 ? (
          <p className="no-suppliers">
            {inventory.length === 0
              ? 'No products found in inventory.'
              : 'No inventory items match your search or status filter.'}
          </p>
        ) : (
          <div className="supplier-list">
            {filteredInventory.map((product) => {
              const status = getStockStatus(product)
              const isSelected = selectedProduct?.id === product.id

              return (
                <div className="supplier-card" key={product.id}>
                  <div className="supplier-info">
                    <h4>{product.name}</h4>
                    <p>{product.id}</p>
                    <p>Supplier: {product.supplier}</p>
                    <p>Category: {product.category}</p>
                    <p>
                      Available Stock:{' '}
                      <strong>
                        {product.stock} {product.unit}
                      </strong>
                    </p>
                    <p>
                      Low-stock threshold: {product.threshold} {product.unit}
                    </p>

                    <span
                      className={`status ${
                        status === 'In Stock'
                          ? 'approved'
                          : status === 'Low Stock'
                            ? 'pending'
                            : 'suspended'
                      }`}
                    >
                      {status}
                    </span>
                  </div>

                  <div className="supplier-actions">
                    <button
                      type="button"
                      className="view-button"
                      onClick={() => {
                        if (isSelected) {
                          setSelectedProduct(null)
                          setStockDraft('')
                          setActionError('')
                        } else {
                          setSelectedProduct(product)
                          setStockDraft(String(product.stock))
                          setActionError('')
                        }
                      }}
                    >
                      {isSelected ? 'Hide Details' : 'View / Correct Stock'}
                    </button>
                  </div>

                  {isSelected && (
                    <div className="inventory-details">
                      <h4>Inventory Details</h4>
                      <p>Product ID: {product.id}</p>
                      <p>Product: {product.name}</p>
                      <p>Supplier: {product.supplier}</p>
                      <p>
                        Current Stock: {product.stock} {product.unit}
                      </p>
                      <p>
                        Listing Status: {product.listingStatus} • Moderation:{' '}
                        {product.moderationStatus}
                      </p>
                      <p>Stock Status: {status}</p>

                      <form
                        onSubmit={handleSaveStockCorrection}
                        style={{ marginTop: '12px' }}
                      >
                        <label
                          htmlFor={`stock-${product.id}`}
                          style={{ display: 'block', marginBottom: '6px', fontSize: '13px' }}
                        >
                          Admin Stock Correction ({product.unit})
                        </label>
                        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                          <input
                            id={`stock-${product.id}`}
                            className="search-input"
                            style={{ width: '160px', marginBottom: 0 }}
                            type="number"
                            min="0"
                            step="1"
                            value={stockDraft}
                            onChange={(e) => setStockDraft(e.target.value)}
                            disabled={savingStock}
                            required
                          />
                          <button
                            type="submit"
                            className="approve-button"
                            disabled={savingStock}
                          >
                            {savingStock ? 'Saving...' : 'Update Stock'}
                          </button>
                        </div>
                        {actionError && (
                          <p
                            style={{ color: '#a33b32', fontSize: '12px', marginTop: '6px' }}
                            role="alert"
                          >
                            {actionError}
                          </p>
                        )}
                      </form>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

export default Inventory
