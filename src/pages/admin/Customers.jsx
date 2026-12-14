import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../services/supabaseClient'

const formatDate = (dateValue) => {
  if (!dateValue) return '—'
  const date = new Date(dateValue)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

const formatCurrency = (amount) =>
  `₹${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`

const formatAddress = (addr) =>
  [
    addr.house,
    addr.street,
    addr.address,
    addr.area,
    addr.city,
    addr.state,
    addr.pincode,
  ]
    .filter(Boolean)
    .join(', ')

function Customers() {
  const [customers, setCustomers] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [selectedCustomerId, setSelectedCustomerId] = useState(null)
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

    const loadCustomers = async () => {
      setLoading(true)
      setLoadError('')

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
          throw new Error('Please sign in as an administrator to view customers.')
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
          throw new Error('Administrator authorization is required to view customers.')
        }

        const { data: customerProfiles, error: customersError } = await supabase
          .from('profiles')
          .select('id, full_name, phone, email, role, status, created_at')
          .eq('role', 'customer')
          .order('created_at', { ascending: false })

        if (customersError) {
          throw new Error(customersError.message || 'Unable to load customer profiles.')
        }

        const baseCustomers = customerProfiles || []
        const customerIds = baseCustomers.map((c) => c.id)

        let ordersByCustomer = {}
        let addressesByCustomer = {}

        if (customerIds.length > 0) {
          const [ordersRes, addressesRes] = await Promise.all([
            supabase
              .from('orders')
              .select('id, order_number, customer_id, status, total_amount, created_at')
              .in('customer_id', customerIds)
              .order('created_at', { ascending: false }),
            supabase
              .from('customer_addresses')
              .select('id, customer_id, house, street, address, area, city, state, pincode, is_default')
              .in('customer_id', customerIds),
          ])

          ordersByCustomer = (ordersRes.data || []).reduce((acc, order) => {
            if (!acc[order.customer_id]) acc[order.customer_id] = []
            acc[order.customer_id].push(order)
            return acc
          }, {})

          addressesByCustomer = (addressesRes.data || []).reduce((acc, addr) => {
            if (!acc[addr.customer_id]) acc[addr.customer_id] = []
            acc[addr.customer_id].push(addr)
            return acc
          }, {})
        }

        const enriched = baseCustomers.map((profile) => {
          const customerOrders = ordersByCustomer[profile.id] || []
          const customerAddresses = addressesByCustomer[profile.id] || []
          const primaryAddress =
            customerAddresses.find((a) => a.is_default) || customerAddresses[0]

          const locationLabel = primaryAddress
            ? [primaryAddress.city, primaryAddress.area]
                .filter(Boolean)
                .join(', ') || primaryAddress.pincode
            : 'No saved address'

          const normalizedStatus =
            (profile.status || 'active').toLowerCase() === 'suspended'
              ? 'Suspended'
              : 'Active'

          return {
            id: profile.id,
            name: profile.full_name || 'Customer',
            phone: profile.phone || 'Not provided',
            email: profile.email || 'Not provided',
            registeredAt: formatDate(profile.created_at),
            location: locationLabel,
            addresses: customerAddresses,
            ordersCount: customerOrders.length,
            recentOrders: customerOrders.slice(0, 5),
            status: normalizedStatus,
            rawStatus: (profile.status || 'active').toLowerCase(),
          }
        })

        if (isMounted) {
          setCustomers(enriched)
        }
      } catch (err) {
        if (isMounted) {
          setLoadError(err.message || 'Failed to load customers.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadCustomers()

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

  const toggleCustomerStatus = async (customer) => {
    const nextStatus = customer.rawStatus === 'suspended' ? 'active' : 'suspended'
    setUpdatingId(customer.id)
    setActionError('')
    setActionMessage('')

    try {
      const { error } = await supabase
        .from('profiles')
        .update({ status: nextStatus })
        .eq('id', customer.id)

      if (error) {
        throw new Error(error.message || 'Unable to update customer status.')
      }

      showToast(
        `${customer.name} account ${nextStatus === 'active' ? 'reactivated' : 'suspended'}.`
      )
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setActionError(err.message || 'Failed to update customer status.')
    } finally {
      setUpdatingId(null)
    }
  }

  const activeCount = customers.filter((c) => c.status === 'Active').length
  const suspendedCount = customers.filter((c) => c.status === 'Suspended').length

  const filteredCustomers = customers.filter((customer) => {
    const query = search.trim().toLowerCase()
    const matchesSearch =
      !query ||
      `${customer.name} ${customer.phone} ${customer.email} ${customer.id} ${customer.location}`
        .toLowerCase()
        .includes(query)

    const matchesStatus =
      statusFilter === 'all' || customer.rawStatus === statusFilter

    return matchesSearch && matchesStatus
  })

  if (loading && customers.length === 0) {
    return (
      <div className="customers-page">
        <div className="page-heading">
          <h1>Customer Management</h1>
          <p>Loading customer accounts...</p>
        </div>
        <div className="customer-list">
          <p>Fetching customer profiles from database...</p>
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="customers-page">
        <div className="page-heading">
          <h1>Customer Management</h1>
          <p>View and manage AROGYA VANA customers.</p>
        </div>
        <div className="customer-list">
          <p role="alert">{loadError}</p>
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
    <div className="customers-page">
      <div className="page-heading">
        <div>
          <h1>Customer Management</h1>
          <p>View and manage AROGYA VANA customers.</p>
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
          <p>Total Customers</p>
          <h2>{customers.length}</h2>
        </div>

        <div className="summary-card">
          <p>Active Customers</p>
          <h2>{activeCount}</h2>
        </div>

        <div className="summary-card">
          <p>Suspended Customers</p>
          <h2>{suspendedCount}</h2>
        </div>
      </div>

      {actionMessage && (
        <p
          className="status-active"
          style={{ display: 'inline-block', marginBottom: '14px' }}
          role="status"
        >
          {actionMessage}
        </p>
      )}

      {actionError && (
        <p
          className="status-suspended"
          style={{ display: 'inline-block', marginBottom: '14px' }}
          role="alert"
        >
          {actionError}
        </p>
      )}

      <div className="customer-list">
        <h2>All Customers</h2>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '12px' }}>
          <input
            type="text"
            style={{ flex: '1 1 240px', marginBottom: 0 }}
            placeholder="Search by name, email, phone, location or ID"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search customers"
          />

          <select
            className="search-input"
            style={{ width: 'auto', minWidth: '160px', marginBottom: 0 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter customers by status"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>

        {filteredCustomers.map((customer) => {
          const isExpanded = selectedCustomerId === customer.id
          const isBusy = updatingId === customer.id

          return (
            <div key={customer.id}>
              <div className="customer-item">
                <div>
                  <h3>{customer.name}</h3>
                  <p>
                    {customer.email} · {customer.phone}
                  </p>
                  <p>
                    {customer.location} · {customer.ordersCount}{' '}
                    {customer.ordersCount === 1 ? 'order' : 'orders'} · Joined{' '}
                    {customer.registeredAt}
                  </p>
                </div>

                <div className="supplier-actions">
                  <span
                    className={
                      customer.status === 'Active'
                        ? 'status-active'
                        : 'status-suspended'
                    }
                  >
                    {customer.status}
                  </span>

                  <button
                    type="button"
                    className="view-button"
                    onClick={() =>
                      setSelectedCustomerId(isExpanded ? null : customer.id)
                    }
                  >
                    {isExpanded ? 'Hide Details' : 'View Details'}
                  </button>

                  <button
                    type="button"
                    className={
                      customer.status === 'Active'
                        ? 'suspend-button'
                        : 'approve-button'
                    }
                    disabled={isBusy}
                    onClick={() => toggleCustomerStatus(customer)}
                  >
                    {isBusy
                      ? 'Updating...'
                      : customer.status === 'Active'
                        ? 'Suspend'
                        : 'Reactivate'}
                  </button>
                </div>
              </div>

              {isExpanded && (
                <div className="supplier-details" style={{ marginBottom: '12px' }}>
                  <h4>Customer Profile</h4>
                  <p>
                    <strong>Customer ID:</strong> {customer.id}
                  </p>
                  <p>
                    <strong>Email:</strong> {customer.email}
                  </p>
                  <p>
                    <strong>Phone:</strong> {customer.phone}
                  </p>
                  <p>
                    <strong>Registered:</strong> {customer.registeredAt}
                  </p>

                  <h4>Saved Addresses ({customer.addresses.length})</h4>
                  {customer.addresses.length === 0 ? (
                    <p>No saved addresses.</p>
                  ) : (
                    customer.addresses.map((addr) => (
                      <p key={addr.id}>
                        • {formatAddress(addr)}
                        {addr.is_default ? ' (Default)' : ''}
                      </p>
                    ))
                  )}

                  <h4>Recent Orders ({customer.ordersCount} total)</h4>
                  {customer.recentOrders.length === 0 ? (
                    <p>No orders placed yet.</p>
                  ) : (
                    customer.recentOrders.map((order) => (
                      <p key={order.id}>
                        • {order.order_number} — {formatCurrency(order.total_amount)} —{' '}
                        {order.status} ({formatDate(order.created_at)})
                      </p>
                    ))
                  )}
                </div>
              )}
            </div>
          )
        })}

        {filteredCustomers.length === 0 && (
          <p>
            {customers.length === 0
              ? 'No customer profiles found.'
              : 'No customers match your search or status filter.'}
          </p>
        )}
      </div>
    </div>
  )
}

export default Customers
