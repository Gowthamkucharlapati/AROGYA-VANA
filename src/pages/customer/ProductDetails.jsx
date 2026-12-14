import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'

import { addProductToCart } from '../../utils/customerCart'
import { supabase } from '../../services/supabaseClient'
import WishlistButton from '../../components/customer/WishlistButton'
import ProductCard from '../../components/customer/ProductCard'
import {
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconLeaf,
  IconMinus,
  IconPlus,
  IconShield,
  IconStar,
  IconTruck
} from '../../components/customer/CustomerIcons'

import '../../styles/Customer/ProductDetails.css'

function formatReviewDate(dateValue) {
  if (!dateValue) return 'Recently'
  const date = new Date(dateValue)
  if (Number.isNaN(date.getTime())) return 'Recently'
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  })
}

function mapReviewRow(row) {
  return {
    id: row.id,
    productId: row.product_id,
    name: row.reviewer_name || (row.is_verified_purchase ? 'Verified Buyer' : 'Customer'),
    rating: Math.max(1, Math.min(5, Number(row.rating || 5))),
    comment: row.review_text || '',
    date: formatReviewDate(row.created_at),
    verified: Boolean(row.is_verified_purchase),
    supplierReply: row.supplier_reply || '',
    repliedAt: row.replied_at ? formatReviewDate(row.replied_at) : null
  }
}

function mapProduct(product, categoryName, supplierName) {
  const images = Array.isArray(product.images)
    ? product.images.filter(Boolean)
    : []

  const stock = Number(product.stock_quantity || 0)
  const lowStockThreshold = Number(product.low_stock_threshold || 5)

  return {
    id: product.id,
    name: product.name,
    description: product.description || '',
    category: categoryName || 'Organic Products',
    supplier: supplierName || 'Local Supplier',
    price: Number(product.price || 0),
    oldPrice: product.old_price ? Number(product.old_price) : null,
    unit: product.unit || 'unit',
    stock,
    lowStockThreshold,
    images,
    image: images[0] || '',
    tag: null
  }
}

function RatingStars({ value, size = 15 }) {
  const filledCount = Math.max(0, Math.min(5, Math.round(Number(value || 0))))
  return (
    <span className="product-rating-stars" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map(star => (
        <IconStar key={star} size={size} filled={star <= filledCount} />
      ))}
    </span>
  )
}

