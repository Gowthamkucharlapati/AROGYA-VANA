import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { productCategories } from '../../data/customerProducts'
import { supabase } from '../../services/supabaseClient'
import ProductCard from '../../components/customer/ProductCard'
import {
  CategoryRowSkeleton,
  ProductGridSkeleton
} from '../../components/customer/SkeletonLoaders'
import {
  IconArrowRight,
  IconCheck,
  IconLeaf,
  IconMapPin,
  IconShield,
  IconSparkles,
  IconTag,
  IconTruck
} from '../../components/customer/CustomerIcons'

import '../../styles/Customer/Home.css'
import heroImage from '../../assets/hero.png'

function Home() {
  const [addedMessage, setAddedMessage] = useState('')
  const [categories, setCategories] = useState([])
  const [freshProducts, setFreshProducts] = useState([])
  const [featuredProducts, setFeaturedProducts] = useState([])
  const [offerProducts, setOfferProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const toastTimerRef = useRef(null)

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

  const showToast = text => {
    setAddedMessage(text)
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = window.setTimeout(() => {
      setAddedMessage('')
    }, 2200)
  }

  useEffect(() => {
    let isMounted = true

    const fetchHomepageData = async () => {
      try {
        setFetchError('')

        const [
          categoriesResult,
          productsResult,
          suppliersResult
        ] = await Promise.all([
          supabase
            .from('categories')
            .select('id, name, description, image_url')
            .eq('is_active', true)
            .order('name'),

          supabase
            .from('products')
            .select(`
              id,
              name,
              description,
              price,
              old_price,
              unit,
              stock_quantity,
              low_stock_threshold,
              images,
              category_id,
              supplier_id
            `)
            .eq('status', 'published')
            .order('created_at', { ascending: false }),

          supabase
            .from('public_supplier_directory')
            .select('id, business_name')
        ])

        if (categoriesResult.error) throw categoriesResult.error
        if (productsResult.error) throw productsResult.error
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

        const mappedCategories = (categoriesResult.data || []).map(category => {
          const existingCategory = productCategories.find(
            item => item.name === category.name
          )

          return {
            ...category,
            image: category.image_url || existingCategory?.image || ''
          }
        })

        const mappedProducts = (productsResult.data || []).map(product => {
          const categoryName =
            categoryMap[product.category_id] || 'Organic Products'
          const stock = Number(product.stock_quantity || 0)
          const lowStockThreshold = Number(product.low_stock_threshold || 5)
          const images = Array.isArray(product.images) ? product.images : []

          return {
            id: product.id,
            name: product.name,
            description: product.description,
            category: categoryName,
            price: Number(product.price || 0),
            oldPrice: product.old_price ? Number(product.old_price) : null,
            unit: product.unit || 'unit',
            supplier: supplierMap[product.supplier_id] || 'Local Supplier',
            stock,
            lowStockThreshold,
            image: images[0] || '',
            images,
            tag: null
          }
        })

        const fresh = mappedProducts
          .filter(product =>
            ['Fresh Fruits', 'Fresh Vegetables'].includes(product.category)
          )
          .slice(0, 8)

        const deals = mappedProducts
          .filter(product => product.oldPrice && product.oldPrice > product.price)
          .slice(0, 4)

        const featured = mappedProducts
          .filter(
            product =>
              !['Fresh Fruits', 'Fresh Vegetables'].includes(product.category)
          )
          .slice(0, 8)

        if (isMounted) {
          setCategories(mappedCategories)
          setFreshProducts(fresh)
          setOfferProducts(deals)
          setFeaturedProducts(featured)
        }
      } catch (error) {
        console.error('Homepage data loading error:', error)
        if (isMounted) {
          setFetchError('Unable to load products right now. Please try again.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    fetchHomepageData()

    return () => {
      isMounted = false
    }
  }, [reloadKey])

  return (
    <div className="customer-home">
      {/* ======================================
          EDITORIAL HERO BANNER
      ====================================== */}
      <section className="customer-hero">
        <div
          className="customer-hero-background"
          style={{ backgroundImage: `url(${heroImage})` }}
        />

        <div className="customer-hero-content">
          <span className="customer-hero-label">
            <IconLeaf size={14} />
            <span>DIRECT FROM LOCAL FARMS</span>
          </span>

          <h1>
            Fresh from Farms.
            <br />
            <span>Healthy for Communities.</span>
          </h1>

          <p>
            Shop naturally grown fruits, morning-harvested vegetables, and
            curated organic staples delivered straight from verified local farms.
          </p>

          <div className="customer-hero-actions">
            <Link to="/customer/fresh-today" className="customer-hero-primary">
              <span>Shop Fresh Today</span>
              <IconArrowRight size={17} />
            </Link>

            <Link to="/customer/products" className="customer-hero-secondary">
              <span>Browse All Categories</span>
            </Link>
          </div>

          <div className="customer-hero-trust">
            <span>
              <IconCheck size={14} />
              Verified Organic Suppliers
            </span>
            <span>
              <IconCheck size={14} />
              Daily Farm Harvests
            </span>
            <span>
              <IconCheck size={14} />
              Zero Platform Fee
            </span>
          </div>
        </div>
      </section>

      {/* ======================================
          COMPACT VALUE PILLARS
      ====================================== */}
      <section className="customer-benefits">
        <div className="customer-benefit-item">
          <span className="customer-benefit-icon">
            <IconLeaf size={20} />
          </span>
          <div>
            <strong>Farm-First Freshness</strong>
            <small>Harvested by verified growers</small>
          </div>
        </div>

        <div className="customer-benefit-item">
          <span className="customer-benefit-icon">
            <IconShield size={20} />
          </span>
          <div>
            <strong>Trusted Producers</strong>
            <small>Quality-checked farm partners</small>
          </div>
        </div>

        <div className="customer-benefit-item">
          <span className="customer-benefit-icon">
            <IconMapPin size={20} />
          </span>
          <div>
            <strong>Local Delivery Areas</strong>
            <small>PIN-verified neighbourhood supply</small>
          </div>
        </div>

        <div className="customer-benefit-item">
          <span className="customer-benefit-icon">
            <IconTruck size={20} />
          </span>
          <div>
            <strong>Transparent Tracking</strong>
            <small>Live farm-to-door order updates</small>
          </div>
        </div>
      </section>

      {/* ======================================
          ERROR BANNER IF NEEDED
      ====================================== */}
      {fetchError && (
        <div className="customer-home-error" role="alert">
          <div>
            <strong>Unable to refresh marketplace</strong>
            <p>{fetchError}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true)
              setReloadKey(prev => prev + 1)
            }}
          >
            Try Again
          </button>
        </div>
      )}

      {/* ======================================
          SWIGGY-STYLE VISUAL CATEGORY RAIL
      ====================================== */}
      <section className="customer-home-section">
        <div className="customer-section-heading">
          <div>
            <span className="customer-section-eyebrow">EXPLORE BY AISLE</span>
            <h2>Shop by Category</h2>
          </div>

          <Link to="/customer/products" className="customer-view-all">
            <span>View All</span>
            <IconArrowRight size={15} />
          </Link>
        </div>

        {loading ? (
          <CategoryRowSkeleton count={6} />
        ) : categories.length > 0 ? (
          <div className="customer-category-rail">
            {categories.map(category => (
              <Link
                to={`/customer/products?category=${encodeURIComponent(category.name)}`}
                className="customer-category-tile"
                key={category.id}
              >
                <div className="customer-category-visual">
                  {category.image ? (
                    <img
                      src={category.image}
                      alt={category.name}
                      loading="lazy"
                    />
                  ) : (
                    <div className="customer-category-fallback">
                      <IconLeaf size={28} />
                    </div>
                  )}
                </div>
                <strong>{category.name}</strong>
              </Link>
            ))}
          </div>
        ) : (
          <p className="customer-home-muted">No categories available right now.</p>
        )}
      </section>

      {/* ======================================
          FRESH TODAY RAIL
      ====================================== */}
      <section className="customer-home-section customer-fresh-section">
        <div className="customer-section-heading">
          <div>
            <span className="customer-section-eyebrow">
              <IconSparkles size={13} />
              <span>TODAY&apos;S HARVEST</span>
            </span>
            <h2>Fresh Fruits & Vegetables</h2>
            <p>Picked fresh daily — tap ADD to build your basket.</p>
          </div>

          <Link to="/customer/fresh-today" className="customer-view-all">
            <span>See All Fresh</span>
            <IconArrowRight size={15} />
          </Link>
        </div>

        {loading ? (
          <ProductGridSkeleton count={4} />
        ) : freshProducts.length > 0 ? (
          <div className="customer-product-grid">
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
          <div className="customer-home-empty">
            <p>No fresh fruits or vegetables published right now.</p>
          </div>
        )}
      </section>

      {/* ======================================
          SPECIAL OFFERS STRIP (WHEN AVAILABLE)
      ====================================== */}
      {!loading && offerProducts.length > 0 && (
        <section className="customer-home-section customer-offers-section">
          <div className="customer-section-heading">
            <div>
              <span className="customer-section-eyebrow offer">
                <IconTag size={13} />
                <span>SEASONAL SAVINGS</span>
              </span>
              <h2>Hot Farm Offers</h2>
            </div>

            <Link
              to="/customer/products?offers=true"
              className="customer-view-all"
            >
              <span>All Offers</span>
              <IconArrowRight size={15} />
            </Link>
          </div>

          <div className="customer-product-grid">
            {offerProducts.map(product => (
              <ProductCard
                key={product.id}
                product={product}
                onToast={showToast}
              />
            ))}
          </div>
        </section>
      )}

      {/* ======================================
          ORGANIC ESSENTIALS GRID
      ====================================== */}
      <section className="customer-home-section">
        <div className="customer-section-heading">
          <div>
            <span className="customer-section-eyebrow">PANTRY & ESSENTIALS</span>
            <h2>Explore Organic Staples</h2>
            <p>Grains, pulses, honey, and everyday essentials from local producers.</p>
          </div>

          <Link
            to="/customer/products?category=All%20Products"
            className="customer-view-all"
          >
            <span>Explore All</span>
            <IconArrowRight size={15} />
          </Link>
        </div>

        {loading ? (
          <ProductGridSkeleton count={4} />
        ) : featuredProducts.length > 0 ? (
          <div className="customer-product-grid">
            {featuredProducts.map(product => (
              <ProductCard
                key={product.id}
                product={product}
                onToast={showToast}
              />
            ))}
          </div>
        ) : (
          <div className="customer-home-empty">
            <p>No organic staples available right now.</p>
          </div>
        )}
      </section>

      {/* ======================================
          FARM-TO-COMMUNITY BANNER
      ====================================== */}
      <section className="customer-community-banner">
        <div className="customer-community-content">
          <span className="customer-community-eyebrow">GROWING TOGETHER</span>
          <h2>
            Better Food.
            <br />
            Stronger Local Communities.
          </h2>
          <p>
            Every basket directly supports regional organic farmers and verified
            producers delivering to your community.
          </p>
          <Link
            to="/customer/products?category=All%20Products"
            className="customer-community-cta"
          >
            <span>Start Shopping</span>
            <IconArrowRight size={16} />
          </Link>
        </div>

        <div className="customer-community-stats">
          <div className="customer-community-stat-card">
            <strong>Direct Sourcing</strong>
            <span>Approved local producers with transparent store profiles</span>
          </div>
          <div className="customer-community-stat-card">
            <strong>Live Stock Sync</strong>
            <span>Real-time farm inventory verified at checkout</span>
          </div>
        </div>
      </section>

      {/* ======================================
          WHY CHOOSE AROGYA VANA
      ====================================== */}
      <section className="customer-home-section customer-why-section">
        <div className="customer-section-heading centered">
          <div>
            <span className="customer-section-eyebrow">THE AROGYA VANA PROMISE</span>
            <h2>Why Shop With Us?</h2>
          </div>
        </div>

        <div className="customer-why-grid">
          <div className="customer-why-card">
            <span className="customer-why-icon">
              <IconLeaf size={22} />
            </span>
            <h3>Freshness First</h3>
            <p>
              Browse seasonal harvests and naturally grown pantry staples updated
              directly by suppliers.
            </p>
          </div>

          <div className="customer-why-card">
            <span className="customer-why-icon">
              <IconShield size={22} />
            </span>
            <h3>Verified Quality</h3>
            <p>
              Every supplier and listed product passes marketplace verification
              and authentic customer reviews.
            </p>
          </div>

          <div className="customer-why-card">
            <span className="customer-why-icon">
              <IconTruck size={22} />
            </span>
            <h3>Simple & Reliable</h3>
            <p>
              Quick PIN-based discovery, multi-supplier order tracking, and
              dedicated customer support.
            </p>
          </div>
        </div>
      </section>

      {/* ======================================
          TOAST FEEDBACK
      ====================================== */}
      {addedMessage && (
        <div className="customer-cart-toast" role="status">
          <IconCheck size={16} />
          <span>{addedMessage}</span>
        </div>
      )}
    </div>
  )
}

export default Home
