import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { supabase } from '../../services/supabaseClient'
import '../../styles/Customer/MyOrders.css'

const filters = [
  'All Orders',
  'Active',
  'Delivered',
  'Cancelled',
  'Rejected'
]

const statusLabels = {
  placed: 'Order Placed',
  confirmed: 'Order Confirmed',
  packing: 'Packing',
  ready_for_delivery: 'Ready for Delivery',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  rejected: 'Order Rejected'
}

const deliveryStatusLabels = {
  pending: 'Pending',
  accepted: 'Confirmed by Supplier',
  packing: 'Packing',
  ready_for_pickup: 'Ready for Pickup',
  picked_up: 'Picked Up',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  failed: 'Unable to Fulfill Shipment',
  issue_reported: 'Delivery Issue Reported',
  cancelled: 'Shipment Cancelled'
}

const formatPrice = price =>
  Number(price || 0).toLocaleString('en-IN')

const formatDate = date => {
  if (!date) return 'Not available'

  return new Date(date).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  })
}

const formatDateTime = date => {
  if (!date) return 'Pending'

  return new Date(date).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

const getStatusLabel = status =>
  statusLabels[status] ||
  String(status || 'placed')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, letter => letter.toUpperCase())

const getDeliveryStatusLabel = status =>
  deliveryStatusLabels[status] ||
  String(status || 'pending')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, letter => letter.toUpperCase())

const getStatusClass = status => {
  switch (status) {
    case 'delivered':
      return 'delivered'
    case 'cancelled':
      return 'cancelled'
    case 'rejected':
      return 'rejected'
    case 'out_for_delivery':
      return 'out-for-delivery'
    case 'packing':
    case 'ready_for_delivery':
      return 'packing'
    case 'confirmed':
      return 'confirmed'
    default:
      return 'placed'
  }
}

const getPaymentMethod = method => {
  if (method === 'cod') return 'Cash on Delivery'
  if (method === 'online') return 'Online Payment'
  return method || 'Not available'
}

const getPaymentStatus = status => {
  if (['paid', 'success'].includes(status)) return 'Paid'
  if (status === 'failed') return 'Failed'
  if (status === 'refunded') return 'Refunded'
  return 'Pending'
}

const getRefundStatusLabel = (refundStatus, orderStatus) => {
  switch ((refundStatus || '').toLowerCase()) {
    case 'pending':
      return 'Pending'
    case 'processing':
      return 'Processing'
    case 'completed':
      return 'Completed'
    case 'failed':
      return 'Failed'
    case 'not_applicable':
      return ['cancelled', 'rejected'].includes(orderStatus)
        ? 'Not Applicable'
        : null
    case 'not_requested':
    default:
      return null
  }
}

// -----------------------------------------
// ORDER TRACKING TIMELINE
// -----------------------------------------

function createTimeline(order) {
  const steps = [
    {
      status: 'placed',
      title: 'Order Placed',
      description: 'Your order has been received.'
    },
    {
      status: 'confirmed',
      title: 'Order Confirmed',
      description: 'Your order has been confirmed.'
    },
    {
      status: 'packing',
      title: 'Packing',
      description: 'Your products are being prepared.'
    },
    {
      status: 'ready_for_delivery',
      title: 'Ready for Delivery',
      description: 'Your products are ready for dispatch.'
    },
    {
      status: 'out_for_delivery',
      title: 'Out for Delivery',
      description: 'Your order is on its way.'
    },
    {
      status: 'delivered',
      title: 'Delivered',
      description: 'Your order has been delivered.'
    }
  ]

  if (order.status === 'cancelled') {
    return [
      {
        title: 'Order Placed',
        description: 'Your order was received.',
        date: formatDateTime(order.created_at),
        completed: true
      },
      {
        title: 'Cancelled',
        description: 'Your order has been cancelled.',
        date: formatDateTime(order.updated_at),
        completed: true
      }
    ]
  }

  if (order.status === 'rejected') {
    return [
      {
        title: 'Order Placed',
        description: 'Your order was received.',
        date: formatDateTime(order.created_at),
        completed: true
      },
      {
        title: 'Order Rejected',
        description:
          'This order could not be fulfilled. Please contact customer support for assistance.',
        date: formatDateTime(order.updated_at),
        completed: false,
        rejected: true
      }
    ]
  }

  const currentIndex = steps.findIndex(
    step => step.status === order.status
  )

  return steps.map((step, index) => ({
    title: step.title,
    description: step.description,
    date:
      index === 0
        ? formatDateTime(order.created_at)
        : index <= currentIndex
          ? 'Status reached'
          : 'Pending',
    completed: index <= currentIndex
  }))
}

