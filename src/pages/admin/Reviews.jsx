import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../services/supabaseClient'
import '../../styles/Admin/Reviews.css'

const ratingOptions = [
  { value: 'All', label: 'All Ratings' },
  { value: '5', label: '5 Stars' },
  { value: '4', label: '4 Stars' },
  { value: '3', label: '3 Stars' },
  { value: '2', label: '2 Stars' },
  { value: '1', label: '1 Star' },
]

const statusOptions = [
  { value: 'All', label: 'All Statuses' },
  { value: 'Published', label: 'Published' },
  { value: 'Reported', label: 'Reported' },
  { value: 'Under Review', label: 'Under Review' },
  { value: 'Hidden', label: 'Hidden' },
  { value: 'Removed', label: 'Removed' },
  { value: 'Dismissed', label: 'Dismissed' },
]

const formatStatusLabel = (status) => {
  switch ((status || '').toLowerCase()) {
    case 'reported':
      return 'Reported'
    case 'under_review':
      return 'Under Review'
    case 'hidden':
      return 'Hidden'
    case 'removed':
      return 'Removed'
    case 'dismissed':
      return 'Dismissed'
    case 'published':
    default:
      return 'Published'
  }
}

const toDbReviewStatus = (label) => {
  switch (label) {
    case 'Reported':
      return 'reported'
    case 'Under Review':
      return 'under_review'
    case 'Hidden':
      return 'hidden'
    case 'Removed':
      return 'removed'
    case 'Dismissed':
      return 'dismissed'
    case 'Published':
    default:
      return 'published'
  }
}