function ProductDetails() {
  const location = useLocation()
  const navigate = useNavigate()

  const productId = location.pathname
    .split('/')
    .filter(Boolean)
    .pop()

  const [product, setProduct] = useState(null)
  const [relatedProducts, setRelatedProducts] = useState([])
  const [loading, setLoading] = useState(() => Boolean(productId))
  const [fetchError, setFetchError] = useState('')
  const [prevProductId, setPrevProductId] = useState(productId)

  const [quantity, setQuantity] = useState(1)
  const [cartMessage, setCartMessage] = useState('')
  const [activeImage, setActiveImage] = useState(0)

  const [reviews, setReviews] = useState([])
  const [reviewsLoading, setReviewsLoading] = useState(true)
  const [reviewsError, setReviewsError] = useState('')

  const [authUser, setAuthUser] = useState(null)
  const [eligibility, setEligibility] = useState({
    checking: true,
    canReview: false,
    hasReviewed: false,
    reason: ''
  })

  const [reviewForm, setReviewForm] = useState({
    rating: 5,
    comment: ''
  })

  const [submittingReview, setSubmittingReview] = useState(false)
  const [reviewMessage, setReviewMessage] = useState('')
  const [reviewError, setReviewError] = useState('')
  const cartTimerRef = useRef(null)

  if (productId !== prevProductId) {
    setPrevProductId(productId)
    setLoading(Boolean(productId))
    setFetchError('')
    setProduct(null)
    setRelatedProducts([])
    setQuantity(1)
    setActiveImage(0)
    setCartMessage('')
    setReviewMessage('')
    setReviewError('')
    setReviewsLoading(true)
    setReviewsError('')
    setEligibility({
      checking: true,
      canReview: false,
      hasReviewed: false,
      reason: ''
    })
  }

  useEffect(() => {
    return () => {
      if (cartTimerRef.current) {
        window.clearTimeout(cartTimerRef.current)
      }
    }
  }, [])

  const showCartToast = text => {
    setCartMessage(text)
    if (cartTimerRef.current) {
      window.clearTimeout(cartTimerRef.current)
    }
    cartTimerRef.current = window.setTimeout(() => {
      setCartMessage('')
    }, 2400)
  }

  const loadProductReviewsAndEligibility = useCallback(async targetProductId => {
    if (!targetProductId) return

    setReviewsLoading(true)
    setReviewsError('')
    setEligibility(previous => ({ ...previous, checking: true }))

    try {
      let loadedReviews = []

      const { data: rpcReviews, error: rpcError } = await supabase.rpc(
        'get_product_reviews',
        { p_product_id: targetProductId }
      )

      if (!rpcError && Array.isArray(rpcReviews)) {
        loadedReviews = rpcReviews.map(mapReviewRow)
      } else {
        const msg = (rpcError?.message || '').toLowerCase()
        const isMissingRpc =
          rpcError?.code === '42883' ||
          rpcError?.code === 'PGRST202' ||
          msg.includes('get_product_reviews')

        if (!isMissingRpc && rpcError) {
          throw rpcError
        }

        const { data: tableRows, error: tableError } = await supabase
          .from('reviews')
          .select(
            'id, product_id, rating, review_text, is_verified_purchase, supplier_reply, replied_at, created_at'
          )
          .eq('product_id', targetProductId)
          .eq('status', 'published')
          .order('created_at', { ascending: false })

        if (tableError) throw tableError
        loadedReviews = (tableRows || []).map(mapReviewRow)
      }

      setReviews(loadedReviews)

      const {
        data: { user }
      } = await supabase.auth.getUser()

      setAuthUser(user || null)

      if (!user) {
        setEligibility({
          checking: false,
          canReview: false,
          hasReviewed: false,
          reason:
            'Please sign in with a customer account that has received this product to write a verified review.'
        })
        return
      }

      const { data: eligRows, error: eligError } = await supabase.rpc(
        'check_product_review_eligibility',
        { p_product_id: targetProductId }
      )

      if (!eligError && Array.isArray(eligRows) && eligRows.length > 0) {
        const row = eligRows[0]
        setEligibility({
          checking: false,
          canReview: Boolean(row.can_review),
          hasReviewed: Boolean(row.has_reviewed),
          reason: row.reason || ''
        })
        return
      }

      const eligMsg = (eligError?.message || '').toLowerCase()
      const isMissingEligRpc =
        eligError?.code === '42883' ||
        eligError?.code === 'PGRST202' ||
        eligMsg.includes('check_product_review_eligibility')

      if (!isMissingEligRpc && eligError) {
        throw eligError
      }

      const [existingRes, orderItemsRes] = await Promise.all([
        supabase
          .from('reviews')
          .select('id')
          .eq('customer_id', user.id)
          .eq('product_id', targetProductId)
          .maybeSingle(),
        supabase
          .from('order_items')
          .select('id, order_id, orders!inner(id, customer_id, status)')
          .eq('product_id', targetProductId)
          .eq('orders.customer_id', user.id)
      ])

      if (existingRes.data) {
        setEligibility({
          checking: false,
          canReview: false,
          hasReviewed: true,
          reason: 'You have already reviewed this product.'
        })
        return
      }

      const hasDelivered = (orderItemsRes.data || []).some(
        item => item.orders?.status === 'delivered'
      )

      setEligibility({
        checking: false,
        canReview: hasDelivered,
        hasReviewed: false,
        reason: hasDelivered
          ? 'Verified delivered purchase eligible for review.'
          : 'Only customers with a delivered purchase of this product can submit a review.'
      })
    } catch (err) {
      console.error('Product reviews loading error:', err)
      setReviewsError(err.message || 'Unable to load product reviews.')
      setEligibility(previous => ({
        ...previous,
        checking: false,
        canReview: false
      }))
    } finally {
      setReviewsLoading(false)
    }
  }, [])

  useEffect(() => {
    let isMounted = true

    const fetchProductDetails = async () => {
      try {
        const { data: productData, error: productError } = await supabase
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
          .eq('id', productId)
          .eq('status', 'published')
          .maybeSingle()

        if (productError) throw productError

        if (!productData) {
          if (isMounted) setProduct(null)
          return
        }

        const [categoryResult, supplierResult] = await Promise.all([
          supabase
            .from('categories')
            .select('id, name')
            .eq('id', productData.category_id)
            .maybeSingle(),
          supabase
            .from('public_supplier_directory')
            .select('id, business_name')
            .eq('id', productData.supplier_id)
            .maybeSingle()
        ])

        if (categoryResult.error) throw categoryResult.error
        if (supplierResult.error) throw supplierResult.error

        const categoryName = categoryResult.data?.name || 'Organic Products'
        const supplierName =
          supplierResult.data?.business_name || 'Local Supplier'

        const mappedProduct = mapProduct(
          productData,
          categoryName,
          supplierName
        )

        let mappedRelatedProducts = []

        if (productData.category_id) {
          const { data: relatedData, error: relatedError } = await supabase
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
            .eq('category_id', productData.category_id)
            .neq('id', productData.id)
            .limit(4)

          if (relatedError) {
            console.error('Related products loading error:', relatedError)
          } else {
            const supplierIds = [
              ...new Set(
                (relatedData || [])
                  .map(item => item.supplier_id)
                  .filter(Boolean)
              )
            ]

            let supplierMap = {}
            if (supplierIds.length > 0) {
              const { data: suppliers, error: suppliersError } = await supabase
                .from('public_supplier_directory')
                .select('id, business_name')
                .in('id', supplierIds)

              if (suppliersError) {
                console.error('Related supplier loading error:', suppliersError)
              } else {
                supplierMap = Object.fromEntries(
                  (suppliers || []).map(supplier => [
                    supplier.id,
                    supplier.business_name
                  ])
                )
              }
            }

            mappedRelatedProducts = (relatedData || []).map(item =>
              mapProduct(
                item,
                categoryName,
                supplierMap[item.supplier_id] || 'Local Supplier'
              )
            )
          }
        }

        if (isMounted) {
          setProduct(mappedProduct)
          setRelatedProducts(mappedRelatedProducts)
        }

        await loadProductReviewsAndEligibility(productData.id)
      } catch (error) {
        console.error('Product details loading error:', error)
        if (isMounted) {
          setFetchError('Unable to load this product. Please try again.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    if (productId) {
      fetchProductDetails()
    }

    return () => {
      isMounted = false
    }
  }, [productId, loadProductReviewsAndEligibility])

  const productReviews = useMemo(() => reviews, [reviews])

  const averageRating = productReviews.length
    ? (
        productReviews.reduce((total, review) => total + review.rating, 0) /
        productReviews.length
      ).toFixed(1)
    : '0.0'

  if (loading) {
    return (
      <div className="product-details-page">
        <div className="product-details-main">
          <div className="av-skeleton" style={{ aspectRatio: '4 / 3', borderRadius: '20px' }} />
          <div style={{ display: 'grid', gap: '14px', alignContent: 'start' }}>
            <div className="av-skeleton" style={{ width: '140px', height: '24px' }} />
            <div className="av-skeleton" style={{ width: '80%', height: '38px' }} />
            <div className="av-skeleton" style={{ width: '50%', height: '20px' }} />
            <div className="av-skeleton" style={{ width: '100%', height: '140px' }} />
          </div>
        </div>
      </div>
    )
  }

  if (fetchError || !product) {
    return (
      <div className="product-details-not-found">
        <div className="product-not-found-icon">
          <IconLeaf size={30} />
        </div>
        <h2>{fetchError ? 'Unable to Load Product' : 'Product Not Found'}</h2>
        <p>{fetchError || 'This product may no longer be available.'}</p>
        <Link to="/customer/products" className="product-not-found-btn">
          Browse Products
        </Link>
      </div>
    )
  }

  const outOfStock = product.stock <= 0
  const hasDiscount = Boolean(product.oldPrice && product.oldPrice > product.price)
  const discountPercent = hasDiscount
    ? Math.round(((product.oldPrice - product.price) / product.oldPrice) * 100)
    : 0

  const handleAddToCart = () => {
    if (outOfStock) return

    try {
      for (let i = 0; i < quantity; i++) {
        addProductToCart(product)
      }
      showCartToast(`${quantity} × ${product.name} added to cart`)
    } catch (error) {
      console.error('Unable to add product:', error)
      showCartToast('Unable to add product. Please try again.')
    }
  }

  const handleReviewSubmit = async event => {
    event.preventDefault()
    if (submittingReview) return

    setReviewMessage('')
    setReviewError('')

    if (!authUser) {
      setReviewError('Please sign in to submit a verified product review.')
      return
    }

    if (!eligibility.canReview) {
      setReviewError(
        eligibility.reason ||
          'Only customers with a delivered purchase of this product can submit a review.'
      )
      return
    }

    const numericRating = Number(reviewForm.rating)
    const trimmedComment = reviewForm.comment.trim()

    if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
      setReviewError('Please choose a rating between 1 and 5 stars.')
      return
    }

    if (!trimmedComment) {
      setReviewError('Please write your review before submitting.')
      return
    }

    setSubmittingReview(true)

    try {
      const { error: rpcError } = await supabase.rpc(
        'submit_verified_product_review',
        {
          p_product_id: product.id,
          p_rating: numericRating,
          p_review_text: trimmedComment
        }
      )

      if (rpcError) {
        throw new Error(
          rpcError.message || 'Unable to submit your review. Please try again.'
        )
      }

      setReviewForm({ rating: 5, comment: '' })
      await loadProductReviewsAndEligibility(product.id)
      setReviewMessage('Thank you! Your verified review has been published.')
    } catch (error) {
      console.error('Unable to save review:', error)
      setReviewError(
        error.message || 'Unable to submit your review. Please try again.'
      )
    } finally {
      setSubmittingReview(false)
    }
  }

  const displayedImage = product.images[activeImage] || product.image

  return (
    <div className="product-details-page">
      {/* BREADCRUMB */}
      <nav className="product-details-breadcrumb" aria-label="Breadcrumb">
        <Link to="/customer">Home</Link>
        <span>/</span>
        <Link to="/customer/products">Categories</Link>
        <span>/</span>
        <Link
          to={`/customer/products?category=${encodeURIComponent(product.category)}`}
        >
          {product.category}
        </Link>
        <span>/</span>
        <strong>{product.name}</strong>
      </nav>

      {/* MAIN PRODUCT SECTION */}
      <section className="product-details-main">
        {/* GALLERY */}
        <div className="product-details-gallery">
          <div className="product-details-main-image">
            {displayedImage ? (
              <img src={displayedImage} alt={product.name} />
            ) : (
              <div className="product-details-image-fallback">
                <IconLeaf size={48} />
              </div>
            )}

            <WishlistButton
              product={product}
              className="product-details-wishlist"
            />

            {discountPercent > 0 && (
              <span className="product-details-discount-badge">
                {discountPercent}% OFF
              </span>
            )}

            {outOfStock && (
              <div className="product-details-stock-overlay">
                <span>Out of Stock</span>
              </div>
            )}
          </div>

          {product.images.length > 1 && (
            <div className="product-details-thumbnails">
              {product.images.map((image, index) => (
                <button
                  type="button"
                  key={index}
                  className={`product-thumbnail ${
                    activeImage === index ? 'active' : ''
                  }`}
                  onClick={() => setActiveImage(index)}
                  aria-label={`View product image ${index + 1}`}
                >
                  <img src={image} alt={`${product.name} ${index + 1}`} />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* PURCHASE PANEL */}
        <div className="product-details-information">
          <div className="product-details-badges">
            <span className="product-details-category">{product.category}</span>
            {outOfStock ? (
              <span className="product-stock-pill unavailable">Out of Stock</span>
            ) : product.stock <= product.lowStockThreshold ? (
              <span className="product-stock-pill low">
                Only {product.stock} left
              </span>
            ) : (
              <span className="product-stock-pill available">
                <IconCheck size={13} />
                <span>In Stock ({product.stock})</span>
              </span>
            )}
          </div>

          <h1>{product.name}</h1>

          <p className="product-details-supplier">
            Sourced from <strong>{product.supplier}</strong>
          </p>

          <div className="product-details-rating">
            <RatingStars value={averageRating} size={16} />
            <strong>{averageRating}</strong>
            <span>
              ({productReviews.length}{' '}
              {productReviews.length === 1 ? 'review' : 'reviews'})
            </span>
          </div>

          <div className="product-details-price-box">
            <div className="product-details-price">
              <strong>₹{product.price.toLocaleString('en-IN')}</strong>
              <span className="product-details-unit">/ {product.unit}</span>
              {hasDiscount && (
                <del>₹{product.oldPrice.toLocaleString('en-IN')}</del>
              )}
            </div>
            {hasDiscount && (
              <span className="product-details-savings">
                You save ₹{(product.oldPrice - product.price).toLocaleString('en-IN')} per {product.unit}
              </span>
            )}
          </div>

          <div className="product-details-description">
            <h3>About this product</h3>
            <p>
              {product.description ||
                `${product.name} is freshly supplied by ${product.supplier} on AROGYA VANA, connecting verified local growers directly with your community.`}
            </p>
          </div>

          <div className="product-details-purchase-card">
            <div className="product-details-purchase">
              <div className="product-quantity-control">
                <button
                  type="button"
                  onClick={() => setQuantity(prev => Math.max(1, prev - 1))}
                  disabled={outOfStock || quantity <= 1}
                  aria-label="Decrease quantity"
                >
                  <IconMinus size={15} />
                </button>
                <span>{quantity}</span>
                <button
                  type="button"
                  onClick={() =>
                    setQuantity(prev => Math.min(product.stock, prev + 1))
                  }
                  disabled={outOfStock || quantity >= product.stock}
                  aria-label="Increase quantity"
                >
                  <IconPlus size={15} />
                </button>
              </div>

              <button
                type="button"
                className="product-details-add-button"
                disabled={outOfStock}
                onClick={handleAddToCart}
              >
                {outOfStock
                  ? 'Currently Unavailable'
                  : `Add to Cart · ₹${(product.price * quantity).toLocaleString('en-IN')}`}
              </button>
            </div>

            {cartMessage && (
              <div className="product-details-cart-message" role="status">
                <IconCheck size={16} />
                <span>{cartMessage}</span>
              </div>
            )}

            <Link to="/customer/cart" className="product-details-view-cart">
              <span>View Shopping Cart</span>
              <IconArrowRight size={15} />
            </Link>
          </div>

          <div className="product-details-highlights">
            <div>
              <span>
                <IconLeaf size={18} />
              </span>
              <strong>Local Producers</strong>
              <small>Verified farm origin</small>
            </div>
            <div>
              <span>
                <IconShield size={18} />
              </span>
              <strong>Quality Checked</strong>
              <small>Moderated listings</small>
            </div>
            <div>
              <span>
                <IconTruck size={18} />
              </span>
              <strong>Live Tracking</strong>
              <small>Step-by-step updates</small>
            </div>
          </div>
        </div>
      </section>

      {/* VERIFIED CUSTOMER REVIEWS */}
      <section className="product-reviews-section">
        <div className="product-reviews-heading">
          <div>
            <span className="product-reviews-eyebrow">VERIFIED BUYER FEEDBACK</span>
            <h2>Customer Reviews</h2>
            <p>Authentic ratings from customers who received this product.</p>
          </div>

          <div className="product-reviews-summary">
            <strong>{averageRating}</strong>
            <RatingStars value={averageRating} size={15} />
            <small>
              {productReviews.length}{' '}
              {productReviews.length === 1 ? 'review' : 'reviews'}
            </small>
          </div>
        </div>

        <div className="product-reviews-layout">
          <div className="product-reviews-list">
            {reviewsLoading ? (
              <div className="product-reviews-empty">
                <h3>Loading reviews...</h3>
                <p>Fetching verified customer feedback.</p>
              </div>
            ) : reviewsError ? (
              <div className="product-reviews-empty">
                <h3>Unable to load reviews</h3>
                <p role="alert">{reviewsError}</p>
              </div>
            ) : productReviews.length > 0 ? (
              productReviews.map(review => (
                <article className="product-review-card" key={review.id}>
                  <div className="product-review-top">
                    <div className="product-review-avatar">
                      {review.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="product-review-user">
                      <strong>{review.name}</strong>
                      <small>{review.date}</small>
                    </div>
                    <div className="product-review-rating-pill">
                      <RatingStars value={review.rating} size={13} />
                    </div>
                  </div>

                  <p className="product-review-text">{review.comment}</p>

                  {review.verified ? (
                    <span className="product-review-verified">
                      <IconCheck size={12} />
                      <span>Verified Purchase</span>
                    </span>
                  ) : (
                    <span className="product-review-pending">Customer Review</span>
                  )}

                  {review.supplierReply && (
                    <div className="product-review-supplier-reply">
                      <strong>
                        Response from {product.supplier}
                        {review.repliedAt ? ` · ${review.repliedAt}` : ''}
                      </strong>
                      <p>{review.supplierReply}</p>
                    </div>
                  )}
                </article>
              ))
            ) : (
              <div className="product-reviews-empty">
                <h3>No reviews yet</h3>
                <p>Be the first verified buyer to share your experience.</p>
              </div>
            )}
          </div>

          {/* WRITE REVIEW */}
          <div className="product-write-review">
            <div className="product-write-review-heading">
              <h3>Write a Review</h3>
              <p>
                Verified buyers who have received this product can share their
                feedback.
              </p>
            </div>

            {eligibility.checking ? (
              <p className="product-review-note">
                Checking verified purchase eligibility...
              </p>
            ) : !authUser ? (
              <div className="product-review-eligibility-box">
                <p>{eligibility.reason}</p>
                <Link to="/login" className="product-details-view-cart">
                  <span>Sign In to Review</span>
                  <IconArrowRight size={15} />
                </Link>
              </div>
            ) : !eligibility.canReview ? (
              <div className="product-review-eligibility-box">
                <p>
                  {eligibility.reason ||
                    'Only customers with a delivered purchase of this product can submit a review.'}
                </p>
              </div>
            ) : (
              <form onSubmit={handleReviewSubmit}>
                <label htmlFor="review-rating">Your Rating</label>
                <select
                  id="review-rating"
                  value={reviewForm.rating}
                  onChange={event =>
                    setReviewForm(previous => ({
                      ...previous,
                      rating: Number(event.target.value)
                    }))
                  }
                  disabled={submittingReview}
                >
                  <option value={5}>5 Stars — Excellent</option>
                  <option value={4}>4 Stars — Very Good</option>
                  <option value={3}>3 Stars — Good</option>
                  <option value={2}>2 Stars — Fair</option>
                  <option value={1}>1 Star — Poor</option>
                </select>

                <label htmlFor="review-comment">Your Review</label>
                <textarea
                  id="review-comment"
                  rows="4"
                  placeholder="Tell us about freshness, quality, or delivery..."
                  maxLength={2000}
                  value={reviewForm.comment}
                  onChange={event =>
                    setReviewForm(previous => ({
                      ...previous,
                      comment: event.target.value
                    }))
                  }
                  disabled={submittingReview}
                  required
                />

                <button type="submit" disabled={submittingReview}>
                  {submittingReview ? 'Submitting Review...' : 'Submit Review'}
                </button>

                {reviewMessage && (
                  <p className="product-review-message" role="status">
                    {reviewMessage}
                  </p>
                )}

                {reviewError && (
                  <p className="product-review-error" role="alert">
                    {reviewError}
                  </p>
                )}

                <small className="product-review-note">
                  Only verified customers who received a delivered order can
                  submit one review per product.
                </small>
              </form>
            )}

            {!eligibility.canReview && reviewMessage && (
              <p className="product-review-message" role="status">
                {reviewMessage}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* RELATED PRODUCTS */}
      {relatedProducts.length > 0 && (
        <section className="product-related-section">
          <div className="product-related-heading">
            <div>
              <span>YOU MAY ALSO LIKE</span>
              <h2>More in {product.category}</h2>
            </div>

            <Link
              to={`/customer/products?category=${encodeURIComponent(product.category)}`}
              className="product-related-view-all"
            >
              <span>View All</span>
              <IconArrowRight size={15} />
            </Link>
          </div>

          <div className="product-related-grid">
            {relatedProducts.map(item => (
              <ProductCard
                key={item.id}
                product={item}
                onToast={showCartToast}
              />
            ))}
          </div>
        </section>
      )}

      {/* BACK BUTTON */}
      <button
        type="button"
        className="product-details-back-button"
        onClick={() => navigate(-1)}
      >
        <IconArrowLeft size={16} />
        <span>Back to previous page</span>
      </button>
    </div>
  )
}

export default ProductDetails
