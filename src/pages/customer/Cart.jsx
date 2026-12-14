import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import {
  getCart,
  saveCart,
  updateCartQuantity,
  removeCartItem
} from '../../utils/customerCart'
import { supabase } from '../../services/supabaseClient'
import {
  IconArrowLeft,
  IconArrowRight,
  IconCart,
  IconLeaf,
  IconMinus,
  IconPlus,
  IconShield,
  IconSparkles,
  IconTrash
} from '../../components/customer/CustomerIcons'

import '../../styles/Customer/Cart.css'

function Cart() {
  const navigate = useNavigate()

  const [cartItems, setCartItems] = useState(getCart)
  const [checkingProducts, setCheckingProducts] = useState(false)
  const [syncError, setSyncError] = useState('')
  const [notice, setNotice] = useState('')
  const [productVerificationKey, setProductVerificationKey] = useState(0)

  const productIds = useMemo(
    () => cartItems.map(item => String(item.id)).sort().join(','),
    [cartItems]
  )

  useEffect(() => {
    const handleCartUpdate = event => {
      setCartItems(Array.isArray(event.detail) ? event.detail : getCart())
    }

    const handleStorageUpdate = () => {
      setCartItems(getCart())
    }

    window.addEventListener('arogyaCartUpdated', handleCartUpdate)
    window.addEventListener('storage', handleStorageUpdate)

    return () => {
      window.removeEventListener('arogyaCartUpdated', handleCartUpdate)
      window.removeEventListener('storage', handleStorageUpdate)
    }
  }, [])

  useEffect(() => {
    let isMounted = true

    const verifyCartProducts = async () => {
      const currentCart = getCart()

      if (currentCart.length === 0) {
        if (isMounted) {
          setCheckingProducts(false)
          setSyncError('')
          setNotice('')
        }
        return
      }

      setCheckingProducts(true)
      setSyncError('')
      setNotice('')

      try {
        const ids = currentCart.map(item => item.id)

        const { data: products, error: productError } = await supabase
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
          .in('id', ids)
          .eq('status', 'published')

        if (productError) throw productError

        const { data: categories, error: categoryError } = await supabase
          .from('categories')
          .select('id, name')

        if (categoryError) throw categoryError

        const { data: suppliers, error: supplierError } = await supabase
          .from('public_supplier_directory')
          .select('id, business_name')

        if (supplierError) throw supplierError

        const categoryMap = {}
        ;(categories || []).forEach(category => {
          categoryMap[category.id] = category.name
        })

        const supplierMap = {}
        ;(suppliers || []).forEach(supplier => {
          supplierMap[supplier.id] = supplier.business_name
        })

        const productMap = {}
        ;(products || []).forEach(product => {
          productMap[String(product.id)] = product
        })

        const updatedCart = currentCart.map(item => {
          const databaseProduct = productMap[String(item.id)]

          if (!databaseProduct) {
            return {
              ...item,
              stock: 0,
              available: false,
              availabilityMessage: 'This product is no longer available.'
            }
          }

          const stock = Number(databaseProduct.stock_quantity || 0)
          const images = Array.isArray(databaseProduct.images)
            ? databaseProduct.images
            : []

          return {
            ...item,
            name: databaseProduct.name,
            description: databaseProduct.description,
            price: Number(databaseProduct.price || 0),
            oldPrice: databaseProduct.old_price
              ? Number(databaseProduct.old_price)
              : null,
            unit: databaseProduct.unit || item.unit || 'unit',
            category:
              categoryMap[databaseProduct.category_id] ||
              item.category ||
              'Organic Products',
            supplier:
              supplierMap[databaseProduct.supplier_id] ||
              item.supplier ||
              'Local Supplier',
            stock,
            lowStockThreshold: Number(databaseProduct.low_stock_threshold || 0),
            image: images[0] || item.image || '',
            images,
            available: stock > 0,
            availabilityMessage:
              stock <= 0 ? 'Currently out of stock.' : ''
          }
        })

        if (!isMounted) return

        saveCart(updatedCart)
        setCartItems(updatedCart)

        const unavailableProducts = updatedCart.filter(item => !item.available)
        const insufficientStockProducts = updatedCart.filter(
          item => item.available && Number(item.quantity) > Number(item.stock)
        )

        if (unavailableProducts.length > 0) {
          setNotice(
            `${unavailableProducts.length} product(s) in your cart are currently unavailable.`
          )
        } else if (insufficientStockProducts.length > 0) {
          setNotice(
            'Some product quantities exceed the latest available stock. Please adjust them.'
          )
        } else {
          setNotice('')
        }
      } catch (error) {
        console.error('Cart verification error:', error)
        if (isMounted) {
          setSyncError(
            'Unable to verify current product prices and stock. Please try again before checkout.'
          )
        }
      } finally {
        if (isMounted) {
          setCheckingProducts(false)
        }
      }
    }

    verifyCartProducts()

    return () => {
      isMounted = false
    }
  }, [productIds, productVerificationKey])

  const handleQuantityChange = (productId, newQuantity) => {
    if (newQuantity < 1) return

    const product = cartItems.find(
      item => String(item.id) === String(productId)
    )
    if (!product) return

    if (!product.available) {
      setNotice(`${product.name} is currently unavailable.`)
      return
    }

    if (newQuantity > Number(product.stock)) {
      setNotice(
        `Only ${product.stock} unit(s) of ${product.name} are currently available.`
      )
      return
    }

    updateCartQuantity(productId, newQuantity)
    setCartItems(getCart())
    setNotice('')
  }

  const handleRemoveItem = productId => {
    removeCartItem(productId)
    setCartItems(getCart())
    setNotice('Product removed from your cart.')
  }

  const handleRetryVerification = () => {
    setSyncError('')
    setProductVerificationKey(previous => previous + 1)
  }

  const totalItems = cartItems.reduce(
    (total, item) => total + Number(item.quantity || 0),
    0
  )

  const subtotal = cartItems.reduce(
    (total, item) =>
      total + Number(item.price || 0) * Number(item.quantity || 0),
    0
  )

  const totalSavings = cartItems.reduce((total, item) => {
    const oldP = Number(item.oldPrice || 0)
    const nowP = Number(item.price || 0)
    if (oldP > nowP) {
      return total + (oldP - nowP) * Number(item.quantity || 0)
    }
    return total
  }, 0)

  const unavailableProducts = cartItems.filter(
    item => !item.available || Number(item.stock) <= 0
  )

  const insufficientStockProducts = cartItems.filter(
    item => item.available && Number(item.quantity) > Number(item.stock)
  )

  const canCheckout =
    cartItems.length > 0 &&
    !checkingProducts &&
    !syncError &&
    unavailableProducts.length === 0 &&
    insufficientStockProducts.length === 0

  const formatPrice = price => Number(price || 0).toLocaleString('en-IN')

  if (cartItems.length === 0) {
    return (
      <div className="customer-cart-page">
        <div className="customer-cart-empty">
          <div className="customer-cart-empty-icon">
            <IconCart size={34} />
          </div>
          <h1>Your Basket is Empty</h1>
          <p>
            Looks like you haven&apos;t added anything yet. Browse farm-fresh fruits,
            vegetables, and organic essentials.
          </p>
          <Link to="/customer/products" className="customer-cart-shop-button">
            <span>Explore Marketplace</span>
            <IconArrowRight size={16} />
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="customer-cart-page">
      <div className="customer-cart-heading">
        <div>
          <span className="customer-cart-eyebrow">YOUR ORGANIC BASKET</span>
          <h1>Shopping Cart</h1>
          <p>Review items and live farm stock before checkout.</p>
        </div>

        <Link to="/customer/products" className="customer-cart-continue">
          <IconArrowLeft size={16} />
          <span>Continue Shopping</span>
        </Link>
      </div>

      {checkingProducts && (
        <div className="cart-banner info" role="status">
          Verifying live prices and farm stock availability...
        </div>
      )}

      {syncError && (
        <div className="cart-banner error" role="alert">
          <p>{syncError}</p>
          <button type="button" onClick={handleRetryVerification}>
            Retry verification
          </button>
        </div>
      )}

      {notice && !syncError && (
        <div className="cart-banner warning" role="status">
          {notice}
        </div>
      )}

      <div className="customer-cart-layout">
        <section className="customer-cart-items-section">
          <div className="customer-cart-items-heading">
            <h2>Basket Items</h2>
            <span>
              {totalItems} {totalItems === 1 ? 'item' : 'items'}
            </span>
          </div>

          <div className="customer-cart-items">
            {cartItems.map(item => (
              <article className="customer-cart-item" key={item.id}>
                <Link
                  to={`/customer/product/${item.id}`}
                  className="customer-cart-item-image"
                >
                  {item.image ? (
                    <img src={item.image} alt={item.name} />
                  ) : (
                    <div className="customer-cart-image-fallback">
                      <IconLeaf size={26} />
                    </div>
                  )}
                </Link>

                <div className="customer-cart-item-details">
                  <span className="customer-cart-item-category">
                    {item.category}
                  </span>
                  <Link
                    to={`/customer/product/${item.id}`}
                    className="customer-cart-item-title-link"
                  >
                    <h3>{item.name}</h3>
                  </Link>
                  {item.supplier && (
                    <p className="customer-cart-item-supplier">
                      By {item.supplier}
                    </p>
                  )}

                  <div className="customer-cart-item-unit-price">
                    <strong>₹{formatPrice(item.price)}</strong>
                    {item.unit && <small> / {item.unit}</small>}
                    {item.oldPrice && Number(item.oldPrice) > Number(item.price) && (
                      <del>₹{formatPrice(item.oldPrice)}</del>
                    )}
                  </div>

                  {!item.available && (
                    <p className="cart-item-alert error">
                      {item.availabilityMessage || 'Out of Stock'}
                    </p>
                  )}

                  {item.available &&
                    Number(item.stock) <= Number(item.lowStockThreshold) && (
                      <p className="cart-item-alert low">
                        Only {item.stock} available in stock
                      </p>
                    )}
                </div>

                <div className="customer-cart-item-right">
                  <div className="customer-cart-quantity-control">
                    <button
                      type="button"
                      onClick={() =>
                        handleQuantityChange(item.id, Number(item.quantity) - 1)
                      }
                      disabled={
                        Number(item.quantity) <= 1 ||
                        !item.available ||
                        checkingProducts
                      }
                      aria-label={`Decrease quantity of ${item.name}`}
                    >
                      <IconMinus size={14} />
                    </button>

                    <strong>{item.quantity}</strong>

                    <button
                      type="button"
                      onClick={() =>
                        handleQuantityChange(item.id, Number(item.quantity) + 1)
                      }
                      disabled={
                        !item.available ||
                        checkingProducts ||
                        Number(item.quantity) >= Number(item.stock)
                      }
                      aria-label={`Increase quantity of ${item.name}`}
                    >
                      <IconPlus size={14} />
                    </button>
                  </div>

                  <strong className="customer-cart-line-total">
                    ₹
                    {formatPrice(
                      Number(item.price) * Number(item.quantity)
                    )}
                  </strong>

                  <button
                    type="button"
                    className="customer-cart-remove"
                    onClick={() => handleRemoveItem(item.id)}
                  >
                    <IconTrash size={14} />
                    <span>Remove</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>

        <aside className="customer-cart-summary">
          <h2>Bill Details</h2>
          <p className="customer-cart-summary-description">
            Transparent direct-to-supplier pricing with zero platform fee.
          </p>

          {totalSavings > 0 && (
            <div className="customer-cart-savings-pill">
              <IconSparkles size={15} />
              <span>You are saving ₹{formatPrice(totalSavings)} on this order!</span>
            </div>
          )}

          <div className="customer-cart-summary-row">
            <span>Items ({totalItems})</span>
            <strong>₹{formatPrice(subtotal)}</strong>
          </div>

          <div className="customer-cart-summary-row">
            <span>Platform Fee</span>
            <strong className="free-tag">₹0 (Free)</strong>
          </div>

          <div className="customer-cart-summary-row">
            <span>Delivery Charges</span>
            <span className="customer-cart-delivery-note">
              Confirmed at delivery
            </span>
          </div>

          <div className="customer-cart-summary-divider" />

          <div className="customer-cart-grand-total">
            <span>To Pay</span>
            <strong>₹{formatPrice(subtotal)}</strong>
          </div>

          <button
            type="button"
            className="customer-cart-checkout-button"
            disabled={!canCheckout}
            onClick={() => navigate('/customer/checkout')}
          >
            <span>
              {checkingProducts
                ? 'Verifying Basket...'
                : !canCheckout
                  ? 'Resolve Stock Issues'
                  : 'Proceed to Checkout'}
            </span>
            {canCheckout && !checkingProducts && <IconArrowRight size={17} />}
          </button>

          <div className="customer-cart-trust-note">
            <IconShield size={18} />
            <p>Fresh from local farms. Secure checkout with Mobile OTP & COD.</p>
          </div>
        </aside>
      </div>
    </div>
  )
}

export default Cart