const formatDateTime = (dateValue) => {
  if (!dateValue) return '—'
  const date = new Date(dateValue)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

const formatHistoryEntry = (entry) => {
  if (typeof entry === 'string') return entry
  if (entry && typeof entry === 'object') {
    const label = formatStatusLabel(entry.status)
    const when = entry.moderated_at ? ` (${formatDateTime(entry.moderated_at)})` : ''
    return `${label}: ${entry.reason || 'Moderated by admin'}${when}`
  }
  return ''
}

function ReviewsFilterDropdown({ value, onChange, options, label }) {
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef(null)

  const selectedOption =
    options.find((option) => option.value === value) || options[0]

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target)
      ) {
        setIsOpen(false)
      }
    }

    const handleEscape = (event) => {
      if (event.key === 'Escape') setIsOpen(false)
    }

    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('touchstart', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('touchstart', handleOutsideClick)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [])

  return (
    <div className="reviews-filter-dropdown" ref={dropdownRef}>
      <button
        type="button"
        className={`reviews-filter-trigger ${isOpen ? 'open' : ''}`}
        onClick={() => setIsOpen((previous) => !previous)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
      >
        <span>{selectedOption.label}</span>

        <span className={`reviews-filter-arrow ${isOpen ? 'rotated' : ''}`}>
          ▼
        </span>
      </button>

      {isOpen && (
        <div
          className="reviews-filter-menu"
          role="listbox"
          aria-label={label}
        >
          {options.map((option) => {
            const isSelected = value === option.value

            return (
              <button
                type="button"
                key={option.value}
                role="option"
                aria-selected={isSelected}
                className={`reviews-filter-option ${
                  isSelected ? 'selected' : ''
                }`}
                onClick={() => {
                  onChange(option.value)
                  setIsOpen(false)
                }}
              >
                <span>{option.label}</span>

                {isSelected && (
                  <span className="reviews-filter-check">✓</span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Reviews() {
  const [currentUser, setCurrentUser] = useState(null)
  const [reviews, setReviews] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [search, setSearch] = useState('')
  const [ratingFilter, setRatingFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [selectedReviewId, setSelectedReviewId] = useState(null)
  const [actionReason, setActionReason] = useState('')
  const [moderating, setModerating] = useState(false)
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

    const loadReviews = async () => {
      setLoading(true)
      setLoadError('')

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
          throw new Error('Please sign in as an administrator to moderate reviews.')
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
          throw new Error('Administrator authorization is required to moderate reviews.')
        }

        const { data, error } = await supabase
          .from('reviews')
          .select(
            'id, customer_id, product_id, rating, review_text, status, is_verified_purchase, is_reported, report_reason, supplier_reply, moderation_history, created_at, products(id, name, suppliers(id, business_name)), profiles(id, full_name)'
          )
          .order('created_at', { ascending: false })

        if (error) {
          throw new Error(error.message || 'Unable to load customer reviews.')
        }

        const mapped = (data || []).map((row) => ({
          id: row.id,
          customer: row.profiles?.full_name || row.reviewer_name || 'Customer',
          product: row.products?.name || 'Product',
          supplier: row.products?.suppliers?.business_name || 'Supplier',
          rating: Number(row.rating || 0),
          date: formatDateTime(row.created_at),
          review: row.review_text || 'No written feedback provided.',
          status: formatStatusLabel(row.status),
          rawStatus: (row.status || 'published').toLowerCase(),
          verified: Boolean(row.is_verified_purchase),
          reported: Boolean(row.is_reported),
          reportReason: row.report_reason || '',
          supplierReply: row.supplier_reply || '',
          rawHistory: Array.isArray(row.moderation_history)
            ? row.moderation_history
            : [],
        }))

        if (!isMounted) return

        setCurrentUser(user)
        setReviews(mapped)
      } catch (err) {
        if (isMounted) {
          setLoadError(err.message || 'Failed to load reviews.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadReviews()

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

  const selectedReview =
    reviews.find((item) => item.id === selectedReviewId) || null

  const filteredReviews = reviews.filter((review) => {
    const searchText = search.trim().toLowerCase()

    const matchesSearch =
      !searchText ||
      review.id.toLowerCase().includes(searchText) ||
      review.customer.toLowerCase().includes(searchText) ||
      review.product.toLowerCase().includes(searchText) ||
      review.supplier.toLowerCase().includes(searchText) ||
      review.review.toLowerCase().includes(searchText)

    const matchesRating =
      ratingFilter === 'All' || review.rating === Number(ratingFilter)

    const matchesStatus =
      statusFilter === 'All' || review.status === statusFilter

    return matchesSearch && matchesRating && matchesStatus
  })

  const publishedCount = reviews.filter(
    (review) => review.status === 'Published'
  ).length

  const reportedCount = reviews.filter((review) => review.reported).length

  const underReviewCount = reviews.filter(
    (review) => review.status === 'Under Review'
  ).length

  const hiddenCount = reviews.filter(
    (review) => review.status === 'Hidden'
  ).length

  const averageRating = reviews.length
    ? (
        reviews.reduce((total, review) => total + review.rating, 0) /
        reviews.length
      ).toFixed(1)
    : '0.0'

  const handleAction = async (newStatusLabel) => {
    if (!selectedReview) return

    const trimmedReason = actionReason.trim()
    if (!trimmedReason) {
      setActionError('Please enter a reason for this moderation action.')
      return
    }

    const dbStatus = toDbReviewStatus(newStatusLabel)
    const nextHistory = [
      ...selectedReview.rawHistory,
      {
        status: dbStatus,
        reason: trimmedReason,
        moderated_by: currentUser?.id || null,
        moderated_at: new Date().toISOString(),
      },
    ]

    setModerating(true)
    setActionError('')
    setActionMessage('')

    try {
      const clearReportFlag = dbStatus === 'dismissed' || dbStatus === 'published'
      const { error } = await supabase
        .from('reviews')
        .update({
          status: dbStatus,
          is_reported: clearReportFlag ? false : selectedReview.reported,
          moderation_history: nextHistory,
        })
        .eq('id', selectedReview.id)

      if (error) {
        throw new Error(error.message || 'Unable to update review status.')
      }

      setActionReason('')
      showToast(`Review moderation updated to ${newStatusLabel}.`)
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setActionError(err.message || 'Failed to update review moderation.')
    } finally {
      setModerating(false)
    }
  }

  if (loading && reviews.length === 0) {
    return (
      <div className="reviews-page">
        <div className="page-heading">
          <div>
            <h2>Reviews Management</h2>
            <p>Loading customer product reviews...</p>
          </div>
        </div>
        <div className="reviews-list">
          <p className="reviews-empty">Fetching reviews from database...</p>
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="reviews-page">
        <div className="page-heading">
          <div>
            <h2>Reviews Management</h2>
            <p>Monitor customer feedback and manage reported reviews</p>
          </div>
        </div>
        <div className="reviews-list">
          <p className="reviews-empty" role="alert">
            {loadError}
          </p>
          <button
            type="button"
            className="review-view-button"
            onClick={() => setRefreshKey((prev) => prev + 1)}
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="reviews-page">
      <div className="page-heading">
        <div>
          <h2>Reviews Management</h2>
          <p>Monitor customer feedback and manage reported reviews</p>
        </div>
        <button
          type="button"
          className="review-view-button"
          onClick={() => setRefreshKey((prev) => prev + 1)}
          disabled={loading}
        >
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      <div className="reviews-summary">
        <div className="reviews-summary-card">
          <span>Total Reviews</span>
          <h3>{reviews.length}</h3>
        </div>

        <div className="reviews-summary-card">
          <span>Published</span>
          <h3>{publishedCount}</h3>
        </div>

        <div className="reviews-summary-card">
          <span>Reported</span>
          <h3>{reportedCount}</h3>
        </div>

        <div className="reviews-summary-card">
          <span>Under Review</span>
          <h3>{underReviewCount}</h3>
        </div>

        <div className="reviews-summary-card">
          <span>Hidden</span>
          <h3>{hiddenCount}</h3>
        </div>

        <div className="reviews-summary-card">
          <span>Average Rating</span>
          <h3>{averageRating} / 5</h3>
        </div>
      </div>

      {actionMessage && (
        <p
          className="review-status review-status-published"
          style={{ display: 'inline-block', marginBottom: '12px' }}
          role="status"
        >
          {actionMessage}
        </p>
      )}

      <div className="reviews-filters">
        <input
          type="text"
          placeholder="Search review, customer, product or supplier..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search reviews"
        />

        <ReviewsFilterDropdown
          value={ratingFilter}
          onChange={setRatingFilter}
          options={ratingOptions}
          label="Filter by rating"
        />

        <ReviewsFilterDropdown
          value={statusFilter}
          onChange={setStatusFilter}
          options={statusOptions}
          label="Filter by review status"
        />
      </div>

      <div className="reviews-list">
        <h3>Customer Reviews</h3>

        {filteredReviews.length === 0 ? (
          <p className="reviews-empty">
            {reviews.length === 0
              ? 'No customer reviews submitted yet.'
              : 'No reviews match your search or filters.'}
          </p>
        ) : (
          filteredReviews.map((review) => (
            <div className="review-item" key={review.id}>
              <div className="review-main">
                <div className="review-title-row">
                  <strong>{review.product}</strong>
                  <span className="review-id">{review.id}</span>
                </div>

                <p className="review-customer">
                  {review.customer} · {review.supplier}
                </p>

                <div className="review-rating">
                  {'★'.repeat(review.rating)}
                  {'☆'.repeat(5 - review.rating)}
                  <span>{review.rating}/5</span>
                </div>

                <p className="review-text">{review.review}</p>

                <div className="review-meta">
                  <span>{review.date}</span>

                  <span className="review-verified">
                    {review.verified ? 'Verified Purchase' : 'Not Verified'}
                  </span>

                  <span
                    className={`review-status review-status-${review.status
                      .toLowerCase()
                      .replaceAll(' ', '-')}`}
                  >
                    {review.status}
                  </span>

                  {review.reported && (
                    <span className="review-reported">Reported</span>
                  )}
                </div>
              </div>

              <button
                type="button"
                className="review-view-button"
                onClick={() => {
                  setSelectedReviewId(review.id)
                  setActionReason('')
                  setActionError('')
                }}
              >
                View Details
              </button>
            </div>
          ))
        )}
      </div>

      {selectedReview && (
        <div className="review-detail-panel">
          <div className="review-detail-header">
            <div>
              <h3>Review Details</h3>
              <p>{selectedReview.id}</p>
            </div>

            <button
              type="button"
              className="review-close-button"
              onClick={() => {
                setSelectedReviewId(null)
                setActionError('')
              }}
            >
              Close
            </button>
          </div>

          <div className="review-detail-grid">
            <p>
              <strong>Customer:</strong> {selectedReview.customer}
            </p>
            <p>
              <strong>Product:</strong> {selectedReview.product}
            </p>
            <p>
              <strong>Supplier:</strong> {selectedReview.supplier}
            </p>
            <p>
              <strong>Date:</strong> {selectedReview.date}
            </p>
            <p>
              <strong>Rating:</strong> {selectedReview.rating} / 5
            </p>
            <p>
              <strong>Purchase:</strong>{' '}
              {selectedReview.verified ? 'Verified' : 'Not Verified'}
            </p>
            <p>
              <strong>Status:</strong> {selectedReview.status}
            </p>
            <p>
              <strong>Reported:</strong>{' '}
              {selectedReview.reported ? 'Yes' : 'No'}
            </p>
          </div>

          <div className="review-detail-content">
            <h4>Customer Review</h4>
            <p>{selectedReview.review}</p>
          </div>

          {selectedReview.supplierReply && (
            <div className="review-detail-content">
              <h4>Supplier Reply</h4>
              <p>{selectedReview.supplierReply}</p>
            </div>
          )}

          {selectedReview.reported && (
            <div className="review-report-box">
              <h4>Report Information</h4>
              <p>
                {selectedReview.reportReason || 'No report reason provided.'}
              </p>
            </div>
          )}

          <div className="review-moderation">
            <h4>Moderation Action</h4>

            <label htmlFor="review-moderation-reason">Reason for action</label>

            <textarea
              id="review-moderation-reason"
              rows="3"
              placeholder="Enter the reason for your moderation decision..."
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              disabled={moderating}
            />

            {actionError && (
              <p style={{ color: '#a33b32', fontSize: '12px' }} role="alert">
                {actionError}
              </p>
            )}

            <div className="review-action-buttons">
              <button
                type="button"
                className="review-action-button review-action-investigate"
                disabled={moderating}
                onClick={() => handleAction('Under Review')}
              >
                Request Investigation
              </button>

              <button
                type="button"
                className="review-action-button review-action-publish"
                disabled={moderating}
                onClick={() => handleAction('Published')}
              >
                Keep / Publish
              </button>

              <button
                type="button"
                className="review-action-button review-action-hide"
                disabled={moderating}
                onClick={() => handleAction('Hidden')}
              >
                Hide Review
              </button>

              <button
                type="button"
                className="review-action-button review-action-remove"
                disabled={moderating}
                onClick={() => handleAction('Removed')}
              >
                Remove Review
              </button>

              <button
                type="button"
                className="review-action-button review-action-dismiss"
                disabled={moderating}
                onClick={() => handleAction('Dismissed')}
              >
                Dismiss Report
              </button>
            </div>
          </div>

          <div className="review-history">
            <h4>Moderation History</h4>

            {selectedReview.rawHistory.length === 0 ? (
              <p>No moderation actions recorded yet.</p>
            ) : (
              selectedReview.rawHistory.map((entry, index) => (
                <p key={index}>• {formatHistoryEntry(entry)}</p>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default Reviews
