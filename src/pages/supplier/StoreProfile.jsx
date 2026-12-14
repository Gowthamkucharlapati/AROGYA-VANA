import { useEffect, useState } from 'react'
import { supabase } from '../../services/supabaseClient'
import '../../styles/Supplier/StoreProfile.css'

function mapSupplierRecord(record) {
  return {
    id: record.id,
    userId: record.user_id,
    storeName: record.business_name || '',
    categories: Array.isArray(record.business_categories)
      ? record.business_categories
      : [],
    description: record.description || '',
    contactPerson: record.contact_person || '',
    mobile: record.contact_phone || '',
    email: record.email || '',
    address: record.address || '',
    city: record.city || '',
    state: record.state || '',
    pincode: record.pincode || '',
    deliveryAreas: record.delivery_areas_note || '',
    openingTime: record.opening_time ? String(record.opening_time).slice(0, 5) : '08:00',
    closingTime: record.closing_time ? String(record.closing_time).slice(0, 5) : '20:00',
    deliveryAvailable: Boolean(record.delivery_available),
    supplierType: record.supplier_type || 'Farm',
    status: record.status || 'pending',
    isActive: Boolean(record.is_active),
    rejectionReason: record.rejection_reason || ''
  }
}

function getApprovalLabel(status, isActive) {
  if (status === 'approved' && isActive) return 'Approved & Active'
  if (status === 'approved' && !isActive) return 'Approved (Inactive)'
  if (status === 'pending') return 'Pending Approval'
  if (status === 'rejected') return 'Rejected'
  if (status === 'suspended') return 'Suspended'
  return status || 'Pending'
}

