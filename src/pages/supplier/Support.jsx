import { useState, useEffect, useRef } from 'react';
import { supabase } from '../../services/supabaseClient';
import '../../styles/Supplier/Support.css';

const faqs = [
  {
    id: 1,
    question: 'How long does product approval take?',
    answer:
      'New Ayurvedic product submissions are typically reviewed within 24 to 48 hours. Ensure clear product images, batch details, and authentic ingredient lists for faster approval.',
  },
  {
    id: 2,
    question: 'When are supplier payouts settled?',
    answer:
      'Payouts are processed once orders are marked delivered and any applicable return window has closed. Settlement timing follows your verified payout schedule.',
  },
  {
    id: 3,
    question: 'How do I add or update delivery PIN codes?',
    answer:
      'Go to the Delivery Areas page in your Supplier Dashboard to add serviceable PIN codes, set delivery fees, and specify estimated delivery days.',
  },
  {
    id: 4,
    question: 'What happens when a product stock goes low?',
    answer:
      'Products with stock of 10 units or fewer appear as Low Stock on your Dashboard and Inventory page so you can restock before orders are missed.',
  },
  {
    id: 5,
    question: 'Can I update a product price after publishing?',
    answer:
      'Yes, you can update pricing and stock from My Products or Inventory, or schedule limited-time discounts from the Offers page.',
  },
];

const formatStatusLabel = (status) => {
  switch ((status || '').toLowerCase()) {
    case 'in_progress':
      return 'In Progress';
    case 'resolved':
      return 'Resolved';
    case 'closed':
      return 'Closed';
    case 'open':
    default:
      return 'Open';
  }
};

const formatPriorityLabel = (priority) => {
  switch ((priority || '').toLowerCase()) {
    case 'low':
      return 'Low';
    case 'high':
      return 'High';
    case 'urgent':
      return 'Urgent';
    case 'normal':
      return 'Normal';
    case 'medium':
    default:
      return 'Medium';
  }
};

