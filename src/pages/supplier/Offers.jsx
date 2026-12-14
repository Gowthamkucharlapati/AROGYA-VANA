import { useEffect, useState } from 'react'
import { supabase } from '../../services/supabaseClient'
import '../../styles/Supplier/Offers.css'

const emptyForm = {
  productId: '',
  discount: '',
  startDate: '',
  endDate: ''
}

function getOfferState(offer) {
  if (offer.status === 'suspended') return 'Suspended'
  if (offer.status === 'under_review') return 'Under Review'

  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const start = new Date(`${offer.startDate}T00:00:00`)
  const end = new Date(`${offer.endDate}T23:59:59`)

  if (today < start) return 'Scheduled'
  if (today > end) return 'Expired'

  return 'Active'
}

function formatDate(date) {
  if (!date) return '—'

  return new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  })
}

function formatCurrency(amount) {
  return `₹${Number(amount || 0).toLocaleString('en-IN')}`
}

function Offers() {
  const [supplier, setSupplier] = useState(null)
  const [offers, setOffers] = useState([])
  const [availableProducts, setAvailableProducts] = useState([])
  const [maxDiscountLimit, setMaxDiscountLimit] = useState(50)

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  const [activeFilter, setActiveFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingOffer, setEditingOffer] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [formError, setFormError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  useEffect(() => {
    let isMounted = true

    const loadOffersData = async () => {
      try {
        const {
          data: { user },
          error: authError
        } = await supabase.auth.getUser()

        if (authError) throw authError

        if (!user) {
          if (isMounted) {
            setSupplier(null)
            setOffers([])
            setAvailableProducts([])
            setLoadError('Please sign in to manage product offers.')
          }
          return
        }

        const [supplierResult, settingsResult, categoriesResult] = await Promise.all([
          supabase
            .from('suppliers')
            .select('id, business_name, status, is_active')
            .eq('user_id', user.id)
            .maybeSingle(),

          supabase
            .from('platform_settings')
            .select('max_offer_discount_percent')
            .eq('id', 'default')
            .maybeSingle(),

          supabase
            .from('categories')
            .select('id, name')
            .eq('is_active', true)
        ])

        if (supplierResult.error) throw supplierResult.error
        if (categoriesResult.error) throw categoriesResult.error

        const discountLimit = Number(
          settingsResult.data?.max_offer_discount_percent || 50
        )

        if (!supplierResult.data) {
          if (isMounted) {
            setSupplier(null)
            setOffers([])
            setAvailableProducts([])
            setMaxDiscountLimit(discountLimit)
            setLoadError('No supplier store profile was found for this account.')
          }
          return
        }

        const supplierRecord = supplierResult.data

        const [productsResult, offersResult] = await Promise.all([
          supabase
            .from('products')
            .select('id, name, category_id, price, images, status, moderation_status')
            .eq('supplier_id', supplierRecord.id)
            .order('name'),

          supabase
            .from('offers')
            .select('id, supplier_id, product_id, discount_percent, start_date, end_date, status, admin_note, created_at')
            .eq('supplier_id', supplierRecord.id)
            .order('created_at', { ascending: false })
        ])

        if (productsResult.error) throw productsResult.error
        if (offersResult.error) throw offersResult.error

        const categoryMap = Object.fromEntries(
          (categoriesResult.data || []).map(cat => [cat.id, cat.name])
        )

        const mappedProducts = (productsResult.data || []).map(product => ({
          id: product.id,
          name: product.name,
          category: categoryMap[product.category_id] || 'Uncategorized',
          price: Number(product.price || 0),
          status: product.status,
          moderationStatus: product.moderation_status,
          image:
            Array.isArray(product.images) && product.images.length > 0
              ? product.images[0]
              : '/placeholder-product.svg'
        }))

        const productMap = Object.fromEntries(
          mappedProducts.map(product => [product.id, product])
        )

        const mappedOffers = (offersResult.data || []).map(offer => {
          const product = productMap[offer.product_id]
          return {
            id: offer.id,
            productId: offer.product_id,
            product: product?.name || 'Product',
            category: product?.category || 'Uncategorized',
            originalPrice: product?.price || 0,
            discount: Number(offer.discount_percent || 0),
            startDate: offer.start_date,
            endDate: offer.end_date,
            status: offer.status,
            adminNote: offer.admin_note || '',
            image: product?.image || '/placeholder-product.svg'
          }
        })

        if (isMounted) {
          setSupplier(supplierRecord)
          setMaxDiscountLimit(discountLimit)
          setAvailableProducts(mappedProducts)
          setOffers(mappedOffers)
          setLoadError('')
        }
      } catch (err) {
        console.error('Supplier offers loading error:', err)
        if (isMounted) {
          setLoadError(err.message || 'Unable to load offers.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadOffersData()

    return () => {
      isMounted = false
    }
  }, [refreshKey])

  const isApprovedSupplier =
    supplier?.status === 'approved' && Boolean(supplier?.is_active)

  const offersWithStatus = offers.map(offer => ({
    ...offer,
    currentStatus: getOfferState(offer)
  }))

  const activeCount = offersWithStatus.filter(
    offer => offer.currentStatus === 'Active'
  ).length

  const scheduledCount = offersWithStatus.filter(
    offer => offer.currentStatus === 'Scheduled'
  ).length

  const expiredCount = offersWithStatus.filter(
    offer => offer.currentStatus === 'Expired'
  ).length

  const filteredOffers = offersWithStatus.filter(offer => {
    const matchesSearch = offer.product
      .toLowerCase()
      .includes(search.toLowerCase())

    const matchesFilter =
      activeFilter === 'All' ||
      offer.currentStatus === activeFilter

    return matchesSearch && matchesFilter
  })

  const openCreateForm = () => {
    if (!isApprovedSupplier) {
      setLoadError('Your supplier account must be approved and active to create offers.')
      return
    }
    setEditingOffer(null)
    setForm(emptyForm)
    setFormError('')
    setSuccessMessage('')
    setShowForm(true)
  }

  const openEditForm = offer => {
    if (!isApprovedSupplier) {
      setLoadError('Your supplier account must be approved and active to edit offers.')
      return
    }
    if (offer.status === 'suspended') {
      setLoadError('Suspended offers can only be reviewed or reactivated by an administrator.')
      return
    }

    setEditingOffer(offer)

    setForm({
      productId: offer.productId,
      discount: String(offer.discount),
      startDate: offer.startDate,
      endDate: offer.endDate
    })

    setFormError('')
    setSuccessMessage('')
    setShowForm(true)
  }

  const closeForm = () => {
    if (saving) return
    setShowForm(false)
    setEditingOffer(null)
    setForm(emptyForm)
    setFormError('')
  }

  const updateForm = event => {
    const { name, value } = event.target

    setForm(previous => ({
      ...previous,
      [name]: value
    }))

    setFormError('')
  }

  const handleSubmit = async event => {
    event.preventDefault()
    if (saving || !supplier) return

    setFormError('')

    if (!isApprovedSupplier) {
      setFormError('Your supplier account must be approved and active to manage offers.')
      return
    }

    const selectedProduct = availableProducts.find(
      product => product.id === form.productId
    )

    if (!selectedProduct) {
      setFormError('Please select a valid product.')
      return
    }

    const discount = Number(form.discount)

    if (
      !Number.isInteger(discount) ||
      discount < 1 ||
      discount > maxDiscountLimit
    ) {
      setFormError(`Enter a whole-number discount between 1% and ${maxDiscountLimit}%.`)
      return
    }

    if (!form.startDate || !form.endDate) {
      setFormError('Please select both start and end dates.')
      return
    }

    if (form.endDate < form.startDate) {
      setFormError('The end date cannot be earlier than the start date.')
      return
    }

    const duplicateOffer = offers.find(offer =>
      offer.productId === form.productId &&
      offer.id !== editingOffer?.id &&
      getOfferState(offer) !== 'Expired' &&
      offer.status !== 'suspended' &&
      !(form.endDate < offer.startDate || form.startDate > offer.endDate)
    )

    if (duplicateOffer) {
      setFormError(
        'This product already has an overlapping offer. Discount stacking is not allowed.'
      )
      return
    }

    setSaving(true)

    try {
      if (editingOffer) {
        const { error: updateError } = await supabase
          .from('offers')
          .update({
            product_id: selectedProduct.id,
            discount_percent: discount,
            start_date: form.startDate,
            end_date: form.endDate
          })
          .eq('id', editingOffer.id)
          .eq('supplier_id', supplier.id)

        if (updateError) throw updateError
        setSuccessMessage('Offer updated successfully.')
      } else {
        const { error: insertError } = await supabase
          .from('offers')
          .insert({
            supplier_id: supplier.id,
            product_id: selectedProduct.id,
            discount_percent: discount,
            start_date: form.startDate,
            end_date: form.endDate,
            status: 'published'
          })

        if (insertError) throw insertError
        setSuccessMessage('Offer published successfully.')
      }

      setShowForm(false)
      setEditingOffer(null)
      setForm(emptyForm)
      setLoading(true)
      setRefreshKey(previous => previous + 1)
    } catch (err) {
      console.error('Save offer error:', err)
      setFormError(err.message || 'Unable to save offer.')
    } finally {
      setSaving(false)
    }
  }

  const deleteOffer = async offerId => {
    if (!supplier || !isApprovedSupplier) {
      setLoadError('Your supplier account must be approved and active to remove offers.')
      return
    }

    const confirmed = window.confirm(
      'Are you sure you want to remove this offer? Normal product pricing will be restored.'
    )

    if (!confirmed) return

    try {
      const { error: deleteError } = await supabase
        .from('offers')
        .delete()
        .eq('id', offerId)
        .eq('supplier_id', supplier.id)

      if (deleteError) throw deleteError

      setOffers(previous =>
        previous.filter(offer => offer.id !== offerId)
      )

      setSuccessMessage('Offer removed and normal product pricing restored.')
    } catch (err) {
      console.error('Delete offer error:', err)
      setLoadError(err.message || 'Unable to remove offer.')
    }
  }

  const getDiscountedPrice = offer => {
    return Number(
      (offer.originalPrice * (1 - offer.discount / 100)).toFixed(2)
    )
  }

  return (
    <div className="supplier-offers-page">

      {/* PAGE HEADER */}

      <section className="supplier-offers-heading">

        <div>
          <span className="supplier-offers-eyebrow">
            STORE MANAGEMENT
          </span>

          <h2>Offers & Discounts</h2>

          <p>
            Create promotional offers and manage discounts on your products.
          </p>
        </div>

        <button
          type="button"
          className="supplier-offers-create-button"
          onClick={openCreateForm}
          disabled={loading || !isApprovedSupplier}
        >
          <span>＋</span>
          Create New Offer
        </button>

      </section>

      {/* SUMMARY */}

      <section className="supplier-offers-summary">

        <div className="supplier-offers-stat">
          <span>Total Offers</span>
          <strong>{offers.length}</strong>
          <small>All created offers</small>
        </div>

        <div className="supplier-offers-stat">
          <span>Active Offers</span>
          <strong className="offer-active-number">{activeCount}</strong>
          <small>Currently running</small>
        </div>

        <div className="supplier-offers-stat">
          <span>Scheduled</span>
          <strong className="offer-scheduled-number">
            {scheduledCount}
          </strong>
          <small>Starting soon</small>
        </div>

        <div className="supplier-offers-stat">
          <span>Expired</span>
          <strong className="offer-expired-number">{expiredCount}</strong>
          <small>Past offers</small>
        </div>

      </section>

      {/* OFFER GUIDELINES */}

      <div className="supplier-offers-info">
        <span className="supplier-offers-info-icon">i</span>

        <div>
          <strong>Offer guidelines</strong>
          <p>
            Only one offer can run on a product at a time. Offers automatically
            expire on their end date and normal product pricing resumes.
            Maximum allowed discount: {maxDiscountLimit}%.
          </p>
        </div>
      </div>

      {/* SUCCESS MESSAGE */}

      {successMessage && (
        <div className="supplier-offers-success" role="status">
          <span>✓</span>
          {successMessage}

          <button
            type="button"
            onClick={() => setSuccessMessage('')}
            aria-label="Dismiss message"
          >
            ×
          </button>
        </div>
      )}

      {/* PRODUCT CATALOGUE */}

      <section className="supplier-offers-panel">

        <div className="supplier-offers-panel-heading">

          <div>
            <h3>Products on Offer</h3>
            <p>
              View and manage promotional prices for your products.
            </p>
          </div>

          <span className="supplier-offers-count">
            {filteredOffers.length} Offers
          </span>

        </div>

        {/* SEARCH AND FILTERS */}

        <div className="supplier-offers-toolbar">

          <input
            type="search"
            placeholder="Search product offers..."
            value={search}
            onChange={event => setSearch(event.target.value)}
            aria-label="Search offers"
          />

          <div className="supplier-offers-filters">

            {['All', 'Active', 'Scheduled', 'Expired'].map(filter => (
              <button
                type="button"
                key={filter}
                className={activeFilter === filter ? 'active' : ''}
                onClick={() => setActiveFilter(filter)}
                aria-pressed={activeFilter === filter}
              >
                {filter}
              </button>
            ))}

          </div>

        </div>

        {/* LOADING / ERROR / PRODUCT CARDS */}

        {loading ? (
          <div className="supplier-offers-empty">
            <span>🌿</span>
            <h4>Loading offers...</h4>
            <p>Please wait while we fetch your store offers.</p>
          </div>
        ) : loadError ? (
          <div className="supplier-offers-empty">
            <span>⚠️</span>
            <h4>Unable to load offers</h4>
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
        ) : filteredOffers.length > 0 ? (

          <div className="supplier-offers-grid">

            {filteredOffers.map(offer => (

              <article
                className="supplier-offer-product-card"
                key={offer.id}
              >

                {/* PRODUCT IMAGE */}

                <div className="supplier-offer-image-container">

                  <img
                    src={offer.image}
                    alt={offer.product}
                    className="supplier-offer-product-image"
                    loading="lazy"
                    onError={event => {
                      event.currentTarget.onerror = null
                      event.currentTarget.src = '/placeholder-product.svg'
                    }}
                  />

                  <span className="supplier-offer-image-badge">
                    {offer.discount}% OFF
                  </span>

                </div>

                {/* PRODUCT DETAILS */}

                <div className="supplier-offer-card-details">

                  <span className="supplier-offer-category">
                    {offer.category}
                  </span>

                  <h4>{offer.product}</h4>

                  <div className="supplier-offer-card-pricing">

                    <strong>
                      {formatCurrency(getDiscountedPrice(offer))}
                    </strong>

                    <del>
                      {formatCurrency(offer.originalPrice)}
                    </del>

                  </div>

                  <div className="supplier-offer-saving">
                    You save {formatCurrency(
                      offer.originalPrice - getDiscountedPrice(offer)
                    )}
                  </div>

                  {/* OFFER VALIDITY */}

                  <div className="supplier-offer-validity">

                    <div>
                      <span>Starts</span>
                      <strong>{formatDate(offer.startDate)}</strong>
                    </div>

                    <div>
                      <span>Ends</span>
                      <strong>{formatDate(offer.endDate)}</strong>
                    </div>

                  </div>

                  {offer.adminNote && (
                    <p style={{ margin: '8px 0 0', fontSize: '12px', color: '#a52e28' }}>
                      Admin note: {offer.adminNote}
                    </p>
                  )}

                  {/* STATUS */}

                  <div className="supplier-offer-card-footer">

                    <span
                      className={`supplier-offer-status ${offer.currentStatus
                        .toLowerCase()
                        .replaceAll(' ', '-')}`}
                    >
                      {offer.currentStatus}
                    </span>

                    <div className="supplier-offer-action-buttons">

                      <button
                        type="button"
                        className="supplier-offer-edit-button"
                        onClick={() => openEditForm(offer)}
                        disabled={
                          !isApprovedSupplier ||
                          offer.currentStatus === 'Expired' ||
                          offer.status === 'suspended'
                        }
                      >
                        Edit
                      </button>

                      <button
                        type="button"
                        className="supplier-offer-delete-button"
                        onClick={() => deleteOffer(offer.id)}
                        disabled={!isApprovedSupplier}
                      >
                        Remove
                      </button>

                    </div>

                  </div>

                </div>

              </article>

            ))}

          </div>

        ) : (

          <div className="supplier-offers-empty">
            <span>◇</span>
            <h4>No offers found</h4>
            <p>
              {offers.length === 0
                ? 'You have not created any promotional offers yet.'
                : 'Try changing your search or status filter.'}
            </p>

            {offers.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearch('')
                  setActiveFilter('All')
                }}
              >
                Clear filters
              </button>
            )}
          </div>

        )}

      </section>

      {/* CREATE / EDIT MODAL */}

      {showForm && (

        <div
          className="supplier-offer-modal-overlay"
          onMouseDown={event => {
            if (event.target === event.currentTarget) closeForm()
          }}
        >

          <div
            className="supplier-offer-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="supplier-offer-modal-title"
          >

            <div className="supplier-offer-modal-heading">

              <div>
                <span>PRODUCT PROMOTION</span>

                <h3 id="supplier-offer-modal-title">
                  {editingOffer ? 'Edit Offer' : 'Create New Offer'}
                </h3>

                <p>
                  Set the discount and choose when your offer should run.
                </p>
              </div>

              <button
                type="button"
                onClick={closeForm}
                aria-label="Close offer form"
                disabled={saving}
              >
                ×
              </button>

            </div>

            <form onSubmit={handleSubmit}>

              <div className="supplier-offer-form-field">
                <label htmlFor="offer-product">
                  Select Product
                </label>

                <select
                  id="offer-product"
                  name="productId"
                  value={form.productId}
                  onChange={updateForm}
                  disabled={saving}
                  required
                >
                  <option value="">Choose a product</option>

                  {availableProducts.map(product => (
                    <option
                      key={product.id}
                      value={product.id}
                    >
                      {product.name} — {formatCurrency(product.price)}
                    </option>
                  ))}

                </select>
              </div>

              <div className="supplier-offer-form-field">
                <label htmlFor="offer-discount">
                  Discount Percentage
                </label>

                <div className="supplier-offer-discount-input">
                  <input
                    id="offer-discount"
                    type="number"
                    name="discount"
                    min="1"
                    max={maxDiscountLimit}
                    step="1"
                    placeholder="Enter discount"
                    value={form.discount}
                    onChange={updateForm}
                    disabled={saving}
                    required
                  />

                  <span>% OFF</span>
                </div>

                <small>
                  Maximum allowed discount set by admin: {maxDiscountLimit}%.
                </small>
              </div>

              <div className="supplier-offer-date-grid">

                <div className="supplier-offer-form-field">
                  <label htmlFor="offer-start">
                    Start Date
                  </label>

                  <input
                    id="offer-start"
                    type="date"
                    name="startDate"
                    value={form.startDate}
                    onChange={updateForm}
                    disabled={saving}
                    required
                  />
                </div>

                <div className="supplier-offer-form-field">
                  <label htmlFor="offer-end">
                    End Date
                  </label>

                  <input
                    id="offer-end"
                    type="date"
                    name="endDate"
                    value={form.endDate}
                    onChange={updateForm}
                    min={form.startDate || undefined}
                    disabled={saving}
                    required
                  />
                </div>

              </div>

              {form.productId && form.discount && (
                <div className="supplier-offer-preview">

                  <span>Discounted price preview</span>

                  <strong>
                    {formatCurrency(
                      Number(
                        (
                          (availableProducts.find(
                            product => product.id === form.productId
                          )?.price || 0) *
                          (1 - Number(form.discount) / 100)
                        ).toFixed(2)
                      )
                    )}
                  </strong>

                </div>
              )}

              {formError && (
                <div className="supplier-offer-form-error" role="alert">
                  {formError}
                </div>
              )}

              <div className="supplier-offer-form-footer">

                <button
                  type="button"
                  className="supplier-offer-cancel-button"
                  onClick={closeForm}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="supplier-offer-save-button"
                  disabled={saving}
                >
                  {saving
                    ? 'Saving...'
                    : editingOffer
                      ? 'Save Changes'
                      : 'Publish Offer'}
                </button>

              </div>

            </form>

          </div>

        </div>

      )}

    </div>
  )
}

export default Offers
