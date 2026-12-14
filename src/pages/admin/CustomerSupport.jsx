import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../services/supabaseClient'
import '../../styles/Admin/CustomerSupport.css'

const statusOptions = [
  { value: 'All', label: 'All Statuses' },
  { value: 'Open', label: 'Open' },
  { value: 'In Progress', label: 'In Progress' },
  { value: 'Resolved', label: 'Resolved' },
  { value: 'Closed', label: 'Closed' },
]

const priorityOptions = [
  { value: 'All', label: 'All Priorities' },
  { value: 'Urgent', label: 'Urgent' },
  { value: 'High', label: 'High' },
  { value: 'Medium', label: 'Medium' },
  { value: 'Normal', label: 'Normal' },
  { value: 'Low', label: 'Low' },
]

const formatStatusLabel = (status) => {
  switch ((status || '').toLowerCase()) {
    case 'in_progress':
      return 'In Progress'
    case 'resolved':
      return 'Resolved'
    case 'closed':
      return 'Closed'
    case 'open':
    default:
      return 'Open'
  }
}

const toDbStatus = (label) => {
  switch (label) {
    case 'In Progress':
      return 'in_progress'
    case 'Resolved':
      return 'resolved'
    case 'Closed':
      return 'closed'
    case 'Open':
    default:
      return 'open'
  }
}

