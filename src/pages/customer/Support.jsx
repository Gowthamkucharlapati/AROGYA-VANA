import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../services/supabaseClient'
import '../../styles/Customer/Support.css'

const faqs = [
  {
    question: 'How can I track my order?',
    answer:
      'Visit My Orders from the bottom navigation. Select an order to view its current status and delivery timeline.'
  },
  {
    question: 'Can I cancel my order?',
    answer:
      'You can cancel an order before packing begins. Once packing has started, please contact our support team.'
  },
  {
    question: 'What should I do if I receive damaged products?',
    answer:
      'Report the issue through this Support section within 24 hours of delivery. Our support team will review your complaint.'
  },
  {
    question: 'How do refunds work?',
    answer:
      'Approved online payment refunds will be returned to the original payment method. COD refunds will follow the approved refund process.'
  },
  {
    question: 'Can I change my delivery time slot?',
    answer:
      'Delivery slot changes are currently handled through customer support.'
  }
]

const categories = [
  'Order',
  'Delivery',
  'Payment',
  'Product Quality',
  'Refund',
  'Supplier',
  'Other'
]

function extractTenDigitPhone(value) {
  const digits = String(value || '').replace(/\D/g, '')
  return digits.length >= 10 ? digits.slice(-10) : digits
}

function generateTicketNumber() {
  const randomSuffix = Math.floor(1000 + Math.random() * 9000)
  const timePart = Date.now().toString().slice(-4)
  return `AVT-${timePart}${randomSuffix}`
}

function formatStatusLabel(status) {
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

function getStatusClass(status) {
  switch ((status || '').toLowerCase()) {
    case 'in_progress':
      return 'support-status-progress'
    case 'resolved':
      return 'support-status-resolved'
    case 'closed':
      return 'support-status-closed'
    case 'open':
    default:
      return 'support-status-open'
  }
}

function formatDate(dateValue) {
  if (!dateValue) return '—'
  const date = new Date(dateValue)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  })
}

