import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../services/supabaseClient'
import '../../styles/Admin/Settings.css'

const deliveryOptions = [
  { value: 'Same day', label: 'Same day' },
  { value: '1-2 days', label: '1-2 days' },
  { value: '2-3 days', label: '2-3 days' },
  { value: '3-5 days', label: '3-5 days' },
]

const defaultNotificationPrefs = {
  orderUpdates: true,
  supplierUpdates: true,
  customerComplaints: true,
  smsNotifications: true,
  inAppNotifications: true,
}

function SettingsDropdown({ value, onChange, options, label }) {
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
    <div className="settings-custom-dropdown" ref={dropdownRef}>
      <button
        type="button"
        className={`settings-dropdown-trigger ${isOpen ? 'open' : ''}`}
        onClick={() => setIsOpen((previous) => !previous)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
      >
        <span>{selectedOption.label}</span>

        <span className={`settings-dropdown-arrow ${isOpen ? 'rotated' : ''}`}>
          ▼
        </span>
      </button>

      {isOpen && (
        <div
          className="settings-dropdown-menu"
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
                className={`settings-dropdown-option ${
                  isSelected ? 'selected' : ''
                }`}
                onClick={() => {
                  onChange(option.value)
                  setIsOpen(false)
                }}
              >
                <span>{option.label}</span>

                {isSelected && (
                  <span className="settings-dropdown-check">✓</span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Settings() {
  const [currentUser, setCurrentUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [general, setGeneral] = useState({
    marketplaceName: 'AROGYA VANA',
    supportPhone: '',
    supportEmail: '',
    platformFee: '0',
    maxOfferDiscountPercent: '50',
  })

  const [delivery, setDelivery] = useState({
    standardDelivery: '1-2 days',
    freeDeliveryAbove: '500',
    allowScheduledDelivery: true,
    allowDeliveryInstructions: true,
  })

  const [notifications, setNotifications] = useState(defaultNotificationPrefs)
  const [admins, setAdmins] = useState([])
  const [savingSection, setSavingSection] = useState('')
  const [updatingAdminId, setUpdatingAdminId] = useState(null)

  const [savedMessage, setSavedMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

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

    const loadSettings = async () => {
      setLoading(true)
      setLoadError('')

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
          throw new Error('Please sign in as an administrator to view settings.')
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
          throw new Error('Administrator authorization is required to manage settings.')
        }

        const [settingsRes, adminsRes] = await Promise.all([
          supabase
            .from('platform_settings')
            .select(
              'id, marketplace_name, support_phone, support_email, platform_fee_percent, standard_delivery_estimate, free_delivery_above, allow_scheduled_delivery, allow_delivery_instructions, max_offer_discount_percent, notification_preferences, updated_at'
            )
            .eq('id', 'default')
            .maybeSingle(),
          supabase
            .from('profiles')
            .select('id, full_name, email, admin_role, status')
            .eq('role', 'admin')
            .order('created_at', { ascending: true }),
        ])

        if (settingsRes.error) {
          throw new Error(settingsRes.error.message || 'Unable to load platform settings.')
        }

        if (!isMounted) return

        const row = settingsRes.data
        setCurrentUser(user)

        if (row) {
          setGeneral({
            marketplaceName: row.marketplace_name || 'AROGYA VANA',
            supportPhone: row.support_phone || '',
            supportEmail: row.support_email || '',
            platformFee: String(row.platform_fee_percent ?? 0),
            maxOfferDiscountPercent: String(row.max_offer_discount_percent ?? 50),
          })

          setDelivery({
            standardDelivery: row.standard_delivery_estimate || '1-2 days',
            freeDeliveryAbove: String(row.free_delivery_above ?? 500),
            allowScheduledDelivery: Boolean(row.allow_scheduled_delivery),
            allowDeliveryInstructions: Boolean(row.allow_delivery_instructions),
          })

          setNotifications({
            ...defaultNotificationPrefs,
            ...(row.notification_preferences || {}),
          })
        }

        setAdmins(
          (adminsRes.data || []).map((adm) => ({
            id: adm.id,
            name: adm.full_name || adm.email || 'Admin User',
            email: adm.email || 'Email not recorded',
            role: adm.admin_role || 'Super Admin',
            status: (adm.status || 'active').toLowerCase() === 'suspended' ? 'Suspended' : 'Active',
            rawStatus: (adm.status || 'active').toLowerCase(),
          }))
        )
      } catch (err) {
        if (isMounted) {
          setLoadError(err.message || 'Failed to load settings.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadSettings()

    return () => {
      isMounted = false
    }
  }, [refreshKey])

  const showNotice = (message) => {
    setSavedMessage(message)
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = setTimeout(() => {
      setSavedMessage('')
    }, 3500)
  }

  const saveGeneralSettings = async () => {
    const trimmedName = general.marketplaceName.trim()
    const trimmedPhone = general.supportPhone.trim()
    const trimmedEmail = general.supportEmail.trim()
    const maxDiscount = Number(general.maxOfferDiscountPercent)

    if (!trimmedName) {
      setErrorMessage('Marketplace name is required.')
      return
    }

    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMessage('Enter a valid support email address.')
      return
    }

    if (
      !Number.isInteger(maxDiscount) ||
      maxDiscount < 1 ||
      maxDiscount > 100
    ) {
      setErrorMessage('Maximum supplier discount must be a whole number between 1 and 100.')
      return
    }

    setSavingSection('General')
    setErrorMessage('')
    setSavedMessage('')

    try {
      const { error } = await supabase
        .from('platform_settings')
        .update({
          marketplace_name: trimmedName,
          support_phone: trimmedPhone || null,
          support_email: trimmedEmail || null,
          platform_fee_percent: 0,
          max_offer_discount_percent: maxDiscount,
          updated_by: currentUser?.id || null,
        })
        .eq('id', 'default')

      if (error) {
        throw new Error(error.message || 'Unable to save general settings.')
      }

      showNotice('General settings saved to Supabase.')
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setErrorMessage(err.message || 'Failed to save general settings.')
    } finally {
      setSavingSection('')
    }
  }

  const saveDeliverySettings = async () => {
    const freeAbove = Number(delivery.freeDeliveryAbove)
    if (Number.isNaN(freeAbove) || freeAbove < 0) {
      setErrorMessage('Free delivery threshold must be 0 or greater.')
      return
    }

    setSavingSection('Delivery')
    setErrorMessage('')
    setSavedMessage('')

    try {
      const { error } = await supabase
        .from('platform_settings')
        .update({
          standard_delivery_estimate: delivery.standardDelivery,
          free_delivery_above: freeAbove,
          allow_scheduled_delivery: delivery.allowScheduledDelivery,
          allow_delivery_instructions: delivery.allowDeliveryInstructions,
          updated_by: currentUser?.id || null,
        })
        .eq('id', 'default')

      if (error) {
        throw new Error(error.message || 'Unable to save delivery settings.')
      }

      showNotice('Delivery settings saved to Supabase.')
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setErrorMessage(err.message || 'Failed to save delivery settings.')
    } finally {
      setSavingSection('')
    }
  }

  const saveNotificationSettings = async () => {
    setSavingSection('Notification')
    setErrorMessage('')
    setSavedMessage('')

    try {
      const { error } = await supabase
        .from('platform_settings')
        .update({
          notification_preferences: notifications,
          updated_by: currentUser?.id || null,
        })
        .eq('id', 'default')

      if (error) {
        throw new Error(error.message || 'Unable to save notification settings.')
      }

      showNotice('Notification preferences saved to Supabase.')
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setErrorMessage(err.message || 'Failed to save notification settings.')
    } finally {
      setSavingSection('')
    }
  }

  const updateGeneral = (field, value) => {
    setGeneral((previous) => ({
      ...previous,
      [field]: value,
    }))
  }

  const updateDelivery = (field, value) => {
    setDelivery((previous) => ({
      ...previous,
      [field]: value,
    }))
  }

  const toggleNotification = (field) => {
    setNotifications((previous) => ({
      ...previous,
      [field]: !previous[field],
    }))
  }

  const toggleAdminStatus = async (admin) => {
    if (currentUser && admin.id === currentUser.id) {
      setErrorMessage('You cannot suspend your own currently signed-in admin account.')
      return
    }

    const nextStatus = admin.rawStatus === 'suspended' ? 'active' : 'suspended'
    setUpdatingAdminId(admin.id)
    setErrorMessage('')
    setSavedMessage('')

    try {
      const { error } = await supabase
        .from('profiles')
        .update({ status: nextStatus })
        .eq('id', admin.id)

      if (error) {
        throw new Error(error.message || 'Unable to update administrator status.')
      }

      showNotice(
        `${admin.name} status updated to ${nextStatus === 'active' ? 'Active' : 'Suspended'}.`
      )
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setErrorMessage(err.message || 'Failed to update admin status.')
    } finally {
      setUpdatingAdminId(null)
    }
  }

  if (loading && admins.length === 0) {
    return (
      <div className="settings-page">
        <div className="page-heading">
          <div>
            <h2>Settings</h2>
            <p>Loading platform configuration...</p>
          </div>
        </div>
        <section className="settings-section">
          <p>Fetching settings from Supabase...</p>
        </section>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="settings-page">
        <div className="page-heading">
          <div>
            <h2>Settings</h2>
            <p>Manage marketplace configuration and administration</p>
          </div>
        </div>
        <section className="settings-section" role="alert">
          <p>{loadError}</p>
          <button
            type="button"
            className="settings-save-button"
            onClick={() => setRefreshKey((prev) => prev + 1)}
          >
            Retry
          </button>
        </section>
      </div>
    )
  }

  return (
    <div className="settings-page">
      <div className="page-heading">
        <div>
          <h2>Settings</h2>
          <p>Manage marketplace configuration and administration</p>
        </div>
      </div>

      {savedMessage && (
        <div className="settings-success-message" role="status">
          {savedMessage}
        </div>
      )}

      {errorMessage && (
        <div
          className="settings-success-message"
          style={{ background: '#fbe8e6', color: '#a33b32', borderColor: '#f2c6c2' }}
          role="alert"
        >
          {errorMessage}
        </div>
      )}

      {/* GENERAL SETTINGS */}
      <section className="settings-section">
        <div className="settings-section-heading">
          <h3>General Settings</h3>
          <p>Basic marketplace information and discount cap</p>
        </div>

        <div className="settings-form-grid">
          <label>
            Marketplace Name
            <input
              value={general.marketplaceName}
              onChange={(e) =>
                updateGeneral('marketplaceName', e.target.value)
              }
              disabled={savingSection === 'General'}
            />
          </label>

          <label>
            Support Phone
            <input
              value={general.supportPhone}
              onChange={(e) =>
                updateGeneral('supportPhone', e.target.value)
              }
              disabled={savingSection === 'General'}
            />
          </label>

          <label>
            Support Email
            <input
              type="email"
              value={general.supportEmail}
              onChange={(e) =>
                updateGeneral('supportEmail', e.target.value)
              }
              disabled={savingSection === 'General'}
            />
          </label>

          <label>
            Platform Fee (%) — Fixed at 0%
            <input
              type="number"
              value={general.platformFee}
              readOnly
              disabled
            />
          </label>

          <label>
            Max Supplier Offer Discount (%)
            <input
              type="number"
              min="1"
              max="100"
              step="1"
              value={general.maxOfferDiscountPercent}
              onChange={(e) =>
                updateGeneral('maxOfferDiscountPercent', e.target.value)
              }
              disabled={savingSection === 'General'}
            />
          </label>
        </div>

        <button
          type="button"
          className="settings-save-button"
          onClick={saveGeneralSettings}
          disabled={savingSection === 'General'}
        >
          {savingSection === 'General' ? 'Saving...' : 'Save General Settings'}
        </button>
      </section>

      {/* DELIVERY SETTINGS */}
      <section className="settings-section">
        <div className="settings-section-heading">
          <h3>Delivery Settings</h3>
          <p>Configure marketplace delivery preferences</p>
        </div>

        <div className="settings-form-grid">
          <label>
            Standard Delivery Estimate
            <SettingsDropdown
              value={delivery.standardDelivery}
              onChange={(value) =>
                updateDelivery('standardDelivery', value)
              }
              options={deliveryOptions}
              label="Standard delivery estimate"
            />
          </label>

          <label>
            Free Delivery Above (₹)
            <input
              type="number"
              min="0"
              value={delivery.freeDeliveryAbove}
              onChange={(e) =>
                updateDelivery('freeDeliveryAbove', e.target.value)
              }
              disabled={savingSection === 'Delivery'}
            />
          </label>
        </div>

        <div className="settings-toggle-list">
          <label>
            <span>
              <strong>Scheduled Delivery</strong>
              <small>
                Allow customers to select available delivery slots
              </small>
            </span>

            <input
              type="checkbox"
              checked={delivery.allowScheduledDelivery}
              disabled={savingSection === 'Delivery'}
              onChange={(e) =>
                updateDelivery('allowScheduledDelivery', e.target.checked)
              }
            />
          </label>

          <label>
            <span>
              <strong>Delivery Instructions</strong>
              <small>
                Allow customers to add delivery instructions
              </small>
            </span>

            <input
              type="checkbox"
              checked={delivery.allowDeliveryInstructions}
              disabled={savingSection === 'Delivery'}
              onChange={(e) =>
                updateDelivery(
                  'allowDeliveryInstructions',
                  e.target.checked
                )
              }
            />
          </label>
        </div>

        <button
          type="button"
          className="settings-save-button"
          onClick={saveDeliverySettings}
          disabled={savingSection === 'Delivery'}
        >
          {savingSection === 'Delivery' ? 'Saving...' : 'Save Delivery Settings'}
        </button>
      </section>

      {/* NOTIFICATION SETTINGS */}
      <section className="settings-section">
        <div className="settings-section-heading">
          <h3>Notification Settings</h3>
          <p>Control which marketplace events generate notifications</p>
        </div>

        <div className="settings-toggle-list">
          {[
            [
              'orderUpdates',
              'Order Updates',
              'Notifications about new and updated orders',
            ],
            [
              'supplierUpdates',
              'Supplier Updates',
              'Supplier registration and account updates',
            ],
            [
              'customerComplaints',
              'Customer Complaints',
              'Alerts for new support tickets and complaints',
            ],
            [
              'smsNotifications',
              'SMS Notifications',
              'Enable SMS notification workflow',
            ],
            [
              'inAppNotifications',
              'In-App Notifications',
              'Show notifications inside the marketplace',
            ],
          ].map(([field, title, description]) => (
            <label key={field}>
              <span>
                <strong>{title}</strong>
                <small>{description}</small>
              </span>

              <input
                type="checkbox"
                checked={Boolean(notifications[field])}
                disabled={savingSection === 'Notification'}
                onChange={() => toggleNotification(field)}
              />
            </label>
          ))}
        </div>

        <button
          type="button"
          className="settings-save-button"
          onClick={saveNotificationSettings}
          disabled={savingSection === 'Notification'}
        >
          {savingSection === 'Notification'
            ? 'Saving...'
            : 'Save Notification Settings'}
        </button>
      </section>

      {/* ADMIN ACCOUNTS */}
      <section className="settings-section">
        <div className="settings-section-heading">
          <h3>Admin Accounts</h3>
          <p>Manage administrator account access</p>
        </div>

        <div className="settings-admin-list">
          {admins.map((admin) => {
            const isSelf = currentUser && admin.id === currentUser.id
            const isBusy = updatingAdminId === admin.id

            return (
              <div className="settings-admin-item" key={admin.id}>
                <div>
                  <strong>{admin.name}</strong>
                  <p>{admin.email}</p>
                  <small>
                    {admin.id} · {admin.role}
                    {isSelf ? ' (You)' : ''}
                  </small>

                  <span
                    className={`settings-admin-status ${
                      admin.status === 'Active'
                        ? 'admin-active'
                        : 'admin-suspended'
                    }`}
                  >
                    {admin.status}
                  </span>
                </div>

                {!isSelf && (
                  <button
                    type="button"
                    className="settings-secondary-button"
                    disabled={isBusy}
                    onClick={() => toggleAdminStatus(admin)}
                  >
                    {isBusy
                      ? 'Updating...'
                      : admin.status === 'Active'
                        ? 'Suspend'
                        : 'Reactivate'}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </section>

      {/* ROLES AND PERMISSIONS */}
      <section className="settings-section">
        <div className="settings-section-heading">
          <h3>Roles &amp; Permissions</h3>
          <p>Overview of administrator access levels</p>
        </div>

        <div className="settings-permission-list">
          <div>
            <strong>Super Admin</strong>
            <p>
              Full access to all marketplace settings, accounts and operations.
            </p>
          </div>

          <div>
            <strong>Support Admin</strong>
            <p>
              Access to customer support, complaints and review management.
            </p>
          </div>

          <div>
            <strong>Operations Admin</strong>
            <p>
              Access to orders, deliveries, inventory and supplier operations.
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}

export default Settings