const formatPriorityLabel = (priority) => {
  switch ((priority || '').toLowerCase()) {
    case 'urgent':
      return 'Urgent'
    case 'high':
      return 'High'
    case 'low':
      return 'Low'
    case 'normal':
      return 'Normal'
    case 'medium':
    default:
      return 'Medium'
  }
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

function SupportFilterDropdown({ value, onChange, options, label }) {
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
    <div className="support-filter-dropdown" ref={dropdownRef}>
      <button
        type="button"
        className={`support-filter-trigger ${isOpen ? 'open' : ''}`}
        onClick={() => setIsOpen((previous) => !previous)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
      >
        <span>{selectedOption.label}</span>

        <span className={`support-filter-arrow ${isOpen ? 'rotated' : ''}`}>
          ▼
        </span>
      </button>

      {isOpen && (
        <div
          className="support-filter-menu"
          role="listbox"
          aria-label={label}
        >
          {options.map((option) => {
            const isSelected = value === option.value

            return (
              <button
                type="button"
                key={option.value}
                role="option"
                aria-selected={isSelected}
                className={`support-filter-option ${
                  isSelected ? 'selected' : ''
                }`}
                onClick={() => {
                  onChange(option.value)
                  setIsOpen(false)
                }}
              >
                <span>{option.label}</span>

                {isSelected && (
                  <span className="support-filter-check">✓</span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function CustomerSupport() {
  const [currentUser, setCurrentUser] = useState(null)
  const [tickets, setTickets] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [priorityFilter, setPriorityFilter] = useState('All')
  const [selectedTicketId, setSelectedTicketId] = useState(null)
  const [reply, setReply] = useState('')
  const [updating, setUpdating] = useState(false)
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

    const loadTickets = async () => {
      setLoading(true)
      setLoadError('')

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
          throw new Error('Please sign in as an administrator to manage support tickets.')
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
          throw new Error('Administrator authorization is required to view support tickets.')
        }

        const { data, error } = await supabase
          .from('support_tickets')
          .select(
            'id, ticket_number, user_id, user_role, order_id, contact_name, contact_phone, category, subject, description, priority, status, admin_response, responded_by, responded_at, created_at, updated_at'
          )
          .order('created_at', { ascending: false })

        if (error) {
          throw new Error(error.message || 'Unable to load support tickets.')
        }

        const ticketRows = data || []
        const ticketIds = ticketRows.map((row) => row.id)
        const orderIds = [
          ...new Set(ticketRows.map((row) => row.order_id).filter(Boolean)),
        ]
        let messagesByTicket = {}
        let orderNumbersById = {}

        const [messagesRes, ordersRes] = await Promise.all([
          ticketIds.length > 0
            ? supabase
                .from('support_ticket_messages')
                .select(
                  'id, ticket_id, sender_id, sender_role, sender_name, message, created_at'
                )
                .in('ticket_id', ticketIds)
                .order('created_at', { ascending: true })
            : Promise.resolve({ data: [], error: null }),
          orderIds.length > 0
            ? supabase
                .from('orders')
                .select('id, order_number')
                .in('id', orderIds)
            : Promise.resolve({ data: [], error: null }),
        ])

        if (!messagesRes.error && Array.isArray(messagesRes.data)) {
          messagesByTicket = messagesRes.data.reduce((acc, msg) => {
            if (!acc[msg.ticket_id]) {
              acc[msg.ticket_id] = []
            }
            acc[msg.ticket_id].push(msg)
            return acc
          }, {})
        }

        if (!ordersRes.error && Array.isArray(ordersRes.data)) {
          orderNumbersById = ordersRes.data.reduce((acc, ord) => {
            acc[ord.id] = ord.order_number
            return acc
          }, {})
        }

        const mapped = ticketRows.map((row) => {
          const thread = [...(messagesByTicket[row.id] || [])]
          const trimmedLegacyResponse = (row.admin_response || '').trim()

          if (trimmedLegacyResponse) {
            const hasMatchingAdminMsg = thread.some(
              (msg) =>
                msg.sender_role === 'admin' &&
                (msg.message || '').trim() === trimmedLegacyResponse
            )
            if (!hasMatchingAdminMsg) {
              thread.unshift({
                id: `legacy-admin-${row.id}`,
                ticket_id: row.id,
                sender_role: 'admin',
                sender_name: 'Admin Support',
                message: trimmedLegacyResponse,
                created_at: row.responded_at || row.updated_at || row.created_at,
              })
            }
          }

          return {
            id: row.id,
            ticketNumber: row.ticket_number,
            userRole: row.user_role === 'supplier' ? 'Supplier' : 'Customer',
            customer: row.contact_name || 'User',
            phone: row.contact_phone || 'Not provided',
            subject: row.subject,
            category: row.category || 'General',
            orderNumber: row.order_id ? orderNumbersById[row.order_id] || '' : '',
            priority: formatPriorityLabel(row.priority),
            rawPriority: (row.priority || 'medium').toLowerCase(),
            status: formatStatusLabel(row.status),
            rawStatus: (row.status || 'open').toLowerCase(),
            date: formatDateTime(row.created_at),
            updatedAt: formatDateTime(row.updated_at || row.created_at),
            respondedAt: formatDateTime(row.responded_at),
            description: row.description,
            response: row.admin_response || '',
            messages: thread,
          }
        })

        if (!isMounted) return

        setCurrentUser(user)
        setTickets(mapped)
      } catch (err) {
        if (isMounted) {
          setLoadError(err.message || 'Failed to load support tickets.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadTickets()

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

  const selectedTicket =
    tickets.find((t) => t.id === selectedTicketId) || null

  const filteredTickets = tickets.filter((ticket) => {
    const query = search.trim().toLowerCase()
    const matchesSearch =
      !query ||
      ticket.ticketNumber.toLowerCase().includes(query) ||
      ticket.customer.toLowerCase().includes(query) ||
      ticket.phone.toLowerCase().includes(query) ||
      ticket.subject.toLowerCase().includes(query)

    const matchesStatus =
      statusFilter === 'All' || ticket.status === statusFilter

    const matchesPriority =
      priorityFilter === 'All' || ticket.priority === priorityFilter

    return matchesSearch && matchesStatus && matchesPriority
  })

  const updateTicketField = async (ticketId, payload, successText) => {
    setUpdating(true)
    setActionError('')
    setActionMessage('')

    try {
      const { error } = await supabase
        .from('support_tickets')
        .update(payload)
        .eq('id', ticketId)

      if (error) {
        throw new Error(error.message || 'Unable to update support ticket.')
      }

      showToast(successText)
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setActionError(err.message || 'Failed to update ticket.')
    } finally {
      setUpdating(false)
    }
  }

  const updateStatus = (ticketId, newStatusLabel) => {
    updateTicketField(
      ticketId,
      { status: toDbStatus(newStatusLabel) },
      `Ticket status updated to ${newStatusLabel}.`
    )
  }

  const updatePriority = (ticketId, newPriorityLabel) => {
    updateTicketField(
      ticketId,
      { priority: newPriorityLabel.toLowerCase() },
      `Ticket priority updated to ${newPriorityLabel}.`
    )
  }

  const saveResponse = async () => {
    const trimmed = reply.trim()
    if (!trimmed || !selectedTicket || !currentUser) return

    setUpdating(true)
    setActionError('')
    setActionMessage('')

    try {
      const { error: rpcError } = await supabase.rpc(
        'add_support_ticket_reply',
        {
          p_ticket_id: selectedTicket.id,
          p_message: trimmed,
        }
      )

      if (rpcError) {
        const msg = (rpcError.message || '').toLowerCase()
        const isMissingRpc =
          rpcError.code === '42883' ||
          rpcError.code === 'PGRST202' ||
          msg.includes('add_support_ticket_reply')

        if (!isMissingRpc) {
          throw new Error(
            rpcError.message || 'Unable to save admin response.'
          )
        }

        const { error: fallbackError } = await supabase
          .from('support_tickets')
          .update({
            admin_response: trimmed,
            responded_by: currentUser.id,
            responded_at: new Date().toISOString(),
          })
          .eq('id', selectedTicket.id)

        if (fallbackError) {
          throw new Error(
            fallbackError.message || 'Unable to save admin response.'
          )
        }
      }

      setReply('')
      showToast(`Admin response saved for ${selectedTicket.ticketNumber}.`)
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setActionError(err.message || 'Failed to save admin response.')
    } finally {
      setUpdating(false)
    }
  }

  const openCount = tickets.filter((t) => t.status === 'Open').length
  const progressCount = tickets.filter((t) => t.status === 'In Progress').length
  const resolvedCount = tickets.filter((t) => t.status === 'Resolved').length
  const urgentCount = tickets.filter((t) => t.priority === 'Urgent').length

  if (loading && tickets.length === 0) {
    return (
      <div className="support-page">
        <div className="page-heading">
          <div>
            <h2>Customer Support</h2>
            <p>Loading customer and supplier support tickets...</p>
          </div>
        </div>
        <div className="support-ticket-list">
          <p className="no-support-tickets">Fetching tickets from database...</p>
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="support-page">
        <div className="page-heading">
          <div>
            <h2>Customer Support</h2>
            <p>Manage customer and supplier support requests</p>
          </div>
        </div>
        <div className="support-ticket-list">
          <p className="no-support-tickets" role="alert">
            {loadError}
          </p>
          <button
            type="button"
            className="support-view-button"
            onClick={() => setRefreshKey((prev) => prev + 1)}
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="support-page">
      <div className="page-heading">
        <div>
          <h2>Customer Support</h2>
          <p>Manage customer and supplier support requests</p>
        </div>
        <button
          type="button"
          className="support-view-button"
          onClick={() => setRefreshKey((prev) => prev + 1)}
          disabled={loading}
        >
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      <div className="support-summary">
        <div className="support-summary-card">
          <span>Total Tickets</span>
          <h3>{tickets.length}</h3>
        </div>

        <div className="support-summary-card">
          <span>Open</span>
          <h3>{openCount}</h3>
        </div>

        <div className="support-summary-card">
          <span>In Progress</span>
          <h3>{progressCount}</h3>
        </div>

        <div className="support-summary-card">
          <span>Resolved</span>
          <h3>{resolvedCount}</h3>
        </div>

        <div className="support-summary-card">
          <span>Urgent</span>
          <h3>{urgentCount}</h3>
        </div>
      </div>

      {actionMessage && (
        <p
          className="support-status status-resolved"
          style={{ display: 'inline-block', marginBottom: '12px' }}
          role="status"
        >
          {actionMessage}
        </p>
      )}

      {actionError && (
        <p
          className="support-priority priority-urgent"
          style={{ display: 'inline-block', marginBottom: '12px' }}
          role="alert"
        >
          {actionError}
        </p>
      )}

      {/* SEARCH AND CUSTOM FILTERS */}
      <div className="support-filters">
        <input
          type="text"
          placeholder="Search ticket number, contact, phone or subject..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search support tickets"
        />

        <SupportFilterDropdown
          value={statusFilter}
          onChange={setStatusFilter}
          options={statusOptions}
          label="Filter by ticket status"
        />

        <SupportFilterDropdown
          value={priorityFilter}
          onChange={setPriorityFilter}
          options={priorityOptions}
          label="Filter by ticket priority"
        />
      </div>

      <div className="support-ticket-list">
        <h3>Support Tickets</h3>

        {filteredTickets.length === 0 ? (
          <p className="no-support-tickets">
            {tickets.length === 0
              ? 'No support tickets submitted yet.'
              : 'No support tickets match your search or filters.'}
          </p>
        ) : (
          filteredTickets.map((ticket) => (
            <div className="support-ticket" key={ticket.id}>
              <div className="support-ticket-info">
                <div className="support-ticket-title">
                  <strong>{ticket.subject}</strong>
                  <span className="support-ticket-id">
                    {ticket.ticketNumber}
                  </span>
                </div>

                <p>
                  {ticket.customer} ({ticket.userRole}) · {ticket.phone}
                </p>

                <div className="support-ticket-meta">
                  <span>{ticket.category}</span>

                  <span
                    className={`support-priority priority-${ticket.priority.toLowerCase()}`}
                  >
                    {ticket.priority}
                  </span>

                  <span
                    className={`support-status status-${ticket.status
                      .toLowerCase()
                      .replace(' ', '-')}`}
                  >
                    {ticket.status}
                  </span>

                  <span>{ticket.date}</span>

                  {ticket.messages.length > 0 && (
                    <span>
                      {ticket.messages.length}{' '}
                      {ticket.messages.length === 1 ? 'reply' : 'replies'}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                className="support-view-button"
                onClick={() => {
                  setSelectedTicketId(ticket.id)
                  setReply('')
                  setActionError('')
                }}
              >
                View Ticket
              </button>
            </div>
          ))
        )}
      </div>

      {selectedTicket && (
        <div className="support-detail-panel">
          <div className="support-detail-header">
            <div>
              <h3>Ticket Details</h3>
              <p>
                {selectedTicket.ticketNumber} ({selectedTicket.id})
              </p>
            </div>

            <button
              type="button"
              className="support-close-button"
              onClick={() => setSelectedTicketId(null)}
            >
              Close
            </button>
          </div>

          <div className="support-detail-grid">
            <p>
              <strong>Requester:</strong> {selectedTicket.customer} (
              {selectedTicket.userRole})
            </p>
            <p>
              <strong>Phone:</strong> {selectedTicket.phone}
            </p>
            <p>
              <strong>Category:</strong> {selectedTicket.category}
            </p>
            <p>
              <strong>Priority:</strong> {selectedTicket.priority}
            </p>
            <p>
              <strong>Created:</strong> {selectedTicket.date}
            </p>
            <p>
              <strong>Latest Update:</strong> {selectedTicket.updatedAt}
            </p>
            <p>
              <strong>Status:</strong> {selectedTicket.status}
            </p>
            {selectedTicket.orderNumber && (
              <p>
                <strong>Related Order:</strong> {selectedTicket.orderNumber}
              </p>
            )}
          </div>

          <div className="support-description">
            <h4>Issue Description</h4>
            <p>{selectedTicket.description}</p>
          </div>

          <div className="support-response">
            <h4>
              Conversation History ({selectedTicket.messages.length})
            </h4>

            {selectedTicket.messages.length === 0 ? (
              <p className="support-existing-response">
                No replies recorded on this ticket yet.
              </p>
            ) : (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                {selectedTicket.messages.map((msg) => {
                  const roleLabel =
                    msg.sender_role === 'admin'
                      ? 'Admin Support'
                      : msg.sender_role === 'supplier'
                        ? 'Supplier'
                        : 'Customer'

                  return (
                    <div
                      key={msg.id}
                      className="support-existing-response"
                      style={
                        msg.sender_role === 'admin'
                          ? undefined
                          : {
                              background: '#f7f8f5',
                              border: '1px solid #dfe7df',
                              color: '#26332d',
                            }
                      }
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: '8px',
                          marginBottom: '6px',
                          fontSize: '12px',
                        }}
                      >
                        <strong>
                          {msg.sender_name || roleLabel} ({roleLabel})
                        </strong>
                        <span>{formatDateTime(msg.created_at)}</span>
                      </div>
                      <div style={{ whiteSpace: 'pre-wrap' }}>
                        {msg.message}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="support-status-update">
            <label htmlFor="admin-ticket-status">Update Ticket Status</label>
            <select
              id="admin-ticket-status"
              value={selectedTicket.status}
              disabled={updating}
              onChange={(e) => updateStatus(selectedTicket.id, e.target.value)}
            >
              <option value="Open">Open</option>
              <option value="In Progress">In Progress</option>
              <option value="Resolved">Resolved</option>
              <option value="Closed">Closed</option>
            </select>
          </div>

          <div className="support-status-update">
            <label htmlFor="admin-ticket-priority">Update Priority</label>
            <select
              id="admin-ticket-priority"
              value={selectedTicket.priority}
              disabled={updating}
              onChange={(e) =>
                updatePriority(selectedTicket.id, e.target.value)
              }
            >
              <option value="Low">Low</option>
              <option value="Normal">Normal</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Urgent">Urgent</option>
            </select>
          </div>

          <div className="support-response">
            <h4>Add Admin Response / Resolution Note</h4>

            <textarea
              placeholder="Write an admin response or resolution note..."
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              rows="4"
              disabled={updating}
            />

            <button
              type="button"
              className="support-save-button"
              onClick={saveResponse}
              disabled={updating || !reply.trim()}
            >
              {updating ? 'Saving...' : 'Save Response'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default CustomerSupport
