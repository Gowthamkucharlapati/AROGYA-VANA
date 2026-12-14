import { useState, useEffect } from 'react'
import { supabase } from '../../services/supabaseClient'

const orderStatusFilters = [
  'All',
  'Awaiting Acceptance',
  'Preparing',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
  'Rejected',
]

const formatCurrency = (amount) => {
  const num = Number(amount || 0)
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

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

const mapOrderStatusLabel = (status) => {
  switch ((status || '').toLowerCase()) {
    case 'placed':
      return 'Awaiting Acceptance'
    case 'confirmed':
    case 'packing':
    case 'ready_for_delivery':
      return 'Preparing'
    case 'out_for_delivery':
      return 'Out for Delivery'
    case 'delivered':
      return 'Delivered'
    case 'cancelled':
      return 'Cancelled'
    case 'rejected':
      return 'Rejected'
    default:
      return status || 'Unknown'
  }
}

const mapRawOrderStatusLabel = (status) => {
  switch ((status || '').toLowerCase()) {
    case 'placed':
      return 'Order Placed'
    case 'confirmed':
      return 'Accepted by Supplier'
    case 'packing':
      return 'Packing'
    case 'ready_for_delivery':
      return 'Ready for Delivery'
    case 'out_for_delivery':
      return 'Out for Delivery'
    case 'delivered':
      return 'Delivered'
    case 'cancelled':
      return 'Cancelled'
    case 'rejected':
      return 'Rejected'
    default:
      return status || 'Unknown'
  }
}

const mapPaymentStatusLabel = (status) => {
  switch ((status || '').toLowerCase()) {
    case 'paid':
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

const buildTimeline = (rawStatus) => {
  const normalized = (rawStatus || '').toLowerCase()

  if (normalized === 'cancelled') {
    return [
      { label: 'Order Placed', completed: true },
      { label: 'Cancelled', completed: true },
    ]
  }

  if (normalized === 'rejected') {
    return [
      { label: 'Order Placed', completed: true },
      { label: 'Rejected by Supplier', completed: true },
    ]
  }

  const orderRank = {
    placed: 1,
    confirmed: 2,
    packing: 3,
    ready_for_delivery: 3,
    out_for_delivery: 4,
    delivered: 5,
  }
  const rank = orderRank[normalized] || 1

  return [
    { label: 'Order Placed', completed: rank >= 1 },
    { label: 'Accepted by Supplier', completed: rank >= 2 },
    { label: 'Preparing', completed: rank >= 3 },
    { label: 'Out for Delivery', completed: rank >= 4 },
    { label: 'Delivered', completed: rank >= 5 },
  ]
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
  const base = parts.join(', ')
  return addr.landmark ? `${base} (Landmark: ${addr.landmark})` : base || 'Address not available'
}

function Orders() {
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [selectedOrderId, setSelectedOrderId] = useState(null)

  useEffect(() => {
    let isMounted = true

    const loadOrders = async () => {
      setLoading(true)
      setLoadError('')

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
          throw new Error('Please sign in as an administrator to view orders.')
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
          throw new Error('Administrator authorization is required to view orders.')
        }

        const { data: orderRows, error: ordersError } = await supabase
          .from('orders')
          .select(
            'id, order_number, customer_id, address_id, status, subtotal, delivery_fee, discount_amount, total_amount, payment_method, payment_status, scheduled_delivery_date, scheduled_delivery_slot, delivery_instructions, cancellation_reason, created_at, updated_at'
          )
          .order('created_at', { ascending: false })

        if (ordersError) {
          throw new Error(ordersError.message || 'Unable to load orders.')
        }

        const baseOrders = orderRows || []
        if (baseOrders.length === 0) {
          if (isMounted) {
            setOrders([])
          }
          return
        }

        const orderIds = baseOrders.map((o) => o.id)
        const customerIds = [...new Set(baseOrders.map((o) => o.customer_id).filter(Boolean))]
        const addressIds = [...new Set(baseOrders.map((o) => o.address_id).filter(Boolean))]

        const [itemsRes, deliveriesRes, profilesRes, addressesRes] = await Promise.all([
          supabase
            .from('order_items')
            .select('id, order_id, supplier_id, product_name, unit, quantity, unit_price, total_price')
            .in('order_id', orderIds),
          supabase
            .from('deliveries')
            .select('id, order_id, supplier_id, status, delivered_at, updated_at')
            .in('order_id', orderIds),
          customerIds.length > 0
            ? supabase.from('profiles').select('id, full_name, phone').in('id', customerIds)
            : Promise.resolve({ data: [], error: null }),
          addressIds.length > 0
            ? supabase
                .from('customer_addresses')
                .select('id, full_name, phone, house, street, address, area, city, state, pincode, landmark')
                .in('id', addressIds)
            : Promise.resolve({ data: [], error: null }),
        ])

        const itemRows = itemsRes.data || []
        const deliveryRows = deliveriesRes.data || []
        const supplierIds = [
          ...new Set([
            ...itemRows.map((i) => i.supplier_id).filter(Boolean),
            ...deliveryRows.map((d) => d.supplier_id).filter(Boolean),
          ]),
        ]

        const suppliersRes =
          supplierIds.length > 0
            ? await supabase
                .from('suppliers')
                .select('id, business_name')
                .in('id', supplierIds)
            : { data: [], error: null }

        const profileMap = (profilesRes.data || []).reduce((acc, p) => {
          acc[p.id] = p
          return acc
        }, {})

        const addressMap = (addressesRes.data || []).reduce((acc, a) => {
          acc[a.id] = a
          return acc
        }, {})

        const supplierMap = (suppliersRes.data || []).reduce((acc, s) => {
          acc[s.id] = s.business_name
          return acc
        }, {})

        const itemsByOrder = itemRows.reduce((acc, item) => {
          if (!acc[item.order_id]) acc[item.order_id] = []
          acc[item.order_id].push(item)
          return acc
        }, {})

        const deliveriesByOrder = deliveryRows.reduce((acc, del) => {
          if (!acc[del.order_id]) acc[del.order_id] = []
          acc[del.order_id].push(del)
          return acc
        }, {})

        const enriched = baseOrders.map((order) => {
          const profile = profileMap[order.customer_id]
          const addr = addressMap[order.address_id]
          const orderItems = itemsByOrder[order.id] || []
          const orderDeliveries = deliveriesByOrder[order.id] || []

          const uniqueSupplierNames = [
            ...new Set(
              orderItems
                .map((i) => supplierMap[i.supplier_id])
                .filter(Boolean)
            ),
          ]

          const supplierLabel =
            uniqueSupplierNames.length === 0
              ? 'Supplier'
              : uniqueSupplierNames.length === 1
                ? uniqueSupplierNames[0]
                : `Multiple (${uniqueSupplierNames.join(', ')})`

          return {
            id: order.id,
            orderNumber: order.order_number,
            rawStatus: order.status,
            statusLabel: mapOrderStatusLabel(order.status),
            rawStatusLabel: mapRawOrderStatusLabel(order.status),
            customer: addr?.full_name || profile?.full_name || 'Customer',
            phone: addr?.phone || profile?.phone || 'Not provided',
            supplier: supplierLabel,
            items: orderItems.map((item) => ({
              id: item.id,
              name: item.product_name,
              quantity: item.quantity,
              unit: item.unit,
              totalPrice: item.total_price,
              supplierName: supplierMap[item.supplier_id] || 'Supplier',
            })),
            deliveries: orderDeliveries.map((del) => ({
              id: del.id,
              supplierName: supplierMap[del.supplier_id] || 'Supplier',
              status: del.status,
              deliveredAt: del.delivered_at,
            })),
            subtotal: Number(order.subtotal || 0),
            deliveryFee: Number(order.delivery_fee || 0),
            discountAmount: Number(order.discount_amount || 0),
            amount: Number(order.total_amount || 0),
            paymentMethod:
              (order.payment_method || '').toLowerCase() === 'online'
                ? 'Online'
                : 'Cash on Delivery',
            paymentStatus: mapPaymentStatusLabel(order.payment_status),
            orderDate: formatDateTime(order.created_at),
            deliveryAddress: formatAddress(addr),
            scheduledDate: order.scheduled_delivery_date,
            scheduledSlot: order.scheduled_delivery_slot,
            instructions: order.delivery_instructions,
            cancellationReason: order.cancellation_reason,
            timeline: buildTimeline(order.status),
          }
        })

        if (isMounted) {
          setOrders(enriched)
        }
      } catch (err) {
        if (isMounted) {
          setLoadError(err.message || 'Failed to load orders.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadOrders()

    return () => {
      isMounted = false
    }
  }, [refreshKey])

  const pendingCount = orders.filter(
    (order) => order.statusLabel === 'Awaiting Acceptance'
  ).length

  const preparingCount = orders.filter(
    (order) => order.statusLabel === 'Preparing'
  ).length

  const deliveryCount = orders.filter(
    (order) => order.statusLabel === 'Out for Delivery'
  ).length

  const deliveredCount = orders.filter(
    (order) => order.statusLabel === 'Delivered'
  ).length

  const filteredOrders = orders.filter((order) => {
    const itemNames = order.items.map((i) => i.name).join(' ')
    const query = search.trim().toLowerCase()
    const matchesSearch =
      !query ||
      `${order.orderNumber} ${order.id} ${order.customer} ${order.phone} ${order.supplier} ${itemNames}`
        .toLowerCase()
        .includes(query)

    const matchesStatus =
      statusFilter === 'All' || order.statusLabel === statusFilter

    return matchesSearch && matchesStatus
  })

  const getStatusClass = (statusLabel) => {
    if (statusLabel === 'Delivered') return 'approved'
    if (
      statusLabel === 'Preparing' ||
      statusLabel === 'Out for Delivery' ||
      statusLabel === 'Awaiting Acceptance'
    ) {
      return 'pending'
    }
    return 'suspended'
  }

  if (loading && orders.length === 0) {
    return (
      <div className="page-container">
        <div className="page-heading">
          <div>
            <h2>Orders Management</h2>
            <p>Loading customer orders across all suppliers...</p>
          </div>
        </div>
        <div className="data-section">
          <p className="no-suppliers">Fetching order records...</p>
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="page-container">
        <div className="page-heading">
          <div>
            <h2>Orders Management</h2>
            <p>Monitor customer orders across all suppliers.</p>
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
          <h2>Orders Management</h2>
          <p>Monitor customer orders across all suppliers.</p>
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
          <span>Total Orders</span>
          <h3>{orders.length}</h3>
        </div>

        <div className="summary-card">
          <span>Awaiting Acceptance</span>
          <h3>{pendingCount}</h3>
        </div>

        <div className="summary-card">
          <span>Preparing</span>
          <h3>{preparingCount}</h3>
        </div>

        <div className="summary-card">
          <span>Out for Delivery</span>
          <h3>{deliveryCount}</h3>
        </div>

        <div className="summary-card">
          <span>Delivered</span>
          <h3>{deliveredCount}</h3>
        </div>
      </div>

      <div className="data-section">
        <h3>All Orders</h3>

        <input
          className="search-input"
          type="text"
          placeholder="Search order number, customer, phone, supplier or item..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search orders"
        />

        <div className="inventory-filters">
          {orderStatusFilters.map((status) => (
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

        {filteredOrders.length === 0 ? (
          <p className="no-suppliers">
            {orders.length === 0
              ? 'No orders have been placed yet.'
              : 'No orders match your search or status filter.'}
          </p>
        ) : (
          <div className="supplier-list">
            {filteredOrders.map((order) => {
              const isExpanded = selectedOrderId === order.id

              return (
                <div className="supplier-card" key={order.id}>
                  <div className="supplier-info">
                    <h4>{order.orderNumber}</h4>
                    <p>
                      Customer: {order.customer} ({order.phone})
                    </p>
                    <p>Supplier: {order.supplier}</p>
                    <p>Order Date: {order.orderDate}</p>
                    <p>
                      Amount: {formatCurrency(order.amount)} • Payment:{' '}
                      {order.paymentMethod} ({order.paymentStatus})
                    </p>

                    <span
                      className={`status ${getStatusClass(order.statusLabel)}`}
                    >
                      {order.rawStatusLabel}
                    </span>
                  </div>

                  <div className="supplier-actions">
                    <button
                      type="button"
                      className="view-button"
                      onClick={() =>
                        setSelectedOrderId(isExpanded ? null : order.id)
                      }
                    >
                      {isExpanded ? 'Hide Details' : 'View Details'}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="inventory-details order-details">
                      <h4>Order Details</h4>

                      <p>
                        <strong>Order Number:</strong> {order.orderNumber} (
                        {order.id})
                      </p>
                      <p>
                        <strong>Customer:</strong> {order.customer}
                      </p>
                      <p>
                        <strong>Phone:</strong> {order.phone}
                      </p>
                      <p>
                        <strong>Supplier(s):</strong> {order.supplier}
                      </p>
                      <p>
                        <strong>Order Date:</strong> {order.orderDate}
                      </p>
                      <p>
                        <strong>Delivery Address:</strong>{' '}
                        {order.deliveryAddress}
                      </p>
                      {(order.scheduledDate || order.scheduledSlot) && (
                        <p>
                          <strong>Scheduled Delivery:</strong>{' '}
                          {[order.scheduledDate, order.scheduledSlot]
                            .filter(Boolean)
                            .join(' • ')}
                        </p>
                      )}
                      {order.instructions && (
                        <p>
                          <strong>Delivery Instructions:</strong>{' '}
                          {order.instructions}
                        </p>
                      )}
                      <p>
                        <strong>Payment Method:</strong> {order.paymentMethod}
                      </p>
                      <p>
                        <strong>Payment Status:</strong> {order.paymentStatus}
                      </p>
                      <p>
                        <strong>Summary:</strong> Subtotal{' '}
                        {formatCurrency(order.subtotal)} + Delivery{' '}
                        {formatCurrency(order.deliveryFee)} − Discount{' '}
                        {formatCurrency(order.discountAmount)} ={' '}
                        <strong>{formatCurrency(order.amount)}</strong>
                      </p>

                      <h4 className="order-subheading">Ordered Items</h4>
                      {order.items.length === 0 ? (
                        <p>No order items recorded.</p>
                      ) : (
                        order.items.map((item) => (
                          <p key={item.id}>
                            • {item.name} — {item.quantity} × {item.unit} (
                            {formatCurrency(item.totalPrice)}) —{' '}
                            {item.supplierName}
                          </p>
                        ))
                      )}

                      {order.deliveries.length > 0 && (
                        <>
                          <h4 className="order-subheading">
                            Supplier Fulfillment Splits
                          </h4>
                          {order.deliveries.map((del) => (
                            <p key={del.id}>
                              • {del.supplierName}: {del.status.replaceAll('_', ' ')}
                              {del.deliveredAt
                                ? ` (Delivered ${formatDateTime(del.deliveredAt)})`
                                : ''}
                            </p>
                          ))}
                        </>
                      )}

                      <h4 className="order-subheading">Order Timeline</h4>

                      <div className="order-timeline">
                        {order.timeline.map((step, index) => (
                          <div className="order-timeline-step" key={index}>
                            <span
                              className={`timeline-dot ${
                                step.completed ? 'completed' : ''
                              }`}
                            />
                            <span
                              className={
                                step.completed ? 'timeline-completed' : ''
                              }
                            >
                              {step.label}
                            </span>
                          </div>
                        ))}
                      </div>

                      {(order.rawStatus === 'cancelled' ||
                        order.rawStatus === 'rejected') && (
                        <div className="order-cancellation">
                          <strong>
                            {order.rawStatus === 'cancelled'
                              ? 'Cancellation Reason'
                              : 'Rejection Reason'}
                          </strong>
                          <p>
                            {order.cancellationReason || 'No reason provided.'}
                          </p>
                        </div>
                      )}

                      <p className="order-admin-note">
                        Admin monitoring view. Order fulfillment is managed per
                        supplier delivery record to preserve multi-supplier
                        workflows and audit history.
                      </p>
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

export default Orders