// =========================================
// MY ORDERS COMPONENT
// =========================================

function MyOrders() {
  const [orders, setOrders] = useState([])
  const [activeFilter, setActiveFilter] = useState('All Orders')

  const [selectedOrder, setSelectedOrder] = useState(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [showCancelConfirmation, setShowCancelConfirmation] =
    useState(false)

  const [orderToCancel, setOrderToCancel] = useState(null)
  const [cancelling, setCancelling] = useState(false)

  // -----------------------------------------
  // FETCH CUSTOMER ORDERS
  // -----------------------------------------

  const fetchOrders = useCallback(async () => {
    try {
      const {
        data: { user },
        error: authError
      } = await supabase.auth.getUser()

      if (authError) throw authError

      if (!user) {
        setOrders([])
        setError('Please verify your mobile number to view your orders.')
        return
      }

      // Fetch customer's orders.
      const { data: orderData, error: orderError } = await supabase
        .from('orders')
        .select('*')
        .eq('customer_id', user.id)
        .order('created_at', { ascending: false })

      if (orderError) throw orderError

      if (!orderData || orderData.length === 0) {
        setOrders([])
        setSelectedOrder(null)
        setError('')
        return
      }

      const orderIds = orderData.map(order => order.id)

      const addressIds = [
        ...new Set(
          orderData
            .map(order => order.address_id)
            .filter(Boolean)
        )
      ]

      // Fetch related records.
      const [
        itemsResult,
        paymentsResult,
        deliveriesResult,
        addressesResult
      ] = await Promise.all([
        supabase
          .from('order_items')
          .select('*')
          .in('order_id', orderIds),

        supabase
          .from('payments')
          .select('*')
          .in('order_id', orderIds),

        supabase
          .from('deliveries')
          .select('*')
          .in('order_id', orderIds),

        addressIds.length
          ? supabase
              .from('customer_addresses')
              .select('*')
              .in('id', addressIds)
          : Promise.resolve({ data: [], error: null })
      ])

      if (itemsResult.error) throw itemsResult.error
      if (paymentsResult.error) throw paymentsResult.error
      if (deliveriesResult.error) throw deliveriesResult.error
      if (addressesResult.error) throw addressesResult.error

      const items = itemsResult.data || []
      const payments = paymentsResult.data || []
      const deliveries = deliveriesResult.data || []
      const addresses = addressesResult.data || []

      const formattedOrders = orderData.map(order => {
        const orderItems = items
          .filter(item => item.order_id === order.id)
          .map(item => ({
            id: item.id,
            name: item.product_name,
            quantity: item.quantity,
            unit: item.unit,
            price: Number(item.unit_price),
            image: item.product_image
          }))

        const payment = payments.find(
          item => item.order_id === order.id
        )

        const orderDeliveries = deliveries.filter(
          item => item.order_id === order.id
        )

        const address = addresses.find(
          item => item.id === order.address_id
        )

        return {
          id: order.order_number,
          databaseId: order.id,

          date: formatDate(order.created_at),
          createdAt: order.created_at,

          status: order.status,
          statusLabel: getStatusLabel(order.status),

          payment: getPaymentMethod(order.payment_method),

          paymentStatus: getPaymentStatus(
            payment?.status || order.payment_status
          ),
          refundStatusLabel: getRefundStatusLabel(
            payment?.refund_status,
            order.status
          ),
          refundAmount: Number(payment?.refund_amount || 0),

          total: Number(order.total_amount || 0),
          subtotal: Number(order.subtotal || 0),
          deliveryFee: Number(order.delivery_fee || 0),

          instructions: order.delivery_instructions || '',
          cancellationReason: order.cancellation_reason || '',

          address: {
            name: address?.full_name || 'Saved delivery address',
            phone: address?.phone || '',
            fullAddress: address?.address || '',
            area: address?.area || '',
            pincode: address?.pincode || '',
            landmark: address?.landmark || ''
          },

          items: orderItems,
          deliveries: orderDeliveries,

          deliveryDate: order.scheduled_delivery_date
            ? formatDate(order.scheduled_delivery_date)
            : 'To be confirmed',

          deliverySlot: order.scheduled_delivery_slot || 'Not scheduled',

          timeline: createTimeline(order)
        }
      })

      setOrders(formattedOrders)
      setError('')

      // Update an already-open order details modal.
      setSelectedOrder(previous => {
        if (!previous) return null

        return (
          formattedOrders.find(
            order => order.databaseId === previous.databaseId
          ) || null
        )
      })

    } catch (err) {
      console.error('My Orders loading error:', err)
      setError(err.message || 'Unable to load your orders.')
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
      await fetchOrders()
    }

    init()

    return () => {
      active = false
    }
  }, [fetchOrders])

  // -----------------------------------------
  // REFRESH WHEN CUSTOMER RETURNS TO PAGE
  // -----------------------------------------

  useEffect(() => {
    const handleFocus = () => {
      fetchOrders()
    }

    window.addEventListener('focus', handleFocus)

    return () => {
      window.removeEventListener('focus', handleFocus)
    }
  }, [fetchOrders])

  // -----------------------------------------
  // LIVE SUPABASE UPDATES
  // -----------------------------------------

  useEffect(() => {
    let channel = null
    let refreshTimer = null
    let isMounted = true

    const scheduleRefresh = () => {
      clearTimeout(refreshTimer)

      refreshTimer = setTimeout(() => {
        if (isMounted) {
          fetchOrders()
        }
      }, 700)
    }

    const setupRealtime = async () => {
      const {
        data: { user },
        error
      } = await supabase.auth.getUser()

      if (error || !user || !isMounted) return

      channel = supabase
        .channel(`customer-orders-${user.id}`)

        // Customer order changes.
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'orders',
            filter: `customer_id=eq.${user.id}`
          },
          scheduleRefresh
        )

        // Supplier delivery changes.
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'deliveries'
          },
          scheduleRefresh
        )

        // Payment changes.
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'payments'
          },
          scheduleRefresh
        )

        .subscribe((status, err) => {
          if (status === 'CHANNEL_ERROR') {
            console.error('Order realtime subscription error:', err)
          }
        })
    }

    setupRealtime()

    return () => {
      isMounted = false
      clearTimeout(refreshTimer)

      if (channel) {
        supabase.removeChannel(channel)
      }
    }
  }, [fetchOrders])

  // -----------------------------------------
  // FILTER ORDERS
  // -----------------------------------------

  const filteredOrders = orders.filter(order => {
    if (activeFilter === 'All Orders') return true

    if (activeFilter === 'Active') {
      return !['delivered', 'cancelled', 'rejected'].includes(order.status)
    }

    return order.status === activeFilter.toLowerCase()
  })

  // -----------------------------------------
  // ORDER COUNTS
  // -----------------------------------------

  const activeCount = orders.filter(
    order => !['delivered', 'cancelled', 'rejected'].includes(order.status)
  ).length

  const deliveredCount = orders.filter(
    order => order.status === 'delivered'
  ).length

  const cancelledCount = orders.filter(
    order => order.status === 'cancelled'
  ).length

  // -----------------------------------------
  // OPEN AND CLOSE DETAILS
  // -----------------------------------------

  const openOrderDetails = order => {
    setSelectedOrder(order)
  }

  const closeOrderDetails = () => {
    setSelectedOrder(null)
  }

  // -----------------------------------------
  // CANCEL ORDER
  // -----------------------------------------

  const confirmCancellation = order => {
    if (!['placed', 'confirmed'].includes(order.status)) {
      return
    }

    setOrderToCancel(order)
    setShowCancelConfirmation(true)
  }

  const handleCancelOrder = async () => {
    if (!orderToCancel || cancelling) return

    setCancelling(true)
    setError('')

    try {
      const { data, error } = await supabase.rpc(
        'cancel_customer_order',
        {
          p_order_id: orderToCancel.databaseId,
          p_reason: 'Cancelled by customer'
        }
      )

      if (error) throw error

      if (data !== true) {
        throw new Error('The order could not be cancelled.')
      }

      setShowCancelConfirmation(false)
      setOrderToCancel(null)
      setSelectedOrder(null)

      await fetchOrders()

    } catch (err) {
      console.error('Order cancellation error:', err)
      setError(err.message || 'Unable to cancel this order.')
    } finally {
      setCancelling(false)
    }
  }

  // -----------------------------------------
  // LOADING
  // -----------------------------------------

  if (loading) {
    return (
      <div className="customer-orders-page">
        <div className="orders-empty">
          <span>📦</span>
          <h3>Loading your orders...</h3>
          <p>Please wait while we retrieve your purchases.</p>
        </div>
      </div>
    )
  }

  // =========================================
  // PAGE UI
  // =========================================

  return (
    <div className="customer-orders-page">

      {/* PAGE HEADING */}

      <section className="orders-heading">

        <div>
          <span>YOUR AROGYA VANA ACCOUNT</span>

          <h1>My Orders</h1>

          <p>
            View your purchases, track deliveries and manage your orders.
          </p>
        </div>

        <Link
          to="/customer/products"
          className="orders-shop-button"
        >
          Continue Shopping →
        </Link>

      </section>

      {error && (
        <div className="orders-error-message">
          {error}
        </div>
      )}

      {/* ORDER SUMMARY */}

      <section className="orders-summary">

        <div className="orders-summary-card">
          <span className="orders-summary-icon">📦</span>
          <div>
            <small>Total Orders</small>
            <strong>{orders.length}</strong>
          </div>
        </div>

        <div className="orders-summary-card">
          <span className="orders-summary-icon">🚚</span>
          <div>
            <small>Active Orders</small>
            <strong>{activeCount}</strong>
          </div>
        </div>

        <div className="orders-summary-card">
          <span className="orders-summary-icon">✓</span>
          <div>
            <small>Delivered</small>
            <strong>{deliveredCount}</strong>
          </div>
        </div>

        <div className="orders-summary-card">
          <span className="orders-summary-icon">↩</span>
          <div>
            <small>Cancelled</small>
            <strong>{cancelledCount}</strong>
          </div>
        </div>

      </section>

      {/* ORDER HISTORY */}

      <section className="orders-list-section">

        <div className="orders-list-heading">

          <div>
            <h2>Order History</h2>
            <p>Manage and track your purchases.</p>
          </div>

          <div className="orders-filter-tabs">

            {filters.map(filter => (
              <button
                type="button"
                key={filter}
                className={activeFilter === filter ? 'active' : ''}
                onClick={() => setActiveFilter(filter)}
              >
                {filter}
              </button>
            ))}

          </div>

        </div>

        {filteredOrders.length > 0 ? (

          <div className="orders-list">

            {filteredOrders.map(order => (

              <article
                className="customer-order-card"
                key={order.databaseId}
              >

                <div className="customer-order-top">

                  <div>
                    <span>ORDER ID</span>
                    <strong>{order.id}</strong>
                  </div>

                  <div>
                    <span>ORDER DATE</span>
                    <strong>{order.date}</strong>
                  </div>

                  <div className="customer-order-status-wrapper">
                    <span>ORDER STATUS</span>

                    <strong
                      className={`customer-order-status ${getStatusClass(order.status)}`}
                    >
                      {order.statusLabel}
                    </strong>
                  </div>

                </div>

                <div className="customer-order-middle">

                  <div className="customer-order-products">

                    {order.items.slice(0, 3).map(item => (

                      <div
                        className="customer-order-product"
                        key={item.id}
                      >

                        <img
                          src={item.image || '/placeholder-product.svg'}
                          alt={item.name}
                        />

                        <div>
                          <strong>{item.name}</strong>
                          <small>
                            {item.quantity} {item.unit}
                          </small>
                        </div>

                      </div>

                    ))}

                    {order.items.length > 3 && (
                      <span className="customer-order-more">
                        +{order.items.length - 3} more
                      </span>
                    )}

                  </div>

                  <div className="customer-order-total">

                    <span>Order Total</span>

                    <strong>₹{formatPrice(order.total)}</strong>

                    <small>{order.payment}</small>

                  </div>

                </div>

                <div className="customer-order-bottom">

                  <span>
                    {order.status === 'delivered'
                      ? '✓ Delivered successfully'
                      : order.status === 'cancelled'
                        ? 'This order has been cancelled'
                        : order.status === 'rejected'
                          ? 'This order could not be fulfilled. Please contact customer support for assistance.'
                          : `Delivery: ${order.deliveryDate}`}
                  </span>

                  <div>

                    <button
                      type="button"
                      className="customer-order-details-button"
                      onClick={() => openOrderDetails(order)}
                    >
                      View Details
                    </button>

                    {!['delivered', 'cancelled', 'rejected'].includes(
                      order.status
                    ) && (
                      <button
                        type="button"
                        className="customer-order-track-button"
                        onClick={() => openOrderDetails(order)}
                      >
                        Track Order
                      </button>
                    )}

                  </div>

                </div>

              </article>

            ))}

          </div>

        ) : (

          <div className="orders-empty">

            <span>📦</span>

            <h3>
              {orders.length === 0
                ? 'No orders yet'
                : 'No orders found'}
            </h3>

            <p>
              {orders.length === 0
                ? 'Your new purchases will appear here.'
                : 'There are no orders in this category yet.'}
            </p>

            <Link to="/customer/products">
              Explore Products →
            </Link>

          </div>

        )}

      </section>

      {/* ORDER DETAILS MODAL */}

      {selectedOrder && (

        <div
          className="order-details-overlay"
          onClick={closeOrderDetails}
        >

          <div
            className="order-details-modal"
            onClick={event => event.stopPropagation()}
          >

            <div className="order-details-header">

              <div>
                <span>ORDER DETAILS</span>
                <h2>{selectedOrder.id}</h2>
                <div style={{ marginTop: '8px' }}>
                  <strong
                    className={`customer-order-status ${getStatusClass(selectedOrder.status)}`}
                  >
                    {selectedOrder.statusLabel}
                  </strong>
                </div>
              </div>

              <button
                type="button"
                onClick={closeOrderDetails}
                aria-label="Close order details"
              >
                ✕
              </button>

            </div>

            {selectedOrder.status === 'rejected' && (
              <div className="order-rejected-notice" role="alert">
                <strong>Order Rejected — Unable to Fulfill</strong>
                <p>
                  We are sorry, this order could not be fulfilled. Please
                  contact customer support for assistance with your order or any
                  applicable payment inquiries.
                </p>
                {selectedOrder.cancellationReason && (
                  <small>Note: {selectedOrder.cancellationReason}</small>
                )}
              </div>
            )}

            {/* TRACKING */}

            <section className="order-tracking-section">

              <h3>Order Tracking</h3>

              <p>
                {selectedOrder.status === 'rejected'
                  ? 'This order could not be fulfilled.'
                  : 'Follow your order from confirmation to delivery.'}
              </p>

              <div className="order-tracking-timeline">

                {selectedOrder.timeline.map((step, index) => (

                  <div
                    className={`order-tracking-step ${
                      step.completed ? 'completed' : ''
                    } ${step.rejected ? 'rejected' : ''}`.trim()}
                    key={`${step.title}-${index}`}
                  >

                    <div className="order-tracking-marker">
                      {step.rejected ? '✕' : step.completed ? '✓' : ''}
                    </div>

                    <div className="order-tracking-content">

                      <strong>{step.title}</strong>

                      <p>{step.description}</p>

                      <small>{step.date}</small>

                    </div>

                  </div>

                ))}

              </div>

            </section>

            {/* PRODUCTS */}

            <section className="order-details-section">

              <h3>Products Ordered</h3>

              {selectedOrder.items.map(item => (

                <div
                  className="order-detail-product"
                  key={item.id}
                >

                  <img
                    src={item.image || '/placeholder-product.svg'}
                    alt={item.name}
                  />

                  <div>
                    <strong>{item.name}</strong>

                    <small>
                      {item.quantity} {item.unit} × ₹{formatPrice(item.price)}
                    </small>
                  </div>

                  <strong>
                    ₹{formatPrice(item.price * item.quantity)}
                  </strong>

                </div>

              ))}

              <div className="order-details-total">
                <span>Subtotal</span>
                <strong>₹{formatPrice(selectedOrder.subtotal)}</strong>
              </div>

              <div className="order-details-total">
                <span>Delivery Charges</span>
                <strong>₹{formatPrice(selectedOrder.deliveryFee)}</strong>
              </div>

              <div className="order-details-total">
                <span>Order Total</span>
                <strong>₹{formatPrice(selectedOrder.total)}</strong>
              </div>

            </section>

            {/* ADDRESS */}

            <section className="order-details-section">

              <h3>Delivery Address</h3>

              <div className="order-delivery-address">

                <strong>{selectedOrder.address.name}</strong>

                <p>{selectedOrder.address.fullAddress}</p>

                <p>
                  {selectedOrder.address.area} - {selectedOrder.address.pincode}
                </p>

                {selectedOrder.address.landmark && (
                  <p>Landmark: {selectedOrder.address.landmark}</p>
                )}

                <small>
                  Mobile: {selectedOrder.address.phone}
                </small>

              </div>

              {selectedOrder.instructions && (
                <div className="order-delivery-address">
                  <strong>Delivery Instructions</strong>
                  <p>{selectedOrder.instructions}</p>
                </div>
              )}

            </section>

            {/* DELIVERY INFORMATION */}

            <section className="order-details-section">

              <h3>Delivery Information</h3>

              {selectedOrder.deliveries.length > 0 ? (

                <>
                  {selectedOrder.deliveries.map((delivery, index) => (

                    <div
                      className="order-payment-info"
                      key={delivery.id}
                    >

                      <div>
                        <span>
                          {selectedOrder.deliveries.length > 1
                            ? `Supplier Shipment ${index + 1} Status`
                            : 'Delivery Status'}
                        </span>
                        <strong>
                          {getDeliveryStatusLabel(delivery.status)}
                        </strong>
                      </div>

                      {delivery.delivery_partner_name && (
                        <div>
                          <span>Delivery Partner</span>
                          <strong>
                            {delivery.delivery_partner_name}
                          </strong>
                        </div>
                      )}

                    </div>

                  ))}

                  {selectedOrder.deliveries.length > 1 &&
                    selectedOrder.status !== 'rejected' &&
                    selectedOrder.deliveries.some(delivery =>
                      ['failed', 'issue_reported'].includes(delivery.status)
                    ) && (
                      <p className="order-cancellation-note">
                        One or more supplier shipments in this multi-supplier
                        order encountered a fulfilment issue while remaining
                        items continue as scheduled. Please contact customer
                        support if you need assistance with affected items.
                      </p>
                    )}
                </>

              ) : (

                <p>
                  {selectedOrder.status === 'rejected'
                    ? 'This order could not be fulfilled. Please contact customer support for assistance.'
                    : 'Delivery information will be updated by the supplier.'}
                </p>

              )}

            </section>

            {/* PAYMENT */}

            <section className="order-details-section">

              <h3>Payment Information</h3>

              <div className="order-payment-info">

                <div>
                  <span>Payment Method</span>
                  <strong>{selectedOrder.payment}</strong>
                </div>

                <div>
                  <span>Payment Status</span>
                  <strong>{selectedOrder.paymentStatus}</strong>
                </div>

                {selectedOrder.refundStatusLabel && (
                  <div>
                    <span>Refund Status</span>
                    <strong>{selectedOrder.refundStatusLabel}</strong>
                  </div>
                )}

                {selectedOrder.refundAmount > 0 && (
                  <div>
                    <span>Refund Amount</span>
                    <strong>₹{formatPrice(selectedOrder.refundAmount)}</strong>
                  </div>
                )}

              </div>

            </section>

            {/* ACTIONS */}

            <div className="order-details-actions">

              {['placed', 'confirmed'].includes(selectedOrder.status) && (

                <button
                  type="button"
                  className="order-cancel-button"
                  onClick={() => confirmCancellation(selectedOrder)}
                >
                  Cancel Order
                </button>

              )}

              <button
                type="button"
                className="order-close-button"
                onClick={closeOrderDetails}
              >
                Close
              </button>

            </div>

            {[
              'packing',
              'ready_for_delivery',
              'out_for_delivery'
            ].includes(selectedOrder.status) && (

              <p className="order-cancellation-note">
                Your order has entered preparation or delivery.
                Please contact customer support for cancellation assistance.
              </p>

            )}

          </div>

        </div>

      )}

      {/* CANCELLATION CONFIRMATION */}

      {showCancelConfirmation && (

        <div className="order-cancel-overlay">

          <div className="order-cancel-modal">

            <span>⚠️</span>

            <h3>Cancel this order?</h3>

            <p>
              Are you sure you want to cancel order{' '}
              <strong>{orderToCancel?.id}</strong>?
            </p>

            <div>

              <button
                type="button"
                disabled={cancelling}
                onClick={() => {
                  setShowCancelConfirmation(false)
                  setOrderToCancel(null)
                }}
              >
                Keep Order
              </button>

              <button
                type="button"
                disabled={cancelling}
                onClick={handleCancelOrder}
              >
                {cancelling ? 'Cancelling...' : 'Yes, Cancel Order'}
              </button>

            </div>

          </div>

        </div>

      )}

    </div>
  )
}

export default MyOrders