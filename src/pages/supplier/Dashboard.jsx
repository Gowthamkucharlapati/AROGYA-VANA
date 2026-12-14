import { useEffect, useState } from 'react'
import { supabase } from '../../services/supabaseClient'
import {
  IconArrowRight,
  IconCart,
  IconLeaf,
  IconPackage,
  IconPlus,
  IconTag
} from '../../components/customer/CustomerIcons'

const deliveryStatusLabels = {
  pending: 'Pending',
  accepted: 'Accepted',
  packing: 'Processing',
  ready_for_pickup: 'Ready for Pickup',
  picked_up: 'Out for Delivery',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  failed: 'Failed',
  issue_reported: 'Issue Reported',
  cancelled: 'Cancelled'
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

function Dashboard({ onNavigate }) {
  const [supplier, setSupplier] = useState(null)
  const [metrics, setMetrics] = useState({
    totalOrders: 0,
    weeklyOrders: 0,
    activeProducts: 0,
    totalProducts: 0,
    pendingOrders: 0,
    confirmedEarnings: 0
  })
  const [recentOrders, setRecentOrders] = useState([])
  const [lowStockProducts, setLowStockProducts] = useState([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let isMounted = true

    const loadDashboard = async () => {
      try {
        const {
          data: { user },
          error: authError
        } = await supabase.auth.getUser()

        if (authError) throw authError

        if (!user) {
          if (isMounted) {
            setError('Please sign in to view your supplier dashboard.')
          }
          return
        }

        const { data: supplierRecord, error: supplierError } = await supabase
          .from('suppliers')
          .select('id, business_name, status, is_active')
          .eq('user_id', user.id)
          .maybeSingle()

        if (supplierError) throw supplierError

        if (!supplierRecord) {
          if (isMounted) {
            setSupplier(null)
            setError('No supplier store profile was found for this account.')
          }
          return
        }

        const supplierId = supplierRecord.id

        const [
          productsResult,
          categoriesResult,
          deliveriesResult,
          orderItemsResult
        ] = await Promise.all([
          supabase
            .from('products')
            .select(
              'id, name, category_id, stock_quantity, low_stock_threshold, unit, status, moderation_status'
            )
            .eq('supplier_id', supplierId),

          supabase
            .from('categories')
            .select('id, name')
            .eq('is_active', true),

          supabase
            .from('deliveries')
            .select('id, order_id, status, created_at')
            .eq('supplier_id', supplierId)
            .order('created_at', { ascending: false }),

          supabase
            .from('order_items')
            .select('order_id, product_name, total_price')
            .eq('supplier_id', supplierId)
        ])

        if (productsResult.error) throw productsResult.error
        if (categoriesResult.error) throw categoriesResult.error
        if (deliveriesResult.error) throw deliveriesResult.error
        if (orderItemsResult.error) throw orderItemsResult.error

        const products = productsResult.data || []
        const deliveries = deliveriesResult.data || []
        const supplierItems = orderItemsResult.data || []

        const categoryMap = Object.fromEntries(
          (categoriesResult.data || []).map(cat => [cat.id, cat.name])
        )

        const orderIds = [...new Set(deliveries.map(item => item.order_id))]

        let ordersData = []
        let paymentsData = []
        let addressesData = []

        if (orderIds.length > 0) {
          const [ordersRes, paymentsRes] = await Promise.all([
            supabase
              .from('orders')
              .select('id, order_number, status, address_id, created_at')
              .in('id', orderIds),

            supabase
              .from('payments')
              .select('order_id, status')
              .in('order_id', orderIds)
          ])

          if (ordersRes.error) throw ordersRes.error
          if (paymentsRes.error) throw paymentsRes.error

          ordersData = ordersRes.data || []
          paymentsData = paymentsRes.data || []

          const addressIds = [
            ...new Set(ordersData.map(order => order.address_id).filter(Boolean))
          ]

          if (addressIds.length > 0) {
            const { data: addrData, error: addrError } = await supabase
              .from('customer_addresses')
              .select('id, full_name')
              .in('id', addressIds)

            if (!addrError && Array.isArray(addrData)) {
              addressesData = addrData
            }
          }
        }

        const orderMap = Object.fromEntries(ordersData.map(o => [o.id, o]))
        const addressMap = Object.fromEntries(
          addressesData.map(a => [a.id, a.full_name])
        )
        const paidOrderIds = new Set(
          paymentsData
            .filter(payment => payment.status === 'success')
            .map(payment => payment.order_id)
        )

        const sevenDaysAgo = new Date()
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)

        const weeklyOrders = deliveries.filter(
          d => d.created_at && new Date(d.created_at) >= sevenDaysAgo
        ).length

        const activeProducts = products.filter(
          p => p.status === 'published' && p.moderation_status === 'approved'
        ).length

        const pendingOrders = deliveries.filter(
          d => d.status === 'pending'
        ).length

        const confirmedEarnings = supplierItems
          .filter(item => {
            const parentOrder = orderMap[item.order_id]
            return (
              paidOrderIds.has(item.order_id) &&
              parentOrder &&
              !['cancelled', 'rejected'].includes(parentOrder.status)
            )
          })
          .reduce((total, item) => total + Number(item.total_price || 0), 0)

        const formattedRecentOrders = deliveries
          .slice(0, 6)
          .map(delivery => {
            const order = orderMap[delivery.order_id]
            if (!order) return null

            const items = supplierItems.filter(
              item => item.order_id === order.id
            )
            const orderSubtotal = items.reduce(
              (sum, item) => sum + Number(item.total_price || 0),
              0
            )
            const firstProductName = items[0]?.product_name || 'Order items'
            const productSummary =
              items.length > 1
                ? `${firstProductName} +${items.length - 1} more`
                : firstProductName

            return {
              id: order.order_number,
              customer: addressMap[order.address_id] || 'Customer',
              product: productSummary,
              amount: formatCurrency(orderSubtotal),
              date: formatDate(order.created_at),
              status: deliveryStatusLabels[delivery.status] || delivery.status
            }
          })
          .filter(Boolean)

        const mappedLowStock = products
          .filter(product => {
            const stock = Number(product.stock_quantity ?? 0)
            const threshold = Number(product.low_stock_threshold ?? 5)
            return stock <= threshold
          })
          .sort(
            (a, b) =>
              Number(a.stock_quantity ?? 0) - Number(b.stock_quantity ?? 0)
          )
          .map(product => {
            const stock = Number(product.stock_quantity ?? 0)
            return {
              id: product.id,
              name: product.name,
              category: categoryMap[product.category_id] || 'Uncategorized',
              stock: `${stock} ${product.unit || 'unit'}`,
              status: stock <= 0 ? 'Out of Stock' : 'Low Stock'
            }
          })

        if (isMounted) {
          setSupplier(supplierRecord)
          setMetrics({
            totalOrders: deliveries.length,
            weeklyOrders,
            activeProducts,
            totalProducts: products.length,
            pendingOrders,
            confirmedEarnings
          })
          setRecentOrders(formattedRecentOrders)
          setLowStockProducts(mappedLowStock)
          setError('')
        }
      } catch (err) {
        console.error('Supplier dashboard loading error:', err)
        if (isMounted) {
          setError(err.message || 'Unable to load supplier dashboard.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadDashboard()

    return () => {
      isMounted = false
    }
  }, [refreshKey])

  if (loading) {
    return (
      <div className="supplier-dashboard">
        <div className="supplier-summary-grid">
          {[1, 2, 3, 4].map(item => (
            <div className="supplier-summary-card" key={item}>
              <div className="av-skeleton" style={{ height: '16px', width: '50%', marginBottom: '16px' }} />
              <div className="av-skeleton" style={{ height: '32px', width: '65%', marginBottom: '12px' }} />
              <div className="av-skeleton" style={{ height: '14px', width: '80%' }} />
            </div>
          ))}
        </div>
        <div className="supplier-panel">
          <div className="av-skeleton" style={{ height: '220px' }} />
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="supplier-dashboard">
        <section className="supplier-panel">
          <h3>Unable to Load Dashboard</h3>
          <p>{error}</p>
          <button
            type="button"
            className="supplier-view-all"
            onClick={() => {
              setLoading(true)
              setRefreshKey(previous => previous + 1)
            }}
          >
            Try Again
          </button>
        </section>
      </div>
    )
  }

  const summaryCards = [
    {
      title: 'Total Orders',
      value: String(metrics.totalOrders),
      subtitle: `${metrics.weeklyOrders} orders in 7 days`,
      Icon: IconPackage,
      trend: 'Deliveries'
    },
    {
      title: 'Active Products',
      value: String(metrics.activeProducts),
      subtitle: `${metrics.totalProducts} total listed`,
      Icon: IconLeaf,
      trend: 'Approved'
    },
    {
      title: 'Pending Acceptance',
      value: String(metrics.pendingOrders).padStart(2, '0'),
      subtitle: 'Waiting for confirmation',
      Icon: IconCart,
      trend: metrics.pendingOrders > 0 ? 'Action needed' : 'Caught up'
    },
    {
      title: 'Confirmed Earnings',
      value: formatCurrency(metrics.confirmedEarnings),
      subtitle: 'Verified paid orders',
      Icon: IconTag,
      trend: 'Settled'
    }
  ]

  const isStoreActive = supplier?.status === 'approved' && supplier?.is_active

  return (
    <div className="supplier-dashboard">
      {/* HEADER GREETING */}
      <section className="supplier-welcome">
        <div>
          <span className="supplier-page-label">STORE PERFORMANCE</span>
          <h2>Welcome back, {supplier?.business_name || 'Partner'}</h2>
          <p>
            Track live customer orders, product approvals, and harvest stock in
            real time.
          </p>
        </div>

        <div className="supplier-welcome-right">
          <div className="supplier-store-status">
            <span className="store-status-dot" />
            <span>
              {isStoreActive
                ? 'Store Active'
                : supplier?.status === 'pending'
                  ? 'Pending Approval'
                  : 'Store Inactive'}
            </span>
          </div>

          <button
            type="button"
            className="supplier-btn-secondary"
            onClick={() => onNavigate('Orders')}
          >
            <span>Manage Orders</span>
            <IconArrowRight size={15} />
          </button>

          <button
            type="button"
            className="supplier-btn-primary"
            onClick={() => onNavigate('My Products')}
          >
            <IconPlus size={15} />
            <span>Add Product</span>
          </button>
        </div>
      </section>

      {/* KPI GRID */}
      <section className="supplier-summary-grid">
        {summaryCards.map(card => {
          const CardIcon = card.Icon
          return (
            <div className="supplier-summary-card" key={card.title}>
              <div className="supplier-card-top">
                <span>{card.title}</span>
                <div className="supplier-card-icon">
                  <CardIcon size={19} />
                </div>
              </div>
              <h3>{card.value}</h3>
              <div className="supplier-card-bottom">
                <span>{card.subtitle}</span>
                <small>{card.trend}</small>
              </div>
            </div>
          )
        })}
      </section>

      {/* 2-COLUMN WORKSPACE */}
      <div className="supplier-dashboard-grid">
        {/* RECENT ORDERS */}
        <section className="supplier-panel">
          <div className="supplier-section-heading">
            <div>
              <h3>Recent Customer Orders</h3>
              <p>Latest delivery assignments for your store.</p>
            </div>
            <button
              type="button"
              className="supplier-view-all"
              onClick={() => onNavigate('Orders')}
            >
              View All
            </button>
          </div>

          {recentOrders.length === 0 ? (
            <p className="supplier-empty-note">
              No customer orders received yet.
            </p>
          ) : (
            <div className="supplier-table-wrapper">
              <table className="supplier-table">
                <thead>
                  <tr>
                    <th>Order ID</th>
                    <th>Customer</th>
                    <th>Items</th>
                    <th>Amount</th>
                    <th>Date</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recentOrders.map(order => (
                    <tr key={order.id}>
                      <td className="supplier-order-id">{order.id}</td>
                      <td>{order.customer}</td>
                      <td>{order.product}</td>
                      <td className="supplier-amount">{order.amount}</td>
                      <td>{order.date}</td>
                      <td>
                        <span
                          className={`supplier-order-status ${order.status
                            .toLowerCase()
                            .replaceAll(' ', '-')}`}
                        >
                          {order.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* RIGHT SIDEBAR PANELS */}
        <div className="supplier-dashboard-side">
          <section className="supplier-panel">
            <div className="supplier-section-heading">
              <div>
                <h3>Quick Actions</h3>
                <p>Jump straight to store tools.</p>
              </div>
            </div>

            <div className="supplier-action-grid">
              <button
                type="button"
                onClick={() => onNavigate('My Products')}
              >
                <IconPlus size={17} />
                <span>New Product</span>
              </button>

              <button type="button" onClick={() => onNavigate('Inventory')}>
                <IconPackage size={17} />
                <span>Update Stock</span>
              </button>

              <button type="button" onClick={() => onNavigate('Orders')}>
                <IconCart size={17} />
                <span>Process Orders</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('Offers & Discounts')}
              >
                <IconTag size={17} />
                <span>Create Offer</span>
              </button>
            </div>
          </section>

          <section className="supplier-panel">
            <div className="supplier-section-heading">
              <div>
                <h3>Inventory Alerts</h3>
                <p>Items below stock threshold.</p>
              </div>
              <span className="supplier-alert-count">
                {lowStockProducts.length} Alerts
              </span>
            </div>

            {lowStockProducts.length === 0 ? (
              <p className="supplier-empty-note">
                All products have healthy stock levels.
              </p>
            ) : (
              <div className="supplier-stock-list">
                {lowStockProducts.slice(0, 5).map(product => (
                  <div className="supplier-stock-item" key={product.id}>
                    <div className="supplier-stock-product">
                      <strong>{product.name}</strong>
                      <span>{product.category}</span>
                    </div>

                    <div className="supplier-stock-right">
                      <span className="supplier-stock-quantity">
                        {product.stock}
                      </span>
                      <span
                        className={`supplier-stock-status ${
                          product.status === 'Out of Stock'
                            ? 'out-of-stock'
                            : ''
                        }`}
                      >
                        {product.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

export default Dashboard
