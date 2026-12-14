import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { productCategories } from '../../data/customerProducts'
import { supabase } from '../../services/supabaseClient'
import ProductCard from '../../components/customer/ProductCard'
import {
  CategoryRowSkeleton,
  ProductGridSkeleton
} from '../../components/customer/SkeletonLoaders'
import {
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconClose,
  IconFilter,
  IconLeaf,
  IconSearch,
  IconSparkles,
  IconTag
} from '../../components/customer/CustomerIcons'

import '../../styles/Customer/Products.css'
import '../../styles/Customer/Categories.css'
import '../../styles/Customer/FreshToday.css'

function Products() {
  const [searchParams, setSearchParams] = useSearchParams()

  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const selectedCategory = searchParams.get('category')
  const searchQuery = searchParams.get('search') || ''
  const offersOnly = searchParams.get('offers') === 'true'

  const [search, setSearch] = useState(searchQuery)
  const [prevSearchQuery, setPrevSearchQuery] = useState(searchQuery)
  if (searchQuery !== prevSearchQuery) {
    setPrevSearchQuery(searchQuery)
    setSearch(searchQuery)
  }

  const [sort, setSort] = useState('recommended')
  const [availability, setAvailability] = useState('all')
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [message, setMessage] = useState('')
  const toastTimerRef = useRef(null)

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

  const showToast = text => {
    setMessage(text)
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = window.setTimeout(() => {
      setMessage('')
    }, 2200)
  }

  const [filterOpen, setFilterOpen] = useState(false)
  const [draftFilters, setDraftFilters] = useState({
    category: selectedCategory || 'All Products',
    minPrice: '',
    maxPrice: '',
    availability: 'all',
    sort: 'recommended'
  })
  const [expandedSection, setExpandedSection] = useState('category')

  const isListing = Boolean(selectedCategory || searchQuery || offersOnly)

  useEffect(() => {
    let isMounted = true

    const fetchCatalogue = async () => {
      setLoadError('')

      try {
        const [
          categoriesResult,
          productsResult,
          suppliersResult
        ] = await Promise.all([
          supabase
            .from('categories')
            .select('*')
            .eq('is_active', true)
            .order('name'),

          supabase
            .from('products')
            .select('*')
            .eq('status', 'published')
            .order('created_at', { ascending: false }),

          supabase
            .from('public_supplier_directory')
            .select('id, business_name')
        ])

        if (categoriesResult.error) throw categoriesResult.error
        if (productsResult.error) throw productsResult.error
        if (suppliersResult.error) throw suppliersResult.error
        if (!isMounted) return

        const supplierMap = Object.fromEntries(
          (suppliersResult.data || []).map(supplier => [
            supplier.id,
            supplier.business_name
          ])
        )

        const mappedCategories = (categoriesResult.data || []).map(item => {
          const visual = productCategories.find(
            category => category.name === item.name
          )

          return {
            ...item,
            description:
              item.description ||
              visual?.description ||
              'Explore fresh organic selections from local producers.',
            image: item.image_url || visual?.image || ''
          }
        })

        const mappedProducts = (productsResult.data || []).map(item => ({
          id: item.id,
          name: item.name,
          category:
            mappedCategories.find(
              category => category.id === item.category_id
            )?.name || 'Uncategorized',
          price: Number(item.price),
          oldPrice: item.old_price !== null ? Number(item.old_price) : null,
          unit: item.unit,
          supplier: supplierMap[item.supplier_id] || 'Local supplier',
          stock: Number(item.stock_quantity),
          lowStockThreshold: Number(item.low_stock_threshold ?? 5),
          image:
            Array.isArray(item.images) && item.images.length > 0
              ? item.images[0]
              : '',
          images: Array.isArray(item.images) ? item.images : [],
          tag: ''
        }))

        setCategories(mappedCategories)
        setProducts(mappedProducts)
      } catch (error) {
        console.error('Catalogue loading error:', error)
        if (isMounted) {
          setLoadError(
            error.message || 'Unable to load products. Please try again.'
          )
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    fetchCatalogue()

    return () => {
      isMounted = false
    }
  }, [reloadKey])

  const filteredProducts = useMemo(() => {
    let result = [...products]

    if (offersOnly) {
      result = result.filter(
        product => product.oldPrice && product.oldPrice > product.price
      )
    }

    if (selectedCategory && selectedCategory !== 'All Products') {
      result = result.filter(
        product => product.category === selectedCategory
      )
    }

    if (search.trim()) {
      const term = search.trim().toLowerCase()
      result = result.filter(
        product =>
          product.name.toLowerCase().includes(term) ||
          product.category.toLowerCase().includes(term) ||
          product.supplier.toLowerCase().includes(term)
      )
    }

    if (availability === 'available') {
      result = result.filter(product => product.stock > 0)
    } else if (availability === 'unavailable') {
      result = result.filter(product => product.stock <= 0)
    }

    if (minPrice !== '') {
      result = result.filter(product => product.price >= Number(minPrice))
    }

    if (maxPrice !== '') {
      result = result.filter(product => product.price <= Number(maxPrice))
    }

    if (sort === 'low') {
      result.sort((a, b) => a.price - b.price)
    } else if (sort === 'high') {
      result.sort((a, b) => b.price - a.price)
    } else if (sort === 'name') {
      result.sort((a, b) => a.name.localeCompare(b.name))
    }

    return result
  }, [
    products,
    offersOnly,
    selectedCategory,
    search,
    availability,
    minPrice,
    maxPrice,
    sort
  ])

  const openFilters = () => {
    setDraftFilters({
      category: selectedCategory || 'All Products',
      minPrice,
      maxPrice,
      availability,
      sort
    })
    setExpandedSection('category')
    setFilterOpen(true)
  }

  const closeFilters = () => {
    setFilterOpen(false)
  }

  const updateDraft = (key, value) => {
    setDraftFilters(previous => ({
      ...previous,
      [key]: value
    }))
  }

  const toggleSection = section => {
    setExpandedSection(previous => (previous === section ? '' : section))
  }

  const applyFilters = () => {
    setMinPrice(draftFilters.minPrice)
    setMaxPrice(draftFilters.maxPrice)
    setAvailability(draftFilters.availability)
    setSort(draftFilters.sort)

    const nextParams = {
      category: draftFilters.category || 'All Products'
    }
    if (offersOnly) {
      nextParams.offers = 'true'
    }
    setSearchParams(nextParams)
    setFilterOpen(false)
  }

  const resetFilterState = (categoryValue = selectedCategory || 'All Products') => {
    setSearch('')
    setSort('recommended')
    setAvailability('all')
    setMinPrice('')
    setMaxPrice('')

    setDraftFilters({
      category: categoryValue,
      minPrice: '',
      maxPrice: '',
      availability: 'all',
      sort: 'recommended'
    })
  }

  const clearFilters = () => {
    resetFilterState()
    if (searchQuery) {
      const nextParams = {}
      if (selectedCategory) {
        nextParams.category = selectedCategory
      } else if (offersOnly) {
        nextParams.offers = 'true'
      } else {
        nextParams.category = 'All Products'
      }
      setSearchParams(nextParams)
    }
  }

  const activeFilterCount = [
    minPrice !== '',
    maxPrice !== '',
    availability !== 'all',
    sort !== 'recommended'
  ].filter(Boolean).length

  const draftProductCount = products.filter(product => {
    const offerMatch =
      !offersOnly || (product.oldPrice && product.oldPrice > product.price)
    const categoryMatch =
      draftFilters.category === 'All Products' ||
      product.category === draftFilters.category
    const availabilityMatch =
      draftFilters.availability === 'all' ||
      (draftFilters.availability === 'available' && product.stock > 0) ||
      (draftFilters.availability === 'unavailable' && product.stock <= 0)
    const minMatch =
      draftFilters.minPrice === '' ||
      product.price >= Number(draftFilters.minPrice)
    const maxMatch =
      draftFilters.maxPrice === '' ||
      product.price <= Number(draftFilters.maxPrice)
    const term = search.trim().toLowerCase()
    const searchMatch =
      !term ||
      product.name.toLowerCase().includes(term) ||
      product.category.toLowerCase().includes(term) ||
      product.supplier.toLowerCase().includes(term)

    return (
      offerMatch &&
      categoryMatch &&
      availabilityMatch &&
      minMatch &&
      maxMatch &&
      searchMatch
    )
  }).length

  const openCategory = category => {
    const nextParams = { category }
    if (offersOnly && category === 'All Products') {
      nextParams.offers = 'true'
    }
    setSearchParams(nextParams)
    resetFilterState(category)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const toggleOffersFilter = () => {
    const nextParams = {}
    if (selectedCategory) {
      nextParams.category = selectedCategory
    } else {
      nextParams.category = 'All Products'
    }
    if (!offersOnly) {
      nextParams.offers = 'true'
    }
    setSearchParams(nextParams)
  }

  const goBackToCategories = () => {
    setSearchParams({})
    resetFilterState('All Products')
  }

  const retryLoading = () => {
    setLoading(true)
    setReloadKey(prev => prev + 1)
  }

  return (
    <div className="customer-catalogue">
      {!isListing ? (
        <>
          {/* CATEGORY HERO */}
          <section className="categories-hero">
            <div className="categories-hero-content">
              <span className="categories-eyebrow">
                <IconLeaf size={14} />
                <span>EXPLORE AROGYA VANA</span>
              </span>
              <h1>
                Good Food Starts
                <br />
                With Pure Organic Choices.
              </h1>
              <p>
                Browse farm-direct fruits, daily harvests, whole grains, cold-pressed
                oils, and artisanal essentials from verified producers.
              </p>
              <button
                type="button"
                className="categories-hero-btn"
                onClick={() => openCategory('All Products')}
              >
                <span>Browse All Products</span>
                <IconArrowRight size={16} />
              </button>
            </div>
          </section>

          {/* CATEGORY GRID */}
          <section className="customer-categories-section">
            <div className="categories-section-heading">
              <div>
                <span className="categories-sub-eyebrow">CURATED AISLES</span>
                <h2>Shop by Category</h2>
                <p>Select a category to explore live stock and offers.</p>
              </div>

              <span className="categories-total">
                {categories.length} Categories
              </span>
            </div>

            {loading ? (
              <CategoryRowSkeleton count={8} />
            ) : loadError ? (
              <div className="catalogue-empty-state">
                <h3>Unable to load categories</h3>
                <p>{loadError}</p>
                <button type="button" onClick={retryLoading}>
                  Try Again
                </button>
              </div>
            ) : categories.length > 0 ? (
              <div className="customer-categories-grid">
                {categories.map(item => (
                  <button
                    type="button"
                    key={item.id}
                    className="customer-category-tile-card"
                    onClick={() => openCategory(item.name)}
                  >
                    <div className="customer-category-tile-image">
                      {item.image ? (
                        <img
                          src={item.image}
                          alt={item.name}
                          loading="lazy"
                        />
                      ) : (
                        <div className="customer-category-tile-fallback">
                          <IconLeaf size={32} />
                        </div>
                      )}
                    </div>

                    <div className="customer-category-tile-content">
                      <h3>{item.name}</h3>
                      <p>{item.description}</p>
                      <span className="customer-category-tile-cta">
                        <span>Explore</span>
                        <IconArrowRight size={14} />
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="catalogue-empty-state">
                <h3>No categories available</h3>
                <p>
                  Categories will appear here once they are added to the
                  marketplace.
                </p>
              </div>
            )}
          </section>

          {/* ALL PRODUCTS CTA */}
          <section className="categories-all-products">
            <div className="categories-all-products-content">
              <span>THE COMPLETE COLLECTION</span>
              <h2>Everything in One Place</h2>
              <p>
                Search, compare, and add fresh produce or pantry essentials from
                every approved local supplier.
              </p>
            </div>

            <button
              type="button"
              className="categories-all-products-button"
              onClick={() => openCategory('All Products')}
            >
              <span>Explore All Products</span>
              <IconArrowRight size={16} />
            </button>
          </section>
        </>
      ) : (
        <>
          {/* LISTING COMPACT HEADER */}
          <section className="catalogue-heading">
            <div className="catalogue-heading-main">
              <button
                type="button"
                className="category-back-button"
                onClick={goBackToCategories}
              >
                <IconArrowLeft size={15} />
                <span>All Categories</span>
              </button>

              <h1>
                {offersOnly && (!selectedCategory || selectedCategory === 'All Products')
                  ? 'Special Farm Offers'
                  : !selectedCategory || selectedCategory === 'All Products'
                    ? 'All Organic Products'
                    : selectedCategory}
              </h1>

              <p>
                {loading
                  ? 'Loading marketplace catalogue...'
                  : `${filteredProducts.length} ${
                      filteredProducts.length === 1 ? 'product' : 'products'
                    } ready to order`}
              </p>
            </div>

            <Link to="/customer/fresh-today" className="catalogue-fresh-link">
              <IconSparkles size={15} />
              <span>View Fresh Today</span>
            </Link>
          </section>

          {/* SWIGGY-STYLE STICKY CATEGORY PILL BAR */}
          <div className="catalogue-category-pills" role="navigation" aria-label="Category switcher">
            <button
              type="button"
              className={`catalogue-cat-pill ${
                !selectedCategory || selectedCategory === 'All Products'
                  ? 'active'
                  : ''
              }`}
              onClick={() => openCategory('All Products')}
            >
              All Products
            </button>

            {categories.map(item => (
              <button
                type="button"
                key={item.id}
                className={`catalogue-cat-pill ${
                  selectedCategory === item.name ? 'active' : ''
                }`}
                onClick={() => openCategory(item.name)}
              >
                {item.name}
              </button>
            ))}
          </div>

          {/* SEARCH AND QUICK FILTER BAR */}
          <section className="fresh-toolbar">
            <div className="fresh-search">
              <span className="fresh-search-icon">
                <IconSearch size={18} />
              </span>
              <input
                type="search"
                placeholder="Search products, categories or suppliers..."
                value={search}
                onChange={event => setSearch(event.target.value)}
                aria-label="Filter listed products"
              />
            </div>

            <div className="fresh-toolbar-pills">
              <button
                type="button"
                className={`fresh-quick-pill ${offersOnly ? 'active' : ''}`}
                onClick={toggleOffersFilter}
              >
                <IconTag size={15} />
                <span>Offers</span>
              </button>

              <button
                type="button"
                className={`fresh-quick-pill ${
                  availability === 'available' ? 'active' : ''
                }`}
                onClick={() =>
                  setAvailability(prev =>
                    prev === 'available' ? 'all' : 'available'
                  )
                }
              >
                <IconCheck size={15} />
                <span>In Stock</span>
              </button>

              <button
                type="button"
                className="fresh-filter-trigger"
                onClick={openFilters}
              >
                <IconFilter size={16} />
                <span>Filter & Sort</span>
                {activeFilterCount > 0 && (
                  <span className="fresh-filter-badge">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>
          </section>

          {/* ACTIVE FILTER CHIPS */}
          {(activeFilterCount > 0 || search) && (
            <div className="fresh-active-filters">
              {minPrice !== '' && (
                <button
                  type="button"
                  className="fresh-filter-chip"
                  onClick={() => setMinPrice('')}
                >
                  <span>Min ₹{minPrice}</span>
                  <IconClose size={13} />
                </button>
              )}

              {maxPrice !== '' && (
                <button
                  type="button"
                  className="fresh-filter-chip"
                  onClick={() => setMaxPrice('')}
                >
                  <span>Max ₹{maxPrice}</span>
                  <IconClose size={13} />
                </button>
              )}

              {availability !== 'all' && (
                <button
                  type="button"
                  className="fresh-filter-chip"
                  onClick={() => setAvailability('all')}
                >
                  <span>
                    {availability === 'available' ? 'In Stock' : 'Out of Stock'}
                  </span>
                  <IconClose size={13} />
                </button>
              )}

              {sort !== 'recommended' && (
                <button
                  type="button"
                  className="fresh-filter-chip"
                  onClick={() => setSort('recommended')}
                >
                  <span>
                    {sort === 'low'
                      ? 'Price: Low to High'
                      : sort === 'high'
                        ? 'Price: High to Low'
                        : 'Name: A to Z'}
                  </span>
                  <IconClose size={13} />
                </button>
              )}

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

          {/* PRODUCT RESULTS */}
          <section className="catalogue-results">
            {loading ? (
              <ProductGridSkeleton count={8} />
            ) : loadError ? (
              <div className="catalogue-empty-state">
                <h3>Unable to load products</h3>
                <p>{loadError}</p>
                <button type="button" onClick={retryLoading}>
                  Try Again
                </button>
              </div>
            ) : filteredProducts.length > 0 ? (
              <div className="catalogue-product-grid">
                {filteredProducts.map(product => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    onToast={showToast}
                  />
                ))}
              </div>
            ) : (
              <div className="catalogue-empty-state">
                <div className="catalogue-empty-icon">
                  <IconSearch size={28} />
                </div>
                <h3>No products match these filters</h3>
                <p>Try clearing some filters or switching categories.</p>
                <button type="button" onClick={clearFilters}>
                  Clear All Filters
                </button>
              </div>
            )}
          </section>
        </>
      )}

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
            aria-labelledby="products-filter-title"
          >
            <div className="fresh-drawer-header">
              <div>
                <h2 id="products-filter-title">Filter & Sort</h2>
                <p>Refine your marketplace selection.</p>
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
                    <label className="fresh-choice">
                      <input
                        type="radio"
                        name="products-category"
                        checked={draftFilters.category === 'All Products'}
                        onChange={() =>
                          updateDraft('category', 'All Products')
                        }
                      />
                      <span>All Products</span>
                    </label>

                    {categories.map(item => (
                      <label className="fresh-choice" key={item.id}>
                        <input
                          type="radio"
                          name="products-category"
                          checked={draftFilters.category === item.name}
                          onChange={() => updateDraft('category', item.name)}
                        />
                        <span>{item.name}</span>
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
                  <span>Price Range</span>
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
                      { value: 'available', label: 'In Stock' },
                      { value: 'unavailable', label: 'Out of Stock' }
                    ].map(item => (
                      <label className="fresh-choice" key={item.value}>
                        <input
                          type="radio"
                          name="products-availability"
                          checked={draftFilters.availability === item.value}
                          onChange={() =>
                            updateDraft('availability', item.value)
                          }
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
                          name="products-sort"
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
                onClick={() =>
                  setDraftFilters({
                    category: 'All Products',
                    minPrice: '',
                    maxPrice: '',
                    availability: 'all',
                    sort: 'recommended'
                  })
                }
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

      {/* CART NOTIFICATION */}
      {message && (
        <div className="catalogue-toast" role="status">
          <IconCheck size={16} />
          <span>{message}</span>
        </div>
      )}
    </div>
  )
}

export default Products