function formatDateTime(dateValue) {
  if (!dateValue) return '—'
  const date = new Date(dateValue)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function Support() {
  const [currentUser, setCurrentUser] = useState(null)
  const [profileDefaults, setProfileDefaults] = useState({ name: '', mobile: '' })
  const [customerOrders, setCustomerOrders] = useState([])
  const [tickets, setTickets] = useState([])
  const [messagesByTicket, setMessagesByTicket] = useState({})

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [activeTab, setActiveTab] = useState('tickets')
  const [showForm, setShowForm] = useState(false)
  const [selectedTicketId, setSelectedTicketId] = useState(null)
  const [openFaq, setOpenFaq] = useState(null)
  const [successMessage, setSuccessMessage] = useState('')

  const [formError, setFormError] = useState('')
  const [submittingTicket, setSubmittingTicket] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [replyError, setReplyError] = useState('')
  const [submittingReply, setSubmittingReply] = useState(false)

  const [form, setForm] = useState({
    name: '',
    mobile: '',
    category: 'Order',
    subject: '',
    description: '',
    orderId: ''
  })

  const toastTimerRef = useRef(null)

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

  const showToast = message => {
    setSuccessMessage(message)
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = setTimeout(() => {
      setSuccessMessage('')
    }, 4500)
  }

  const loadSupportData = useCallback(async () => {
    try {
      const {
        data: { user },
        error: authError
      } = await supabase.auth.getUser()

      if (authError || !user) {
        setCurrentUser(null)
        setTickets([])
        setMessagesByTicket({})
        setLoadError('Please sign in to access customer support.')
        return
      }

      const [profileRes, ticketsRes, ordersRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('full_name, phone, role')
          .eq('id', user.id)
          .maybeSingle(),
        supabase
          .from('support_tickets')
          .select(
            'id, ticket_number, user_id, user_role, order_id, contact_name, contact_phone, category, subject, description, priority, status, admin_response, responded_at, created_at, updated_at'
          )
          .eq('user_id', user.id)
          .eq('user_role', 'customer')
          .order('created_at', { ascending: false }),
        supabase
          .from('orders')
          .select('id, order_number, created_at, status')
          .eq('customer_id', user.id)
          .order('created_at', { ascending: false })
      ])

      if (profileRes.error) {
        throw new Error(profileRes.error.message || 'Unable to load customer profile.')
      }

      if (ticketsRes.error) {
        throw new Error(ticketsRes.error.message || 'Unable to load support requests.')
      }

      const profileRow = profileRes.data
      if (profileRow && profileRow.role && profileRow.role !== 'customer') {
        throw new Error('Customer account access is required for customer support.')
      }

      const ticketRows = ticketsRes.data || []
      const ticketIds = ticketRows.map(row => row.id)
      let groupedMessages = {}

      if (ticketIds.length > 0) {
        const { data: messageRows, error: messagesError } = await supabase
          .from('support_ticket_messages')
          .select(
            'id, ticket_id, sender_id, sender_role, sender_name, message, created_at'
          )
          .in('ticket_id', ticketIds)
          .order('created_at', { ascending: true })

        if (!messagesError && Array.isArray(messageRows)) {
          groupedMessages = messageRows.reduce((acc, msg) => {
            if (!acc[msg.ticket_id]) {
              acc[msg.ticket_id] = []
            }
            acc[msg.ticket_id].push(msg)
            return acc
          }, {})
        }
      }

      const defaults = {
        name: profileRow?.full_name || user.user_metadata?.full_name || '',
        mobile: extractTenDigitPhone(profileRow?.phone || user.phone || '')
      }

      setCurrentUser(user)
      setProfileDefaults(defaults)
      setCustomerOrders(ordersRes.data || [])
      setTickets(ticketRows)
      setMessagesByTicket(groupedMessages)
      setForm(previous => ({
        ...previous,
        name: previous.name || defaults.name,
        mobile: previous.mobile || defaults.mobile
      }))
      setLoadError('')
    } catch (err) {
      console.error('Customer support load error:', err)
      setLoadError(err.message || 'Failed to load customer support.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true

    const init = async () => {
      if (!active) return
      await loadSupportData()
    }

    init()

    return () => {
      active = false
    }
  }, [loadSupportData])

  const updateForm = (field, value) => {
    setForm(previous => ({
      ...previous,
      [field]: value
    }))
  }

  const openNewTicketModal = () => {
    setFormError('')
    setForm({
      name: profileDefaults.name || '',
      mobile: profileDefaults.mobile || '',
      category: 'Order',
      subject: '',
      description: '',
      orderId: ''
    })
    setShowForm(true)
  }

  const closeForm = () => {
    if (submittingTicket) return
    setShowForm(false)
    setFormError('')
  }

  const handleSubmit = async event => {
    event.preventDefault()
    if (submittingTicket) return

    setFormError('')

    if (!currentUser?.id) {
      setFormError('Your session has expired. Please sign in again.')
      return
    }

    const trimmedName = form.name.trim()
    const cleanMobile = extractTenDigitPhone(form.mobile)
    const trimmedSubject = form.subject.trim()
    const trimmedDescription = form.description.trim()

    if (!trimmedName) {
      setFormError('Please enter your full name.')
      return
    }

    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      setFormError('Please enter a valid 10-digit Indian mobile number.')
      return
    }

    if (!trimmedSubject || !trimmedDescription) {
      setFormError('Please complete the subject and issue description.')
      return
    }

    const matchedOrder = form.orderId
      ? customerOrders.find(order => order.id === form.orderId) || null
      : null

    if (form.orderId && !matchedOrder) {
      setFormError('Please select a valid order from your account.')
      return
    }

    setSubmittingTicket(true)

    try {
      const payload = {
        ticket_number: generateTicketNumber(),
        user_id: currentUser.id,
        user_role: 'customer',
        order_id: matchedOrder ? matchedOrder.id : null,
        contact_name: trimmedName,
        contact_phone: cleanMobile,
        category: form.category,
        subject: trimmedSubject,
        description: trimmedDescription,
        priority: 'normal',
        status: 'open'
      }

      const { data: createdTicket, error: insertError } = await supabase
        .from('support_tickets')
        .insert(payload)
        .select(
          'id, ticket_number, user_id, user_role, order_id, contact_name, contact_phone, category, subject, description, priority, status, admin_response, responded_at, created_at, updated_at'
        )
        .single()

      if (insertError) {
        throw new Error(
          insertError.message || 'Unable to submit your support request.'
        )
      }

      await loadSupportData()

      setForm({
        name: profileDefaults.name || '',
        mobile: profileDefaults.mobile || '',
        category: 'Order',
        subject: '',
        description: '',
        orderId: ''
      })
      setShowForm(false)
      setSelectedTicketId(null)
      setActiveTab('tickets')
      showToast(
        `Your support request ${createdTicket.ticket_number} has been submitted successfully.`
      )
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setFormError(err.message || 'Failed to submit your support request.')
    } finally {
      setSubmittingTicket(false)
    }
  }

  const selectedTicket =
    tickets.find(ticket => ticket.id === selectedTicketId) || null

  const orderNumberById = customerOrders.reduce((acc, order) => {
    acc[order.id] = order.order_number
    return acc
  }, {})

  const buildConversationThread = ticket => {
    if (!ticket) return []

    const thread = [...(messagesByTicket[ticket.id] || [])]
    const trimmedLegacyResponse = (ticket.admin_response || '').trim()

    if (trimmedLegacyResponse) {
      const hasMatchingAdminMessage = thread.some(
        msg =>
          msg.sender_role === 'admin' &&
          (msg.message || '').trim() === trimmedLegacyResponse
      )

      if (!hasMatchingAdminMessage) {
        thread.unshift({
          id: `legacy-admin-${ticket.id}`,
          ticket_id: ticket.id,
          sender_role: 'admin',
          sender_name: 'Admin Support',
          message: trimmedLegacyResponse,
          created_at:
            ticket.responded_at || ticket.updated_at || ticket.created_at
        })
      }
    }

    return thread
  }

  const selectedConversation = buildConversationThread(selectedTicket)

  const openTicketDetails = ticket => {
    if (!ticket || (currentUser?.id && ticket.user_id !== currentUser.id)) {
      return
    }
    setSelectedTicketId(ticket.id)
    setReplyText('')
    setReplyError('')
  }

  const closeTicketDetails = () => {
    if (submittingReply) return
    setSelectedTicketId(null)
    setReplyText('')
    setReplyError('')
  }

  const handleReplySubmit = async event => {
    event.preventDefault()
    if (!selectedTicket || submittingReply) return

    if (!currentUser?.id) {
      setReplyError('Your session has expired. Please sign in again.')
      return
    }

    if (selectedTicket.user_id !== currentUser.id) {
      setReplyError('You can only reply to your own support requests.')
      return
    }

    if ((selectedTicket.status || '').toLowerCase() === 'closed') {
      setReplyError(
        'This ticket is closed and cannot receive new replies.'
      )
      return
    }

    const trimmedReply = replyText.trim()
    if (!trimmedReply) {
      setReplyError('Please enter a reply message before sending.')
      return
    }

    setSubmittingReply(true)
    setReplyError('')

    try {
      const { data: createdReply, error: rpcError } = await supabase.rpc(
        'add_support_ticket_reply',
        {
          p_ticket_id: selectedTicket.id,
          p_message: trimmedReply
        }
      )

      if (rpcError) {
        throw new Error(
          rpcError.message || 'Unable to submit your reply. Please try again.'
        )
      }

      if (createdReply?.id) {
        setMessagesByTicket(prev => ({
          ...prev,
          [selectedTicket.id]: [...(prev[selectedTicket.id] || []), createdReply]
        }))
      }

      setReplyText('')
      await loadSupportData()
      showToast(`Reply sent on ticket ${selectedTicket.ticket_number}.`)
    } catch (err) {
      setReplyError(err.message || 'Failed to send reply.')
    } finally {
      setSubmittingReply(false)
    }
  }

  const openCount = tickets.filter(
    ticket => (ticket.status || '').toLowerCase() === 'open'
  ).length
  const inProgressCount = tickets.filter(
    ticket => (ticket.status || '').toLowerCase() === 'in_progress'
  ).length
  const resolvedCount = tickets.filter(ticket => {
    const status = (ticket.status || '').toLowerCase()
    return status === 'resolved' || status === 'closed'
  }).length

  if (loading) {
    return (
      <div className="customer-support-page">
        <div className="support-header">
          <div>
            <span className="support-eyebrow">WE ARE HERE TO HELP</span>
            <h1>Customer Support</h1>
            <p>Loading your support requests and help center...</p>
          </div>
        </div>
        <div className="support-content-card">
          <div className="support-empty-state">
            <p>Fetching your support requests...</p>
          </div>
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="customer-support-page">
        <div className="support-header">
          <div>
            <span className="support-eyebrow">WE ARE HERE TO HELP</span>
            <h1>Customer Support</h1>
            <p>
              Have a question or facing an issue? We're here to help you.
            </p>
          </div>
        </div>
        <div className="support-content-card">
          <div className="support-empty-state">
            <p role="alert">{loadError}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true)
                loadSupportData()
              }}
            >
              Try Again
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="customer-support-page">

      {/* PAGE HEADER */}
      <div className="support-header">

        <div>
          <span className="support-eyebrow">
            WE ARE HERE TO HELP
          </span>

          <h1>Customer Support</h1>

          <p>
            Have a question or facing an issue?
            We're here to help you.
          </p>
        </div>

        <button
          type="button"
          className="support-new-ticket-button"
          onClick={openNewTicketModal}
        >
          + Raise a Ticket
        </button>

      </div>

      {/* SUCCESS MESSAGE */}
      {successMessage && (
        <div className="support-success-message" role="status">
          <span>✓</span>

          <div>
            {successMessage}
          </div>

          <button
            type="button"
            onClick={() => setSuccessMessage('')}
            aria-label="Dismiss message"
          >
            ✕
          </button>
        </div>
      )}

      {/* SUPPORT OVERVIEW */}
      <div className="support-overview-grid">

        <div className="support-overview-card">
          <span className="support-overview-icon">🎫</span>

          <div>
            <p>Total Requests</p>
            <h2>{tickets.length}</h2>
          </div>
        </div>

        <div className="support-overview-card">
          <span className="support-overview-icon">◷</span>

          <div>
            <p>Open</p>
            <h2>{openCount}</h2>
          </div>
        </div>

        <div className="support-overview-card">
          <span className="support-overview-icon">↻</span>

          <div>
            <p>In Progress</p>
            <h2>{inProgressCount}</h2>
          </div>
        </div>

        <div className="support-overview-card">
          <span className="support-overview-icon">✓</span>

          <div>
            <p>Resolved</p>
            <h2>{resolvedCount}</h2>
          </div>
        </div>

      </div>

      {/* SUPPORT TABS */}
      <div className="support-tabs">

        <button
          type="button"
          className={activeTab === 'tickets' ? 'active' : ''}
          onClick={() => setActiveTab('tickets')}
        >
          My Requests
        </button>

        <button
          type="button"
          className={activeTab === 'faq' ? 'active' : ''}
          onClick={() => setActiveTab('faq')}
        >
          FAQs
        </button>

      </div>

      {/* MY SUPPORT REQUESTS */}
      {activeTab === 'tickets' && (

        <section className="support-content-card">

          <div className="support-content-heading">
            <div>
              <h2>My Support Requests</h2>

              <p>
                View and track the status of your submitted requests.
              </p>
            </div>

            <span className="support-ticket-count">
              {tickets.length} Requests
            </span>
          </div>

          {tickets.length === 0 ? (

            <div className="support-empty-state">

              <span>🎫</span>

              <h3>No Support Requests Yet</h3>

              <p>
                You haven't submitted any support requests.
                Create a ticket if you need assistance.
              </p>

              <button
                type="button"
                onClick={openNewTicketModal}
              >
                Raise Your First Ticket
              </button>

            </div>

          ) : (

            <div className="support-ticket-list">

              {tickets.map(ticket => {
                const threadCount = buildConversationThread(ticket).length
                const linkedOrderNumber =
                  ticket.order_id && orderNumberById[ticket.order_id]

                return (
                  <div className="support-ticket-item" key={ticket.id}>

                    <div className="support-ticket-main">

                      <div className="support-ticket-title">

                        <span className="support-ticket-id">
                          {ticket.ticket_number}
                        </span>

                        <h3>{ticket.subject}</h3>

                        <p>
                          {ticket.category}
                          {linkedOrderNumber && ` · Order ${linkedOrderNumber}`}
                          {' · Created '}
                          {formatDate(ticket.created_at)}
                          {' · Updated '}
                          {formatDateTime(ticket.updated_at || ticket.created_at)}
                        </p>

                      </div>

                      <div className="support-ticket-labels">

                        {threadCount > 0 && (
                          <span className="support-ticket-count">
                            {threadCount} {threadCount === 1 ? 'reply' : 'replies'}
                          </span>
                        )}

                        <span className={`support-status ${getStatusClass(ticket.status)}`}>
                          {formatStatusLabel(ticket.status)}
                        </span>

                      </div>

                    </div>

                    <div className="support-ticket-actions">

                      <button
                        type="button"
                        onClick={() => openTicketDetails(ticket)}
                      >
                        View Details →
                      </button>

                    </div>

                  </div>
                )
              })}

            </div>

          )}

        </section>

      )}

      {/* FAQ SECTION */}
      {activeTab === 'faq' && (

        <section className="support-content-card">

          <div className="support-content-heading">
            <div>
              <h2>Frequently Asked Questions</h2>

              <p>
                Find answers to common questions about AROGYA VANA.
              </p>
            </div>
          </div>

          <div className="support-faq-list">

            {faqs.map((faq, index) => (

              <div className="support-faq-item" key={index}>

                <button
                  type="button"
                  className="support-faq-question"
                  onClick={() => {
                    setOpenFaq(openFaq === index ? null : index)
                  }}
                  aria-expanded={openFaq === index}
                >
                  <span>{faq.question}</span>

                  <span>
                    {openFaq === index ? '−' : '+'}
                  </span>
                </button>

                {openFaq === index && (
                  <div className="support-faq-answer">
                    {faq.answer}
                  </div>
                )}

              </div>

            ))}

          </div>

        </section>

      )}

      {/* CONTACT SUPPORT */}
      <div className="support-contact-section">

        <div>
          <span className="support-contact-icon">💬</span>

          <div>
            <h3>Still Need Help?</h3>

            <p>
              Submit a support request and our team can review your issue.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openNewTicketModal}
        >
          Contact Support
        </button>

      </div>

      {/* NEW TICKET MODAL */}
      {showForm && (

        <div
          className="support-modal-overlay"
          onMouseDown={event => {
            if (event.target === event.currentTarget) {
              closeForm()
            }
          }}
        >

          <div
            className="support-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="support-modal-title"
          >

            <div className="support-modal-header">

              <div>
                <span>AROGYA VANA SUPPORT</span>

                <h2 id="support-modal-title">
                  Raise a Support Ticket
                </h2>
              </div>

              <button
                type="button"
                onClick={closeForm}
                aria-label="Close form"
                disabled={submittingTicket}
              >
                ×
              </button>

            </div>

            <form onSubmit={handleSubmit}>

              {formError && (
                <div className="support-error-banner" role="alert">
                  {formError}
                </div>
              )}

              <div className="support-form-group">

                <label htmlFor="support-name">
                  Your Name *
                </label>

                <input
                  id="support-name"
                  type="text"
                  value={form.name}
                  onChange={event =>
                    updateForm('name', event.target.value)
                  }
                  placeholder="Enter your full name"
                  disabled={submittingTicket}
                  required
                />

              </div>

              <div className="support-form-group">

                <label htmlFor="support-mobile">
                  Mobile Number *
                </label>

                <input
                  id="support-mobile"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={form.mobile}
                  onChange={event =>
                    updateForm(
                      'mobile',
                      event.target.value.replace(/\D/g, '').slice(0, 10)
                    )
                  }
                  placeholder="10-digit mobile number"
                  disabled={submittingTicket}
                  required
                />

              </div>

              <div className="support-form-group">

                <label htmlFor="support-category">
                  Issue Category *
                </label>

                <select
                  id="support-category"
                  value={form.category}
                  onChange={event =>
                    updateForm('category', event.target.value)
                  }
                  disabled={submittingTicket}
                >
                  {categories.map(category => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>

              </div>

              <div className="support-form-group">

                <label htmlFor="support-order">
                  Related Order (Optional)
                </label>

                <select
                  id="support-order"
                  value={form.orderId}
                  onChange={event =>
                    updateForm('orderId', event.target.value)
                  }
                  disabled={submittingTicket}
                >
                  <option value="">
                    {customerOrders.length > 0
                      ? 'Select an order (optional)'
                      : 'No orders placed yet'}
                  </option>
                  {customerOrders.map(order => (
                    <option key={order.id} value={order.id}>
                      {order.order_number} · {formatDate(order.created_at)}
                    </option>
                  ))}
                </select>

              </div>

              <div className="support-form-group">

                <label htmlFor="support-subject">
                  Subject *
                </label>

                <input
                  id="support-subject"
                  type="text"
                  value={form.subject}
                  onChange={event =>
                    updateForm('subject', event.target.value)
                  }
                  placeholder="Briefly describe your issue"
                  maxLength={100}
                  disabled={submittingTicket}
                  required
                />

              </div>

              <div className="support-form-group">

                <label htmlFor="support-description">
                  Describe Your Issue *
                </label>

                <textarea
                  id="support-description"
                  rows="5"
                  value={form.description}
                  onChange={event =>
                    updateForm('description', event.target.value)
                  }
                  placeholder="Tell us more about the issue..."
                  maxLength={1000}
                  disabled={submittingTicket}
                  required
                />

                <small>
                  {form.description.length}/1000 characters
                </small>

              </div>

              <div className="support-modal-actions">

                <button
                  type="button"
                  className="support-cancel-button"
                  onClick={closeForm}
                  disabled={submittingTicket}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="support-submit-button"
                  disabled={submittingTicket}
                >
                  {submittingTicket ? 'Submitting...' : 'Submit Request'}
                </button>

              </div>

            </form>

          </div>

        </div>

      )}

      {/* TICKET DETAILS MODAL */}
      {selectedTicket && (

        <div
          className="support-modal-overlay"
          onMouseDown={event => {
            if (event.target === event.currentTarget) {
              closeTicketDetails()
            }
          }}
        >

          <div
            className="support-modal support-ticket-detail-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="support-detail-title"
          >

            <div className="support-modal-header">

              <div>
                <span>SUPPORT REQUEST</span>

                <h2 id="support-detail-title">Ticket Details</h2>

                <p>{selectedTicket.ticket_number}</p>
              </div>

              <button
                type="button"
                onClick={closeTicketDetails}
                aria-label="Close ticket details"
                disabled={submittingReply}
              >
                ×
              </button>

            </div>

            <div className="support-ticket-detail-content">

              <div className="support-detail-row">
                <span>Subject</span>
                <strong>{selectedTicket.subject}</strong>
              </div>

              <div className="support-detail-row">
                <span>Category</span>
                <strong>{selectedTicket.category}</strong>
              </div>

              <div className="support-detail-row">
                <span>Date Submitted</span>
                <strong>{formatDateTime(selectedTicket.created_at)}</strong>
              </div>

              <div className="support-detail-row">
                <span>Latest Update</span>
                <strong>
                  {formatDateTime(
                    selectedTicket.updated_at || selectedTicket.created_at
                  )}
                </strong>
              </div>

              <div className="support-detail-row">
                <span>Status</span>

                <strong>
                  <span className={`support-status ${getStatusClass(selectedTicket.status)}`}>
                    {formatStatusLabel(selectedTicket.status)}
                  </span>
                </strong>
              </div>

              {selectedTicket.order_id &&
                orderNumberById[selectedTicket.order_id] && (
                  <div className="support-detail-row">
                    <span>Related Order</span>
                    <strong>{orderNumberById[selectedTicket.order_id]}</strong>
                  </div>
                )}

              <div className="support-detail-description">

                <h3>Your Issue</h3>

                <p>{selectedTicket.description}</p>

              </div>

              <div className="support-thread-section">

                <h3 className="support-thread-heading">
                  Conversation ({selectedConversation.length})
                </h3>

                {selectedConversation.length === 0 ? (

                  <div className="support-response-box">

                    <h3>Support Team Response</h3>

                    <p>
                      Your request has been submitted. Our support team has not
                      added a response yet.
                    </p>

                  </div>

                ) : (

                  <div className="support-thread-list">

                    {selectedConversation.map(msg => {
                      const isAdminSender = msg.sender_role === 'admin'
                      const isSupplierSender = msg.sender_role === 'supplier'
                      const roleLabel = isAdminSender
                        ? 'Admin Support'
                        : isSupplierSender
                          ? 'Supplier'
                          : 'You'

                      return (
                        <div
                          key={msg.id}
                          className={`support-thread-message ${
                            isAdminSender ? 'is-admin' : ''
                          }`.trim()}
                        >
                          <div className="support-thread-meta">
                            <strong>
                              {msg.sender_name || roleLabel} ({roleLabel})
                            </strong>
                            <small>{formatDateTime(msg.created_at)}</small>
                          </div>
                          <p>{msg.message}</p>
                        </div>
                      )
                    })}

                  </div>

                )}

              </div>

              {(selectedTicket.status || '').toLowerCase() === 'closed' ? (

                <p className="support-closed-note">
                  This support ticket is closed and cannot receive new replies.
                  Please raise a new ticket if you need further assistance.
                </p>

              ) : (

                <form
                  className="support-reply-form"
                  onSubmit={handleReplySubmit}
                >
                  {replyError && (
                    <div className="support-error-banner" role="alert">
                      {replyError}
                    </div>
                  )}

                  <div className="support-form-group">
                    <label htmlFor="customer-ticket-reply">
                      Add a Reply
                    </label>
                    <textarea
                      id="customer-ticket-reply"
                      rows="3"
                      value={replyText}
                      onChange={event => setReplyText(event.target.value)}
                      placeholder="Add more details or reply to Admin Support..."
                      maxLength={4000}
                      disabled={submittingReply}
                      required
                    />
                    <small>{replyText.length}/4000 characters</small>
                  </div>

                  <div className="support-modal-actions">
                    <button
                      type="submit"
                      className="support-submit-button"
                      disabled={submittingReply || !replyText.trim()}
                    >
                      {submittingReply ? 'Sending Reply...' : 'Send Reply'}
                    </button>
                  </div>
                </form>

              )}

            </div>

            <button
              type="button"
              className="support-cancel-button support-detail-close"
              onClick={closeTicketDetails}
              disabled={submittingReply}
            >
              Close
            </button>

          </div>

        </div>

      )}

    </div>
  )
}

export default Support
