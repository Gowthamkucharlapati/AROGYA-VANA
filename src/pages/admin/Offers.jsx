import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../services/supabaseClient'

const getTodayIso = () => new Date().toISOString().slice(0, 10)

const computeOfferDisplayStatus = (offer) => {
  const dbStatus = (offer.dbStatus || 'published').toLowerCase()
  if (dbStatus === 'suspended') return 'Suspended'
  if (dbStatus === 'under_review') return 'Under Review'

  const today = getTodayIso()
  if (offer.endDate && offer.endDate < today) return 'Expired'
  if (offer.startDate && offer.startDate > today) return 'Scheduled'
  return 'Active'
}

const datesOverlap = (startA, endA, startB, endB) =>
  startA <= endB && startB <= endA

function Offers() {
  const [offers, setOffers] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [maxDiscount, setMaxDiscount] = useState(50)
  const [savingLimit, setSavingLimit] = useState(false)

  const [selectedOffer, setSelectedOffer] = useState(null)
  const [correctionId, setCorrectionId] = useState(null)
  const [correctionMessage, setCorrectionMessage] = useState('')
  const [updatingId, setUpdatingId] = useState(null)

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

    const loadOffers = async () => {
      setLoading(true)
      setLoadError('')

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
          throw new Error('Please sign in as an administrator to manage offers.')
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
          throw new Error('Administrator authorization is required to manage offers.')
        }

        const [offersRes, settingsRes] = await Promise.all([
          supabase
            .from('offers')
            .select(
              'id, supplier_id, product_id, discount_percent, start_date, end_date, status, admin_note, created_at, products(id, name, price), suppliers(id, business_name)'
            )
            .order('created_at', { ascending: false }),
          supabase
            .from('platform_settings')
            .select('max_offer_discount_percent')
            .eq('id', 'default')
            .maybeSingle(),
        ])

        if (offersRes.error) {
          throw new Error(offersRes.error.message || 'Unable to load offers.')
        }

        const mapped = (offersRes.data || []).map((row) => {
          const base = {
            id: row.id,
            productId: row.product_id,
            supplierId: row.supplier_id,
            product: row.products?.name || 'Product',
            productPrice: row.products?.price ?? null,
            supplier: row.suppliers?.business_name || 'Supplier',
            discount: Number(row.discount_percent || 0),
            startDate: row.start_date,
            endDate: row.end_date,
            dbStatus: row.status,
            adminNote: row.admin_note || '',
          }
          return {
            ...base,
            status: computeOfferDisplayStatus(base),
          }
        })

        if (!isMounted) return

        setOffers(mapped)
        if (settingsRes.data?.max_offer_discount_percent) {
          setMaxDiscount(Number(settingsRes.data.max_offer_discount_percent))
        }
      } catch (err) {
        if (isMounted) {
          setLoadError(err.message || 'Failed to load offers.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadOffers()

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

  const activeCount = offers.filter((o) => o.status === 'Active').length
  const scheduledCount = offers.filter((o) => o.status === 'Scheduled').length
  const reviewCount = offers.filter((o) => o.status === 'Under Review').length

  const hasOverlapForProduct = (targetOffer) => {
    const today = getTodayIso()
    return offers.some(
      (other) =>
        other.id !== targetOffer.id &&
        other.productId === targetOffer.productId &&
        other.dbStatus === 'published' &&
        other.endDate >= today &&
        datesOverlap(
          targetOffer.startDate,
          targetOffer.endDate,
          other.startDate,
          other.endDate
        )
    )
  }

  const filteredOffers = offers.filter((offer) => {
    const query = search.trim().toLowerCase()
    const matchesSearch =
      !query ||
      `${offer.id} ${offer.product} ${offer.supplier}`
        .toLowerCase()
        .includes(query)

    const matchesStatus =
      statusFilter === 'All' || offer.status === statusFilter

    return matchesSearch && matchesStatus
  })

  const requestCorrection = async (offer) => {
    const trimmed = correctionMessage.trim()
    if (!trimmed) {
      setActionError('Please enter a reason for requesting correction.')
      return
    }

    setUpdatingId(offer.id)
    setActionError('')
    setActionMessage('')

    try {
      const { error } = await supabase
        .from('offers')
        .update({
          status: 'under_review',
          admin_note: trimmed,
        })
        .eq('id', offer.id)

      if (error) {
        throw new Error(error.message || 'Unable to request correction.')
      }

      setCorrectionId(null)
      setCorrectionMessage('')
      showToast(`Correction requested for "${offer.product}" offer.`)
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setActionError(err.message || 'Failed to update offer.')
    } finally {
      setUpdatingId(null)
    }
  }

  const suspendOffer = async (offer) => {
    setUpdatingId(offer.id)
    setActionError('')
    setActionMessage('')

    try {
      const { error } = await supabase
        .from('offers')
        .update({
          status: 'suspended',
          admin_note: offer.adminNote || 'Suspended by administrator.',
        })
        .eq('id', offer.id)

      if (error) {
        throw new Error(error.message || 'Unable to suspend offer.')
      }

      showToast(`Offer for "${offer.product}" suspended.`)
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setActionError(err.message || 'Failed to suspend offer.')
    } finally {
      setUpdatingId(null)
    }
  }

  const publishOrRestoreOffer = async (offer) => {
    if (offer.discount > maxDiscount) {
      setActionError(
        `Cannot publish: ${offer.discount}% exceeds the platform maximum of ${maxDiscount}%.`
      )
      return
    }

    if (hasOverlapForProduct(offer)) {
      setActionError(
        `Cannot publish: "${offer.product}" already has an active or scheduled overlapping offer.`
      )
      return
    }

    setUpdatingId(offer.id)
    setActionError('')
    setActionMessage('')

    try {
      const { error } = await supabase
        .from('offers')
        .update({
          status: 'published',
          admin_note: null,
        })
        .eq('id', offer.id)

      if (error) {
        throw new Error(error.message || 'Unable to restore offer.')
      }

      showToast(`Offer for "${offer.product}" published.`)
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setActionError(err.message || 'Failed to restore offer.')
    } finally {
      setUpdatingId(null)
    }
  }

  const saveDiscountLimit = async (e) => {
    e.preventDefault()

    if (!Number.isInteger(maxDiscount) || maxDiscount < 1 || maxDiscount > 100) {
      setActionError('Enter a whole-number discount limit between 1 and 100.')
      return
    }

    setSavingLimit(true)
    setActionError('')
    setActionMessage('')

    try {
      const { error } = await supabase
        .from('platform_settings')
        .update({ max_offer_discount_percent: maxDiscount })
        .eq('id', 'default')

      if (error) {
        throw new Error(error.message || 'Unable to save discount limit.')
      }

      showToast(`Maximum permitted discount limit updated to ${maxDiscount}%.`)
    } catch (err) {
      setActionError(err.message || 'Failed to save discount limit.')
    } finally {
      setSavingLimit(false)
    }
  }

  if (loading && offers.length === 0) {
    return (
      <div className="page-container">
        <div className="page-heading">
          <div>
            <h2>Offers &amp; Promotions</h2>
            <p>Loading supplier offers and platform discount rules...</p>
          </div>
        </div>
        <div className="data-section">
          <p className="no-suppliers">Fetching offers from database...</p>
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="page-container">
        <div className="page-heading">
          <div>
            <h2>Offers &amp; Promotions</h2>
            <p>Monitor supplier-created offers and enforce marketplace rules.</p>
          </div>
        </div>
        <div className="data-section">
          <p className="no-suppliers" role="alert">
            {loadError}
          </p>
          <button
            type="button"
            className="approve-button"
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
          <h2>Offers &amp; Promotions</h2>
          <p>Monitor supplier-created offers and enforce marketplace rules.</p>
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
          <span>Total Offers</span>
          <h3>{offers.length}</h3>
        </div>

        <div className="summary-card">
          <span>Active Offers</span>
          <h3>{activeCount}</h3>
        </div>

        <div className="summary-card">
          <span>Scheduled Offers</span>
          <h3>{scheduledCount}</h3>
        </div>

        <div className="summary-card">
          <span>Under Review</span>
          <h3>{reviewCount}</h3>
        </div>
      </div>

      {actionMessage && (
        <p
          className="status approved"
          style={{ display: 'inline-block', marginBottom: '14px' }}
          role="status"
        >
          {actionMessage}
        </p>
      )}

      {actionError && (
        <p
          className="status suspended"
          style={{ display: 'inline-block', marginBottom: '14px' }}
          role="alert"
        >
          {actionError}
        </p>
      )}

      <div className="data-section offer-rules">
        <h3>Offer Rules</h3>
        <p>
          Suppliers create their own discounts. Admin defines the maximum
          permitted discount and monitors compliance.
        </p>

        <form className="offer-limit-form" onSubmit={saveDiscountLimit}>
          <label htmlFor="max-discount">
            Maximum permitted discount (%)
          </label>

          <input
            id="max-discount"
            className="search-input"
            type="number"
            min="1"
            max="100"
            value={maxDiscount}
            onChange={(e) => setMaxDiscount(Number(e.target.value))}
            disabled={savingLimit}
          />

          <button
            type="submit"
            className="approve-button"
            disabled={savingLimit}
          >
            {savingLimit ? 'Saving...' : 'Save Limit'}
          </button>
        </form>

        <p className="offer-rule-note">
          No discount stacking. Overlapping offers for the same product are
          prevented, and expired offers automatically return to normal pricing.
        </p>
      </div>

      <div className="data-section">
        <h3>Supplier Offers</h3>

        <input
          className="search-input"
          type="text"
          placeholder="Search offer, product or supplier..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search offers"
        />

        <div className="inventory-filters">
          {[
            'All',
            'Active',
            'Scheduled',
            'Expired',
            'Under Review',
            'Suspended',
          ].map((status) => (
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

        {filteredOffers.length === 0 ? (
          <p className="no-suppliers">
            {offers.length === 0
              ? 'No supplier offers have been created yet.'
              : 'No offers match your search or status filter.'}
          </p>
        ) : (
          <div className="supplier-list">
            {filteredOffers.map((offer) => {
              const isBusy = updatingId === offer.id
              const overlaps =
                offer.status !== 'Expired' && hasOverlapForProduct(offer)

              return (
                <div className="supplier-card" key={offer.id}>
                  <div className="supplier-info">
                    <h4>{offer.product}</h4>
                    <p>Offer ID: {offer.id}</p>
                    <p>Supplier: {offer.supplier}</p>
                    <p>Discount: {offer.discount}%</p>
                    <p>Start Date: {offer.startDate}</p>
                    <p>End Date: {offer.endDate}</p>

                    <span
                      className={`status ${
                        offer.status === 'Active'
                          ? 'approved'
                          : offer.status === 'Under Review' ||
                              offer.status === 'Scheduled'
                            ? 'pending'
                            : 'suspended'
                      }`}
                    >
                      {offer.status}
                    </span>

                    {offer.discount > maxDiscount && (
                      <p className="offer-warning">
                        Discount exceeds the current permitted limit ({maxDiscount}%).
                      </p>
                    )}

                    {overlaps && (
                      <p className="offer-warning">
                        Overlaps with another active/scheduled offer on this product.
                      </p>
                    )}
                  </div>

                  <div className="supplier-actions">
                    <button
                      type="button"
                      className="view-button"
                      onClick={() =>
                        setSelectedOffer(
                          selectedOffer?.id === offer.id ? null : offer
                        )
                      }
                    >
                      {selectedOffer?.id === offer.id
                        ? 'Hide Details'
                        : 'View Details'}
                    </button>

                    {(offer.status === 'Suspended' ||
                      offer.status === 'Under Review') && (
                      <button
                        type="button"
                        className="approve-button"
                        disabled={isBusy}
                        onClick={() => publishOrRestoreOffer(offer)}
                      >
                        {isBusy
                          ? 'Updating...'
                          : offer.status === 'Suspended'
                            ? 'Unsuspend'
                            : 'Approve'}
                      </button>
                    )}

                    {offer.status !== 'Expired' &&
                      offer.status !== 'Suspended' && (
                        <>
                          <button
                            type="button"
                            className="reject-button"
                            disabled={isBusy}
                            onClick={() => {
                              setCorrectionId(offer.id)
                              setCorrectionMessage(offer.adminNote || '')
                            }}
                          >
                            Request Correction
                          </button>

                          <button
                            type="button"
                            className="suspend-button"
                            disabled={isBusy}
                            onClick={() => suspendOffer(offer)}
                          >
                            {isBusy ? 'Updating...' : 'Suspend'}
                          </button>
                        </>
                      )}
                  </div>

                  {correctionId === offer.id && (
                    <div className="offer-correction">
                      <label htmlFor={`correction-${offer.id}`}>
                        Reason for correction
                      </label>

                      <textarea
                        id={`correction-${offer.id}`}
                        className="search-input"
                        rows="3"
                        value={correctionMessage}
                        onChange={(e) => setCorrectionMessage(e.target.value)}
                        placeholder="Explain what needs to be corrected..."
                        disabled={isBusy}
                      />

                      <div className="community-form-actions">
                        <button
                          type="button"
                          className="approve-button"
                          disabled={isBusy}
                          onClick={() => requestCorrection(offer)}
                        >
                          {isBusy ? 'Sending...' : 'Send Request'}
                        </button>

                        <button
                          type="button"
                          className="reject-button"
                          disabled={isBusy}
                          onClick={() => setCorrectionId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {selectedOffer?.id === offer.id && (
                    <div className="inventory-details">
                      <h4>Offer Details</h4>
                      <p>Offer ID: {offer.id}</p>
                      <p>Product: {offer.product}</p>
                      <p>Supplier: {offer.supplier}</p>
                      <p>Discount: {offer.discount}%</p>
                      <p>Status: {offer.status}</p>
                      <p>Start: {offer.startDate}</p>
                      <p>End: {offer.endDate}</p>
                      {offer.adminNote && (
                        <p>Admin Note: {offer.adminNote}</p>
                      )}
                      <p>Created and managed by the supplier.</p>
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

export default Offers
