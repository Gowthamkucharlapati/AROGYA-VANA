import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../services/supabaseClient'
import '../../styles/Admin/Reports.css'

const periodOptions = [
  { value: 'Today', label: 'Today' },
  { value: 'This Week', label: 'This Week' },
  { value: 'This Month', label: 'This Month' },
  { value: 'This Year', label: 'This Year' },
  { value: 'All Time', label: 'All Time' },
  { value: 'Custom', label: 'Custom Date Range' },
]

const formatCurrency = (amount) =>
  `₹${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`

const getPeriodStartDate = (period) => {
  const now = new Date()
  if (period === 'Today') {
    const start = new Date(now)
    start.setHours(0, 0, 0, 0)
    return start
  }
  if (period === 'This Week') {
    const start = new Date(now)
    const day = start.getDay()
    const diff = day === 0 ? 6 : day - 1
    start.setDate(start.getDate() - diff)
    start.setHours(0, 0, 0, 0)
    return start
  }
  if (period === 'This Month') {
    return new Date(now.getFullYear(), now.getMonth(), 1)
  }
  if (period === 'This Year') {
    return new Date(now.getFullYear(), 0, 1)
  }
  return null
}

function ReportsPeriodDropdown({ value, onChange }) {
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef(null)

  const selectedOption =
    periodOptions.find((option) => option.value === value) || periodOptions[0]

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
    <div className="reports-period-dropdown" ref={dropdownRef}>
      <button
        type="button"
        className={`reports-period-trigger ${isOpen ? 'open' : ''}`}
        onClick={() => setIsOpen((previous) => !previous)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
      >
        <span>{selectedOption.label}</span>

        <span className={`reports-period-arrow ${isOpen ? 'rotated' : ''}`}>
          ▼
        </span>
      </button>

      {isOpen && (
        <div
          className="reports-period-menu"
          role="listbox"
          aria-label="Select report period"
        >
          {periodOptions.map((option) => {
            const isSelected = value === option.value

            return (
              <button
                type="button"
                key={option.value}
                role="option"
                aria-selected={isSelected}
                className={`reports-period-option ${
                  isSelected ? 'selected' : ''
                }`}
                onClick={() => {
                  onChange(option.value)
                  setIsOpen(false)
                }}
              >
                <span>{option.label}</span>

                {isSelected && (
                  <span className="reports-period-check">✓</span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Reports() {
  const [period, setPeriod] = useState('This Month')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [supplierFilter, setSupplierFilter] = useState('all')

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [rawData, setRawData] = useState({
    orders: [],
    orderItems: [],
    payments: [],
    deliveries: [],
    products: [],
    categories: [],
    suppliers: [],
    customers: [],
    reviews: [],
  })

  useEffect(() => {
    let isMounted = true

    const loadAnalytics = async () => {
      setLoading(true)
      setLoadError('')

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
          throw new Error('Please sign in as an administrator to view reports.')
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
          throw new Error('Administrator authorization is required to view reports.')
        }

        const [
          ordersRes,
          orderItemsRes,
          paymentsRes,
          deliveriesRes,
          productsRes,
          categoriesRes,
          suppliersRes,
          customersRes,
          reviewsRes,
        ] = await Promise.all([
          supabase
            .from('orders')
            .select(
              'id, order_number, customer_id, status, total_amount, payment_method, payment_status, created_at'
            )
            .order('created_at', { ascending: false }),
          supabase
            .from('order_items')
            .select(
              'id, order_id, product_id, supplier_id, product_name, quantity, total_price'
            ),
          supabase
            .from('payments')
            .select(
              'id, order_id, amount, payment_method, status, paid_at, refunded_at, created_at'
            ),
          supabase
            .from('deliveries')
            .select('id, order_id, supplier_id, status, delivered_at, created_at'),
          supabase
            .from('products')
            .select(
              'id, supplier_id, category_id, name, stock_quantity, low_stock_threshold, status, moderation_status'
            ),
          supabase.from('categories').select('id, name'),
          supabase
            .from('suppliers')
            .select('id, business_name, status, is_active')
            .order('business_name', { ascending: true }),
          supabase
            .from('profiles')
            .select('id, role, status')
            .eq('role', 'customer'),
          supabase.from('reviews').select('id, rating, status'),
        ])

        const firstError =
          ordersRes.error ||
          orderItemsRes.error ||
          paymentsRes.error ||
          deliveriesRes.error ||
          productsRes.error ||
          suppliersRes.error ||
          customersRes.error ||
          reviewsRes.error

        if (firstError) {
          throw new Error(firstError.message || 'Unable to load analytics data.')
        }

        if (!isMounted) return

        setRawData({
          orders: ordersRes.data || [],
          orderItems: orderItemsRes.data || [],
          payments: paymentsRes.data || [],
          deliveries: deliveriesRes.data || [],
          products: productsRes.data || [],
          categories: categoriesRes.data || [],
          suppliers: suppliersRes.data || [],
          customers: customersRes.data || [],
          reviews: reviewsRes.data || [],
        })
      } catch (err) {
        if (isMounted) {
          setLoadError(err.message || 'Failed to load analytics.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadAnalytics()

    return () => {
      isMounted = false
    }
  }, [refreshKey])

  const analytics = useMemo(() => {
    const {
      orders,
      orderItems,
      payments,
      deliveries,
      products,
      categories,
      suppliers,
      customers,
      reviews,
    } = rawData

    const categoryMap = categories.reduce((acc, c) => {
      acc[c.id] = c.name
      return acc
    }, {})

    const productMap = products.reduce((acc, p) => {
      acc[p.id] = p
      return acc
    }, {})

    const supplierMap = suppliers.reduce((acc, s) => {
      acc[s.id] = s
      return acc
    }, {})

    // Date filter bounds
    let rangeStart = getPeriodStartDate(period)
    let rangeEnd = null

    if (period === 'Custom') {
      rangeStart = customStart ? new Date(`${customStart}T00:00:00`) : null
      rangeEnd = customEnd ? new Date(`${customEnd}T23:59:59.999`) : null
    }

    const orderIdsForSupplier =
      supplierFilter === 'all'
        ? null
        : new Set(
            orderItems
              .filter((item) => item.supplier_id === supplierFilter)
              .map((item) => item.order_id)
          )

    const filteredOrders = orders.filter((order) => {
      const created = new Date(order.created_at)
      if (rangeStart && created < rangeStart) return false
      if (rangeEnd && created > rangeEnd) return false

      if (statusFilter !== 'all') {
        const st = (order.status || '').toLowerCase()
        if (statusFilter === 'preparing') {
          if (!['confirmed', 'packing', 'ready_for_delivery'].includes(st)) {
            return false
          }
        } else if (statusFilter === 'cancelled_rejected') {
          if (!['cancelled', 'rejected'].includes(st)) return false
        } else if (st !== statusFilter) {
          return false
        }
      }

      if (orderIdsForSupplier && !orderIdsForSupplier.has(order.id)) {
        return false
      }

      return true
    })

    const filteredOrderIds = new Set(filteredOrders.map((o) => o.id))

    const filteredItems = orderItems.filter(
      (item) =>
        filteredOrderIds.has(item.order_id) &&
        (supplierFilter === 'all' || item.supplier_id === supplierFilter)
    )

    const filteredPayments = payments.filter((p) =>
      filteredOrderIds.has(p.order_id)
    )

    const filteredDeliveries = deliveries.filter(
      (d) =>
        filteredOrderIds.has(d.order_id) &&
        (supplierFilter === 'all' || d.supplier_id === supplierFilter)
    )

    const nonCancelledOrderIds = new Set(
      filteredOrders
        .filter((o) => !['cancelled', 'rejected'].includes(o.status))
        .map((o) => o.id)
    )

    // Order Analytics
    const totalOrders = filteredOrders.length
    const deliveredOrders = filteredOrders.filter(
      (o) => o.status === 'delivered'
    ).length
    const cancelledOrders = filteredOrders.filter((o) =>
      ['cancelled', 'rejected'].includes(o.status)
    ).length
    const pendingOrders = filteredOrders.filter(
      (o) => !['delivered', 'cancelled', 'rejected'].includes(o.status)
    ).length
    const deliveryRate =
      totalOrders > 0 ? Math.round((deliveredOrders / totalOrders) * 100) : 0

    // Gross order value (excluding cancelled/rejected orders)
    const grossOrderValue =
      supplierFilter === 'all'
        ? filteredOrders
            .filter((o) => nonCancelledOrderIds.has(o.id))
            .reduce((sum, o) => sum + Number(o.total_amount || 0), 0)
        : filteredItems
            .filter((item) => nonCancelledOrderIds.has(item.order_id))
            .reduce((sum, item) => sum + Number(item.total_price || 0), 0)

    // Daily/Monthly trend buckets from actual timestamps
    const trendMap = filteredOrders.reduce((acc, o) => {
      const d = new Date(o.created_at)
      if (Number.isNaN(d.getTime())) return acc
      const key =
        period === 'This Year' || period === 'All Time'
          ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
          : d.toISOString().slice(0, 10)
      if (!acc[key]) acc[key] = { label: key, orders: 0, orderValue: 0 }
      acc[key].orders += 1
      if (!['cancelled', 'rejected'].includes(o.status)) {
        acc[key].orderValue += Number(o.total_amount || 0)
      }
      return acc
    }, {})

    const orderTrends = Object.values(trendMap)
      .sort((a, b) => b.label.localeCompare(a.label))
      .slice(0, 7)

    // Sales by product (non-cancelled orders)
    const productSalesMap = {}
    filteredItems.forEach((item) => {
      if (!nonCancelledOrderIds.has(item.order_id)) return
      const prod = productMap[item.product_id]
      const catName = prod ? categoryMap[prod.category_id] || 'Uncategorized' : 'Uncategorized'
      const key = item.product_id || item.product_name
      if (!productSalesMap[key]) {
        productSalesMap[key] = {
          name: item.product_name || prod?.name || 'Product',
          category: catName,
          orders: new Set(),
          units: 0,
          revenue: 0,
        }
      }
      productSalesMap[key].orders.add(item.order_id)
      productSalesMap[key].units += Number(item.quantity || 0)
      productSalesMap[key].revenue += Number(item.total_price || 0)
    })

    const topProducts = Object.values(productSalesMap)
      .map((entry) => ({ ...entry, orderCount: entry.orders.size }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10)

    // Sales by category
    const categorySalesMap = {}
    filteredItems.forEach((item) => {
      if (!nonCancelledOrderIds.has(item.order_id)) return
      const prod = productMap[item.product_id]
      const catName = prod ? categoryMap[prod.category_id] || 'Uncategorized' : 'Uncategorized'
      if (!categorySalesMap[catName]) {
        categorySalesMap[catName] = { category: catName, units: 0, revenue: 0 }
      }
      categorySalesMap[catName].units += Number(item.quantity || 0)
      categorySalesMap[catName].revenue += Number(item.total_price || 0)
    })

    const categorySales = Object.values(categorySalesMap).sort(
      (a, b) => b.revenue - a.revenue
    )

    // Supplier performance
    const supplierPerfMap = {}
    filteredDeliveries.forEach((del) => {
      if (!supplierPerfMap[del.supplier_id]) {
        const sup = supplierMap[del.supplier_id]
        supplierPerfMap[del.supplier_id] = {
          id: del.supplier_id,
          name: sup?.business_name || 'Supplier',
          orders: 0,
          delivered: 0,
          salesValue: 0,
          status:
            sup?.status === 'approved' && sup?.is_active
              ? 'Active'
              : sup?.status || 'Inactive',
        }
      }
      supplierPerfMap[del.supplier_id].orders += 1
      if (del.status === 'delivered') {
        supplierPerfMap[del.supplier_id].delivered += 1
      }
    })

    filteredItems.forEach((item) => {
      if (!nonCancelledOrderIds.has(item.order_id)) return
      if (!supplierPerfMap[item.supplier_id]) {
        const sup = supplierMap[item.supplier_id]
        supplierPerfMap[item.supplier_id] = {
          id: item.supplier_id,
          name: sup?.business_name || 'Supplier',
          orders: 0,
          delivered: 0,
          salesValue: 0,
          status:
            sup?.status === 'approved' && sup?.is_active
              ? 'Active'
              : sup?.status || 'Inactive',
        }
      }
      supplierPerfMap[item.supplier_id].salesValue += Number(item.total_price || 0)
    })

    const supplierPerformance = Object.values(supplierPerfMap).sort(
      (a, b) => b.salesValue - a.salesValue
    )

    // Payment analytics (strict separation of collected vs pending COD)
    const onlineSuccessPayments = filteredPayments.filter(
      (p) => p.payment_method === 'online' && p.status === 'success'
    )
    const codSuccessPayments = filteredPayments.filter(
      (p) => p.payment_method === 'cod' && p.status === 'success'
    )
    const pendingPayments = filteredPayments.filter((p) => p.status === 'pending')
    const codPendingPayments = filteredPayments.filter(
      (p) => p.payment_method === 'cod' && p.status === 'pending'
    )
    const failedPayments = filteredPayments.filter((p) => p.status === 'failed')
    const refundedPayments = filteredPayments.filter((p) => p.status === 'refunded')

    const sumAmount = (rows) =>
      rows.reduce((sum, row) => sum + Number(row.amount || 0), 0)

    const collectedPaymentsTotal =
      sumAmount(onlineSuccessPayments) + sumAmount(codSuccessPayments)

    // Marketplace overview
    const activeCustomersInPeriod = new Set(
      filteredOrders.map((o) => o.customer_id).filter(Boolean)
    ).size
    const activeSuppliersCount = suppliers.filter(
      (s) => s.status === 'approved' && s.is_active
    ).length
    const activeProductsCount = products.filter(
      (p) => p.status === 'published' && p.moderation_status === 'approved'
    ).length
    const inStockProducts = products.filter(
      (p) => Number(p.stock_quantity || 0) > Number(p.low_stock_threshold ?? 5)
    ).length
    const lowStockProducts = products.filter(
      (p) =>
        Number(p.stock_quantity || 0) > 0 &&
        Number(p.stock_quantity || 0) <= Number(p.low_stock_threshold ?? 5)
    ).length
    const outOfStockProducts = products.filter(
      (p) => Number(p.stock_quantity || 0) <= 0
    ).length

    const avgRating =
      reviews.length > 0
        ? (
            reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) /
            reviews.length
          ).toFixed(1)
        : '0.0'

    return {
      totalOrders,
      deliveredOrders,
      cancelledOrders,
      pendingOrders,
      deliveryRate,
      grossOrderValue,
      collectedPaymentsTotal,
      orderTrends,
      topProducts,
      categorySales,
      supplierPerformance,
      paymentStats: {
        onlineSuccessCount: onlineSuccessPayments.length,
        onlineSuccessAmount: sumAmount(onlineSuccessPayments),
        codSuccessCount: codSuccessPayments.length,
        codSuccessAmount: sumAmount(codSuccessPayments),
        pendingCount: pendingPayments.length,
        pendingAmount: sumAmount(pendingPayments),
        codPendingCount: codPendingPayments.length,
        codPendingAmount: sumAmount(codPendingPayments),
        failedCount: failedPayments.length,
        failedAmount: sumAmount(failedPayments),
        refundedCount: refundedPayments.length,
        refundedAmount: sumAmount(refundedPayments),
      },
      marketplace: {
        totalCustomers: customers.length,
        activeCustomersInPeriod,
        activeSuppliersCount,
        activeProductsCount,
        inStockProducts,
        lowStockProducts,
        outOfStockProducts,
        totalReviews: reviews.length,
        avgRating,
      },
    }
  }, [rawData, period, customStart, customEnd, statusFilter, supplierFilter])

  if (loading && rawData.orders.length === 0 && rawData.suppliers.length === 0) {
    return (
      <div className="reports-page">
        <div className="page-heading">
          <div>
            <h2>Reports &amp; Analytics</h2>
            <p>Calculating marketplace analytics from live records...</p>
          </div>
        </div>
        <div className="reports-section">
          <p className="reports-muted">Fetching orders, payments, and catalog metrics...</p>
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="reports-page">
        <div className="page-heading">
          <div>
            <h2>Reports &amp; Analytics</h2>
            <p>Monitor marketplace performance and business activity</p>
          </div>
        </div>
        <div className="reports-section" role="alert">
          <h3>Unable to load reports</h3>
          <p className="reports-muted">{loadError}</p>
          <button
            type="button"
            className="reports-period-trigger"
            style={{ marginTop: '12px' }}
            onClick={() => setRefreshKey((prev) => prev + 1)}
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="reports-page">
      <div className="page-heading">
        <div>
          <h2>Reports &amp; Analytics</h2>
          <p>Monitor marketplace performance and verified transaction activity</p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <ReportsPeriodDropdown value={period} onChange={setPeriod} />

          <select
            className="reports-period-trigger"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter reports by order status"
          >
            <option value="all">All Order Statuses</option>
            <option value="placed">Placed</option>
            <option value="preparing">Preparing</option>
            <option value="out_for_delivery">Out for Delivery</option>
            <option value="delivered">Delivered</option>
            <option value="cancelled_rejected">Cancelled / Rejected</option>
          </select>

          <select
            className="reports-period-trigger"
            value={supplierFilter}
            onChange={(e) => setSupplierFilter(e.target.value)}
            aria-label="Filter reports by supplier"
          >
            <option value="all">All Suppliers</option>
            {rawData.suppliers.map((sup) => (
              <option key={sup.id} value={sup.id}>
                {sup.business_name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {period === 'Custom' && (
        <div
          className="reports-section"
          style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}
        >
          <label>
            From{' '}
            <input
              type="date"
              className="reports-period-trigger"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
            />
          </label>
          <label>
            To{' '}
            <input
              type="date"
              className="reports-period-trigger"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
            />
          </label>
        </div>
      )}

      <div className="reports-summary">
        <div className="reports-card">
          <span>Gross Order Value</span>
          <h3>{formatCurrency(analytics.grossOrderValue)}</h3>
          <small>Excludes cancelled/rejected orders</small>
        </div>

        <div className="reports-card">
          <span>Collected Payments</span>
          <h3>{formatCurrency(analytics.collectedPaymentsTotal)}</h3>
          <small>Verified successful payments only</small>
        </div>

        <div className="reports-card">
          <span>Total Orders</span>
          <h3>{analytics.totalOrders.toLocaleString('en-IN')}</h3>
          <small>{analytics.pendingOrders} active / pending</small>
        </div>

        <div className="reports-card">
          <span>Customers / Active Suppliers</span>
          <h3>
            {analytics.marketplace.totalCustomers} /{' '}
            {analytics.marketplace.activeSuppliersCount}
          </h3>
          <small>
            {analytics.marketplace.activeCustomersInPeriod} ordering in period
          </small>
        </div>
      </div>

      <div className="reports-section">
        <h3>Order Performance</h3>

        <div className="reports-performance-grid">
          <div className="reports-performance-item">
            <span>Delivered Orders</span>
            <strong>{analytics.deliveredOrders}</strong>
          </div>

          <div className="reports-performance-item">
            <span>Active / Pending Orders</span>
            <strong>{analytics.pendingOrders}</strong>
          </div>

          <div className="reports-performance-item">
            <span>Cancelled / Rejected</span>
            <strong>{analytics.cancelledOrders}</strong>
          </div>

          <div className="reports-performance-item">
            <span>Delivery Rate</span>
            <strong>{analytics.deliveryRate}%</strong>
          </div>
        </div>

        <div className="reports-progress-track">
          <div
            className="reports-progress-fill"
            style={{ width: `${analytics.deliveryRate}%` }}
          />
        </div>

        <small className="reports-muted">
          Delivered orders as a percentage of total filtered orders
        </small>
      </div>

      <div className="reports-section">
        <h3>Payment Analytics</h3>
        <div className="reports-performance-grid">
          <div className="reports-performance-item">
            <span>Successful Online ({analytics.paymentStats.onlineSuccessCount})</span>
            <strong>{formatCurrency(analytics.paymentStats.onlineSuccessAmount)}</strong>
          </div>

          <div className="reports-performance-item">
            <span>COD Pending Collection ({analytics.paymentStats.codPendingCount})</span>
            <strong>{formatCurrency(analytics.paymentStats.codPendingAmount)}</strong>
          </div>

          <div className="reports-performance-item">
            <span>All Pending ({analytics.paymentStats.pendingCount})</span>
            <strong>{formatCurrency(analytics.paymentStats.pendingAmount)}</strong>
          </div>

          <div className="reports-performance-item">
            <span>Failed / Refunded</span>
            <strong>
              {analytics.paymentStats.failedCount} failed ·{' '}
              {analytics.paymentStats.refundedCount} refunded
            </strong>
          </div>
        </div>
      </div>

      <div className="reports-section">
        <h3>Marketplace &amp; Catalog Health</h3>
        <div className="reports-performance-grid">
          <div className="reports-performance-item">
            <span>Approved Active Products</span>
            <strong>{analytics.marketplace.activeProductsCount}</strong>
          </div>

          <div className="reports-performance-item">
            <span>Availability (In / Low / Out)</span>
            <strong>
              {analytics.marketplace.inStockProducts} /{' '}
              {analytics.marketplace.lowStockProducts} /{' '}
              {analytics.marketplace.outOfStockProducts}
            </strong>
          </div>

          <div className="reports-performance-item">
            <span>Customer Reviews</span>
            <strong>
              {analytics.marketplace.avgRating} / 5 ({analytics.marketplace.totalReviews})
            </strong>
          </div>
        </div>
      </div>

      <div className="reports-section">
        <h3>Order Trends</h3>

        {analytics.orderTrends.length === 0 ? (
          <p className="reports-muted">No orders recorded in this period.</p>
        ) : (
          <div className="reports-table-wrapper">
            <table className="reports-table">
              <thead>
                <tr>
                  <th>Date / Month</th>
                  <th>Orders</th>
                  <th>Order Value</th>
                </tr>
              </thead>
              <tbody>
                {analytics.orderTrends.map((row) => (
                  <tr key={row.label}>
                    <td>{row.label}</td>
                    <td>{row.orders}</td>
                    <td>{formatCurrency(row.orderValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="reports-section">
        <h3>Sales by Product</h3>

        {analytics.topProducts.length === 0 ? (
          <p className="reports-muted">No product sales in the selected scope.</p>
        ) : (
          <div className="reports-table-wrapper">
            <table className="reports-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Orders</th>
                  <th>Units</th>
                  <th>Order Value</th>
                </tr>
              </thead>

              <tbody>
                {analytics.topProducts.map((product) => (
                  <tr key={product.name}>
                    <td>{product.name}</td>
                    <td>{product.category}</td>
                    <td>{product.orderCount}</td>
                    <td>{product.units}</td>
                    <td>{formatCurrency(product.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="reports-section">
        <h3>Sales by Category</h3>

        {analytics.categorySales.length === 0 ? (
          <p className="reports-muted">No category sales in the selected scope.</p>
        ) : (
          <div className="reports-table-wrapper">
            <table className="reports-table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Units Sold</th>
                  <th>Order Value</th>
                </tr>
              </thead>
              <tbody>
                {analytics.categorySales.map((cat) => (
                  <tr key={cat.category}>
                    <td>{cat.category}</td>
                    <td>{cat.units}</td>
                    <td>{formatCurrency(cat.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="reports-section">
        <h3>Supplier Performance</h3>

        {analytics.supplierPerformance.length === 0 ? (
          <p className="reports-muted">No supplier fulfillment records in this scope.</p>
        ) : (
          <div className="reports-table-wrapper">
            <table className="reports-table">
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Deliveries</th>
                  <th>Delivered</th>
                  <th>Delivery Rate</th>
                  <th>Order Value</th>
                  <th>Status</th>
                </tr>
              </thead>

              <tbody>
                {analytics.supplierPerformance.map((supplier) => {
                  const rate = supplier.orders
                    ? Math.round((supplier.delivered / supplier.orders) * 100)
                    : 0

                  return (
                    <tr key={supplier.id}>
                      <td>{supplier.name}</td>
                      <td>{supplier.orders}</td>
                      <td>{supplier.delivered}</td>
                      <td>{rate}%</td>
                      <td>{formatCurrency(supplier.salesValue)}</td>
                      <td>
                        <span className="reports-active-status">
                          {supplier.status}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="reports-note">
        All metrics above are calculated directly from Supabase records. Order
        value is separate from collected payments, pending COD orders are never
        counted as collected revenue, and AROGYA VANA currently operates with a
        0% platform fee and no separate settlement/payout ledger.
      </div>
    </div>
  )
}

export default Reports
