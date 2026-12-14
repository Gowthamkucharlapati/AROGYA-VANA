import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../services/supabaseClient'
import '../../styles/Supplier/Orders.css'

const orderStatuses = [
  'All',
  'New',
  'Confirmed',
  'Processing',
  'Ready for Delivery',
  'Out for Delivery',
  'Delivered',
  'Issues'
]

const deliveryStatusLabels = {
  pending: 'New',
  accepted: 'Confirmed',
  packing: 'Processing',
  ready_for_pickup: 'Ready for Delivery',
  picked_up: 'Out for Delivery',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  failed: 'Failed',
  issue_reported: 'Issue Reported',
  cancelled: 'Cancelled'
}

const nextStatus = {
  pending: {
    status: 'accepted',
    label: 'Confirm Order'
  },
  accepted: {
    status: 'packing',
    label: 'Start Processing'
  },
  packing: {
    status: 'ready_for_pickup',
    label: 'Mark Ready for Pickup'
  },
  ready_for_pickup: {
    status: 'picked_up',
    label: 'Mark as Picked Up'
  },
  picked_up: {
    status: 'out_for_delivery',
    label: 'Mark Out for Delivery'
  },
  out_for_delivery: {
    status: 'delivered',
    label: 'Mark as Delivered'
  }
}

const formatCurrency = amount =>
  `₹${Number(amount || 0).toLocaleString('en-IN')}`

const formatDate = date =>
  date
    ? new Date(date).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      })
    : 'Not available'

const getStatusLabel = status =>
  deliveryStatusLabels[status] || status

const getStatusClass = status =>
  getStatusLabel(status).toLowerCase().replaceAll(' ', '-')

