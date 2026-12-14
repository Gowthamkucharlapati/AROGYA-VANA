import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../services/supabaseClient'
import '../../styles/Admin/Payments.css'

const paymentFilters = [
  { value: 'All', label: 'All Payment Statuses' },
  { value: 'Paid', label: 'Paid' },
  { value: 'Pending', label: 'Pending' },
  { value: 'Failed', label: 'Failed' },
  { value: 'Refunded', label: 'Refunded' },
]

const refundFilters = [
  { value: 'All', label: 'All Refund Statuses' },
  { value: 'Not Requested', label: 'Not Requested' },
  { value: 'Not Applicable', label: 'Not Applicable' },
  { value: 'Pending', label: 'Refund Pending' },
  { value: 'Processing', label: 'Processing' },
  { value: 'Completed', label: 'Completed' },
  { value: 'Failed', label: 'Refund Failed' },
]

const formatDateTime = (dateValue) => {
  if (!dateValue) return 'Not Available'
  const date = new Date(dateValue)
  if (Number.isNaN(date.getTime())) return 'Not Available'
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const mapPaymentStatus = (status) => {
  switch ((status || '').toLowerCase()) {
    case 'success':
      return 'Paid'
    case 'failed':
      return 'Failed'
    case 'refunded':
      return 'Refunded'
    case 'pending':
    default:
      return 'Pending'
  }
}

const mapRefundStatus = (status) => {
  switch ((status || '').toLowerCase()) {
    case 'not_applicable':
      return 'Not Applicable'
    case 'pending':
      return 'Pending'
    case 'processing':
      return 'Processing'
    case 'completed':
      return 'Completed'
    case 'failed':
      return 'Failed'
    case 'not_requested':
    default:
      return 'Not Requested'
  }
}

function PaymentFilterDropdown({ value, onChange, options, label }) {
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
    <div className="payment-filter-dropdown" ref={dropdownRef}>
      <button
        type="button"
        className={`payment-filter-trigger ${isOpen ? 'open' : ''}`}
        onClick={() => setIsOpen((previous) => !previous)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
      >
        <span>{selectedOption.label}</span>
        <span className={`payment-filter-arrow ${isOpen ? 'rotated' : ''}`}>
          ▼
        </span>
      </button>

      {isOpen && (
        <div className="payment-filter-menu" role="listbox" aria-label={label}>
          {options.map((option) => {
            const isSelected = value === option.value

            return (
              <button
                type="button"
                key={option.value}
                role="option"
                aria-selected={isSelected}
                className={`payment-filter-option ${isSelected ? 'selected' : ''}`}
                onClick={() => {
                  onChange(option.value)
                  setIsOpen(false)
                }}
              >
                <span>{option.label}</span>
                {isSelected && (
                  <span className="payment-filter-check">✓</span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Payments() {
  const [payments, setPayments] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [search, setSearch] = useState('')
  const [paymentFilter, setPaymentFilter] = useState('All')
  const [refundFilter, setRefundFilter] = useState('All')
  const [selectedPaymentId, setSelectedPaymentId] = useState(null)

  const [confirmingOrderId, setConfirmingOrderId] = useState(null)
  const [actionMessage, setActionMessage] = useState('')
  const [actionError, setActionError] = useState('')
  const feedbackTimerRef = useRef(null)

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current)
      }
    }
  }, [])

  const showActionFeedback = (message) => {
    setActionMessage(message)
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current)
    }
    feedbackTimerRef.current = setTimeout(() => {
      setActionMessage('')
    }, 5000)
  }

  useEffect(() => {
    let isMounted = true

    const loadPayments = async () => {
      setLoading(true)
      setLoadError('')

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
          throw new Error('Please sign in as an administrator to view payments.')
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
          throw new Error('Administrator authorization is required to view payments.')
        }

        const { data: paymentRows, error: paymentsError } = await supabase
          .from('payments')
          .select(
            'id, order_id, amount, payment_method, status, gateway_name, gateway_transaction_id, gateway_order_id, paid_at, refunded_at, refund_status, refund_amount, refund_reason, created_at, updated_at'
          )
          .order('created_at', { ascending: false })

        if (paymentsError) {
          throw new Error(paymentsError.message || 'Unable to load payment records.')
        }

        const basePayments = paymentRows || []
        if (basePayments.length === 0) {
          if (isMounted) setPayments([])
          return
        }

        const orderIds = [...new Set(basePayments.map((p) => p.order_id).filter(Boolean))]

        const [ordersRes, orderItemsRes, deliveriesRes] = await Promise.all([
          orderIds.length > 0
            ? supabase
                .from('orders')
                .select('id, order_number, customer_id, status, payment_status')
                .in('id', orderIds)
            : Promise.resolve({ data: [], error: null }),
          orderIds.length > 0
            ? supabase
                .from('order_items')
                .select('order_id, supplier_id')
                .in('order_id', orderIds)
            : Promise.resolve({ data: [], error: null }),
          orderIds.length > 0
            ? supabase
                .from('deliveries')
                .select(
                  'id, order_id, supplier_id, status, cod_collected, cod_collected_at'
                )
                .in('order_id', orderIds)
            : Promise.resolve({ data: [], error: null }),
        ])

        const orderRows = ordersRes.data || []
        const itemRows = orderItemsRes.data || []
        const deliveryRows = deliveriesRes.data || []

        const customerIds = [...new Set(orderRows.map((o) => o.customer_id).filter(Boolean))]
        const supplierIds = [
          ...new Set(
            [
              ...itemRows.map((i) => i.supplier_id),
              ...deliveryRows.map((d) => d.supplier_id),
            ].filter(Boolean)
          ),
        ]

        const [profilesRes, suppliersRes] = await Promise.all([
          customerIds.length > 0
            ? supabase.from('profiles').select('id, full_name, phone').in('id', customerIds)
            : Promise.resolve({ data: [], error: null }),
          supplierIds.length > 0
            ? supabase.from('suppliers').select('id, business_name').in('id', supplierIds)
            : Promise.resolve({ data: [], error: null }),
        ])

        const orderMap = orderRows.reduce((acc, o) => {
          acc[o.id] = o
          return acc
        }, {})

        const profileMap = (profilesRes.data || []).reduce((acc, p) => {
          acc[p.id] = p
          return acc
        }, {})

        const supplierMap = (suppliersRes.data || []).reduce((acc, s) => {
          acc[s.id] = s.business_name
          return acc
        }, {})

        const suppliersByOrder = itemRows.reduce((acc, item) => {
          if (!acc[item.order_id]) acc[item.order_id] = new Set()
          const name = supplierMap[item.supplier_id]
          if (name) acc[item.order_id].add(name)
          return acc
        }, {})

        const deliveriesByOrder = deliveryRows.reduce((acc, del) => {
          if (!acc[del.order_id]) acc[del.order_id] = []
          acc[del.order_id].push({
            id: del.id,
            supplierName: supplierMap[del.supplier_id] || 'Supplier',
            status: (del.status || '').toLowerCase(),
            codCollected: Boolean(del.cod_collected),
            codCollectedAt: del.cod_collected_at
              ? formatDateTime(del.cod_collected_at)
              : null,
          })
          return acc
        }, {})

        const enriched = basePayments.map((pay) => {
          const order = orderMap[pay.order_id]
          const profile = order ? profileMap[order.customer_id] : null
          const supplierSet = suppliersByOrder[pay.order_id]
          const supplierList = supplierSet ? [...supplierSet] : []
          const rawMethod = (pay.payment_method || '').toLowerCase()
          const rawOrderStatus = (order?.status || '').toLowerCase()
          const rawStatus = (pay.status || '').toLowerCase()
          const orderDeliveries = deliveriesByOrder[pay.order_id] || []

          return {
            id: pay.id,
            orderUuid: pay.order_id,
            orderId: order?.order_number || pay.order_id,
            orderStatus: order?.status || '—',
            rawOrderStatus,
            customer: profile?.full_name || 'Customer',
            supplier:
              supplierList.length === 0
                ? 'Supplier'
                : supplierList.length === 1
                  ? supplierList[0]
                  : `Multiple (${supplierList.join(', ')})`,
            amount: Number(pay.amount || 0),
            rawMethod,
            method: rawMethod === 'online' ? 'Online' : 'COD',
            rawStatus,
            status: mapPaymentStatus(pay.status),
            deliveries: orderDeliveries,
            date: formatDateTime(pay.created_at),
            paidAt: formatDateTime(pay.paid_at),
            refundedAt: formatDateTime(pay.refunded_at),
            gatewayName: pay.gateway_name || 'Not Recorded',
            reference: pay.gateway_transaction_id || 'Not Available',
            gatewayOrderId: pay.gateway_order_id || 'Not Available',
            refundStatus: mapRefundStatus(pay.refund_status),
            refundAmount: Number(pay.refund_amount || 0),
            refundReason: pay.refund_reason || '',
          }
        })

        if (isMounted) {
          setPayments(enriched)
        }
      } catch (err) {
        if (isMounted) {
          setLoadError(err.message || 'Failed to load payment records.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadPayments()

    return () => {
      isMounted = false
    }
  }, [refreshKey])

  const selectedPayment =
    payments.find((payment) => payment.id === selectedPaymentId) || null

  const canAdminConfirmCod = (payment) =>
    Boolean(
      payment &&
        payment.rawMethod === 'cod' &&
        payment.rawOrderStatus === 'delivered' &&
        payment.rawStatus === 'pending' &&
        payment.orderUuid
    )

  const handleConfirmCodCollection = async (payment) => {
    if (!payment || confirmingOrderId) return

    if (payment.rawMethod !== 'cod') {
      setActionError('Only Cash on Delivery orders can be confirmed with this action.')
      return
    }

    if (payment.rawStatus !== 'pending') {
      return
    }

    if (payment.rawOrderStatus !== 'delivered') {
      setActionError('Admin COD confirmation requires the entire order to be delivered.')
      return
    }

    setConfirmingOrderId(payment.orderUuid)
    setActionError('')
    setActionMessage('')

    try {
      const { data, error } = await supabase.rpc(
        'confirm_cod_payment_collected',
        {
          p_order_id: payment.orderUuid,
        }
      )

      if (error) {
        throw new Error(error.message || 'Failed to confirm COD collection.')
      }

      if (data !== true) {
        throw new Error('COD collection confirmation did not complete.')
      }

      showActionFeedback(
        `COD cash collection confirmed for order ${payment.orderId}.`
      )
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setActionError(err.message || 'Unable to confirm COD collection.')
    } finally {
      setConfirmingOrderId(null)
    }
  }

  const filteredPayments = payments.filter((payment) => {
    const query = search.trim().toLowerCase()
    const matchesSearch =
      !query ||
      [
        payment.id,
        payment.orderId,
        payment.customer,
        payment.supplier,
        payment.reference,
        payment.gatewayOrderId,
      ].some((value) => (value || '').toLowerCase().includes(query))

    const matchesPayment =
      paymentFilter === 'All' || payment.status === paymentFilter

    const matchesRefund =
      refundFilter === 'All' || payment.refundStatus === refundFilter

    return matchesSearch && matchesPayment && matchesRefund
  })

  const counts = {
    total: payments.length,
    online: payments.filter((p) => p.method === 'Online').length,
    cod: payments.filter((p) => p.method === 'COD').length,
    paid: payments.filter((p) => p.status === 'Paid').length,
    pending: payments.filter((p) => p.status === 'Pending').length,
    refunds: payments.filter((p) =>
      ['Pending', 'Processing'].includes(p.refundStatus)
    ).length,
  }

  if (loading && payments.length === 0) {
    return (
      <div className="page-container">
        <div className="page-heading">
          <div>
            <h2>Payments &amp; Refunds</h2>
            <p>Loading payment transactions and refund records...</p>
          </div>
        </div>
        <div className="data-section">
          <p className="no-suppliers">Fetching payment records from database...</p>
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="page-container">
        <div className="page-heading">
          <div>
            <h2>Payments &amp; Refunds</h2>
            <p>Monitor payment transactions and refund records.</p>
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
      <div className="page-heading">
        <div>
          <h2>Payments &amp; Refunds</h2>
          <p>Monitor payment transactions and refund records.</p>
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
          <span>Total Transactions</span>
          <h3>{counts.total}</h3>
        </div>
        <div className="summary-card">
          <span>Online Payments</span>
          <h3>{counts.online}</h3>
        </div>
        <div className="summary-card">
          <span>COD Payments</span>
          <h3>{counts.cod}</h3>
        </div>
        <div className="summary-card">
          <span>Successful Payments</span>
          <h3>{counts.paid}</h3>
        </div>
        <div className="summary-card">
          <span>Pending Payments</span>
          <h3>{counts.pending}</h3>
        </div>
        <div className="summary-card">
          <span>Refunds to Review</span>
          <h3>{counts.refunds}</h3>
        </div>
      </div>

      <div className="payment-rules">
        <h3>Payment &amp; Refund Rules</h3>
        <ul>
          <li>Customer payments go directly to suppliers with 0% platform fee.</li>
          <li>COD orders remain pending until cash collection is explicitly confirmed.</li>
          <li>Delivery completion alone never marks a COD payment as paid.</li>
          <li>Online gateway settlement and automated refunds are verified against gateway records.</li>
        </ul>
      </div>

      <div className="data-section">
        <h3 className="payment-section-title">Transaction Records</h3>

        {actionMessage && (
          <p
            className="status status-active"
            style={{ display: 'inline-block', marginBottom: '14px' }}
            role="status"
          >
            {actionMessage}
          </p>
        )}

        {actionError && (
          <p
            className="status status-suspended"
            style={{ display: 'inline-block', marginBottom: '14px' }}
            role="alert"
          >
            {actionError}
          </p>
        )}

        <div className="inventory-filters payment-filters">
          <input
            className="search-input"
            type="text"
            placeholder="Search transaction, order number, customer, supplier or reference..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search payment transactions"
          />

          <PaymentFilterDropdown
            value={paymentFilter}
            onChange={setPaymentFilter}
            options={paymentFilters}
            label="Filter by payment status"
          />

          <PaymentFilterDropdown
            value={refundFilter}
            onChange={setRefundFilter}
            options={refundFilters}
            label="Filter by refund status"
          />
        </div>

        <div className="supplier-list">
          {filteredPayments.map((payment) => (
            <div className="supplier-card" key={payment.id}>
              <div className="supplier-info">
                <h3>
                  {payment.orderId} · {payment.customer}
                </h3>
                <p>Payment ID: {payment.id}</p>
                <p>Supplier(s): {payment.supplier}</p>
                <p>Amount: ₹{payment.amount.toFixed(2)}</p>
                <p>
                  Method: {payment.method} • Order Status: {payment.orderStatus}
                </p>
                <p>Refund: {payment.refundStatus}</p>
              </div>

              <div className="supplier-actions">
                <span
                  className={`status ${
                    payment.status === 'Paid'
                      ? 'status-active'
                      : payment.status === 'Failed' ||
                          payment.status === 'Refunded'
                        ? 'status-suspended'
                        : 'status-pending'
                  }`}
                >
                  {payment.status}
                </span>

                {canAdminConfirmCod(payment) && (
                  <button
                    type="button"
                    className="approve-button"
                    disabled={confirmingOrderId === payment.orderUuid}
                    onClick={() => handleConfirmCodCollection(payment)}
                  >
                    {confirmingOrderId === payment.orderUuid
                      ? 'Confirming...'
                      : 'Confirm COD Collected'}
                  </button>
                )}

                <button
                  type="button"
                  className="view-button"
                  onClick={() => {
                    setActionError('')
                    setActionMessage('')
                    setSelectedPaymentId(payment.id)
                  }}
                >
                  View Details
                </button>
              </div>
            </div>
          ))}

          {filteredPayments.length === 0 && (
            <p className="no-suppliers">
              {payments.length === 0
                ? 'No payment transactions recorded yet.'
                : 'No transactions match your search or filters.'}
            </p>
          )}
        </div>
      </div>

      {selectedPayment && (
        <div
          className="payment-modal-overlay"
          onClick={() => setSelectedPaymentId(null)}
        >
          <div
            className="payment-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="payment-modal-header">
              <div>
                <h3>Transaction Details</h3>
                <p>{selectedPayment.id}</p>
              </div>

              <button
                type="button"
                className="payment-modal-close"
                onClick={() => setSelectedPaymentId(null)}
                aria-label="Close transaction details"
              >
                ×
              </button>
            </div>

            <div className="payment-modal-body">
              {actionMessage && (
                <p
                  className="status status-active"
                  style={{ display: 'inline-block', marginBottom: '12px' }}
                  role="status"
                >
                  {actionMessage}
                </p>
              )}

              {actionError && (
                <p
                  className="status status-suspended"
                  style={{ display: 'inline-block', marginBottom: '12px' }}
                  role="alert"
                >
                  {actionError}
                </p>
              )}

              <div className="payment-modal-amount">
                <span>Transaction Amount</span>
                <h2>₹{selectedPayment.amount.toFixed(2)}</h2>
                <span
                  className={`status ${
                    selectedPayment.status === 'Paid'
                      ? 'status-active'
                      : selectedPayment.status === 'Failed' ||
                          selectedPayment.status === 'Refunded'
                        ? 'status-suspended'
                        : 'status-pending'
                  }`}
                >
                  {selectedPayment.status}
                </span>
              </div>

              <h4>Payment Information</h4>
              <div className="payment-detail-grid">
                <div>
                  <span>Order Number</span>
                  <strong>{selectedPayment.orderId}</strong>
                </div>
                <div>
                  <span>Payment Method</span>
                  <strong>{selectedPayment.method}</strong>
                </div>
                <div>
                  <span>Created At</span>
                  <strong>{selectedPayment.date}</strong>
                </div>
                <div>
                  <span>Paid At</span>
                  <strong>{selectedPayment.paidAt}</strong>
                </div>
                <div>
                  <span>Gateway</span>
                  <strong>{selectedPayment.gatewayName}</strong>
                </div>
                <div>
                  <span>Gateway Transaction ID</span>
                  <strong>{selectedPayment.reference}</strong>
                </div>
                <div>
                  <span>Gateway Order ID</span>
                  <strong>{selectedPayment.gatewayOrderId}</strong>
                </div>
                <div>
                  <span>Order Status</span>
                  <strong>{selectedPayment.orderStatus}</strong>
                </div>
              </div>

              <h4>Customer &amp; Supplier</h4>
              <div className="payment-detail-grid">
                <div>
                  <span>Customer</span>
                  <strong>{selectedPayment.customer}</strong>
                </div>
                <div>
                  <span>Supplier(s)</span>
                  <strong>{selectedPayment.supplier}</strong>
                </div>
              </div>

              {selectedPayment.rawMethod === 'cod' &&
                selectedPayment.deliveries.length > 0 && (
                  <>
                    <h4>Supplier COD Collection Status</h4>
                    <div className="payment-detail-grid">
                      {selectedPayment.deliveries.map((del) => (
                        <div key={del.id}>
                          <span>
                            {del.supplierName} ({del.status})
                          </span>
                          <strong>
                            {del.status === 'cancelled'
                              ? 'Cancelled'
                              : del.codCollected
                                ? `Cash Collected${del.codCollectedAt ? ` (${del.codCollectedAt})` : ''}`
                                : 'Cash Pending'}
                          </strong>
                        </div>
                      ))}
                    </div>
                  </>
                )}

              {canAdminConfirmCod(selectedPayment) && (
                <div
                  className="payment-refund-actions"
                  style={{ marginTop: '14px', marginBottom: '14px' }}
                >
                  <button
                    type="button"
                    className="approve-button"
                    disabled={confirmingOrderId === selectedPayment.orderUuid}
                    onClick={() => handleConfirmCodCollection(selectedPayment)}
                  >
                    {confirmingOrderId === selectedPayment.orderUuid
                      ? 'Confirming COD Collection...'
                      : 'Confirm COD Cash Collected'}
                  </button>
                </div>
              )}

              <h4>Refund Information</h4>
              <div className="payment-detail-grid">
                <div>
                  <span>Refund Amount</span>
                  <strong>₹{selectedPayment.refundAmount.toFixed(2)}</strong>
                </div>
                <div>
                  <span>Refund Status</span>
                  <strong>{selectedPayment.refundStatus}</strong>
                </div>
                <div>
                  <span>Refunded At</span>
                  <strong>{selectedPayment.refundedAt}</strong>
                </div>
                {selectedPayment.refundReason && (
                  <div>
                    <span>Refund Reason</span>
                    <strong>{selectedPayment.refundReason}</strong>
                  </div>
                )}
              </div>

              <div className="delivery-admin-note">
                COD payments remain pending until supplier or administrator cash
                collection is verified via server-side confirmation (requiring
                all non-cancelled supplier deliveries to be delivered). Refunds
                require verified payment gateway confirmation.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Payments
