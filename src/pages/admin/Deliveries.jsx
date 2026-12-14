import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../services/supabaseClient'
import '../../styles/Admin/Deliveries.css'

const deliveryFilters = [
  'All Deliveries',
  'Awaiting Pickup',
  'Out for Delivery',
  'Delivered',
  'Delivery Failed',
  'Issue Reported',
]

const formatDateTime = (dateValue) => {
  if (!dateValue) return '—'
  const date = new Date(dateValue)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const mapDeliveryStatus = (status) => {
  switch ((status || '').toLowerCase()) {
    case 'pending':
      return 'Pending'
    case 'accepted':
      return 'Accepted'
    case 'packing':
      return 'Packing'
    case 'ready_for_pickup':
      return 'Ready for Pickup'
    case 'picked_up':
      return 'Picked Up'
    case 'out_for_delivery':
      return 'Out for Delivery'
    case 'delivered':
      return 'Delivered'
    case 'failed':
      return 'Delivery Failed'
    case 'issue_reported':
      return 'Issue Reported'
    default:
      return status || 'Pending'
  }
}

const matchesDeliveryFilterGroup = (rawStatus, filterValue) => {
  if (filterValue === 'All') return true
  const s = (rawStatus || '').toLowerCase()
  if (filterValue === 'Awaiting Pickup') {
    return ['pending', 'accepted', 'packing', 'ready_for_pickup', 'picked_up'].includes(s)
  }
  if (filterValue === 'Out for Delivery') {
    return s === 'out_for_delivery'
  }
  if (filterValue === 'Delivered') {
    return s === 'delivered'
  }
  if (filterValue === 'Delivery Failed') {
    return s === 'failed'
  }
  if (filterValue === 'Issue Reported') {
    return s === 'issue_reported'
  }
  return true
}

const formatAddress = (addr) => {
  if (!addr) return 'Address not available'
  const parts = [
    addr.house,
    addr.street,
    addr.address,
    addr.area,
    addr.city,
    addr.state,
    addr.pincode,
  ].filter(Boolean)
  return parts.join(', ') || 'Address not available'
}

function Deliveries() {
  const [deliveries, setDeliveries] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All')
  const [selectedDelivery, setSelectedDelivery] = useState(null)
  const [filterOpen, setFilterOpen] = useState(false)

  const [issueDraft, setIssueDraft] = useState('')
  const [showIssueForm, setShowIssueForm] = useState(false)
  const [savingIssue, setSavingIssue] = useState(false)
  const [actionMessage, setActionMessage] = useState('')
  const [actionError, setActionError] = useState('')

  const dropdownRef = useRef(null)
  const toastTimerRef = useRef(null)

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

  // Close dropdown when clicking outside or pressing Escape.
  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target)
      ) {
        setFilterOpen(false)
      }
    }

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setFilterOpen(false)
      }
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

  useEffect(() => {
    let isMounted = true

    const loadDeliveries = async () => {
      setLoading(true)
      setLoadError('')

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
          throw new Error('Please sign in as an administrator to view deliveries.')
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
          throw new Error('Administrator authorization is required to view deliveries.')
        }

        const { data: deliveryRows, error: deliveriesError } = await supabase
          .from('deliveries')
          .select(
            'id, order_id, supplier_id, community_id, status, delivery_partner_name, delivery_partner_phone, tracking_notes, issue_notes, estimated_delivery_at, delivered_at, created_at, updated_at'
          )
          .order('created_at', { ascending: false })

        if (deliveriesError) {
          throw new Error(deliveriesError.message || 'Unable to load deliveries.')
        }

        const baseDeliveries = deliveryRows || []
        if (baseDeliveries.length === 0) {
          if (isMounted) setDeliveries([])
          return
        }

        const orderIds = [...new Set(baseDeliveries.map((d) => d.order_id).filter(Boolean))]
        const supplierIds = [...new Set(baseDeliveries.map((d) => d.supplier_id).filter(Boolean))]
        const communityIds = [...new Set(baseDeliveries.map((d) => d.community_id).filter(Boolean))]

        const [ordersRes, suppliersRes, communitiesRes] = await Promise.all([
          orderIds.length > 0
            ? supabase
                .from('orders')
                .select(
                  'id, order_number, customer_id, address_id, status, delivery_instructions, scheduled_delivery_date, scheduled_delivery_slot, created_at'
                )
                .in('id', orderIds)
            : Promise.resolve({ data: [], error: null }),
          supplierIds.length > 0
            ? supabase
                .from('suppliers')
                .select('id, business_name')
                .in('id', supplierIds)
            : Promise.resolve({ data: [], error: null }),
          communityIds.length > 0
            ? supabase
                .from('communities')
                .select('id, name, area, city')
                .in('id', communityIds)
            : Promise.resolve({ data: [], error: null }),
        ])

        const orderRows = ordersRes.data || []
        const customerIds = [...new Set(orderRows.map((o) => o.customer_id).filter(Boolean))]
        const addressIds = [...new Set(orderRows.map((o) => o.address_id).filter(Boolean))]

        const [profilesRes, addressesRes] = await Promise.all([
          customerIds.length > 0
            ? supabase.from('profiles').select('id, full_name, phone').in('id', customerIds)
            : Promise.resolve({ data: [], error: null }),
          addressIds.length > 0
            ? supabase
                .from('customer_addresses')
                .select('id, full_name, phone, house, street, address, area, city, state, pincode')
                .in('id', addressIds)
            : Promise.resolve({ data: [], error: null }),
        ])

        const orderMap = orderRows.reduce((acc, o) => {
          acc[o.id] = o
          return acc
        }, {})

        const supplierMap = (suppliersRes.data || []).reduce((acc, s) => {
          acc[s.id] = s.business_name
          return acc
        }, {})

        const communityMap = (communitiesRes.data || []).reduce((acc, c) => {
          acc[c.id] = c.name
          return acc
        }, {})

        const profileMap = (profilesRes.data || []).reduce((acc, p) => {
          acc[p.id] = p
          return acc
        }, {})

        const addressMap = (addressesRes.data || []).reduce((acc, a) => {
          acc[a.id] = a
          return acc
        }, {})

        const enriched = baseDeliveries.map((del) => {
          const order = orderMap[del.order_id]
          const profile = order ? profileMap[order.customer_id] : null
          const addr = order ? addressMap[order.address_id] : null
          const partnerDisplay = del.delivery_partner_name
            ? del.delivery_partner_phone
              ? `${del.delivery_partner_name} (${del.delivery_partner_phone})`
              : del.delivery_partner_name
            : 'Not Assigned'

          return {
            id: del.id,
            orderId: order?.order_number || del.order_id,
            orderStatus: order?.status || '—',
            customer: addr?.full_name || profile?.full_name || 'Customer',
            phone: addr?.phone || profile?.phone || 'Not provided',
            supplier: supplierMap[del.supplier_id] || 'Supplier',
            community:
              communityMap[del.community_id] ||
              addr?.area ||
              addr?.city ||
              'Not specified',
            partner: partnerDisplay,
            rawStatus: del.status,
            status: mapDeliveryStatus(del.status),
            address: formatAddress(addr),
            date: formatDateTime(del.created_at),
            estimatedAt: formatDateTime(del.estimated_delivery_at),
            deliveredAt: formatDateTime(del.delivered_at),
            updatedAt: formatDateTime(del.updated_at),
            instructions: order?.delivery_instructions || 'None',
            trackingNotes: del.tracking_notes || '',
            issue: del.issue_notes || '',
          }
        })

        if (isMounted) {
          setDeliveries(enriched)
        }
      } catch (err) {
        if (isMounted) {
          setLoadError(err.message || 'Failed to load deliveries.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadDeliveries()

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

  const handleSaveIssue = async (event) => {
    event.preventDefault()
    if (!selectedDelivery) return

    const trimmedIssue = issueDraft.trim()
    if (!trimmedIssue) {
      setActionError('Please enter an issue description before saving.')
      return
    }

    setSavingIssue(true)
    setActionError('')
    setActionMessage('')

    try {
      const canFlagIssueStatus = !['delivered', 'failed'].includes(
        (selectedDelivery.rawStatus || '').toLowerCase()
      )

      const payload = {
        issue_notes: trimmedIssue,
      }
      if (canFlagIssueStatus) {
        payload.status = 'issue_reported'
      }

      const { error } = await supabase
        .from('deliveries')
        .update(payload)
        .eq('id', selectedDelivery.id)

      if (error) {
        throw new Error(error.message || 'Unable to save delivery issue note.')
      }

      setShowIssueForm(false)
      setIssueDraft('')
      setSelectedDelivery(null)
      showToast(`Delivery issue recorded for ${selectedDelivery.orderId}.`)
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setActionError(err.message || 'Failed to record delivery issue.')
    } finally {
      setSavingIssue(false)
    }
  }

  const filteredDeliveries = deliveries.filter((delivery) => {
    const query = search.trim().toLowerCase()
    const matchesSearch =
      !query ||
      [
        delivery.id,
        delivery.orderId,
        delivery.customer,
        delivery.supplier,
        delivery.community,
        delivery.partner,
      ].some((value) => (value || '').toLowerCase().includes(query))

    const matchesFilter = matchesDeliveryFilterGroup(delivery.rawStatus, filter)

    return matchesSearch && matchesFilter
  })

  const counts = {
    total: deliveries.length,
    pickup: deliveries.filter((d) =>
      matchesDeliveryFilterGroup(d.rawStatus, 'Awaiting Pickup')
    ).length,
    transit: deliveries.filter((d) => d.rawStatus === 'out_for_delivery').length,
    delivered: deliveries.filter((d) => d.rawStatus === 'delivered').length,
    issues: deliveries.filter((d) =>
      ['failed', 'issue_reported'].includes(d.rawStatus)
    ).length,
  }

  const selectedFilterLabel =
    filter === 'All' ? 'All Deliveries' : filter

  if (loading && deliveries.length === 0) {
    return (
      <div className="page-container">
        <div className="page-heading">
          <div>
            <h2>Deliveries Management</h2>
            <p>Loading delivery records across all suppliers...</p>
          </div>
        </div>
        <div className="data-section">
          <p className="no-suppliers">Fetching deliveries from database...</p>
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="page-container">
        <div className="page-heading">
          <div>
            <h2>Deliveries Management</h2>
            <p>Monitor deliveries across all communities.</p>
          </div>
        </div>
        <div className="data-section">
          <p className="no-suppliers" role="alert">
            {loadError}
          </p>
          <button
            type="button"
            className="view-button"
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
      {/* PAGE HEADING */}
      <div className="page-heading">
        <div>
          <h2>Deliveries Management</h2>
          <p>Monitor deliveries across all communities and suppliers.</p>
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

      {/* SUMMARY CARDS */}
      <div className="customer-summary">
        <div className="summary-card">
          <span>Total Deliveries</span>
          <h3>{counts.total}</h3>
        </div>

        <div className="summary-card">
          <span>Awaiting / Preparing</span>
          <h3>{counts.pickup}</h3>
        </div>

        <div className="summary-card">
          <span>Out for Delivery</span>
          <h3>{counts.transit}</h3>
        </div>

        <div className="summary-card">
          <span>Delivered</span>
          <h3>{counts.delivered}</h3>
        </div>

        <div className="summary-card">
          <span>Delivery Issues</span>
          <h3>{counts.issues}</h3>
        </div>
      </div>

      {actionMessage && (
        <p className="status status-active" style={{ marginBottom: '16px' }} role="status">
          {actionMessage}
        </p>
      )}

      {/* SEARCH AND FILTER */}
      <div className="data-section">
        <div className="delivery-filters">
          <input
            className="search-input"
            type="text"
            placeholder="Search delivery, order number, customer, supplier..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search deliveries"
          />

          {/* CUSTOM STATUS DROPDOWN */}
          <div className="delivery-filter-dropdown" ref={dropdownRef}>
            <button
              type="button"
              className={`delivery-filter-trigger ${filterOpen ? 'open' : ''}`}
              onClick={() => setFilterOpen((previous) => !previous)}
              aria-expanded={filterOpen}
              aria-haspopup="listbox"
            >
              <span>{selectedFilterLabel}</span>
              <span
                className={`delivery-filter-arrow ${
                  filterOpen ? 'rotated' : ''
                }`}
              >
                ▼
              </span>
            </button>

            {filterOpen && (
              <div
                className="delivery-filter-menu"
                role="listbox"
                aria-label="Filter deliveries by status"
              >
                {deliveryFilters.map((status) => {
                  const value = status === 'All Deliveries' ? 'All' : status
                  const isSelected = filter === value

                  return (
                    <button
                      type="button"
                      key={status}
                      role="option"
                      aria-selected={isSelected}
                      className={`delivery-filter-option ${
                        isSelected ? 'selected' : ''
                      }`}
                      onClick={() => {
                        setFilter(value)
                        setFilterOpen(false)
                      }}
                    >
                      <span>{status}</span>
                      {isSelected && (
                        <span className="delivery-filter-check">✓</span>
                      )}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* DELIVERY RECORDS */}
        <div className="supplier-list">
          {filteredDeliveries.map((delivery) => (
            <div className="supplier-card" key={delivery.id}>
              <div className="supplier-info">
                <h3>
                  {delivery.orderId} · {delivery.customer}
                </h3>

                <p>Delivery ID: {delivery.id}</p>
                <p>Supplier: {delivery.supplier}</p>
                <p>Community / Area: {delivery.community}</p>
                <p>Partner: {delivery.partner}</p>
                <p>Created: {delivery.date}</p>
              </div>

              <div className="supplier-actions">
                <span
                  className={`status ${
                    delivery.rawStatus === 'delivered'
                      ? 'status-active'
                      : delivery.rawStatus === 'failed' ||
                          delivery.rawStatus === 'issue_reported'
                        ? 'status-suspended'
                        : 'status-pending'
                  }`}
                >
                  {delivery.status}
                </span>

                <button
                  type="button"
                  className="view-button"
                  onClick={() => {
                    setSelectedDelivery(delivery)
                    setIssueDraft(delivery.issue || '')
                    setShowIssueForm(false)
                    setActionError('')
                  }}
                >
                  View Details
                </button>
              </div>
            </div>
          ))}

          {filteredDeliveries.length === 0 && (
            <p className="no-suppliers">
              {deliveries.length === 0
                ? 'No delivery records found yet.'
                : 'No deliveries match your search or filter.'}
            </p>
          )}
        </div>
      </div>

      {/* DELIVERY DETAILS */}
      {selectedDelivery && (
        <div className="community-form-section">
          <div className="page-heading">
            <h3>Delivery Details</h3>

            <button
              type="button"
              className="cancel-button"
              onClick={() => {
                setSelectedDelivery(null)
                setShowIssueForm(false)
                setActionError('')
              }}
            >
              Close
            </button>
          </div>

          <div className="delivery-details">
            <p>
              <strong>Delivery ID:</strong> {selectedDelivery.id}
            </p>

            <p>
              <strong>Order Number:</strong> {selectedDelivery.orderId} (Order
              Status: {selectedDelivery.orderStatus})
            </p>

            <p>
              <strong>Customer:</strong> {selectedDelivery.customer}
            </p>

            <p>
              <strong>Phone:</strong> {selectedDelivery.phone}
            </p>

            <p>
              <strong>Address:</strong> {selectedDelivery.address}
            </p>

            <p>
              <strong>Supplier:</strong> {selectedDelivery.supplier}
            </p>

            <p>
              <strong>Community / Area:</strong> {selectedDelivery.community}
            </p>

            <p>
              <strong>Delivery Partner:</strong> {selectedDelivery.partner}
            </p>

            <p>
              <strong>Delivery Status:</strong> {selectedDelivery.status}
            </p>

            <p>
              <strong>Created:</strong> {selectedDelivery.date} •{' '}
              <strong>Last Updated:</strong> {selectedDelivery.updatedAt}
            </p>

            {selectedDelivery.estimatedAt !== '—' && (
              <p>
                <strong>Estimated Delivery:</strong>{' '}
                {selectedDelivery.estimatedAt}
              </p>
            )}

            {selectedDelivery.deliveredAt !== '—' && (
              <p>
                <strong>Delivered At:</strong> {selectedDelivery.deliveredAt}
              </p>
            )}

            <p>
              <strong>Delivery Instructions:</strong>{' '}
              {selectedDelivery.instructions}
            </p>

            {selectedDelivery.trackingNotes && (
              <p>
                <strong>Tracking Notes:</strong>{' '}
                {selectedDelivery.trackingNotes}
              </p>
            )}

            <p>
              <strong>Reported Issue:</strong>{' '}
              {selectedDelivery.issue || 'None'}
            </p>

            <div className="delivery-admin-note">
              Admin monitoring view. Suppliers manage delivery progression for
              their own order splits. Recording an issue updates delivery issue
              notes without marking deliveries complete or cancelling parent
              orders automatically.
            </div>

            {!showIssueForm ? (
              <button
                type="button"
                className="secondary-button"
                onClick={() => setShowIssueForm(true)}
              >
                Record / Update Delivery Issue
              </button>
            ) : (
              <form onSubmit={handleSaveIssue} style={{ marginTop: '12px' }}>
                <input
                  className="search-input"
                  type="text"
                  placeholder="Enter delivery issue note..."
                  value={issueDraft}
                  onChange={(e) => setIssueDraft(e.target.value)}
                  disabled={savingIssue}
                  required
                />
                {actionError && (
                  <p style={{ color: '#a33b32', fontSize: '12px' }} role="alert">
                    {actionError}
                  </p>
                )}
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="submit"
                    className="secondary-button"
                    disabled={savingIssue}
                  >
                    {savingIssue ? 'Saving...' : 'Save Issue Note'}
                  </button>
                  <button
                    type="button"
                    className="cancel-button"
                    disabled={savingIssue}
                    onClick={() => {
                      setShowIssueForm(false)
                      setActionError('')
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default Deliveries
