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

const formatStatusLabel = (status) => {
  switch ((status || '').toLowerCase()) {
    case 'approved':
      return 'Approved'
    case 'rejected':
      return 'Rejected'
    case 'suspended':
      return 'Suspended'
    case 'pending':
    default:
      return 'Pending'
  }
}

function Suppliers() {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [selectedSupplier, setSelectedSupplier] = useState(null)

  const [suppliers, setSuppliers] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [updatingId, setUpdatingId] = useState(null)
  const [confirmAction, setConfirmAction] = useState(null)
  const [rejectingId, setRejectingId] = useState(null)
  const [rejectionReason, setRejectionReason] = useState('')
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

    const loadSuppliers = async () => {
      setLoading(true)
      setLoadError('')

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
          throw new Error('Please sign in as an administrator to manage suppliers.')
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
          throw new Error('Administrator authorization is required to view suppliers.')
        }

        const { data, error } = await supabase
          .from('suppliers')
          .select(
            'id, user_id, business_name, description, contact_person, contact_phone, email, address, city, state, pincode, supplier_type, business_categories, delivery_areas_note, delivery_available, opening_time, closing_time, status, is_active, rejection_reason, created_at, updated_at'
          )
          .order('created_at', { ascending: false })

        if (error) {
          throw new Error(error.message || 'Unable to load supplier records.')
        }

        if (isMounted) {
          setSuppliers(data || [])
        }
      } catch (err) {
        if (isMounted) {
          setLoadError(err.message || 'Failed to load suppliers.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadSuppliers()

    return () => {
      isMounted = false
    }
  }, [refreshKey])

  const showFeedback = (message) => {
    setActionMessage(message)
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = setTimeout(() => {
      setActionMessage('')
    }, 3500)
  }

  const updateSupplierStatus = async (supplier, newStatus, reasonText = '') => {
    setUpdatingId(supplier.id)
    setActionError('')
    setActionMessage('')

    try {
      const payload = {
        status: newStatus,
      }

      if (newStatus === 'rejected') {
        payload.rejection_reason = reasonText.trim() || 'Application rejected by administrator.'
      } else if (newStatus === 'approved') {
        payload.rejection_reason = null
      }

      const { error } = await supabase
        .from('suppliers')
        .update(payload)
        .eq('id', supplier.id)

      if (error) {
        throw new Error(error.message || 'Unable to update supplier status.')
      }

      setConfirmAction(null)
      setRejectingId(null)
      setRejectionReason('')
      showFeedback(
        `${supplier.business_name} status updated to ${formatStatusLabel(newStatus)}.`
      )
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setActionError(err.message || 'Failed to update supplier status.')
    } finally {
      setUpdatingId(null)
    }
  }

  const filteredSuppliers = suppliers.filter((supplier) => {
    const matchesStatus =
      statusFilter === 'all' ||
      (supplier.status || '').toLowerCase() === statusFilter

    const locationText = [supplier.city, supplier.state, supplier.pincode]
      .filter(Boolean)
      .join(' ')

    const query = search.trim().toLowerCase()
    const matchesSearch =
      !query ||
      `${supplier.business_name || ''} ${supplier.contact_person || ''} ${supplier.id} ${supplier.contact_phone || ''} ${supplier.email || ''} ${locationText} ${supplier.status || ''}`
        .toLowerCase()
        .includes(query)

    return matchesStatus && matchesSearch
  })

  if (loading && suppliers.length === 0) {
    return (
      <div className="page-container">
        <div className="dashboard-heading">
          <h1>Supplier Management</h1>
          <p>Loading supplier applications and approved stores...</p>
        </div>
        <section className="data-section">
          <p className="no-suppliers">Fetching suppliers from database...</p>
        </section>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="page-container">
        <div className="dashboard-heading">
          <h1>Supplier Management</h1>
          <p>View and manage AROGYA VANA suppliers.</p>
        </div>
        <section className="data-section">
          <p className="no-suppliers" role="alert">
            {loadError}
          </p>
          <button
            type="button"
            className="approve-button"
            onClick={() => setRefreshKey((prev) => prev + 1)}
          >
            Retry
          </button>
        </section>
      </div>
    )
  }

  return (
    <div className="page-container">
      <div className="dashboard-heading">
        <h1>Supplier Management</h1>
        <p>View and manage AROGYA VANA suppliers.</p>
      </div>

      <section className="summary-grid">
        <div className="summary-card">
          <p>Total Suppliers</p>
          <h2>{suppliers.length}</h2>
        </div>

        <div className="summary-card">
          <p>Approved Suppliers</p>
          <h2>{suppliers.filter((s) => s.status === 'approved').length}</h2>
        </div>

        <div className="summary-card">
          <p>Pending Applications</p>
          <h2>{suppliers.filter((s) => s.status === 'pending').length}</h2>
        </div>

        <div className="summary-card">
          <p>Suspended Suppliers</p>
          <h2>{suppliers.filter((s) => s.status === 'suspended').length}</h2>
        </div>
      </section>

      <section className="data-section">
        <h2>All Suppliers</h2>

        {actionMessage && (
          <p
            className="status approved"
            style={{ display: 'inline-block', marginBottom: '14px' }}
            role="status"
          >
            {actionMessage}
          </p>
        )}

        {actionError && (
          <p
            className="status rejected"
            style={{ display: 'inline-block', marginBottom: '14px' }}
            role="alert"
          >
            {actionError}
          </p>
        )}

        <div
          style={{
            display: 'flex',
            gap: '12px',
            flexWrap: 'wrap',
            marginBottom: '16px',
          }}
        >
          <input
            className="search-input"
            style={{ flex: '1 1 260px', marginBottom: 0 }}
            type="text"
            placeholder="Search by supplier name, owner, email, phone or location..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search suppliers"
          />

          <select
            className="search-input"
            style={{ width: 'auto', minWidth: '180px', marginBottom: 0 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter suppliers by status"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="suspended">Suspended</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        <div className="supplier-list">
          {filteredSuppliers.map((supplier) => {
            const statusValue = (supplier.status || 'pending').toLowerCase()
            const statusLabel = formatStatusLabel(statusValue)
            const isBusy = updatingId === supplier.id
            const isRejecting = rejectingId === supplier.id
            const locationLabel =
              [supplier.city, supplier.state].filter(Boolean).join(', ') ||
              supplier.pincode ||
              'Not provided'

            return (
              <div className="supplier-card" key={supplier.id}>
                <div className="supplier-info">
                  <h3>{supplier.business_name}</h3>
                  <p>
                    Contact: {supplier.contact_person || 'Not specified'} | Type:{' '}
                    {supplier.supplier_type || 'Farm'}
                  </p>
                  <p>
                    {supplier.contact_phone || 'No phone'} •{' '}
                    {supplier.email || 'No email'}
                  </p>
                  <p>
                    Location: {locationLabel} • Active:{' '}
                    {supplier.is_active ? 'Yes' : 'No'}
                  </p>
                </div>

                <div className="supplier-actions">
                  <span className={`status ${statusValue}`}>
                    {statusLabel}
                  </span>

                  <button
                    type="button"
                    className="view-button"
                    onClick={() =>
                      setSelectedSupplier(
                        selectedSupplier === supplier.id ? null : supplier.id
                      )
                    }
                  >
                    {selectedSupplier === supplier.id ? 'Hide Details' : 'View Details'}
                  </button>

                  {statusValue === 'pending' && (
                    <>
                      <button
                        type="button"
                        className="approve-button"
                        disabled={isBusy}
                        onClick={() => {
                          setRejectingId(null)
                          setConfirmAction({
                            supplierId: supplier.id,
                            targetStatus: 'approved',
                            label: 'Approve Supplier Application',
                            description: `Approve "${supplier.business_name}" and grant Supplier Dashboard access?`,
                          })
                        }}
                      >
                        {isBusy ? 'Updating...' : 'Approve'}
                      </button>

                      <button
                        type="button"
                        className="reject-button"
                        disabled={isBusy}
                        onClick={() => {
                          setConfirmAction(null)
                          setRejectingId(isRejecting ? null : supplier.id)
                          setRejectionReason(supplier.rejection_reason || '')
                        }}
                      >
                        Reject
                      </button>
                    </>
                  )}

                  {statusValue === 'approved' && (
                    <button
                      type="button"
                      className="suspend-button"
                      disabled={isBusy}
                      onClick={() => {
                        setRejectingId(null)
                        setConfirmAction({
                          supplierId: supplier.id,
                          targetStatus: 'suspended',
                          label: 'Suspend Supplier Account',
                          description: `Suspend "${supplier.business_name}"? Their store will be deactivated and blocked from dashboard access.`,
                        })
                      }}
                    >
                      {isBusy ? 'Updating...' : 'Suspend'}
                    </button>
                  )}

                  {(statusValue === 'suspended' || statusValue === 'rejected') && (
                    <button
                      type="button"
                      className="approve-button"
                      disabled={isBusy}
                      onClick={() => {
                        setRejectingId(null)
                        setConfirmAction({
                          supplierId: supplier.id,
                          targetStatus: 'approved',
                          label:
                            statusValue === 'rejected'
                              ? 'Approve Rejected Application'
                              : 'Reactivate Supplier Account',
                          description: `${
                            statusValue === 'rejected' ? 'Approve' : 'Reactivate'
                          } "${supplier.business_name}" and enable their store?`,
                        })
                      }}
                    >
                      {isBusy
                        ? 'Updating...'
                        : statusValue === 'rejected'
                          ? 'Approve'
                          : 'Reactivate'}
                    </button>
                  )}
                </div>

                {confirmAction?.supplierId === supplier.id && (
                  <div className="supplier-details" role="alertdialog" aria-label={confirmAction.label}>
                    <h4>{confirmAction.label}</h4>
                    <p>{confirmAction.description}</p>
                    <div className="supplier-actions" style={{ marginTop: '10px', flexDirection: 'row', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className={
                          confirmAction.targetStatus === 'suspended'
                            ? 'suspend-button'
                            : 'approve-button'
                        }
                        disabled={isBusy}
                        onClick={() =>
                          updateSupplierStatus(supplier, confirmAction.targetStatus)
                        }
                      >
                        {isBusy ? 'Updating...' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        className="view-button"
                        disabled={isBusy}
                        onClick={() => setConfirmAction(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {isRejecting && (
                  <div className="supplier-details">
                    <h4>Reject Supplier Application</h4>
                    <input
                      className="search-input"
                      type="text"
                      placeholder="Enter reason for rejection..."
                      value={rejectionReason}
                      onChange={(e) => setRejectionReason(e.target.value)}
                      disabled={isBusy}
                    />
                    <div className="supplier-actions">
                      <button
                        type="button"
                        className="reject-button"
                        disabled={isBusy}
                        onClick={() =>
                          updateSupplierStatus(supplier, 'rejected', rejectionReason)
                        }
                      >
                        {isBusy ? 'Rejecting...' : 'Confirm Reject'}
                      </button>
                      <button
                        type="button"
                        className="view-button"
                        disabled={isBusy}
                        onClick={() => {
                          setRejectingId(null)
                          setRejectionReason('')
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {selectedSupplier === supplier.id && (
                  <div className="supplier-details">
                    <h4>Supplier Information</h4>
                    <p>
                      <strong>Business Name:</strong> {supplier.business_name}
                    </p>
                    <p>
                      <strong>Contact Person:</strong>{' '}
                      {supplier.contact_person || 'Not provided'}
                    </p>
                    <p>
                      <strong>Supplier ID:</strong> {supplier.id}
                    </p>
                    <p>
                      <strong>Phone:</strong>{' '}
                      {supplier.contact_phone || 'Not provided'}
                    </p>
                    <p>
                      <strong>Email:</strong> {supplier.email || 'Not provided'}
                    </p>
                    <p>
                      <strong>Address:</strong>{' '}
                      {[supplier.address, supplier.city, supplier.state, supplier.pincode]
                        .filter(Boolean)
                        .join(', ') || 'Not provided'}
                    </p>
                    <p>
                      <strong>Supplier Type:</strong>{' '}
                      {supplier.supplier_type || 'Farm'}
                    </p>
                    <p>
                      <strong>Categories:</strong>{' '}
                      {Array.isArray(supplier.business_categories) &&
                      supplier.business_categories.length > 0
                        ? supplier.business_categories.join(', ')
                        : 'Not specified'}
                    </p>
                    <p>
                      <strong>Delivery Available:</strong>{' '}
                      {supplier.delivery_available ? 'Yes' : 'No'}
                      {supplier.delivery_areas_note
                        ? ` (${supplier.delivery_areas_note})`
                        : ''}
                    </p>
                    <p>
                      <strong>Operating Hours:</strong>{' '}
                      {supplier.opening_time || '08:00'} –{' '}
                      {supplier.closing_time || '20:00'}
                    </p>
                    <p>
                      <strong>Approval Status:</strong> {statusLabel} •{' '}
                      <strong>Store Active:</strong>{' '}
                      {supplier.is_active ? 'Active' : 'Inactive'}
                    </p>
                    {supplier.rejection_reason && (
                      <p>
                        <strong>Rejection Reason:</strong>{' '}
                        {supplier.rejection_reason}
                      </p>
                    )}
                    <p>
                      <strong>Applied On:</strong> {formatDate(supplier.created_at)}
                    </p>
                    {supplier.description && (
                      <p>
                        <strong>Description:</strong> {supplier.description}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {filteredSuppliers.length === 0 && (
          <p className="no-suppliers">
            {suppliers.length === 0
              ? 'No suppliers registered yet.'
              : 'No suppliers match your search or status filter.'}
          </p>
        )}
      </section>
    </div>
  )
}

export default Suppliers
