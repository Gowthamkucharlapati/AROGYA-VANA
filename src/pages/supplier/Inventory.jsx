import { useEffect, useState } from 'react'
import { supabase } from '../../services/supabaseClient'
import '../../styles/Supplier/Inventory.css'

const statuses = [
  'All',
  'Available',
  'Low Stock',
  'Out of Stock'
]

function getStockStatus(product) {
  if (product.stock <= 0) return 'Out of Stock'

  if (product.stock <= product.threshold) return 'Low Stock'

  return 'Available'
}

function Inventory() {
  const [supplierId, setSupplierId] = useState(null)
  const [inventory, setInventory] = useState([])
  const [categories, setCategories] = useState(['All'])

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')

  const [selectedProduct, setSelectedProduct] = useState(null)
  const [newStock, setNewStock] = useState('')
  const [stockError, setStockError] = useState('')
  const [saving, setSaving] = useState(false)

  // FETCH SUPPLIER INVENTORY FROM PRODUCTS TABLE

  useEffect(() => {
    let isMounted = true

    const loadInventory = async () => {
      try {
        const {
          data: { user },
          error: authError
        } = await supabase.auth.getUser()

        if (authError) throw authError

        if (!user) {
          if (isMounted) {
            setInventory([])
            setLoadError('Please sign in to view your inventory.')
          }
          return
        }

        const [supplierResult, categoriesResult] = await Promise.all([
          supabase
            .from('suppliers')
            .select('id')
            .eq('user_id', user.id)
            .maybeSingle(),

          supabase
            .from('categories')
            .select('id, name')
            .eq('is_active', true)
            .order('name')
        ])

        if (supplierResult.error) throw supplierResult.error
        if (categoriesResult.error) throw categoriesResult.error

        if (!supplierResult.data) {
          if (isMounted) {
            setSupplierId(null)
            setInventory([])
            setLoadError('No supplier store profile was found for this account.')
          }
          return
        }

        const { data: productsData, error: productsError } = await supabase
          .from('products')
          .select(`
            id,
            name,
            category_id,
            stock_quantity,
            low_stock_threshold,
            unit,
            images
          `)
          .eq('supplier_id', supplierResult.data.id)
          .order('created_at', { ascending: false })

        if (productsError) throw productsError

        const categoryMap = Object.fromEntries(
          (categoriesResult.data || []).map(category => [
            category.id,
            category.name
          ])
        )

        const mappedInventory = (productsData || []).map(item => ({
          id: item.id,
          name: item.name,
          image: Array.isArray(item.images) && item.images.length > 0
            ? item.images[0]
            : '',
          category: categoryMap[item.category_id] || 'Uncategorized',
          stock: Number(item.stock_quantity ?? 0),
          unit: item.unit || 'unit',
          threshold: Number(item.low_stock_threshold ?? 5)
        }))

        const availableCategories = [
          'All',
          ...new Set(
            mappedInventory
              .map(item => item.category)
              .filter(Boolean)
          )
        ]

        if (isMounted) {
          setSupplierId(supplierResult.data.id)
          setInventory(mappedInventory)
          setCategories(availableCategories)
          setLoadError('')
        }
      } catch (error) {
        console.error('Supplier inventory loading error:', error)
        if (isMounted) {
          setLoadError(error.message || 'Unable to load inventory.')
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

  // SUMMARY COUNTS

  const totalProducts = inventory.length

  const availableProducts = inventory.filter(
    product => getStockStatus(product) === 'Available'
  ).length

  const lowStockProducts = inventory.filter(
    product => getStockStatus(product) === 'Low Stock'
  ).length

  const outOfStockProducts = inventory.filter(
    product => getStockStatus(product) === 'Out of Stock'
  ).length

  // FILTER PRODUCTS

  const filteredInventory = inventory.filter(product => {
    const matchesSearch = product.name
      .toLowerCase()
      .includes(search.trim().toLowerCase())

    const matchesCategory =
      categoryFilter === 'All' ||
      product.category === categoryFilter

    const matchesStatus =
      statusFilter === 'All' ||
      getStockStatus(product) === statusFilter

    return matchesSearch && matchesCategory && matchesStatus
  })

  // OPEN STOCK UPDATE MODAL

  const openStockUpdate = product => {
    setSelectedProduct(product)
    setNewStock(String(product.stock))
    setStockError('')
  }

  // CLOSE STOCK UPDATE MODAL

  const closeStockUpdate = () => {
    if (saving) return
    setSelectedProduct(null)
    setNewStock('')
    setStockError('')
  }

  // SAVE STOCK TO SUPABASE

  const updateStock = async event => {
    event.preventDefault()

    if (saving || !supplierId || !selectedProduct) return

    const quantity = Number(newStock)

    if (
      newStock.trim() === '' ||
      !Number.isInteger(quantity) ||
      quantity < 0
    ) {
      setStockError('Enter a valid whole-number quantity of zero or more.')
      return
    }

    setSaving(true)
    setStockError('')

    try {
      const { error: updateError } = await supabase
        .from('products')
        .update({ stock_quantity: quantity })
        .eq('id', selectedProduct.id)
        .eq('supplier_id', supplierId)

      if (updateError) throw updateError

      setInventory(previous =>
        previous.map(product =>
          product.id === selectedProduct.id
            ? { ...product, stock: quantity }
            : product
        )
      )

      setSelectedProduct(null)
      setNewStock('')
      setStockError('')
    } catch (error) {
      console.error('Stock update error:', error)
      setStockError(error.message || 'Unable to update stock.')
    } finally {
      setSaving(false)
    }
  }

  // RESET FILTERS

  const resetFilters = () => {
    setSearch('')
    setCategoryFilter('All')
    setStatusFilter('All')
  }

  return (
    <div className="supplier-inventory-page">

      {/* PAGE HEADER */}

      <section className="supplier-inventory-heading">

        <div>
          <span className="supplier-page-label">
            STORE MANAGEMENT
          </span>

          <h2>Inventory Management</h2>

          <p>
            Monitor and manage the stock available in your store.
          </p>
        </div>

        <div className="supplier-inventory-date">
          <span className="supplier-inventory-live-dot"></span>
          Stock Overview
        </div>

      </section>

      {/* SUMMARY CARDS */}

      <section className="supplier-inventory-summary">

        <div className="supplier-inventory-stat">
          <div>
            <span>Total Products</span>
            <strong>{totalProducts}</strong>
          </div>

          <div className="supplier-inventory-stat-icon">
            📦
          </div>
        </div>

        <div className="supplier-inventory-stat">
          <div>
            <span>Available</span>
            <strong>{availableProducts}</strong>
          </div>

          <div className="supplier-inventory-stat-icon available-icon">
            ✓
          </div>
        </div>

        <div className="supplier-inventory-stat">
          <div>
            <span>Low Stock</span>
            <strong>{lowStockProducts}</strong>
          </div>

          <div className="supplier-inventory-stat-icon low-icon">
            !
          </div>
        </div>

        <div className="supplier-inventory-stat">
          <div>
            <span>Out of Stock</span>
            <strong>{outOfStockProducts}</strong>
          </div>

          <div className="supplier-inventory-stat-icon out-icon">
            ×
          </div>
        </div>

      </section>

      {/* INVENTORY ALERT */}

      {(lowStockProducts > 0 || outOfStockProducts > 0) && (
        <section className="supplier-inventory-alert">

          <div className="supplier-inventory-alert-icon">
            !
          </div>

          <div>
            <strong>Inventory needs your attention</strong>

            <p>
              {lowStockProducts + outOfStockProducts} products
              require stock attention. Review the inventory below.
            </p>
          </div>

        </section>
      )}

      {/* INVENTORY PANEL */}

      <section className="supplier-inventory-panel">

        <div className="supplier-inventory-panel-heading">

          <div>
            <h3>Stock Catalogue</h3>

            <p>
              View and update the available stock of your products.
            </p>
          </div>

          <span className="supplier-inventory-total">
            {filteredInventory.length} Products
          </span>

        </div>

        {/* SEARCH */}

        <div className="supplier-inventory-filters">

          <input
            type="search"
            placeholder="Search products..."
            value={search}
            onChange={event => setSearch(event.target.value)}
            aria-label="Search inventory products"
          />

        </div>

        {/* CATEGORY FILTER CHIPS */}

        <div className="supplier-inventory-filter-section">

          <span className="supplier-inventory-filter-label">
            CATEGORY
          </span>

          <div className="supplier-inventory-filter-chips">

            {categories.map(category => (
              <button
                key={category}
                type="button"
                className={`supplier-inventory-chip ${
                  categoryFilter === category ? 'active' : ''
                }`}
                onClick={() => setCategoryFilter(category)}
                aria-pressed={categoryFilter === category}
              >
                {category === 'All' ? 'All Categories' : category}
              </button>
            ))}

          </div>

        </div>

        {/* STATUS FILTER CHIPS */}

        <div className="supplier-inventory-filter-section status-filter-section">

          <span className="supplier-inventory-filter-label">
            STOCK STATUS
          </span>

          <div className="supplier-inventory-filter-chips">

            {statuses.map(status => (
              <button
                key={status}
                type="button"
                className={`supplier-inventory-chip ${
                  statusFilter === status ? 'active' : ''
                }`}
                onClick={() => setStatusFilter(status)}
                aria-pressed={statusFilter === status}
              >
                {status === 'All' ? 'All Statuses' : status}
              </button>
            ))}

          </div>

        </div>

        {/* RESET FILTERS */}

        {(search || categoryFilter !== 'All' || statusFilter !== 'All') && (
          <div className="supplier-inventory-reset-row">

            <button
              type="button"
              onClick={resetFilters}
            >
              Reset Filters
            </button>

          </div>
        )}

        {/* LOADING / ERROR / PRODUCT CARDS */}

        {loading ? (
          <div className="supplier-inventory-empty">
            <span>🌿</span>
            <h4>Loading inventory...</h4>
            <p>Please wait while we fetch your product stock.</p>
          </div>
        ) : loadError ? (
          <div className="supplier-inventory-empty">
            <span>⚠️</span>
            <h4>Unable to load inventory</h4>
            <p>{loadError}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true)
                setRefreshKey(previous => previous + 1)
              }}
            >
              Try Again
            </button>
          </div>
        ) : filteredInventory.length > 0 ? (

          <div className="supplier-inventory-card-grid">

            {filteredInventory.map(product => {
              const stockStatus = getStockStatus(product)

              return (
                <article
                  className="supplier-inventory-product-card"
                  key={product.id}
                >

                  {/* PRODUCT IMAGE */}

                  <div className="supplier-inventory-card-image">

                    {product.image ? (
                      <img
                        src={product.image}
                        alt={product.name}
                        loading="lazy"
                      />
                    ) : (
                      <div className="supplier-inventory-image-placeholder">
                        🥬
                      </div>
                    )}

                    <span
                      className={`supplier-inventory-image-badge ${
                        stockStatus.toLowerCase().replaceAll(' ', '-')
                      }`}
                    >
                      {stockStatus}
                    </span>

                  </div>

                  {/* PRODUCT DETAILS */}

                  <div className="supplier-inventory-card-details">

                    <span className="supplier-inventory-card-category">
                      {product.category}
                    </span>

                    <h4>{product.name}</h4>

                    <div className="supplier-inventory-stock-highlight">

                      <span>Available Stock</span>

                      <strong>
                        {product.stock} {product.unit}
                      </strong>

                    </div>

                    <div className="supplier-inventory-card-meta">

                      <span>Low stock threshold</span>

                      <strong>
                        {product.threshold} {product.unit}
                      </strong>

                    </div>

                    {/* CARD FOOTER */}

                    <div className="supplier-inventory-card-footer">

                      <span
                        className={`supplier-inventory-card-status ${
                          stockStatus.toLowerCase().replaceAll(' ', '-')
                        }`}
                      >
                        {stockStatus}
                      </span>

                      <button
                        type="button"
                        className="supplier-inventory-card-update"
                        onClick={() => openStockUpdate(product)}
                      >
                        Update Stock
                      </button>

                    </div>

                  </div>

                </article>
              )
            })}

          </div>

        ) : (

          <div className="supplier-inventory-empty">

            <span>📦</span>

            <h4>No products found</h4>

            <p>
              {inventory.length === 0
                ? 'Add products in My Products to manage inventory here.'
                : 'Try changing your search or filters.'}
            </p>

            {inventory.length > 0 && (
              <button
                type="button"
                onClick={resetFilters}
              >
                Reset Filters
              </button>
            )}

          </div>

        )}

      </section>

      {/* UPDATE STOCK MODAL */}

      {selectedProduct && (

        <div
          className="supplier-stock-modal-overlay"
          onClick={closeStockUpdate}
        >

          <div
            className="supplier-stock-modal"
            onClick={event => event.stopPropagation()}
          >

            <div className="supplier-stock-modal-header">

              <div>
                <span>INVENTORY UPDATE</span>

                <h3>Update Stock</h3>

                <p>{selectedProduct.name}</p>
              </div>

              <button
                type="button"
                onClick={closeStockUpdate}
                aria-label="Close modal"
                disabled={saving}
              >
                ×
              </button>

            </div>

            <form onSubmit={updateStock}>

              <label htmlFor="new-stock-quantity">
                Available Quantity
              </label>

              <div className="supplier-stock-input-wrap">

                <input
                  id="new-stock-quantity"
                  type="number"
                  min="0"
                  step="1"
                  value={newStock}
                  onChange={event => {
                    setNewStock(event.target.value)
                    setStockError('')
                  }}
                  disabled={saving}
                  autoFocus
                />

                <span>{selectedProduct.unit}</span>

              </div>

              {stockError && (
                <p className="supplier-stock-error">
                  {stockError}
                </p>
              )}

              <p className="supplier-stock-hint">
                Current stock: {selectedProduct.stock} {selectedProduct.unit}
              </p>

              <div className="supplier-stock-modal-actions">

                <button
                  type="button"
                  className="supplier-stock-cancel"
                  onClick={closeStockUpdate}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="supplier-stock-save"
                  disabled={saving}
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>

              </div>

            </form>

          </div>

        </div>

      )}

    </div>
  )
}

export default Inventory
