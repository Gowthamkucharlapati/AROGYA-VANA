import { useEffect, useMemo, useRef, useState } from 'react'

import { supabase } from '../../services/supabaseClient'
import ProductCard from '../../components/customer/ProductCard'
import { ProductGridSkeleton } from '../../components/customer/SkeletonLoaders'
import {
  IconCheck,
  IconClose,
  IconFilter,
  IconLeaf,
  IconSearch,
  IconSparkles,
  IconTag
} from '../../components/customer/CustomerIcons'

import '../../styles/Customer/FreshToday.css'
import '../../styles/Customer/Products.css'

const defaultFilters = {
  category: 'All',
  offersOnly: false,
  minPrice: '',
  maxPrice: '',
  availability: 'all',
  sort: 'recommended'
}

function FreshToday() {
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const toastTimerRef = useRef(null)

  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(defaultFilters)
  const [draftFilters, setDraftFilters] = useState(defaultFilters)

  const [filterOpen, setFilterOpen] = useState(false)
  const [expandedSection, setExpandedSection] = useState('category')
  const [message, setMessage] = useState('')

  const showToast = text => {
    setMessage(text)
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = window.setTimeout(() => {
      setMessage('')
    }, 2200)
  }

  useEffect(() => {
    let isMounted = true

    const fetchFreshProducts = async () => {
      setLoadError('')

      try {
        const [productsResult, categoriesResult, suppliersResult] =
          await Promise.all([
            supabase
              .from('products')
              .select('*')
              .eq('status', 'published')
              .order('created_at', { ascending: false }),

            supabase
              .from('categories')
              .select('*')
              .eq('is_active', true),

            supabase
              .from('public_supplier_directory')
              .select('id, business_name')
          ])

        if (productsResult.error) throw productsResult.error
        if (categoriesResult.error) throw categoriesResult.error
        if (suppliersResult.error) throw suppliersResult.error

        const supplierMap = Object.fromEntries(
          (suppliersResult.data || []).map(supplier => [
            supplier.id,
            supplier.business_name
          ])
        )

        const categoryMap = Object.fromEntries(
          (categoriesResult.data || []).map(category => [
            category.id,
            category.name
          ])
        )

        const mappedProducts = (productsResult.data || [])
          .map(item => {
            const category = categoryMap[item.category_id] || 'Uncategorized'
            return {
              id: item.id,
              name: item.name,
              category,
              price: Number(item.price),
              oldPrice: item.old_price !== null ? Number(item.old_price) : null,
              unit: item.unit,
              supplier: supplierMap[item.supplier_id] || 'Local supplier',
              stock: Number(item.stock_quantity ?? 0),
              lowStockThreshold: Number(item.low_stock_threshold ?? 5),
              image:
                Array.isArray(item.images) && item.images.length > 0
                  ? item.images[0]
                  : '',
              images: Array.isArray(item.images) ? item.images : [],
              tag: ''
            }
          })
          .filter(product =>
            ['Fresh Fruits', 'Fresh Vegetables'].includes(product.category)
          )

        if (isMounted) {
          setProducts(mappedProducts)
        }
      } catch (error) {
        console.error('Fresh Today loading error:', error)
        if (isMounted) {
          setLoadError(error.message || 'Unable to load fresh products.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    fetchFreshProducts()

    return () => {
      isMounted = false
    }
  }, [refreshKey])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

  const freshProducts = useMemo(() => {
    let result = [...products]

    if (filters.offersOnly) {
      result = result.filter(
        product => product.oldPrice && product.oldPrice > product.price
      )
    }

    if (filters.category !== 'All') {
      result = result.filter(product => product.category === filters.category)
    }

    if (search.trim()) {
      const term = search.toLowerCase()
      result = result.filter(
        product =>
          product.name.toLowerCase().includes(term) ||
          product.supplier.toLowerCase().includes(term)
      )
    }

    if (filters.availability === 'available') {
      result = result.filter(product => product.stock > 0)
    } else if (filters.availability === 'unavailable') {
      result = result.filter(product => product.stock <= 0)
    }

    if (filters.minPrice !== '') {
      result = result.filter(
        product => product.price >= Number(filters.minPrice)
      )
    }

    if (filters.maxPrice !== '') {
      result = result.filter(
        product => product.price <= Number(filters.maxPrice)
      )
    }

    if (filters.sort === 'low') {
      result.sort((a, b) => a.price - b.price)
    } else if (filters.sort === 'high') {
      result.sort((a, b) => b.price - a.price)
    } else if (filters.sort === 'name') {
      result.sort((a, b) => a.name.localeCompare(b.name))
    }

    return result
  }, [products, filters, search])

  const activeFilterCount = [
    filters.category !== 'All',
    filters.offersOnly,
    filters.minPrice !== '',
    filters.maxPrice !== '',
    filters.availability !== 'all',
    filters.sort !== 'recommended'
  ].filter(Boolean).length

  const draftProductCount = useMemo(() => {
    const term = search.trim().toLowerCase()
    return products.filter(product => {
      if (
        draftFilters.offersOnly &&
        !(product.oldPrice && product.oldPrice > product.price)
      ) {
        return false
      }
      if (
        draftFilters.category !== 'All' &&
        product.category !== draftFilters.category
      ) {
        return false
      }
      if (
        draftFilters.availability === 'available' &&
        product.stock <= 0
      ) {
        return false
      }
      if (
        draftFilters.availability === 'unavailable' &&
        product.stock > 0
      ) {
        return false
      }
      if (
        draftFilters.minPrice !== '' &&
        product.price < Number(draftFilters.minPrice)
      ) {
        return false
      }
      if (
        draftFilters.maxPrice !== '' &&
        product.price > Number(draftFilters.maxPrice)
      ) {
        return false
      }
      if (
        term &&
        !product.name.toLowerCase().includes(term) &&
        !product.supplier.toLowerCase().includes(term)
      ) {
        return false
      }
      return true
    }).length
  }, [products, draftFilters, search])

  const openFilters = () => {
    setDraftFilters({ ...filters })
    setFilterOpen(true)
  }

  const closeFilters = () => {
    setFilterOpen(false)
  }

  const applyFilters = () => {
    setFilters({ ...draftFilters })
    setFilterOpen(false)
  }

  const clearFilters = () => {
    setFilters({ ...defaultFilters })
    setDraftFilters({ ...defaultFilters })
    setSearch('')
  }

  const updateDraft = (key, value) => {
    setDraftFilters(previous => ({ ...previous, [key]: value }))
  }

  const toggleSection = section => {
    setExpandedSection(previous => (previous === section ? '' : section))
  }

  const selectCategory = category => {
    setFilters(previous => ({ ...previous, category }))
  }

  const removeFilter = key => {
    const updated = { ...filters, [key]: defaultFilters[key] }
    setFilters(updated)
    setDraftFilters(updated)
  }

  useEffect(() => {
    if (!filterOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleEscape = event => {
      if (event.key === 'Escape') {
        closeFilters()
      }
    }
    window.addEventListener('keydown', handleEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleEscape)
    }
  }, [filterOpen])

  const activeFilterLabels = []
  if (filters.category !== 'All') {
    activeFilterLabels.push({
      key: 'category',
      label: filters.category === 'Fresh Fruits' ? 'Fruits' : 'Vegetables'
    })
  }
  if (filters.offersOnly) {
    activeFilterLabels.push({
      key: 'offersOnly',
      label: 'Special Offers'
    })
  }
  if (filters.minPrice !== '') {
    activeFilterLabels.push({
      key: 'minPrice',
      label: `Min ₹${filters.minPrice}`
    })
  }
  if (filters.maxPrice !== '') {
    activeFilterLabels.push({
      key: 'maxPrice',
      label: `Max ₹${filters.maxPrice}`
    })
  }
  if (filters.availability !== 'all') {
    activeFilterLabels.push({
      key: 'availability',
      label: filters.availability === 'available' ? 'In Stock' : 'Out of Stock'
    })
  }
  if (filters.sort !== 'recommended') {
    const sortLabels = {
      low: 'Price: Low to High',
      high: 'Price: High to Low',
      name: 'Name: A to Z'
    }
    activeFilterLabels.push({
      key: 'sort',
      label: sortLabels[filters.sort]
    })
  }

  const inStockCount = useMemo(
    () => products.filter(item => item.stock > 0).length,
    [products]
  )

  return (
    <div className="fresh-page">
      {/* HERO */}
      <section className="fresh-hero">
        <div className="fresh-hero-content">
          <span className="fresh-eyebrow">
            <IconSparkles size={14} />
            <span>MORNING HARVEST COLLECTION</span>
          </span>

          <h1>
            Fresh Today.
            <br />
            Naturally Better.
          </h1>

          <p>
            Crisp seasonal fruits and morning-harvested vegetables direct from
            local organic growers — tap ADD to fill your basket.
          </p>

          <div className="fresh-hero-points">
            <span>
              <IconCheck size={14} /> Farm Direct Produce
            </span>
            <span>
              <IconCheck size={14} /> Live Stock Availability
            </span>
            <span>
              <IconCheck size={14} /> Verified Growers
            </span>
          </div>
        </div>

        <div className="fresh-hero-stats">
          <div className="fresh-hero-stat">
            <strong>{loading ? '...' : products.length}</strong>
            <span>Fresh Harvest Items</span>
          </div>
          <div className="fresh-hero-stat">
            <strong>{loading ? '...' : inStockCount}</strong>
            <span>Ready to Deliver</span>
          </div>
        </div>
      </section>

      {/* SHOPPING SECTION */}
      <section className="fresh-shopping-section">
        <div className="fresh-category-tabs">
          {[
            { key: 'All', label: 'All Fresh Produce' },
            { key: 'Fresh Fruits', label: 'Fresh Fruits' },
            { key: 'Fresh Vegetables', label: 'Fresh Vegetables' }
          ].map(tab => (
            <button
              type="button"
              key={tab.key}
              className={filters.category === tab.key ? 'active' : ''}
              onClick={() => selectCategory(tab.key)}
            >
              <IconLeaf size={15} />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        <div className="fresh-toolbar">
          <div className="fresh-search">
            <span className="fresh-search-icon">
              <IconSearch size={18} />
            </span>
            <input
              type="search"
              placeholder="Search fresh fruits, vegetables or farms..."
              value={search}
              onChange={event => setSearch(event.target.value)}
            />
          </div>

          <div className="fresh-toolbar-pills">
            <button
              type="button"
              className={`fresh-quick-pill ${filters.offersOnly ? 'active' : ''}`}
              onClick={() => {
                const next = { ...filters, offersOnly: !filters.offersOnly }
                setFilters(next)
                setDraftFilters(next)
              }}
            >
              <IconTag size={15} />
              <span>Offers</span>
            </button>

            <button
              type="button"
              className={`fresh-quick-pill ${
                filters.availability === 'available' ? 'active' : ''
              }`}
              onClick={() => {
                const nextAvailability =
                  filters.availability === 'available' ? 'all' : 'available'
                const next = { ...filters, availability: nextAvailability }
                setFilters(next)
                setDraftFilters(next)
              }}
            >
              <IconCheck size={15} />
              <span>In Stock</span>
            </button>

            <button
              type="button"
              className={`fresh-quick-pill ${
                filters.sort === 'low' ? 'active' : ''
              }`}
              onClick={() => {
                const nextSort =
                  filters.sort === 'low' ? 'recommended' : 'low'
                const next = { ...filters, sort: nextSort }
                setFilters(next)
                setDraftFilters(next)
              }}
            >
              <span>Price: Low → High</span>
            </button>

            <button
              type="button"
              className="fresh-filter-trigger"
              onClick={openFilters}
            >
              <IconFilter size={16} />
              <span>Filter & Sort</span>
              {activeFilterCount > 0 && (
                <span className="fresh-filter-badge">{activeFilterCount}</span>
              )}
            </button>
          </div>
        </div>

        {(activeFilterLabels.length > 0 || search) && (
          <div className="fresh-active-filters">
            {activeFilterLabels.map(item => (
              <button
                type="button"
                key={item.key}
                onClick={() => removeFilter(item.key)}
                className="fresh-filter-chip"
              >
                <span>{item.label}</span>
                <IconClose size={13} />
              </button>
            ))}

            {search && (
              <button
                type="button"
                className="fresh-filter-chip"
                onClick={() => setSearch('')}
              >
                <span>Search: {search}</span>
                <IconClose size={13} />
              </button>
            )}

            <button
              type="button"
              className="fresh-clear-chips"
              onClick={clearFilters}
            >
              Clear All
            </button>
          </div>
        )}

        <div className="fresh-results-heading">
          <div>
            <h3>
              {filters.category === 'All'
                ? 'Fresh Picks for You'
                : filters.category}
            </h3>
            <p>
              {loading
                ? 'Fetching live farm harvest...'
                : `${freshProducts.length} products available`}
            </p>
          </div>

          <span className="fresh-result-count">
            {loading ? '...' : `${freshProducts.length} items`}
          </span>
        </div>

        {loading ? (
          <ProductGridSkeleton count={8} />
        ) : loadError ? (
          <div className="fresh-empty-state">
            <h3>Unable to load fresh products</h3>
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
        ) : freshProducts.length > 0 ? (
          <div className="catalogue-product-grid">
            {freshProducts.map(product => (
              <ProductCard
                key={product.id}
                product={product}
                badgeLabel="Fresh"
                onToast={showToast}
              />
            ))}
          </div>
        ) : (
          <div className="fresh-empty-state">
            <div className="catalogue-empty-icon">
              <IconLeaf size={28} />
            </div>
            <h3>No fresh products found</h3>
            <p>Try adjusting your search or filter choices.</p>
            <button type="button" onClick={clearFilters}>
              Clear All Filters
            </button>
          </div>
        )}
      </section>

      {/* FILTER DRAWER */}
      {filterOpen && (
        <div
          className="fresh-filter-overlay"
          onMouseDown={event => {
            if (event.target === event.currentTarget) {
              closeFilters()
            }
          }}
        >
          <aside
            className="fresh-filter-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="fresh-filter-title"
          >
            <div className="fresh-drawer-header">
              <div>
                <h2 id="fresh-filter-title">Filter & Sort</h2>
                <p>Refine your fresh produce selection.</p>
              </div>

              <button
                type="button"
                className="fresh-drawer-close"
                onClick={closeFilters}
                aria-label="Close filters"
              >
                <IconClose size={18} />
              </button>
            </div>

            <div className="fresh-drawer-body">
              <div className="fresh-accordion">
                <button
                  type="button"
                  className="fresh-accordion-heading"
                  onClick={() => toggleSection('category')}
                  aria-expanded={expandedSection === 'category'}
                >
                  <span>Category</span>
                  <span>{expandedSection === 'category' ? '−' : '+'}</span>
                </button>

                {expandedSection === 'category' && (
                  <div className="fresh-accordion-content">
                    {[
                      { value: 'All', label: 'All Fresh Produce' },
                      { value: 'Fresh Fruits', label: 'Fresh Fruits' },
                      { value: 'Fresh Vegetables', label: 'Fresh Vegetables' }
                    ].map(item => (
                      <label className="fresh-choice" key={item.value}>
                        <input
                          type="radio"
                          name="fresh-drawer-category"
                          checked={draftFilters.category === item.value}
                          onChange={() => updateDraft('category', item.value)}
                        />
                        <span>{item.label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="fresh-accordion">
                <button
                  type="button"
                  className="fresh-accordion-heading"
                  onClick={() => toggleSection('price')}
                  aria-expanded={expandedSection === 'price'}
                >
                  <span>Price</span>
                  <span>{expandedSection === 'price' ? '−' : '+'}</span>
                </button>

                {expandedSection === 'price' && (
                  <div className="fresh-accordion-content">
                    <p className="fresh-filter-description">
                      Set your preferred price range.
                    </p>
                    <div className="fresh-drawer-price">
                      <label>
                        <span>Minimum price</span>
                        <div>
                          <span>₹</span>
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={draftFilters.minPrice}
                            onChange={event =>
                              updateDraft('minPrice', event.target.value)
                            }
                          />
                        </div>
                      </label>

                      <label>
                        <span>Maximum price</span>
                        <div>
                          <span>₹</span>
                          <input
                            type="number"
                            min="0"
                            placeholder="Any"
                            value={draftFilters.maxPrice}
                            onChange={event =>
                              updateDraft('maxPrice', event.target.value)
                            }
                          />
                        </div>
                      </label>
                    </div>
                  </div>
                )}
              </div>

              <div className="fresh-accordion">
                <button
                  type="button"
                  className="fresh-accordion-heading"
                  onClick={() => toggleSection('availability')}
                  aria-expanded={expandedSection === 'availability'}
                >
                  <span>Availability</span>
                  <span>{expandedSection === 'availability' ? '−' : '+'}</span>
                </button>

                {expandedSection === 'availability' && (
                  <div className="fresh-accordion-content">
                    {[
                      { value: 'all', label: 'All Products' },
                      { value: 'available', label: 'In Stock Only' },
                      { value: 'unavailable', label: 'Out of Stock' }
                    ].map(item => (
                      <label className="fresh-choice" key={item.value}>
                        <input
                          type="radio"
                          name="fresh-drawer-availability"
                          checked={draftFilters.availability === item.value}
                          onChange={() =>
                            updateDraft('availability', item.value)
                          }
                        />
                        <span>{item.label}</span>
                      </label>
                    ))}
                    <label className="fresh-choice">
                      <input
                        type="checkbox"
                        checked={draftFilters.offersOnly}
                        onChange={event =>
                          updateDraft('offersOnly', event.target.checked)
                        }
                      />
                      <span>Special Offers Only</span>
                    </label>
                  </div>
                )}
              </div>

              <div className="fresh-accordion">
                <button
                  type="button"
                  className="fresh-accordion-heading"
                  onClick={() => toggleSection('sort')}
                  aria-expanded={expandedSection === 'sort'}
                >
                  <span>Sort By</span>
                  <span>{expandedSection === 'sort' ? '−' : '+'}</span>
                </button>

                {expandedSection === 'sort' && (
                  <div className="fresh-accordion-content">
                    {[
                      { value: 'recommended', label: 'Recommended' },
                      { value: 'low', label: 'Price: Low to High' },
                      { value: 'high', label: 'Price: High to Low' },
                      { value: 'name', label: 'Name: A to Z' }
                    ].map(item => (
                      <label className="fresh-choice" key={item.value}>
                        <input
                          type="radio"
                          name="fresh-drawer-sort"
                          checked={draftFilters.sort === item.value}
                          onChange={() => updateDraft('sort', item.value)}
                        />
                        <span>{item.label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="fresh-drawer-footer">
              <button
                type="button"
                className="fresh-drawer-clear"
                onClick={() => setDraftFilters({ ...defaultFilters })}
              >
                Clear All
              </button>

              <button
                type="button"
                className="fresh-drawer-apply"
                onClick={applyFilters}
              >
                Show {draftProductCount} Products
              </button>
            </div>
          </aside>
        </div>
      )}

      {message && (
        <div className="catalogue-toast" role="status">
          <IconCheck size={16} />
          <span>{message}</span>
        </div>
      )}
    </div>
  )
}

export default FreshToday