function StoreProfile() {
  const [store, setStore] = useState(null)
  const [savedStore, setSavedStore] = useState(null)
  const [availableCategories, setAvailableCategories] = useState([])

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [isEditing, setIsEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [savedMessage, setSavedMessage] = useState('')

  useEffect(() => {
    let isMounted = true

    const loadProfile = async () => {
      try {
        const {
          data: { user },
          error: authError
        } = await supabase.auth.getUser()

        if (authError) throw authError

        if (!user) {
          if (isMounted) {
            setStore(null)
            setLoadError('Please sign in to view your supplier profile.')
          }
          return
        }

        const [supplierResult, categoriesResult] = await Promise.all([
          supabase
            .from('suppliers')
            .select(`
              id,
              user_id,
              business_name,
              description,
              contact_phone,
              email,
              address,
              city,
              state,
              pincode,
              is_active,
              contact_person,
              supplier_type,
              business_categories,
              delivery_areas_note,
              delivery_available,
              opening_time,
              closing_time,
              status,
              rejection_reason
            `)
            .eq('user_id', user.id)
            .maybeSingle(),

          supabase
            .from('categories')
            .select('name')
            .eq('is_active', true)
            .order('name')
        ])

        if (supplierResult.error) throw supplierResult.error
        if (categoriesResult.error) throw categoriesResult.error

        if (!supplierResult.data) {
          if (isMounted) {
            setStore(null)
            setLoadError('No supplier store profile was found for this account.')
          }
          return
        }

        const mapped = mapSupplierRecord(supplierResult.data)
        const categoryNames = [
          ...new Set([
            ...(categoriesResult.data || []).map(item => item.name),
            ...mapped.categories
          ])
        ]

        if (isMounted) {
          setStore(mapped)
          setSavedStore(mapped)
          setAvailableCategories(categoryNames)
          setLoadError('')
        }
      } catch (err) {
        console.error('Supplier profile loading error:', err)
        if (isMounted) {
          setLoadError(err.message || 'Unable to load supplier profile.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadProfile()

    return () => {
      isMounted = false
    }
  }, [refreshKey])

  // HANDLE INPUT CHANGES

  const handleChange = (event) => {
    const { name, value, type, checked } = event.target

    setStore((previous) => ({
      ...previous,
      [name]: type === 'checkbox' ? checked : value,
    }))
    setFormError('')
  }

  // HANDLE MULTIPLE CATEGORY SELECTION

  const handleCategoryChange = (category) => {
    setStore((previous) => ({
      ...previous,

      categories: previous.categories.includes(category)
        ? previous.categories.filter((item) => item !== category)
        : [...previous.categories, category],
    }))
    setFormError('')
  }

  // SAVE PROFILE

  const handleSave = async (event) => {
    event.preventDefault()
    if (saving || !store) return

    setFormError('')
    setSavedMessage('')

    if (!store.storeName.trim()) {
      setFormError('Please enter your business name.')
      return
    }

    if (store.categories.length === 0) {
      setFormError('Please select at least one business category.')
      return
    }

    if (!store.contactPerson.trim()) {
      setFormError('Please enter a contact person name.')
      return
    }

    const cleanedMobile = store.mobile.trim()
    if (cleanedMobile && !/^[6-9][0-9]{9}$/.test(cleanedMobile)) {
      setFormError('Please enter a valid 10-digit Indian mobile number.')
      return
    }

    const cleanedPincode = store.pincode.trim()
    if (cleanedPincode && !/^[1-9][0-9]{5}$/.test(cleanedPincode)) {
      setFormError('Please enter a valid 6-digit PIN code.')
      return
    }

    setSaving(true)

    try {
      // Only editable store columns are sent; status, is_active, user_id,
      // and rejection_reason are admin-controlled and protected by RLS/triggers.
      const updatePayload = {
        business_name: store.storeName.trim(),
        business_categories: store.categories,
        description: store.description.trim() || null,
        contact_person: store.contactPerson.trim(),
        contact_phone: cleanedMobile || null,
        email: store.email.trim() || null,
        address: store.address.trim() || null,
        city: store.city.trim() || null,
        state: store.state.trim() || null,
        pincode: cleanedPincode || null,
        delivery_areas_note: store.deliveryAreas.trim() || null,
        delivery_available: Boolean(store.deliveryAvailable),
        opening_time: store.openingTime || null,
        closing_time: store.closingTime || null,
      }

      const { data: updatedRecord, error: updateError } = await supabase
        .from('suppliers')
        .update(updatePayload)
        .eq('id', store.id)
        .eq('user_id', store.userId)
        .select(`
          id,
          user_id,
          business_name,
          description,
          contact_phone,
          email,
          address,
          city,
          state,
          pincode,
          is_active,
          contact_person,
          supplier_type,
          business_categories,
          delivery_areas_note,
          delivery_available,
          opening_time,
          closing_time,
          status,
          rejection_reason
        `)
        .single()

      if (updateError) throw updateError

      const mapped = mapSupplierRecord(updatedRecord)
      setStore(mapped)
      setSavedStore(mapped)
      setIsEditing(false)
      setSavedMessage('Supplier profile updated successfully.')

      setTimeout(() => {
        setSavedMessage('')
      }, 3000)
    } catch (err) {
      console.error('Save supplier profile error:', err)
      setFormError(err.message || 'Unable to update supplier profile.')
    } finally {
      setSaving(false)
    }
  }

  // CANCEL EDITING

  const handleCancel = () => {
    if (saving) return
    if (savedStore) {
      setStore(savedStore)
    }
    setIsEditing(false)
    setFormError('')
    setSavedMessage('')
  }

  if (loading) {
    return (
      <div className="store-profile-page">
        <section className="store-profile-section">
          <p>Loading supplier profile...</p>
        </section>
      </div>
    )
  }

  if (loadError || !store) {
    return (
      <div className="store-profile-page">
        <section className="store-profile-section">
          <h2>Unable to Load Supplier Profile</h2>
          <p>{loadError || 'Supplier record not found.'}</p>
          <button
            type="button"
            className="store-edit-button"
            onClick={() => {
              setLoading(true)
              setRefreshKey((previous) => previous + 1)
            }}
          >
            Try Again
          </button>
        </section>
      </div>
    )
  }

  return (
    <div className="store-profile-page">

      {/* PAGE HEADER */}

      <div className="store-profile-header">

        <div>
          <span className="store-profile-eyebrow">
            SUPPLIER MANAGEMENT
          </span>

          <h1>Supplier Profile</h1>

          <p>
            Manage your personal and business information.
          </p>
        </div>

        {!isEditing && (
          <button
            type="button"
            className="store-edit-button"
            onClick={() => {
              setFormError('')
              setSavedMessage('')
              setIsEditing(true)
            }}
          >
            ✎ Edit Profile
          </button>
        )}

      </div>

      {/* SUCCESS MESSAGE */}

      {savedMessage && (
        <div className="store-success-message" role="status">
          <span>✓</span>
          {savedMessage}
        </div>
      )}

      {formError && (
        <div
          className="store-success-message"
          style={{ background: '#FCE8E6', color: '#A12622' }}
          role="alert"
        >
          <span>!</span>
          {formError}
        </div>
      )}

      <form onSubmit={handleSave}>

        {/* SUPPLIER OVERVIEW */}

        <section className="store-profile-overview">

          <div className="store-profile-avatar">
            {(store.storeName || 'S').charAt(0).toUpperCase()}
          </div>

          <div className="store-overview-details">

            <h2>{store.storeName}</h2>

            <p>
              {store.categories.length > 0
                ? store.categories.join(' • ')
                : 'No categories selected'}
            </p>

            <span className="store-active-badge">
              <span></span>
              {getApprovalLabel(store.status, store.isActive)} · {store.supplierType}
            </span>

            {store.rejectionReason && (
              <p style={{ marginTop: '6px', color: '#A12622', fontSize: '12px' }}>
                Admin note: {store.rejectionReason}
              </p>
            )}

          </div>

          <div className="store-overview-tag">
            AROGYA VANA
          </div>

        </section>

        {/* BUSINESS INFORMATION */}

        <section className="store-profile-section">

          <div className="store-section-heading">

            <div>
              <h2>Business Information</h2>
              <p>Basic information about your business.</p>
            </div>

            <span className="store-section-icon">🏪</span>

          </div>

          <div className="store-form-grid">

            {/* BUSINESS NAME */}

            <div className="store-form-group">
              <label>Business Name</label>

              <input
                type="text"
                name="storeName"
                value={store.storeName}
                onChange={handleChange}
                disabled={!isEditing || saving}
                placeholder="Enter business name"
                required
              />
            </div>

            {/* BUSINESS CATEGORIES */}

            <div className="store-form-group store-full-width">

              <label>Business Categories</label>

              <div className="store-category-description">
                Select all the categories applicable to your business.
              </div>

              <div className="store-category-grid">

                {availableCategories.map((category) => (

                  <label
                    key={category}
                    className={`store-category-option ${
                      store.categories.includes(category)
                        ? 'selected'
                        : ''
                    } ${!isEditing || saving ? 'disabled' : ''}`}
                  >

                    <input
                      type="checkbox"
                      checked={store.categories.includes(category)}
                      disabled={!isEditing || saving}
                      onChange={() => handleCategoryChange(category)}
                    />

                    <span>{category}</span>

                  </label>

                ))}

              </div>

              {isEditing && (
                <small className="store-category-hint">
                  You can select more than one category.
                </small>
              )}

              {!isEditing && (
                <small className="store-category-hint">
                  {store.categories.length} categor
                  {store.categories.length === 1 ? 'y' : 'ies'} selected.
                </small>
              )}

            </div>

            {/* BUSINESS DESCRIPTION */}

            <div className="store-form-group store-full-width">

              <label>Business Description</label>

              <textarea
                name="description"
                value={store.description}
                onChange={handleChange}
                disabled={!isEditing || saving}
                rows="3"
                placeholder="Describe your business..."
              />

            </div>

          </div>

        </section>

        {/* PERSONAL AND CONTACT INFORMATION */}

        <section className="store-profile-section">

          <div className="store-section-heading">

            <div>
              <h2>Personal & Contact Information</h2>
              <p>Information used to contact the supplier.</p>
            </div>

            <span className="store-section-icon">☎</span>

          </div>

          <div className="store-form-grid">

            <div className="store-form-group">

              <label>Contact Person</label>

              <input
                type="text"
                name="contactPerson"
                value={store.contactPerson}
                onChange={handleChange}
                disabled={!isEditing || saving}
                placeholder="Enter contact person"
                required
              />

            </div>

            <div className="store-form-group">

              <label>Mobile Number</label>

              <input
                type="tel"
                name="mobile"
                maxLength={10}
                value={store.mobile}
                onChange={(event) => {
                  const digits = event.target.value.replace(/\D/g, '').slice(0, 10)
                  setStore((previous) => ({ ...previous, mobile: digits }))
                  setFormError('')
                }}
                disabled={!isEditing || saving}
                placeholder="10-digit mobile number"
              />

            </div>

            <div className="store-form-group store-full-width">

              <label>Email Address</label>

              <input
                type="email"
                name="email"
                value={store.email}
                onChange={handleChange}
                disabled={!isEditing || saving}
                placeholder="Enter email address"
              />

            </div>

          </div>

        </section>

        {/* ADDRESS INFORMATION */}

        <section className="store-profile-section">

          <div className="store-section-heading">

            <div>
              <h2>Business Address</h2>
              <p>Your registered business and dispatch location.</p>
            </div>

            <span className="store-section-icon">📍</span>

          </div>

          <div className="store-form-grid">

            <div className="store-form-group store-full-width">

              <label>Full Address</label>

              <textarea
                name="address"
                value={store.address}
                onChange={handleChange}
                disabled={!isEditing || saving}
                rows="2"
                placeholder="Enter complete business address"
              />

            </div>

            <div className="store-form-group">

              <label>City / Town / Village</label>

              <input
                type="text"
                name="city"
                value={store.city}
                onChange={handleChange}
                disabled={!isEditing || saving}
                placeholder="Enter city or village"
              />

            </div>

            <div className="store-form-group">

              <label>State</label>

              <input
                type="text"
                name="state"
                value={store.state}
                onChange={handleChange}
                disabled={!isEditing || saving}
              />

            </div>

            <div className="store-form-group">

              <label>PIN Code</label>

              <input
                type="text"
                name="pincode"
                inputMode="numeric"
                value={store.pincode}
                onChange={(event) => {
                  const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                  setStore((previous) => ({ ...previous, pincode: digits }))
                  setFormError('')
                }}
                disabled={!isEditing || saving}
                placeholder="Enter PIN code"
                maxLength="6"
              />

            </div>

          </div>

        </section>

        {/* DELIVERY INFORMATION */}

        <section className="store-profile-section">

          <div className="store-section-heading">

            <div>
              <h2>Delivery Information</h2>
              <p>Manage the areas where you provide delivery.</p>
            </div>

            <span className="store-section-icon">🚚</span>

          </div>

          <div className="store-form-grid">

            <div className="store-form-group store-full-width">

              <label>Delivery Areas</label>

              <textarea
                name="deliveryAreas"
                value={store.deliveryAreas}
                onChange={handleChange}
                disabled={!isEditing || saving}
                rows="2"
                placeholder="Enter delivery areas separated by commas"
              />

              <small>
                Example: Whitefield, Marathahalli, Indiranagar
              </small>

            </div>

            <div className="store-delivery-toggle">

              <div>
                <strong>Delivery Availability</strong>
                <p>Enable or disable delivery for your business.</p>
              </div>

              <label className="store-switch">

                <input
                  type="checkbox"
                  name="deliveryAvailable"
                  checked={store.deliveryAvailable}
                  onChange={handleChange}
                  disabled={!isEditing || saving}
                />

                <span className="store-switch-slider"></span>

              </label>

            </div>

          </div>

        </section>

        {/* OPERATING HOURS */}

        <section className="store-profile-section">

          <div className="store-section-heading">

            <div>
              <h2>Operating Hours</h2>
              <p>Set your regular business operating hours.</p>
            </div>

            <span className="store-section-icon">🕒</span>

          </div>

          <div className="store-form-grid">

            <div className="store-form-group">

              <label>Opening Time</label>

              <input
                type="time"
                name="openingTime"
                value={store.openingTime}
                onChange={handleChange}
                disabled={!isEditing || saving}
              />

            </div>

            <div className="store-form-group">

              <label>Closing Time</label>

              <input
                type="time"
                name="closingTime"
                value={store.closingTime}
                onChange={handleChange}
                disabled={!isEditing || saving}
              />

            </div>

          </div>

        </section>

        {/* EDIT ACTIONS */}

        {isEditing && (

          <div className="store-profile-actions">

            <button
              type="button"
              className="store-cancel-button"
              onClick={handleCancel}
              disabled={saving}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="store-save-button"
              disabled={saving}
            >
              {saving ? 'Saving...' : '✓ Save Changes'}
            </button>

          </div>

        )}

      </form>

      {/* FOOTER NOTE */}

      <div className="store-profile-footer-note">

        <span>ℹ</span>

        Your supplier information helps AROGYA VANA manage your business
        and helps customers identify your products.

      </div>

    </div>
  )
}

export default StoreProfile