function Orders() {
  const [orders, setOrders] = useState([])
  const [supplierInfo, setSupplierInfo] = useState(null)
  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState('All')
  const [selectedOrder, setSelectedOrder] = useState(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [updating, setUpdating] = useState(false)
  const [confirmingCodId, setConfirmingCodId] = useState(null)
  const [trackingNotes, setTrackingNotes] = useState('')
  const feedbackTimerRef = useRef(null)

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current)
      }
    }
  }, [])

  const showSuccessFeedback = message => {
    setSuccessMessage(message)
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current)
    }
    feedbackTimerRef.current = setTimeout(() => {
      setSuccessMessage('')
    }, 5000)
  }

  // -----------------------------------------
  // FETCH SUPPLIER ORDERS
  // -----------------------------------------

  const loadSupplierOrders = useCallback(async () => {
    try {
      const {
        data: { user },
        error: authError
      } = await supabase.auth.getUser()

      if (authError) throw authError

      if (!user) {
        setSupplierInfo(null)
        setOrders([])
        setError('Please sign in to view supplier orders.')
        return
      }

      // Identify the logged-in supplier and verify status.
      const { data: supplier, error: supplierError } = await supabase
        .from('suppliers')
        .select('id, status, is_active')
        .eq('user_id', user.id)
        .maybeSingle()

      if (supplierError) throw supplierError

      if (!supplier) {
        setSupplierInfo(null)
        setOrders([])
        setError('No supplier store profile was found for this account.')
        return
      }

      setSupplierInfo(supplier)

      if (supplier.status !== 'approved' || !supplier.is_active) {
        setOrders([])
        setError('Your supplier account must be approved and active to manage orders.')
        return
      }

      const supplierId = supplier.id

      // Get this supplier's delivery records.
      const { data: deliveries, error: deliveryError } = await supabase
        .from('deliveries')
        .select('*')
        .eq('supplier_id', supplierId)
        .order('created_at', { ascending: false })

      if (deliveryError) throw deliveryError

      if (!deliveries?.length) {
        setOrders([])
        setSelectedOrder(null)
        setError('')
        return
      }

      const orderIds = [...new Set(deliveries.map(item => item.order_id))]

      // Fetch parent orders and this supplier's items.
      const [
        ordersResult,
        itemsResult
      ] = await Promise.all([
        supabase
          .from('orders')
          .select('*')
          .in('id', orderIds)
          .order('created_at', { ascending: false }),

        supabase
          .from('order_items')
          .select('*')
          .in('order_id', orderIds)
          .eq('supplier_id', supplierId)
      ])

      if (ordersResult.error) throw ordersResult.error
      if (itemsResult.error) throw itemsResult.error

      const parentOrders = ordersResult.data || []
      const supplierItems = itemsResult.data || []

      const addressIds = [
        ...new Set(parentOrders.map(order => order.address_id).filter(Boolean))
      ]

      let addresses = []
      if (addressIds.length > 0) {
        const { data: addressData, error: addressError } = await supabase
          .from('customer_addresses')
          .select('*')
          .in('id', addressIds)

        if (!addressError && Array.isArray(addressData)) {
          addresses = addressData
        }
      }

      const formattedOrders = deliveries
        .map(delivery => {
          const order = parentOrders.find(
            item => item.id === delivery.order_id
          )

          if (!order) return null

          const items = supplierItems
            .filter(item => item.order_id === order.id)
            .map(item => ({
              id: item.id,
              name: item.product_name,
              quantity: `${item.quantity} ${item.unit || ''}`.trim(),
              price: Number(item.total_price || 0),
              unitPrice: Number(item.unit_price || 0),
              image: item.product_image
            }))

          const address = addresses?.find(
            item => item.id === order.address_id
          )

          const amount = items.reduce(
            (total, item) => total + item.price,
            0
          )

          const normalizedPaymentMethod = (
            order.payment_method || ''
          ).toLowerCase()

          return {
            id: order.order_number,
            databaseId: order.id,
            deliveryId: delivery.id,

            customer: address?.full_name || 'Customer',
            phone: address?.phone || 'Not available',

            date: formatDate(order.created_at),
            amount,

            paymentMethod: normalizedPaymentMethod,
            payment:
              normalizedPaymentMethod === 'cod'
                ? 'Cash on Delivery'
                : 'Online Payment',

            paymentStatus: (order.payment_status || '').toLowerCase(),
            codCollected: Boolean(delivery.cod_collected),
            codCollectedAt: delivery.cod_collected_at || null,

            deliveryAddress: [
              address?.address,
              address?.area,
              address?.city,
              address?.pincode
            ].filter(Boolean).join(', ') || 'Address unavailable',

            instructions: order.delivery_instructions || '',

            items,

            status: delivery.status,
            trackingNotes: delivery.tracking_notes || '',

            orderStatus: (order.status || '').toLowerCase()
          }
        })
        .filter(Boolean)

      setOrders(formattedOrders)
      setError('')

      setSelectedOrder(previous => {
        if (!previous) return null

        return (
          formattedOrders.find(
            order => order.deliveryId === previous.deliveryId
          ) || null
        )
      })

    } catch (err) {
      console.error('Supplier orders loading error:', err)
      setError(err.message || 'Unable to load supplier orders.')
    } finally {
      setLoading(false)
    }
  }, [])

  // -----------------------------------------
  // INITIAL LOAD
  // -----------------------------------------

  useEffect(() => {
    let active = true

    const init = async () => {
      if (!active) return
      await loadSupplierOrders()
    }

    init()

    return () => {
      active = false
    }
  }, [loadSupplierOrders])

  // -----------------------------------------
  // REALTIME ORDER UPDATES
  // -----------------------------------------

  useEffect(() => {
    let channel

    const setupRealtime = async () => {
      const {
        data: { user }
      } = await supabase.auth.getUser()

      if (!user) return

      const { data: supplier } = await supabase
        .from('suppliers')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle()

      if (!supplier) return

      channel = supabase
        .channel(`supplier-deliveries-${supplier.id}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'deliveries',
            filter: `supplier_id=eq.${supplier.id}`
          },
          () => loadSupplierOrders()
        )
        .subscribe()
    }

    setupRealtime()

    return () => {
      if (channel) {
        supabase.removeChannel(channel)
      }
    }
  }, [loadSupplierOrders])

  // -----------------------------------------
  // UPDATE DELIVERY STATUS
  // -----------------------------------------

  const updateOrderStatus = async (order, status) => {
    if (updating) return

    if (!supplierInfo || supplierInfo.status !== 'approved' || !supplierInfo.is_active) {
      setError('Only approved and active suppliers can update delivery status.')
      return
    }

    if (
      order.status === 'cancelled' ||
      ['cancelled', 'rejected'].includes(order.orderStatus)
    ) {
      setError('Cannot update delivery for a cancelled or rejected order.')
      return
    }

    setUpdating(true)
    setError('')

    try {
      const { data, error: updateError } = await supabase.rpc(
        'supplier_update_delivery_status',
        {
          p_order_id: order.databaseId,
          p_status: status,
          p_tracking_notes: trackingNotes.trim() || null
        }
      )

      if (updateError) throw updateError

      if (data !== true) {
        throw new Error('Delivery status could not be updated.')
      }

      setTrackingNotes('')

      await loadSupplierOrders()

    } catch (err) {
      console.error('Delivery status update error:', err)
      setError(err.message || 'Unable to update delivery status.')
    } finally {
      setUpdating(false)
    }
  }

  // -----------------------------------------
  // CONFIRM COD CASH COLLECTION
  // -----------------------------------------

  const canConfirmCodCollection = order =>
    Boolean(
      order &&
        order.paymentMethod === 'cod' &&
        order.status === 'delivered' &&
        !order.codCollected &&
        !['cancelled', 'rejected'].includes(order.orderStatus)
    )

  const confirmCodCollection = async order => {
    if (!order || confirmingCodId || updating) return

    if (!supplierInfo || supplierInfo.status !== 'approved' || !supplierInfo.is_active) {
      setError('Only approved and active suppliers can confirm COD collection.')
      return
    }

    if (order.paymentMethod !== 'cod') {
      setError('Only Cash on Delivery orders support cash collection confirmation.')
      return
    }

    if (
      order.status === 'cancelled' ||
      ['cancelled', 'rejected'].includes(order.orderStatus)
    ) {
      setError('Cannot confirm COD payment for a cancelled or rejected order.')
      return
    }

    if (order.status !== 'delivered') {
      setError('Your delivery must be marked delivered before confirming COD collection.')
      return
    }

    if (order.codCollected) {
      return
    }

    setConfirmingCodId(order.deliveryId)
    setError('')
    setSuccessMessage('')

    try {
      const { data, error: rpcError } = await supabase.rpc(
        'confirm_cod_payment_collected',
        {
          p_order_id: order.databaseId
        }
      )

      if (rpcError) throw rpcError

      if (data !== true) {
        throw new Error('COD cash collection could not be confirmed.')
      }

      await loadSupplierOrders()
      showSuccessFeedback('Cash collection confirmed for your delivery.')
    } catch (err) {
      console.error('COD confirmation error:', err)
      setError(err.message || 'Unable to confirm COD cash collection.')
    } finally {
      setConfirmingCodId(null)
    }
  }

  // -----------------------------------------
  // SUMMARY COUNTS
  // -----------------------------------------

  const totalOrders = orders.length

  const newOrders = orders.filter(
    order => order.status === 'pending'
  ).length

  const processingOrders = orders.filter(
    order =>
      ['accepted', 'packing', 'ready_for_pickup', 'picked_up', 'out_for_delivery']
        .includes(order.status)
  ).length

  const completedOrders = orders.filter(
    order => order.status === 'delivered'
  ).length

  // -----------------------------------------
  // FILTER ORDERS
  // -----------------------------------------

  const filteredOrders = orders.filter(order => {
    const matchesSearch =
      order.id.toLowerCase().includes(search.toLowerCase()) ||
      order.customer.toLowerCase().includes(search.toLowerCase())

    const matchesStatus =
      activeFilter === 'All' ||
      (activeFilter === 'New' && order.status === 'pending') ||
      (activeFilter === 'Confirmed' && order.status === 'accepted') ||
      (activeFilter === 'Processing' && order.status === 'packing') ||
      (activeFilter === 'Ready for Delivery' && order.status === 'ready_for_pickup') ||
      (activeFilter === 'Out for Delivery' &&
        ['picked_up', 'out_for_delivery'].includes(order.status)) ||
      (activeFilter === 'Delivered' && order.status === 'delivered') ||
      (activeFilter === 'Issues' &&
        ['failed', 'issue_reported', 'cancelled'].includes(order.status))

    return matchesSearch && matchesStatus
  })

  const closeDetails = () => {
    setSelectedOrder(null)
    setTrackingNotes('')
  }

  const resetFilters = () => {
    setSearch('')
    setActiveFilter('All')
  }

  // -----------------------------------------
  // LOADING
  // -----------------------------------------

  if (loading) {
    return (
      <div className="supplier-orders-page">
        <div className="supplier-orders-panel">
          <p>Loading your orders...</p>
        </div>
      </div>
    )
  }

  // -----------------------------------------
  // PAGE UI
  // -----------------------------------------

  return (
    <div className="supplier-orders-page">

      <section className="supplier-orders-heading">
        <div>
          <span className="supplier-page-label">
            STORE MANAGEMENT
          </span>

          <h2>Orders Management</h2>

          <p>
            View customer orders and manage their fulfilment.
          </p>
        </div>

        <div className="supplier-orders-count">
          {totalOrders} Total Orders
        </div>
      </section>

      {error && (
        <div className="supplier-orders-error" role="alert">
          {error}
        </div>
      )}

      {successMessage && (
        <div
          className="supplier-orders-count"
          role="status"
          style={{
            marginBottom: '18px',
            background: '#e7f3e8',
            borderColor: '#b9d9bc',
            color: '#276b36'
          }}
        >
          {successMessage}
        </div>
      )}

      {/* SUMMARY CARDS */}

      <section className="supplier-orders-summary">

        <div className="supplier-orders-stat">
          <span>Total Orders</span>
          <strong>{totalOrders}</strong>
          <small>All customer orders</small>
        </div>

        <div className="supplier-orders-stat new-stat">
          <span>New Orders</span>
          <strong>{newOrders}</strong>
          <small>Require your attention</small>
        </div>

        <div className="supplier-orders-stat processing-stat">
          <span>In Progress</span>
          <strong>{processingOrders}</strong>
          <small>Being prepared or dispatched</small>
        </div>

        <div className="supplier-orders-stat completed-stat">
          <span>Completed</span>
          <strong>{completedOrders}</strong>
          <small>Successfully delivered</small>
        </div>

      </section>

      {/* ORDERS PANEL */}

      <section className="supplier-orders-panel">

        <div className="supplier-orders-panel-heading">
          <div>
            <h3>Customer Orders</h3>
            <p>
              Review orders and keep their status updated.
            </p>
          </div>

          <span className="supplier-orders-total">
            {filteredOrders.length} Orders
          </span>
        </div>

        <div className="supplier-orders-search">
          <input
            type="search"
            placeholder="Search order ID or customer..."
            value={search}
            onChange={event => setSearch(event.target.value)}
            aria-label="Search orders"
          />
        </div>

        <div className="supplier-orders-filter-section">
          <div className="supplier-orders-filter-chips">
            {orderStatuses.map(status => (
              <button
                type="button"
                key={status}
                className={`supplier-orders-chip ${
                  activeFilter === status ? 'active' : ''
                }`}
                onClick={() => setActiveFilter(status)}
                aria-pressed={activeFilter === status}
              >
                {status === 'All' ? 'All Orders' : status}
              </button>
            ))}
          </div>
        </div>

        {(search || activeFilter !== 'All') && (
          <div className="supplier-orders-reset">
            <button type="button" onClick={resetFilters}>
              Clear filters ×
            </button>
          </div>
        )}

        {/* ORDERS TABLE */}

        <div className="supplier-orders-table-wrapper">

          <table className="supplier-orders-table">

            <thead>
              <tr>
                <th>Order ID</th>
                <th>Customer</th>
                <th>Order Date</th>
                <th>Amount</th>
                <th>Payment</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {filteredOrders.map(order => (
                <tr key={order.deliveryId}>

                  <td>
                    <strong className="supplier-order-id">
                      {order.id}
                    </strong>
                  </td>

                  <td>
                    <strong className="supplier-order-customer">
                      {order.customer}
                    </strong>
                  </td>

                  <td>{order.date}</td>

                  <td>
                    <strong className="supplier-order-amount">
                      {formatCurrency(order.amount)}
                    </strong>
                  </td>

                  <td>
                    <span className="supplier-order-payment">
                      {order.payment}
                    </span>
                    {order.paymentMethod === 'cod' && order.codCollected && (
                      <div style={{ marginTop: '4px' }}>
                        <span className="supplier-order-status delivered">
                          Cash Collected
                        </span>
                      </div>
                    )}
                    {canConfirmCodCollection(order) && (
                      <div style={{ marginTop: '4px' }}>
                        <span className="supplier-order-status new">
                          Cash Pending
                        </span>
                      </div>
                    )}
                  </td>

                  <td>
                    <span
                      className={`supplier-order-status ${getStatusClass(order.status)}`}
                    >
                      {getStatusLabel(order.status)}
                    </span>
                  </td>

                  <td>
                    <button
                      type="button"
                      className="supplier-order-view-button"
                      onClick={() => {
                        setError('')
                        setSuccessMessage('')
                        setSelectedOrder(order)
                        setTrackingNotes(order.trackingNotes)
                      }}
                    >
                      View Details
                    </button>
                  </td>

                </tr>
              ))}

              {filteredOrders.length === 0 && (
                <tr>
                  <td colSpan="7" className="supplier-orders-empty">
                    No matching orders found.

                    <button type="button" onClick={resetFilters}>
                      Clear filters
                    </button>
                  </td>
                </tr>
              )}
            </tbody>

          </table>

        </div>

      </section>

      {/* ORDER DETAILS MODAL */}

      {selectedOrder && (

        <div
          className="supplier-order-modal-overlay"
          onClick={closeDetails}
        >

          <div
            className="supplier-order-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="supplier-order-modal-title"
            onClick={event => event.stopPropagation()}
          >

            <div className="supplier-order-modal-heading">
              <div>
                <span>ORDER DETAILS</span>

                <h3 id="supplier-order-modal-title">
                  {selectedOrder.id}
                </h3>
              </div>

              <button
                type="button"
                onClick={closeDetails}
                aria-label="Close dialog"
              >
                ×
              </button>
            </div>

            {/* CUSTOMER INFORMATION */}

            <div className="supplier-order-detail-section">

              <h4>Customer Information</h4>

              <div className="supplier-order-detail-grid">

                <div>
                  <span>Customer Name</span>
                  <strong>{selectedOrder.customer}</strong>
                </div>

                <div>
                  <span>Mobile Number</span>
                  <strong>{selectedOrder.phone}</strong>
                </div>

                <div>
                  <span>Order Date</span>
                  <strong>{selectedOrder.date}</strong>
                </div>

                <div>
                  <span>Payment Method</span>
                  <strong>{selectedOrder.payment}</strong>
                </div>

                {selectedOrder.paymentMethod === 'cod' && (
                  <div>
                    <span>COD Status</span>
                    <strong>
                      {selectedOrder.codCollected
                        ? 'Cash Collected'
                        : selectedOrder.status === 'delivered'
                          ? 'Awaiting Cash Confirmation'
                          : 'Collect Upon Delivery'}
                    </strong>
                  </div>
                )}

              </div>

              <div className="supplier-order-address">
                <span>Delivery Address</span>
                <strong>{selectedOrder.deliveryAddress}</strong>
              </div>

              {selectedOrder.instructions && (
                <div className="supplier-order-address">
                  <span>Delivery Instructions</span>
                  <strong>{selectedOrder.instructions}</strong>
                </div>
              )}

            </div>

            {/* ORDERED PRODUCTS */}

            <div className="supplier-order-detail-section">

              <h4>Your Products in This Order</h4>

              <div className="supplier-order-items">

                {selectedOrder.items.map(item => (
                  <div
                    className="supplier-order-item"
                    key={item.id}
                  >
                    <div>
                      <strong>{item.name}</strong>
                      <span>{item.quantity}</span>
                    </div>

                    <strong>
                      {formatCurrency(item.price)}
                    </strong>
                  </div>
                ))}

              </div>

              <div className="supplier-order-total-row">
                <span>Your Order Subtotal</span>
                <strong>
                  {formatCurrency(selectedOrder.amount)}
                </strong>
              </div>

            </div>

            {/* STATUS MANAGEMENT */}

            <div className="supplier-order-detail-section">

              <h4>Delivery Status</h4>

              {error && (
                <div
                  className="supplier-orders-error"
                  role="alert"
                  style={{ marginBottom: '12px' }}
                >
                  {error}
                </div>
              )}

              {successMessage && (
                <div
                  className="supplier-orders-count"
                  role="status"
                  style={{
                    marginBottom: '12px',
                    background: '#e7f3e8',
                    borderColor: '#b9d9bc',
                    color: '#276b36',
                    whiteSpace: 'normal'
                  }}
                >
                  {successMessage}
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                <span
                  className={`supplier-order-status ${getStatusClass(selectedOrder.status)}`}
                >
                  {getStatusLabel(selectedOrder.status)}
                </span>

                {selectedOrder.paymentMethod === 'cod' && selectedOrder.codCollected && (
                  <span className="supplier-order-status delivered">
                    Cash Collected
                  </span>
                )}
              </div>

              <div className="supplier-order-status-actions">

                {selectedOrder.status === 'cancelled' ||
                ['cancelled', 'rejected'].includes(selectedOrder.orderStatus) ? (
                  <p className="supplier-order-final-status">
                    This order has been {selectedOrder.orderStatus === 'rejected' ? 'rejected' : 'cancelled'}.
                  </p>
                ) : !['delivered', 'failed', 'issue_reported'].includes(
                  selectedOrder.status
                ) && nextStatus[selectedOrder.status] && (

                  <>
                    <label htmlFor="supplier-tracking-notes">
                      Tracking Notes (Optional)
                    </label>

                    <textarea
                      id="supplier-tracking-notes"
                      value={trackingNotes}
                      onChange={event => setTrackingNotes(event.target.value)}
                      placeholder="Add an update for the customer..."
                      rows="3"
                    />

                    <button
                      type="button"
                      disabled={updating}
                      onClick={() =>
                        updateOrderStatus(
                          selectedOrder,
                          nextStatus[selectedOrder.status].status
                        )
                      }
                    >
                      {updating
                        ? 'Updating...'
                        : nextStatus[selectedOrder.status].label}
                    </button>
                  </>
                )}

                {['failed', 'issue_reported'].includes(
                  selectedOrder.status
                ) && (
                  <p className="supplier-order-final-status">
                    This delivery needs administrator review.
                  </p>
                )}

                {selectedOrder.status === 'delivered' && (
                  <p className="supplier-order-final-status">
                    This supplier delivery has been completed.
                  </p>
                )}

                {canConfirmCodCollection(selectedOrder) && (
                  <button
                    type="button"
                    disabled={confirmingCodId === selectedOrder.deliveryId}
                    onClick={() => confirmCodCollection(selectedOrder)}
                  >
                    {confirmingCodId === selectedOrder.deliveryId
                      ? 'Confirming Cash...'
                      : 'Confirm Cash Collected'}
                  </button>
                )}

                {selectedOrder.paymentMethod === 'cod' &&
                  selectedOrder.codCollected && (
                    <p className="supplier-order-final-status">
                      Cash collected for your delivery
                      {selectedOrder.codCollectedAt
                        ? ` on ${formatDate(selectedOrder.codCollectedAt)}`
                        : ''}
                      {selectedOrder.paymentStatus &&
                      selectedOrder.paymentStatus !== 'paid'
                        ? ' • Overall multi-supplier order payment remains pending until all supplier deliveries collect COD.'
                        : '.'}
                    </p>
                  )}

              </div>

              {selectedOrder.trackingNotes && (
                <div className="supplier-order-address">
                  <span>Previous Tracking Notes</span>
                  <strong>{selectedOrder.trackingNotes}</strong>
                </div>
              )}

            </div>

            <div className="supplier-order-modal-footer">
              <button type="button" onClick={closeDetails}>
                Close
              </button>
            </div>

          </div>

        </div>

      )}

    </div>
  )
}

export default Orders