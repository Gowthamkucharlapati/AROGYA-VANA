import { useEffect, useState } from 'react'
import { supabase } from '../../services/supabaseClient'
import '../../styles/Supplier/Earnings.css'

const formatCurrency = (amount) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(amount || 0))

const formatDate = (date) => {
  if (!date) return '—'
  return new Date(date).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function getPaymentMethodLabel(method) {
  if (method === 'cod') return 'Cash on Delivery'
  if (method === 'online') return 'Online Payment'
  return method || 'Not specified'
}

function mapTransactionStatus(paymentStatus, orderStatus) {
  if (paymentStatus === 'refunded') return 'Refunded'
  if (paymentStatus === 'failed' || ['cancelled', 'rejected'].includes(orderStatus)) {
    return 'Failed'
  }
  if (paymentStatus === 'success') return 'Completed'
  return 'Pending'
}

function Earnings() {
  const [transactions, setTransactions] = useState([])
  const [platformFeePercent, setPlatformFeePercent] = useState(0)

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [activeFilter, setActiveFilter] = useState('All')
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedTransaction, setSelectedTransaction] = useState(null)
  const [showPayoutDetails, setShowPayoutDetails] = useState(false)

  useEffect(() => {
    let isMounted = true

    const loadEarnings = async () => {
      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError) throw authError

        if (!user) {
          if (isMounted) {
            setTransactions([])
            setLoadError('Please sign in to view your earnings.')
          }
          return
        }

        const [supplierResult, settingsResult] = await Promise.all([
          supabase
            .from('suppliers')
            .select('id, business_name')
            .eq('user_id', user.id)
            .maybeSingle(),

          supabase
            .from('platform_settings')
            .select('platform_fee_percent')
            .eq('id', 'default')
            .maybeSingle(),
        ])

        if (supplierResult.error) throw supplierResult.error

        const feePercent = Number(settingsResult.data?.platform_fee_percent || 0)

        if (!supplierResult.data) {
          if (isMounted) {
            setPlatformFeePercent(feePercent)
            setTransactions([])
            setLoadError('No supplier store profile was found for this account.')
          }
          return
        }

        const supplierId = supplierResult.data.id

        const { data: orderItems, error: itemsError } = await supabase
          .from('order_items')
          .select('id, order_id, product_name, total_price, created_at')
          .eq('supplier_id', supplierId)
          .order('created_at', { ascending: false })

        if (itemsError) throw itemsError

        if (!orderItems || orderItems.length === 0) {
          if (isMounted) {
            setPlatformFeePercent(feePercent)
            setTransactions([])
            setLoadError('')
          }
          return
        }

        const orderIds = [...new Set(orderItems.map((item) => item.order_id))]

        const [ordersResult, paymentsResult] = await Promise.all([
          supabase
            .from('orders')
            .select('id, order_number, status, payment_method, payment_status, address_id, created_at')
            .in('id', orderIds)
            .order('created_at', { ascending: false }),

          supabase
            .from('payments')
            .select('id, order_id, payment_method, status, gateway_name, gateway_transaction_id, paid_at, refund_status, refund_amount, created_at')
            .in('order_id', orderIds),
        ])

        if (ordersResult.error) throw ordersResult.error
        if (paymentsResult.error) throw paymentsResult.error

        const ordersData = ordersResult.data || []
        const paymentsData = paymentsResult.data || []

        const addressIds = [
          ...new Set(ordersData.map((order) => order.address_id).filter(Boolean)),
        ]

        let addressMap = {}
        if (addressIds.length > 0) {
          const { data: addresses, error: addressError } = await supabase
            .from('customer_addresses')
            .select('id, full_name')
            .in('id', addressIds)

          if (!addressError && Array.isArray(addresses)) {
            addressMap = Object.fromEntries(
              addresses.map((addr) => [addr.id, addr.full_name])
            )
          }
        }

        const paymentByOrderId = Object.fromEntries(
          paymentsData.map((payment) => [payment.order_id, payment])
        )

        const mappedTransactions = ordersData.map((order) => {
          const itemsForOrder = orderItems.filter(
            (item) => item.order_id === order.id
          )
          const supplierAmount = itemsForOrder.reduce(
            (sum, item) => sum + Number(item.total_price || 0),
            0
          )

          const firstProduct = itemsForOrder[0]?.product_name || 'Order items'
          const productSummary =
            itemsForOrder.length > 1
              ? `${firstProduct} +${itemsForOrder.length - 1} more`
              : firstProduct

          const payment = paymentByOrderId[order.id]
          const rawPaymentStatus = payment?.status || order.payment_status || 'pending'
          const rawMethod = payment?.payment_method || order.payment_method
          const displayStatus = mapTransactionStatus(rawPaymentStatus, order.status)

          return {
            id: payment?.id || order.id,
            orderId: order.order_number,
            customer: addressMap[order.address_id] || 'Customer',
            product: productSummary,
            date: payment?.paid_at || payment?.created_at || order.created_at,
            amount: supplierAmount,
            paymentMethod: getPaymentMethodLabel(rawMethod),
            rawMethod,
            rawPaymentStatus,
            orderStatus: order.status,
            gatewayRef: payment?.gateway_transaction_id || '',
            refundStatus: payment?.refund_status || 'not_requested',
            status: displayStatus,
          }
        })

        if (isMounted) {
          setPlatformFeePercent(feePercent)
          setTransactions(mappedTransactions)
          setLoadError('')
        }
      } catch (err) {
        console.error('Supplier earnings loading error:', err)
        if (isMounted) {
          setLoadError(err.message || 'Unable to load earnings.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadEarnings()

    return () => {
      isMounted = false
    }
  }, [refreshKey])

  const completedAmount = transactions
    .filter((item) => item.status === 'Completed')
    .reduce((total, item) => total + item.amount, 0)

  const onlinePaidAmount = transactions
    .filter((item) => item.status === 'Completed' && item.rawMethod === 'online')
    .reduce((total, item) => total + item.amount, 0)

  const pendingAmount = transactions
    .filter((item) => item.status === 'Pending')
    .reduce((total, item) => total + item.amount, 0)

  const failedOrRefundedAmount = transactions
    .filter((item) => ['Failed', 'Refunded'].includes(item.status))
    .reduce((total, item) => total + item.amount, 0)

  const search = searchTerm.toLowerCase()

  const filteredTransactions = transactions.filter((item) => {
    const matchesFilter =
      activeFilter === 'All' || item.status === activeFilter

    const matchesSearch =
      item.orderId.toLowerCase().includes(search) ||
      item.customer.toLowerCase().includes(search) ||
      item.product.toLowerCase().includes(search) ||
      item.paymentMethod.toLowerCase().includes(search)

    return matchesFilter && matchesSearch
  })

  const getStatusClass = (status) => {
    if (status === 'Completed') return 'earnings-status-completed'
    if (status === 'Pending') return 'earnings-status-pending'
    return 'earnings-status-processing'
  }

  return (
    <div className="earnings-page">

      {/* Page Header */}
      <div className="earnings-header">
        <div>
          <span className="earnings-eyebrow">FINANCIAL OVERVIEW</span>
          <h1>Earnings</h1>
          <p>Track your sales, payments and earnings in one place.</p>
        </div>

        <button
          className="earnings-payout-button"
          onClick={() => setShowPayoutDetails(true)}
        >
          <span>↗</span>
          Payout Details
        </button>
      </div>

      {/* Earnings Summary */}
      <div className="earnings-summary-grid">

        <div className="earnings-summary-card earnings-primary-card">
          <div className="earnings-card-top">
            <span>Confirmed Earnings</span>
            <span className="earnings-card-icon">₹</span>
          </div>

          <h2>{formatCurrency(completedAmount)}</h2>
          <p>Verified paid orders only</p>
        </div>

        <div className="earnings-summary-card">
          <div className="earnings-card-top">
            <span>Online Payments</span>
            <span className="earnings-card-icon">✓</span>
          </div>

          <h2>{formatCurrency(onlinePaidAmount)}</h2>
          <p>Successful online payments</p>
        </div>

        <div className="earnings-summary-card">
          <div className="earnings-card-top">
            <span>Pending Payments</span>
            <span className="earnings-card-icon">◷</span>
          </div>

          <h2>{formatCurrency(pendingAmount)}</h2>
          <p>Awaiting collection / COD</p>
        </div>

        <div className="earnings-summary-card">
          <div className="earnings-card-top">
            <span>Failed / Refunded</span>
            <span className="earnings-card-icon">↻</span>
          </div>

          <h2>{formatCurrency(failedOrRefundedAmount)}</h2>
          <p>Cancelled, failed or refunded</p>
        </div>

      </div>

      {/* Payment Information */}
      <div className="earnings-info-banner">
        <div className="earnings-info-icon">i</div>
        <div>
          <h3>Direct supplier payments</h3>
          <p>
            Customer payments are made directly to the supplier.
            AROGYA VANA platform fee is currently {platformFeePercent}%.
            Pending COD orders are counted only after collection confirmation.
          </p>
        </div>
      </div>

      {/* Transactions */}
      <section className="earnings-transactions-section">

        <div className="earnings-section-header">
          <div>
            <h2>Transaction History</h2>
            <p>Review payments associated with your customer orders.</p>
          </div>

          <span className="earnings-transaction-count">
            {filteredTransactions.length} transactions
          </span>
        </div>

        {/* Search and Filters */}
        <div className="earnings-toolbar">

          <div className="earnings-search">
            <span>⌕</span>
            <input
              type="text"
              placeholder="Search order, customer or product..."
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
            />
          </div>

          <div className="earnings-filters">
            {['All', 'Completed', 'Pending', 'Failed', 'Refunded'].map((filter) => (
              <button
                key={filter}
                className={
                  activeFilter === filter
                    ? 'earnings-filter active'
                    : 'earnings-filter'
                }
                onClick={() => setActiveFilter(filter)}
              >
                {filter}
              </button>
            ))}
          </div>

        </div>

        {loading ? (
          <div className="earnings-empty-state">
            <span>🌿</span>
            <h3>Loading earnings...</h3>
            <p>Please wait while we fetch your payment records.</p>
          </div>
        ) : loadError ? (
          <div className="earnings-empty-state">
            <span>⚠️</span>
            <h3>Unable to load earnings</h3>
            <p>{loadError}</p>
            <button
              type="button"
              className="earnings-view-button"
              onClick={() => {
                setLoading(true)
                setRefreshKey((previous) => previous + 1)
              }}
            >
              Try Again
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Transaction Table */}
            <div className="earnings-table-wrapper">
              <table className="earnings-table">
                <thead>
                  <tr>
                    <th>ORDER</th>
                    <th>CUSTOMER</th>
                    <th>DATE</th>
                    <th>PAYMENT METHOD</th>
                    <th>AMOUNT</th>
                    <th>STATUS</th>
                    <th></th>
                  </tr>
                </thead>

                <tbody>
                  {filteredTransactions.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.orderId}</strong>
                        <span className="earnings-product-name">
                          {item.product}
                        </span>
                      </td>

                      <td>{item.customer}</td>

                      <td>{formatDate(item.date)}</td>

                      <td>{item.paymentMethod}</td>

                      <td className="earnings-amount">
                        {formatCurrency(item.amount)}
                      </td>

                      <td>
                        <span className={`earnings-status ${getStatusClass(item.status)}`}>
                          {item.status}
                        </span>
                      </td>

                      <td>
                        <button
                          className="earnings-view-button"
                          onClick={() => setSelectedTransaction(item)}
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {filteredTransactions.length === 0 && (
                <div className="earnings-empty-state">
                  <span>⌕</span>
                  <h3>No transactions found</h3>
                  <p>
                    {transactions.length === 0
                      ? 'Order payment records will appear here once customers place orders.'
                      : 'Try changing your search or selected filter.'}
                  </p>
                </div>
              )}
            </div>

            {/* Mobile Transaction List */}
            <div className="earnings-mobile-list">
              {filteredTransactions.map((item) => (
                <div className="earnings-mobile-card" key={item.id}>

                  <div className="earnings-mobile-card-top">
                    <div>
                      <strong>{item.orderId}</strong>
                      <span>{formatDate(item.date)}</span>
                    </div>

                    <span className={`earnings-status ${getStatusClass(item.status)}`}>
                      {item.status}
                    </span>
                  </div>

                  <div className="earnings-mobile-product">
                    <span>{item.product}</span>
                    <strong>{formatCurrency(item.amount)}</strong>
                  </div>

                  <div className="earnings-mobile-card-bottom">
                    <span>{item.customer}</span>

                    <button
                      onClick={() => setSelectedTransaction(item)}
                    >
                      View Details →
                    </button>
                  </div>

                </div>
              ))}

              {filteredTransactions.length === 0 && (
                <div className="earnings-empty-state">
                  <h3>No transactions found</h3>
                  <p>
                    {transactions.length === 0
                      ? 'Order payment records will appear here once customers place orders.'
                      : 'Try changing your search or selected filter.'}
                  </p>
                </div>
              )}
            </div>
          </>
        )}

      </section>

      {/* Transaction Details Modal */}
      {selectedTransaction && (
        <div
          className="earnings-modal-overlay"
          onClick={() => setSelectedTransaction(null)}
        >
          <div
            className="earnings-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="earnings-modal-header">
              <div>
                <span>TRANSACTION DETAILS</span>
                <h2>{selectedTransaction.orderId}</h2>
              </div>

              <button
                onClick={() => setSelectedTransaction(null)}
                aria-label="Close transaction details"
              >
                ×
              </button>
            </div>

            <div className="earnings-modal-content">

              <div className="earnings-modal-amount">
                <span>Supplier Order Amount</span>
                <strong>{formatCurrency(selectedTransaction.amount)}</strong>
              </div>

              <div className="earnings-detail-row">
                <span>Customer</span>
                <strong>{selectedTransaction.customer}</strong>
              </div>

              <div className="earnings-detail-row">
                <span>Product</span>
                <strong>{selectedTransaction.product}</strong>
              </div>

              <div className="earnings-detail-row">
                <span>Date</span>
                <strong>{formatDate(selectedTransaction.date)}</strong>
              </div>

              <div className="earnings-detail-row">
                <span>Payment Method</span>
                <strong>{selectedTransaction.paymentMethod}</strong>
              </div>

              {selectedTransaction.gatewayRef && (
                <div className="earnings-detail-row">
                  <span>Reference</span>
                  <strong>{selectedTransaction.gatewayRef}</strong>
                </div>
              )}

              <div className="earnings-detail-row">
                <span>Payment Status</span>
                <span className={`earnings-status ${getStatusClass(selectedTransaction.status)}`}>
                  {selectedTransaction.status}
                </span>
              </div>

            </div>

            <button
              className="earnings-modal-close-button"
              onClick={() => setSelectedTransaction(null)}
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Payout Details Modal */}
      {showPayoutDetails && (
        <div
          className="earnings-modal-overlay"
          onClick={() => setShowPayoutDetails(false)}
        >
          <div
            className="earnings-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="earnings-modal-header">
              <div>
                <span>PAYMENT INFORMATION</span>
                <h2>Payout Details</h2>
              </div>

              <button
                onClick={() => setShowPayoutDetails(false)}
                aria-label="Close payout details"
              >
                ×
              </button>
            </div>

            <div className="earnings-modal-content">
              <div className="earnings-payout-note">
                <span>₹</span>
                <div>
                  <strong>Direct Payment Model</strong>
                  <p>
                    Customers pay suppliers directly. Confirmed earnings only
                    include payments recorded as successful.
                  </p>
                </div>
              </div>

              <div className="earnings-detail-row">
                <span>Payment model</span>
                <strong>Direct to Supplier</strong>
              </div>

              <div className="earnings-detail-row">
                <span>Platform fee</span>
                <strong>{platformFeePercent}%</strong>
              </div>

              <div className="earnings-detail-row">
                <span>Confirmed earnings</span>
                <strong>{formatCurrency(completedAmount)}</strong>
              </div>
            </div>

            <button
              className="earnings-modal-close-button"
              onClick={() => setShowPayoutDetails(false)}
            >
              Close
            </button>
          </div>
        </div>
      )}

    </div>
  )
}

export default Earnings