const formatTicketDate = (dateValue) => {
  if (!dateValue) {
    return '—';
  }
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const formatTicketDateTime = (dateValue) => {
  if (!dateValue) {
    return '—';
  }
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const getStatusClass = (status) => {
  const normalized = (status || '').toLowerCase();
  if (normalized === 'open') return 'support-status-open';
  if (normalized === 'in_progress') return 'support-status-progress';
  if (normalized === 'closed') return 'support-status-closed';
  return 'support-status-resolved';
};

const getPriorityClass = (priority) => {
  const normalized = (priority || '').toLowerCase();
  if (normalized === 'high' || normalized === 'urgent') return 'support-priority-high';
  if (normalized === 'medium' || normalized === 'normal') return 'support-priority-medium';
  return 'support-priority-low';
};

const generateTicketNumber = () => {
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  const timePart = Date.now().toString().slice(-4);
  return `AV-${timePart}${randomSuffix}`;
};

const Support = () => {
  const [activeTab, setActiveTab] = useState('tickets');
  const [currentUser, setCurrentUser] = useState(null);
  const [supplier, setSupplier] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const [showNewTicketModal, setShowNewTicketModal] = useState(false);
  const [selectedTicketId, setSelectedTicketId] = useState(null);
  const [messagesByTicket, setMessagesByTicket] = useState({});
  const [replyText, setReplyText] = useState('');
  const [replyError, setReplyError] = useState('');
  const [replySubmitting, setReplySubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [newTicket, setNewTicket] = useState({
    category: 'Orders & Delivery',
    subject: '',
    priority: 'medium',
    description: '',
  });

  const toastTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadSupportData = async () => {
      setLoading(true);
      setLoadError('');

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError || !user) {
          throw new Error('Please sign in as a supplier to access support tickets.');
        }

        const { data: supplierData, error: supplierError } = await supabase
          .from('suppliers')
          .select('id, business_name, contact_person, contact_phone')
          .eq('user_id', user.id)
          .maybeSingle();

        if (supplierError) {
          throw new Error(supplierError.message || 'Unable to load supplier profile.');
        }

        const { data: ticketRows, error: ticketsError } = await supabase
          .from('support_tickets')
          .select(
            'id, ticket_number, user_id, user_role, category, subject, description, priority, status, admin_response, responded_at, created_at, updated_at'
          )
          .eq('user_id', user.id)
          .eq('user_role', 'supplier')
          .order('created_at', { ascending: false });

        if (ticketsError) {
          throw new Error(ticketsError.message || 'Unable to load support tickets.');
        }

        const safeTickets = ticketRows || [];
        const ticketIds = safeTickets.map((row) => row.id);
        let groupedMessages = {};

        if (ticketIds.length > 0) {
          const { data: messageRows, error: messagesError } = await supabase
            .from('support_ticket_messages')
            .select(
              'id, ticket_id, sender_id, sender_role, sender_name, message, created_at'
            )
            .in('ticket_id', ticketIds)
            .order('created_at', { ascending: true });

          if (!messagesError && Array.isArray(messageRows)) {
            groupedMessages = messageRows.reduce((acc, msg) => {
              if (!acc[msg.ticket_id]) {
                acc[msg.ticket_id] = [];
              }
              acc[msg.ticket_id].push(msg);
              return acc;
            }, {});
          }
        }

        if (!isMounted) {
          return;
        }

        setCurrentUser(user);
        setSupplier(supplierData || null);
        setTickets(safeTickets);
        setMessagesByTicket(groupedMessages);
      } catch (err) {
        if (isMounted) {
          setLoadError(err.message || 'Failed to load support center.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadSupportData();

    return () => {
      isMounted = false;
    };
  }, [refreshKey]);

  const showToast = (message) => {
    setSuccessMessage(message);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setSuccessMessage('');
    }, 3500);
  };

  const openCount = tickets.filter(
    (ticket) => (ticket.status || '').toLowerCase() === 'open'
  ).length;
  const inProgressCount = tickets.filter(
    (ticket) => (ticket.status || '').toLowerCase() === 'in_progress'
  ).length;
  const resolvedCount = tickets.filter((ticket) => {
    const status = (ticket.status || '').toLowerCase();
    return status === 'resolved' || status === 'closed';
  }).length;

  const handleSubmit = async (event) => {
    event.preventDefault();
    const trimmedSubject = newTicket.subject.trim();
    const trimmedDescription = newTicket.description.trim();

    if (!trimmedSubject || !trimmedDescription) {
      setFormError('Please enter both a subject and a detailed description.');
      return;
    }

    if (!currentUser) {
      setFormError('Your session has expired. Please sign in again.');
      return;
    }

    setSubmitting(true);
    setFormError('');

    try {
      const ticketNumber = generateTicketNumber();

      const contactName =
        supplier?.contact_person?.trim() ||
        supplier?.business_name?.trim() ||
        currentUser.email ||
        'Supplier';

      const payload = {
        ticket_number: ticketNumber,
        user_id: currentUser.id,
        user_role: 'supplier',
        contact_name: contactName,
        contact_phone: supplier?.contact_phone || null,
        category: newTicket.category,
        subject: trimmedSubject,
        description: trimmedDescription,
        priority: newTicket.priority,
        status: 'open',
      };

      const { data: createdTicket, error: insertError } = await supabase
        .from('support_tickets')
        .insert(payload)
        .select(
          'id, ticket_number, user_id, user_role, category, subject, description, priority, status, admin_response, responded_at, created_at, updated_at'
        )
        .single();

      if (insertError) {
        throw new Error(insertError.message || 'Unable to submit support ticket.');
      }

      setTickets((prev) => [createdTicket, ...prev]);
      setNewTicket({
        category: 'Orders & Delivery',
        subject: '',
        priority: 'medium',
        description: '',
      });
      setShowNewTicketModal(false);
      setActiveTab('tickets');
      showToast(
        `Support ticket ${createdTicket.ticket_number} has been created.`
      );
    } catch (err) {
      setFormError(err.message || 'Failed to submit support ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedTicket =
    tickets.find((ticket) => ticket.id === selectedTicketId) || null;

  const buildConversationThread = (ticket) => {
    if (!ticket) return [];

    const thread = [...(messagesByTicket[ticket.id] || [])];
    const trimmedLegacyResponse = (ticket.admin_response || '').trim();

    if (trimmedLegacyResponse) {
      const hasMatchingAdminMessage = thread.some(
        (msg) =>
          msg.sender_role === 'admin' &&
          (msg.message || '').trim() === trimmedLegacyResponse
      );

      if (!hasMatchingAdminMessage) {
        thread.unshift({
          id: `legacy-admin-${ticket.id}`,
          ticket_id: ticket.id,
          sender_role: 'admin',
          sender_name: 'Admin Support',
          message: trimmedLegacyResponse,
          created_at: ticket.responded_at || ticket.updated_at || ticket.created_at,
        });
      }
    }

    return thread;
  };

  const selectedConversation = buildConversationThread(selectedTicket);

  const openTicketDetails = (ticket) => {
    if (!ticket || (currentUser && ticket.user_id && ticket.user_id !== currentUser.id)) {
      return;
    }
    setSelectedTicketId(ticket.id);
    setReplyText('');
    setReplyError('');
  };

  const closeTicketDetails = () => {
    if (replySubmitting) return;
    setSelectedTicketId(null);
    setReplyText('');
    setReplyError('');
  };

  const handleReplySubmit = async (event) => {
    event.preventDefault();

    if (!selectedTicket || replySubmitting) {
      return;
    }

    if (!currentUser) {
      setReplyError('Your session has expired. Please sign in again.');
      return;
    }

    if (selectedTicket.user_id && selectedTicket.user_id !== currentUser.id) {
      setReplyError('You can only reply to your own support tickets.');
      return;
    }

    if ((selectedTicket.status || '').toLowerCase() === 'closed') {
      setReplyError('This support ticket is closed and cannot receive new replies.');
      return;
    }

    const trimmedReply = replyText.trim();
    if (!trimmedReply) {
      setReplyError('Please enter a reply message before sending.');
      return;
    }

    setReplySubmitting(true);
    setReplyError('');

    try {
      const { data: createdReply, error: rpcError } = await supabase.rpc(
        'add_support_ticket_reply',
        {
          p_ticket_id: selectedTicket.id,
          p_message: trimmedReply,
        }
      );

      if (rpcError) {
        throw new Error(
          rpcError.message || 'Unable to submit reply to this support ticket.'
        );
      }

      if (createdReply && createdReply.id) {
        setMessagesByTicket((prev) => ({
          ...prev,
          [selectedTicket.id]: [
            ...(prev[selectedTicket.id] || []),
            createdReply,
          ],
        }));
      }

      setReplyText('');
      showToast(`Reply added to ticket ${selectedTicket.ticket_number}.`);
      setRefreshKey((prev) => prev + 1);
    } catch (err) {
      setReplyError(err.message || 'Failed to send reply.');
    } finally {
      setReplySubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="support-page">
        <div className="support-header">
          <div>
            <p className="support-eyebrow">Seller Assistance</p>
            <h1>Supplier Support</h1>
            <p>Loading your support tickets and help center...</p>
          </div>
        </div>
        <div className="support-content-card">
          <div className="support-empty-state">
            <p>Fetching your support tickets...</p>
          </div>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="support-page">
        <div className="support-header">
          <div>
            <p className="support-eyebrow">Seller Assistance</p>
            <h1>Supplier Support</h1>
            <p>Get help with orders, products, payouts, and your Arogya Vana store.</p>
          </div>
        </div>
        <div className="support-content-card">
          <div className="support-empty-state">
            <p>{loadError}</p>
            <button
              type="button"
              className="support-new-ticket-button"
              onClick={() => setRefreshKey((prev) => prev + 1)}
            >
              Try Again
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="support-page">
      <div className="support-header">
        <div>
          <p className="support-eyebrow">
            {supplier?.business_name ? `${supplier.business_name} • Seller Assistance` : 'Seller Assistance'}
          </p>
          <h1>Supplier Support</h1>
          <p>Get help with orders, products, payouts, and your Arogya Vana store.</p>
        </div>

        <button
          type="button"
          className="support-new-ticket-button"
          onClick={() => {
            setFormError('');
            setShowNewTicketModal(true);
          }}
        >
          + Raise a Ticket
        </button>
      </div>

      {successMessage && (
        <div className="support-success-message" role="status">
          {successMessage}
        </div>
      )}

      <section className="support-overview-grid" aria-label="Support ticket overview">
        <div className="support-overview-card">
          <span>Total Tickets</span>
          <strong>{tickets.length}</strong>
        </div>
        <div className="support-overview-card">
          <span>Open</span>
          <strong>{openCount}</strong>
        </div>
        <div className="support-overview-card">
          <span>In Progress</span>
          <strong>{inProgressCount}</strong>
        </div>
        <div className="support-overview-card">
          <span>Resolved</span>
          <strong>{resolvedCount}</strong>
        </div>
      </section>

      <div className="support-tabs" role="tablist" aria-label="Support sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'tickets'}
          className={activeTab === 'tickets' ? 'active' : ''}
          onClick={() => setActiveTab('tickets')}
        >
          My Tickets ({tickets.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'faqs'}
          className={activeTab === 'faqs' ? 'active' : ''}
          onClick={() => setActiveTab('faqs')}
        >
          FAQs
        </button>
      </div>

      {activeTab === 'tickets' ? (
        <section className="support-content-card" aria-label="Support tickets">
          <div className="support-content-heading">
            <h2>My Support Tickets</h2>
            <span className="support-ticket-count">{tickets.length} tickets</span>
          </div>

          {tickets.length === 0 ? (
            <div className="support-empty-state">
              <p>You have not raised any support tickets yet.</p>
              <button
                type="button"
                className="support-new-ticket-button"
                onClick={() => {
                  setFormError('');
                  setShowNewTicketModal(true);
                }}
              >
                Raise Your First Ticket
              </button>
            </div>
          ) : (
            <div className="support-ticket-list">
              {tickets.map((ticket) => {
                const threadCount = buildConversationThread(ticket).length;

                return (
                  <article key={ticket.id} className="support-ticket-item">
                    <div className="support-ticket-main">
                      <div className="support-ticket-title">
                        <span className="support-ticket-id">{ticket.ticket_number}</span>
                        <h3>{ticket.subject}</h3>
                        <p>
                          {ticket.category || 'General'} • Created{' '}
                          {formatTicketDate(ticket.created_at)} • Latest update{' '}
                          {formatTicketDateTime(ticket.updated_at || ticket.created_at)}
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
                        <span className={`support-priority ${getPriorityClass(ticket.priority)}`}>
                          {formatPriorityLabel(ticket.priority)} Priority
                        </span>
                      </div>
                    </div>

                    <div className="support-ticket-actions">
                      <button
                        type="button"
                        onClick={() => openTicketDetails(ticket)}
                      >
                        View Details
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <section className="support-content-card" aria-label="Frequently asked questions">
          <div className="support-content-heading">
            <h2>Frequently Asked Questions</h2>
          </div>

          <div className="support-faq-list">
            {faqs.map((faq) => (
              <details key={faq.id} className="support-faq-item">
                <summary className="support-faq-question">
                  <span>{faq.question}</span>
                  <span>+</span>
                </summary>
                <p className="support-faq-answer">{faq.answer}</p>
              </details>
            ))}
          </div>

          <div className="support-contact-section">
            <div>
              <h3>Still need help?</h3>
              <p>
                Our supplier support desk is available Monday to Saturday, 9:00 AM - 7:00 PM IST.
              </p>
            </div>
            <button
              type="button"
              className="support-new-ticket-button"
              onClick={() => {
                setFormError('');
                setShowNewTicketModal(true);
              }}
            >
              Contact Support
            </button>
          </div>
        </section>
      )}

      {showNewTicketModal && (
        <div
          className="support-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="raise-ticket-title"
        >
          <div className="support-modal">
            <div className="support-modal-header">
              <h2 id="raise-ticket-title">Raise a Support Ticket</h2>
              <button
                type="button"
                onClick={() => setShowNewTicketModal(false)}
                aria-label="Close modal"
                disabled={submitting}
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="support-form-group">
                <label htmlFor="ticket-category">Category</label>
                <select
                  id="ticket-category"
                  value={newTicket.category}
                  onChange={(event) =>
                    setNewTicket((prev) => ({ ...prev, category: event.target.value }))
                  }
                  disabled={submitting}
                >
                  <option value="Orders & Delivery">Orders & Delivery</option>
                  <option value="Payouts & Billing">Payouts & Billing</option>
                  <option value="Product Approval">Product Approval</option>
                  <option value="Store Profile & KYC">Store Profile & KYC</option>
                  <option value="Technical Issue">Technical Issue</option>
                </select>
              </div>

              <div className="support-form-group">
                <label htmlFor="ticket-priority">Priority</label>
                <select
                  id="ticket-priority"
                  value={newTicket.priority}
                  onChange={(event) =>
                    setNewTicket((prev) => ({ ...prev, priority: event.target.value }))
                  }
                  disabled={submitting}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>

              <div className="support-form-group">
                <label htmlFor="ticket-subject">Subject</label>
                <input
                  id="ticket-subject"
                  type="text"
                  value={newTicket.subject}
                  onChange={(event) =>
                    setNewTicket((prev) => ({ ...prev, subject: event.target.value }))
                  }
                  placeholder="Brief summary of your issue"
                  maxLength={150}
                  disabled={submitting}
                  required
                />
              </div>

              <div className="support-form-group">
                <label htmlFor="ticket-description">Description</label>
                <textarea
                  id="ticket-description"
                  rows="4"
                  value={newTicket.description}
                  onChange={(event) =>
                    setNewTicket((prev) => ({ ...prev, description: event.target.value }))
                  }
                  placeholder="Include order ID, product name, or any helpful details..."
                  disabled={submitting}
                  required
                />
              </div>

              {formError && (
                <p className="support-detail-description" role="alert">
                  {formError}
                </p>
              )}

              <div className="support-modal-actions">
                <button
                  type="button"
                  className="support-cancel-button"
                  onClick={() => setShowNewTicketModal(false)}
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="support-submit-button"
                  disabled={submitting}
                >
                  {submitting ? 'Submitting...' : 'Submit Ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedTicket && (
        <div
          className="support-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ticket-detail-title"
          onClick={closeTicketDetails}
        >
          <div
            className="support-modal support-details-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="support-modal-header">
              <h2 id="ticket-detail-title">
                {selectedTicket.ticket_number} — {selectedTicket.subject}
              </h2>
              <button
                type="button"
                onClick={closeTicketDetails}
                aria-label="Close ticket details"
                disabled={replySubmitting}
              >
                ×
              </button>
            </div>

            <div className="support-ticket-detail-content">
              <div className="support-detail-row">
                <span>Category:</span>
                <strong>{selectedTicket.category || 'General'}</strong>
              </div>
              <div className="support-detail-row">
                <span>Status:</span>
                <span className={`support-status ${getStatusClass(selectedTicket.status)}`}>
                  {formatStatusLabel(selectedTicket.status)}
                </span>
              </div>
              <div className="support-detail-row">
                <span>Priority:</span>
                <span className={`support-priority ${getPriorityClass(selectedTicket.priority)}`}>
                  {formatPriorityLabel(selectedTicket.priority)}
                </span>
              </div>
              <div className="support-detail-row">
                <span>Created:</span>
                <strong>{formatTicketDateTime(selectedTicket.created_at)}</strong>
              </div>
              <div className="support-detail-row">
                <span>Latest Update:</span>
                <strong>
                  {formatTicketDateTime(
                    selectedTicket.updated_at || selectedTicket.created_at
                  )}
                </strong>
              </div>

              <div className="support-detail-description">
                <h3>Original Request</h3>
                <p>{selectedTicket.description}</p>
              </div>

              <div className="support-thread-section">
                <h3 className="support-thread-heading">
                  Conversation ({selectedConversation.length})
                </h3>

                {selectedConversation.length === 0 ? (
                  <div className="support-response-box">
                    <p>
                      Our support team is reviewing your ticket. Replies from
                      Admin Support and your follow-up messages will appear here.
                    </p>
                  </div>
                ) : (
                  <div className="support-thread-list">
                    {selectedConversation.map((msg) => {
                      const isAdminSender = msg.sender_role === 'admin';

                      return (
                        <div
                          key={msg.id}
                          className={`support-thread-message ${
                            isAdminSender ? 'is-admin' : ''
                          }`.trim()}
                        >
                          <div className="support-thread-meta">
                            <strong>
                              {isAdminSender
                                ? `${msg.sender_name || 'Admin Support'} (Admin Support)`
                                : `${msg.sender_name || supplier?.business_name || 'You'} (Supplier)`}
                            </strong>
                            <small>{formatTicketDateTime(msg.created_at)}</small>
                          </div>
                          <p>{msg.message}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {(selectedTicket.status || '').toLowerCase() === 'closed' ? (
                <p className="support-closed-note">
                  This ticket is closed. Ticket status is managed by Admin
                  Support — please raise a new ticket if you need further
                  assistance.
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
                    <label htmlFor="supplier-ticket-reply">
                      Add a Reply
                    </label>
                    <textarea
                      id="supplier-ticket-reply"
                      rows="3"
                      value={replyText}
                      onChange={(event) => setReplyText(event.target.value)}
                      placeholder="Provide additional details or respond to Admin Support..."
                      maxLength={4000}
                      disabled={replySubmitting}
                      required
                    />
                    <small>{replyText.length}/4000 characters</small>
                  </div>

                  <div className="support-modal-actions">
                    <button
                      type="submit"
                      className="support-submit-button"
                      disabled={replySubmitting || !replyText.trim()}
                    >
                      {replySubmitting ? 'Sending Reply...' : 'Send Reply'}
                    </button>
                  </div>
                </form>
              )}
            </div>

            <button
              type="button"
              className="support-cancel-button support-detail-close"
              onClick={closeTicketDetails}
              disabled={replySubmitting}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Support;
