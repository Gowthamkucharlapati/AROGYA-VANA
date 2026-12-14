import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import {
  clearWishlist,
  getWishlist,
  syncWishlistFromDatabase
} from '../../utils/customerWishlist'
import { addProductToCart } from '../../utils/customerCart'
import { supabase } from '../../services/supabaseClient'
import ProductCard from '../../components/customer/ProductCard'
import { ProductGridSkeleton } from '../../components/customer/SkeletonLoaders'
import {
  IconArrowRight,
  IconCheck,
  IconHeart,
  IconTrash
} from '../../components/customer/CustomerIcons'

import '../../styles/Customer/Wishlist.css'

function Wishlist() {
  const [wishlist, setWishlist] = useState(getWishlist)
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [showClearConfirmation, setShowClearConfirmation] = useState(false)

  const toastTimerRef = useRef(null)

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
    let active = true

    const loadWishlist = async () => {
      try {
        const productIds = await syncWishlistFromDatabase()
        if (!active) return

        if (!productIds.length) {
          setWishlist([])
          return
        }

        const { data: products, error } = await supabase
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
            supplier_id,
            status
          `)
          .in('id', productIds)
          .eq('status', 'published')

        if (error) throw error

        const validProducts = products || []
        const categoryIds = [
          ...new Set(
            validProducts.map(product => product.category_id).filter(Boolean)
          )
        ]

        let categories = []
        if (categoryIds.length > 0) {
          const { data, error: categoryError } = await supabase
            .from('categories')
            .select('id, name')
            .in('id', categoryIds)

          if (categoryError) throw categoryError
          categories = data || []
        }

        if (!active) return

        const localWishlist = getWishlist()

        const formattedProducts = validProducts.map(product => {
          const localProduct = localWishlist.find(
            item => String(item.id) === String(product.id)
          )
          const category = categories.find(
            item => String(item.id) === String(product.category_id)
          )
          const images = Array.isArray(product.images)
            ? product.images
            : product.images
              ? [product.images]
              : []

          return {
            ...localProduct,
            id: product.id,
            name: product.name,
            description: product.description || '',
            price: Number(product.price || 0),
            oldPrice: product.old_price ? Number(product.old_price) : null,
            unit: product.unit || 'unit',
            image: images[0] || localProduct?.image || '',
            images,
            stock: Number(product.stock_quantity || 0),
            lowStockThreshold: Number(product.low_stock_threshold || 5),
            category:
              category?.name || localProduct?.category || 'Organic Product',
            supplier: localProduct?.supplier || 'Local Supplier',
            tag: localProduct?.tag || '',
            available: Number(product.stock_quantity || 0) > 0
          }
        })

        if (!active) return

        localStorage.setItem(
          'arogyaCustomerWishlist',
          JSON.stringify(formattedProducts)
        )
        setWishlist(formattedProducts)
        window.dispatchEvent(new Event('arogyaWishlistUpdated'))
      } catch (error) {
        console.error('Unable to load wishlist:', error)
        if (active) {
          setWishlist(getWishlist())
          showToast('Unable to refresh wishlist products')
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    loadWishlist()

    const handleWishlistUpdate = () => {
      setWishlist(getWishlist())
    }

    window.addEventListener('arogyaWishlistUpdated', handleWishlistUpdate)
    window.addEventListener('storage', handleWishlistUpdate)

    return () => {
      active = false
      window.removeEventListener('arogyaWishlistUpdated', handleWishlistUpdate)
      window.removeEventListener('storage', handleWishlistUpdate)
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

  const handleAddAllToCart = () => {
    const availableProducts = wishlist.filter(product => product.stock > 0)
    if (availableProducts.length === 0) {
      showToast('No available products to add')
      return
    }

    try {
      availableProducts.forEach(product => {
        addProductToCart(product)
      })
      showToast(`${availableProducts.length} products added to Cart`)
    } catch (error) {
      console.error(error)
      showToast('Unable to add all products')
    }
  }

  const handleClearWishlist = () => {
    clearWishlist()
    setWishlist(getWishlist())
    setShowClearConfirmation(false)
    showToast('Wishlist cleared')
  }

  return (
    <div className="customer-wishlist">
      <section className="wishlist-header">
        <div>
          <span className="wishlist-eyebrow">SAVED FAVOURITES</span>
          <h1>My Wishlist</h1>
          <p>
            Save your favourite harvests and add them to your basket whenever
            you are ready to order.
          </p>
        </div>

        <div className="wishlist-header-icon">
          <IconHeart size={32} filled />
        </div>
      </section>

      {loading && <ProductGridSkeleton count={4} />}

      {!loading && wishlist.length > 0 && (
        <>
          <div className="wishlist-toolbar">
            <div>
              <h2>Saved Products</h2>
              <p>
                {wishlist.length}{' '}
                {wishlist.length === 1 ? 'product' : 'products'} saved
              </p>
            </div>

            <div className="wishlist-toolbar-actions">
              <button
                type="button"
                className="wishlist-clear-button"
                onClick={() => setShowClearConfirmation(true)}
              >
                <IconTrash size={15} />
                <span>Clear All</span>
              </button>

              <button
                type="button"
                className="wishlist-add-all-button"
                onClick={handleAddAllToCart}
              >
                <span>Add All to Cart</span>
                <IconArrowRight size={15} />
              </button>
            </div>
          </div>

          <div className="wishlist-grid">
            {wishlist.map(product => (
              <ProductCard
                key={product.id}
                product={product}
                onToast={showToast}
              />
            ))}
          </div>
        </>
      )}

      {!loading && wishlist.length === 0 && (
        <section className="wishlist-empty">
          <div className="wishlist-empty-icon">
            <IconHeart size={32} />
          </div>
          <h2>Your Wishlist is Empty</h2>
          <p>
            Tap the heart icon on any product to bookmark your daily essentials
            here.
          </p>
          <Link to="/customer/products" className="wishlist-explore-button">
            <span>Explore Products</span>
            <IconArrowRight size={16} />
          </Link>
        </section>
      )}

      {showClearConfirmation && (
        <div
          className="wishlist-confirm-overlay"
          onMouseDown={event => {
            if (event.target === event.currentTarget) {
              setShowClearConfirmation(false)
            }
          }}
        >
          <div
            className="wishlist-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="wishlist-confirm-title"
          >
            <h2 id="wishlist-confirm-title">Clear Wishlist?</h2>
            <p>
              Are you sure you want to remove all saved products from your
              wishlist?
            </p>
            <div className="wishlist-confirm-actions">
              <button
                type="button"
                className="wishlist-confirm-keep"
                onClick={() => setShowClearConfirmation(false)}
              >
                Keep Products
              </button>
              <button
                type="button"
                className="wishlist-confirm-clear"
                onClick={handleClearWishlist}
              >
                Clear Wishlist
              </button>
            </div>
          </div>
        </div>
      )}

      {message && (
        <div className="wishlist-toast" role="status">
          <IconCheck size={16} />
          <span>{message}</span>
        </div>
      )}
    </div>
  )
}

export default Wishlist
