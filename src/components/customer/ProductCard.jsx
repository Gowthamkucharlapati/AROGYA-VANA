import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import {
  addProductToCart,
  getCart,
  removeCartItem,
  updateCartQuantity
} from '../../utils/customerCart'
import WishlistButton from './WishlistButton'
import { IconLeaf, IconMinus, IconPlus } from './CustomerIcons'

import '../../styles/Customer/ProductCard.css'

const readProductQuantity = productId => {
  const match = getCart().find(
    item => String(item.id) === String(productId)
  )
  return Number(match?.quantity || 0)
}

function ProductCard({ product, onToast, badgeLabel = '' }) {
  const [cartQty, setCartQty] = useState(() => readProductQuantity(product.id))

  useEffect(() => {
    const syncQuantity = () => {
      setCartQty(readProductQuantity(product.id))
    }

    window.addEventListener('arogyaCartUpdated', syncQuantity)
    window.addEventListener('storage', syncQuantity)

    return () => {
      window.removeEventListener('arogyaCartUpdated', syncQuantity)
      window.removeEventListener('storage', syncQuantity)
    }
  }, [product.id])

  const stock = Number(product.stock ?? product.stock_quantity ?? 0)
  const lowThreshold = Number(product.lowStockThreshold ?? product.low_stock_threshold ?? 5)
  const price = Number(product.price || 0)
  const oldPrice = product.oldPrice ? Number(product.oldPrice) : null
  const hasDiscount = Boolean(oldPrice && oldPrice > price)
  const discountPercent = hasDiscount
    ? Math.round(((oldPrice - price) / oldPrice) * 100)
    : 0

  const handleAdd = event => {
    event.preventDefault()
    event.stopPropagation()

    if (stock <= 0) {
      onToast?.('This product is currently out of stock.')
      return
    }

    addProductToCart({
      ...product,
      stock,
      lowStockThreshold: lowThreshold
    })
    onToast?.(`${product.name} added to cart`)
  }

  const handleIncrease = event => {
    event.preventDefault()
    event.stopPropagation()

    if (stock <= 0) {
      onToast?.('This product is currently out of stock.')
      return
    }

    if (cartQty >= stock) {
      onToast?.(`Only ${stock} available in stock`)
      return
    }

    updateCartQuantity(product.id, cartQty + 1)
  }

  const handleDecrease = event => {
    event.preventDefault()
    event.stopPropagation()

    if (cartQty <= 1) {
      removeCartItem(product.id)
      onToast?.(`${product.name} removed from cart`)
      return
    }

    updateCartQuantity(product.id, cartQty - 1)
  }

  const isOutOfStock = stock <= 0
  const isLowStock = !isOutOfStock && stock <= lowThreshold

  return (
    <article className={`av-product-card ${isOutOfStock ? 'out-of-stock' : ''}`}>
      <div className="av-product-media">
        <Link
          to={`/customer/product/${product.id}`}
          className="av-product-image-link"
          aria-label={`View ${product.name}`}
        >
          {product.image ? (
            <img
              src={product.image}
              alt={product.name}
              loading="lazy"
            />
          ) : (
            <div className="av-product-placeholder">
              <IconLeaf size={32} />
            </div>
          )}
        </Link>

        <div className="av-product-badges">
          {discountPercent > 0 && (
            <span className="av-badge av-badge-offer">
              {discountPercent}% OFF
            </span>
          )}
          {badgeLabel && !isOutOfStock && (
            <span className="av-badge av-badge-fresh">
              {badgeLabel}
            </span>
          )}
          {product.tag && !badgeLabel && !isOutOfStock && (
            <span className="av-badge av-badge-fresh">
              {product.tag}
            </span>
          )}
        </div>

        <WishlistButton
          product={product}
          className="av-card-wishlist"
        />

        {isOutOfStock && (
          <div className="av-stock-overlay">
            <span>Out of Stock</span>
          </div>
        )}
      </div>

      <div className="av-product-body">
        <div className="av-product-meta-top">
          <span className="av-product-category">
            {product.category || 'Organic'}
          </span>
          {isLowStock && (
            <span className="av-product-low-stock">
              Only {stock} left
            </span>
          )}
        </div>

        <Link
          to={`/customer/product/${product.id}`}
          className="av-product-title-link"
        >
          <h3 className="av-product-title">{product.name}</h3>
        </Link>

        <p className="av-product-subline">
          <span>{product.unit || '1 unit'}</span>
          {product.supplier && (
            <>
              <span className="av-dot" aria-hidden="true">·</span>
              <span className="av-supplier-name">{product.supplier}</span>
            </>
          )}
        </p>

        <div className="av-product-footer">
          <div className="av-product-pricing">
            <strong className="av-price-now">
              ₹{price.toLocaleString('en-IN')}
            </strong>
            {hasDiscount && (
              <del className="av-price-mrp">
                ₹{oldPrice.toLocaleString('en-IN')}
              </del>
            )}
          </div>

          <div className="av-product-action">
            {isOutOfStock ? (
              <span className="av-add-unavailable">Unavailable</span>
            ) : cartQty > 0 ? (
              <div
                className="av-qty-stepper"
                role="group"
                aria-label={`Quantity controls for ${product.name}`}
              >
                <button
                  type="button"
                  onClick={handleDecrease}
                  aria-label={`Decrease quantity of ${product.name}`}
                >
                  <IconMinus size={14} />
                </button>
                <span>{cartQty}</span>
                <button
                  type="button"
                  onClick={handleIncrease}
                  disabled={cartQty >= stock}
                  aria-label={`Increase quantity of ${product.name}`}
                >
                  <IconPlus size={14} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="av-add-btn"
                onClick={handleAdd}
              >
                ADD
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}

export default ProductCard
