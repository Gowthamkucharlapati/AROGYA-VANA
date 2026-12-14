import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../services/supabaseClient'
import { performLogout } from '../../utils/authSession'
import '../../styles/Customer/Profile.css'

const emptyAddress = {
  fullName: '',
  mobile: '',
  house: '',
  street: '',
  landmark: '',
  city: '',
  state: '',
  pincode: '',
  type: 'Home'
}

function extractTenDigitPhone(value) {
  const digits = String(value || '').replace(/\D/g, '')
  return digits.length >= 10 ? digits.slice(-10) : digits
}

function mapDbAddress(row) {
  return {
    id: row.id,
    fullName: row.full_name || '',
    mobile: extractTenDigitPhone(row.phone || ''),
    house: row.house || row.address || '',
    street: row.street || row.area || '',
    landmark: row.landmark || '',
    city: row.city || '',
    state: row.state || '',
    pincode: row.pincode || '',
    type: row.address_type || 'Home',
    isDefault: Boolean(row.is_default)
  }
}

function Profile() {
  const navigate = useNavigate()
  const [currentUser, setCurrentUser] = useState(null)
  const [profile, setProfile] = useState({
    fullName: '',
    mobile: '',
    email: ''
  })

  const [addresses, setAddresses] = useState([])

  const [showAddressForm, setShowAddressForm] = useState(false)
  const [editingAddress, setEditingAddress] = useState(null)
  const [addressForm, setAddressForm] = useState(emptyAddress)

  const [activeTab, setActiveTab] = useState('profile')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)
  const [savingAddress, setSavingAddress] = useState(false)
  const [processingAddressId, setProcessingAddressId] = useState(null)
  const [signingOut, setSigningOut] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const messageTimerRef = useRef(null)

  useEffect(() => {
    return () => {
      if (messageTimerRef.current) {
        clearTimeout(messageTimerRef.current)
      }
    }
  }, [])

  const showSuccessMessage = text => {
    setMessage(text)
    if (messageTimerRef.current) {
      clearTimeout(messageTimerRef.current)
    }
    messageTimerRef.current = setTimeout(() => {
      setMessage('')
    }, 5000)
  }

  const loadAccountData = useCallback(async () => {
    try {
      const {
        data: { user },
        error: authError
      } = await supabase.auth.getUser()

      if (authError || !user) {
        setCurrentUser(null)
        setLoadError('Please sign in to view and manage your profile.')
        return
      }

      const [profileResult, addressesResult] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, full_name, phone, email, role, status')
          .eq('id', user.id)
          .maybeSingle(),
        supabase
          .from('customer_addresses')
          .select(
            'id, customer_id, full_name, phone, address, area, house, street, city, state, pincode, landmark, address_type, is_default, created_at, updated_at'
          )
          .eq('customer_id', user.id)
          .order('is_default', { ascending: false })
          .order('created_at', { ascending: false })
      ])

      if (profileResult.error) {
        throw new Error(
          profileResult.error.message || 'Unable to load your profile.'
        )
      }

      if (addressesResult.error) {
        throw new Error(
          addressesResult.error.message || 'Unable to load your saved addresses.'
        )
      }

      const profileRow = profileResult.data
      if (profileRow && profileRow.role && profileRow.role !== 'customer') {
        throw new Error('Customer account access is required for this page.')
      }

      setCurrentUser(user)
      setProfile({
        fullName:
          profileRow?.full_name || user.user_metadata?.full_name || '',
        mobile: extractTenDigitPhone(profileRow?.phone || user.phone || ''),
        email: profileRow?.email || user.email || ''
      })
      setAddresses((addressesResult.data || []).map(mapDbAddress))
      setLoadError('')
    } catch (err) {
      console.error('Customer profile load error:', err)
      setLoadError(err.message || 'Unable to load your account information.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true

    const init = async () => {
      if (!active) return
      await loadAccountData()
    }

    init()

    return () => {
      active = false
    }
  }, [loadAccountData])

  const handleProfileChange = event => {
    const { name, value } = event.target

    setProfile(previous => ({
      ...previous,
      [name]: value
    }))
  }

  const handleProfileSave = async event => {
    event.preventDefault()
    if (savingProfile) return

    setMessage('')
    setError('')

    if (!currentUser?.id) {
      setError('Your session has expired. Please sign in again.')
      return
    }

    const trimmedName = profile.fullName.trim()
    const cleanMobile = extractTenDigitPhone(profile.mobile)
    const trimmedEmail = profile.email.trim()

    if (!trimmedName) {
      setError('Please enter your full name.')
      return
    }

    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      setError('Please enter a valid 10-digit Indian mobile number.')
      return
    }

    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.')
      return
    }

    setSavingProfile(true)

    try {
      const { error: updateError } = await supabase
        .from('profiles')
        .update({
          full_name: trimmedName,
          phone: cleanMobile,
          email: trimmedEmail || null
        })
        .eq('id', currentUser.id)
        .select('id')
        .single()

      if (updateError) {
        if (updateError.code === '23505') {
          throw new Error(
            'This mobile number is already associated with another account.'
          )
        }
        throw new Error(
          updateError.message || 'Unable to save your profile. Please try again.'
        )
      }

      await loadAccountData()
      showSuccessMessage('Your profile details have been saved successfully.')
    } catch (err) {
      setError(err.message || 'Unable to save your profile. Please try again.')
    } finally {
      setSavingProfile(false)
    }
  }

  const openAddAddress = () => {
    setEditingAddress(null)
    setAddressForm({
      ...emptyAddress,
      fullName: profile.fullName || '',
      mobile: profile.mobile || ''
    })
    setShowAddressForm(true)
    setMessage('')
    setError('')
    setActiveTab('addresses')
  }

  const openEditAddress = address => {
    setEditingAddress(address.id)
    setAddressForm({
      ...emptyAddress,
      ...address
    })
    setShowAddressForm(true)
    setMessage('')
    setError('')
  }

  const handleAddressChange = event => {
    const { name, value } = event.target

    setAddressForm(previous => ({
      ...previous,
      [name]: value
    }))
  }

  const handleAddressSubmit = async event => {
    event.preventDefault()
    if (savingAddress) return

    setMessage('')
    setError('')

    if (!currentUser?.id) {
      setError('Your session has expired. Please sign in again.')
      return
    }

    const requiredFields = [
      'fullName',
      'mobile',
      'house',
      'street',
      'city',
      'state',
      'pincode'
    ]

    const hasMissingField = requiredFields.some(
      field => !String(addressForm[field] || '').trim()
    )

    if (hasMissingField) {
      setError('Please complete all required address fields.')
      return
    }

    const cleanMobile = extractTenDigitPhone(addressForm.mobile)
    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      setError('Please enter a valid 10-digit mobile number.')
      return
    }

    const cleanPincode = addressForm.pincode.trim()
    if (!/^[1-9]\d{5}$/.test(cleanPincode)) {
      setError('Please enter a valid 6-digit PIN code.')
      return
    }

    const trimmedHouse = addressForm.house.trim()
    const trimmedStreet = addressForm.street.trim()
    const trimmedCity = addressForm.city.trim()
    const trimmedState = addressForm.state.trim()
    const trimmedLandmark = addressForm.landmark.trim()
    const addressType = ['Home', 'Work', 'Other'].includes(addressForm.type)
      ? addressForm.type
      : 'Home'

    const payload = {
      full_name: addressForm.fullName.trim(),
      phone: cleanMobile,
      house: trimmedHouse,
      street: trimmedStreet,
      address: [trimmedHouse, trimmedStreet].filter(Boolean).join(', '),
      area: trimmedStreet,
      city: trimmedCity,
      state: trimmedState,
      pincode: cleanPincode,
      landmark: trimmedLandmark || null,
      address_type: addressType
    }

    setSavingAddress(true)

    try {
      if (editingAddress) {
        const { error: updateError } = await supabase
          .from('customer_addresses')
          .update(payload)
          .eq('id', editingAddress)
          .eq('customer_id', currentUser.id)
          .select('id')
          .single()

        if (updateError) {
          throw new Error(
            updateError.message || 'Unable to update the address.'
          )
        }
      } else {
        const shouldBeDefault =
          addresses.length === 0 || !addresses.some(item => item.isDefault)

        const { error: insertError } = await supabase
          .from('customer_addresses')
          .insert({
            ...payload,
            customer_id: currentUser.id,
            is_default: shouldBeDefault
          })
          .select('id')
          .single()

        if (insertError) {
          throw new Error(
            insertError.message || 'Unable to save the address.'
          )
        }
      }

      await loadAccountData()
      setShowAddressForm(false)
      setEditingAddress(null)
      setAddressForm(emptyAddress)
      showSuccessMessage(
        editingAddress
          ? 'Address updated successfully.'
          : 'New address added successfully.'
      )
    } catch (err) {
      setError(err.message || 'Unable to save the address. Please try again.')
    } finally {
      setSavingAddress(false)
    }
  }

  const handleSetDefault = async addressId => {
    if (!currentUser?.id || processingAddressId) return

    setMessage('')
    setError('')
    setProcessingAddressId(addressId)

    try {
      const { error: setTargetError } = await supabase
        .from('customer_addresses')
        .update({ is_default: true })
        .eq('id', addressId)
        .eq('customer_id', currentUser.id)
        .select('id')
        .single()

      if (setTargetError) {
        throw new Error(
          setTargetError.message || 'Unable to update the default address.'
        )
      }

      const { error: clearOthersError } = await supabase
        .from('customer_addresses')
        .update({ is_default: false })
        .eq('customer_id', currentUser.id)
        .neq('id', addressId)
        .eq('is_default', true)

      if (clearOthersError) {
        throw new Error(
          clearOthersError.message || 'Unable to update the default address.'
        )
      }

      await loadAccountData()
      showSuccessMessage('Default delivery address updated.')
    } catch (err) {
      setError(err.message || 'Unable to update the default address.')
    } finally {
      setProcessingAddressId(null)
    }
  }

  const handleDeleteAddress = async addressId => {
    if (!currentUser?.id || processingAddressId) return

    const confirmed = window.confirm(
      'Are you sure you want to delete this address?'
    )

    if (!confirmed) return

    const targetAddress = addresses.find(address => address.id === addressId)
    const wasDefault = Boolean(targetAddress?.isDefault)

    setMessage('')
    setError('')
    setProcessingAddressId(addressId)

    try {
      const { error: deleteError } = await supabase
        .from('customer_addresses')
        .delete()
        .eq('id', addressId)
        .eq('customer_id', currentUser.id)
        .select('id')
        .single()

      if (deleteError) {
        throw new Error(
          deleteError.message || 'Unable to delete the address.'
        )
      }

      if (editingAddress === addressId) {
        setShowAddressForm(false)
        setEditingAddress(null)
        setAddressForm(emptyAddress)
      }

      if (wasDefault) {
        const { data: remainingRows } = await supabase
          .from('customer_addresses')
          .select('id, is_default')
          .eq('customer_id', currentUser.id)
          .order('created_at', { ascending: false })

        if (
          Array.isArray(remainingRows) &&
          remainingRows.length > 0 &&
          !remainingRows.some(row => row.is_default)
        ) {
          await supabase
            .from('customer_addresses')
            .update({ is_default: true })
            .eq('id', remainingRows[0].id)
            .eq('customer_id', currentUser.id)
        }
      }

      await loadAccountData()
      showSuccessMessage('Address deleted successfully.')
    } catch (err) {
      setError(err.message || 'Unable to delete the address.')
    } finally {
      setProcessingAddressId(null)
    }
  }

  const handleLogout = async () => {
    if (signingOut) return
    setSigningOut(true)
    await performLogout(navigate)
  }

  const cancelAddressForm = () => {
    if (savingAddress) return
    setShowAddressForm(false)
    setEditingAddress(null)
    setAddressForm(emptyAddress)
    setError('')
  }

  if (loading) {
    return (
      <div className="customer-profile-page">
        <div className="profile-page-heading">
          <div>
            <span className="profile-eyebrow">MY ACCOUNT</span>
            <h1>My Profile</h1>
            <p>Loading your personal information and delivery addresses...</p>
          </div>
        </div>
        <div className="profile-details-panel">
          <p>Retrieving your account details...</p>
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="customer-profile-page">
        <div className="profile-page-heading">
          <div>
            <span className="profile-eyebrow">MY ACCOUNT</span>
            <h1>My Profile</h1>
            <p>Manage your personal information and delivery addresses.</p>
          </div>
        </div>
        <div className="profile-details-panel">
          <div className="profile-error-message" role="alert">
            {loadError}
          </div>
          <button
            type="button"
            className="profile-primary-button"
            onClick={() => {
              setLoading(true)
              loadAccountData()
            }}
          >
            Try Again
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="customer-profile-page">

      {/* PAGE HEADER */}

      <div className="profile-page-heading">
        <div>
          <span className="profile-eyebrow">MY ACCOUNT</span>
          <h1>My Profile</h1>
          <p>Manage your personal information and delivery addresses.</p>
        </div>
      </div>

      {/* PROFILE SUMMARY */}

      <section className="profile-summary-card">
        <div className="profile-avatar">
          {profile.fullName
            ? profile.fullName.charAt(0).toUpperCase()
            : 'U'}
        </div>

        <div className="profile-summary-info">
          <h2>{profile.fullName || 'Welcome to AROGYA VANA'}</h2>

          <p>
            {profile.mobile || 'Add your mobile number'}
          </p>

          {profile.email && <p>{profile.email}</p>}
        </div>

        <span className="profile-account-label">
          Customer Account
        </span>
      </section>

      {/* PROFILE TABS */}

      <div className="profile-content-layout">

        <aside className="profile-sidebar">
          <button
            type="button"
            className={activeTab === 'profile' ? 'active' : ''}
            onClick={() => {
              setActiveTab('profile')
              setMessage('')
              setError('')
            }}
          >
            <span>♙</span>
            Personal Information
          </button>

          <button
            type="button"
            className={activeTab === 'addresses' ? 'active' : ''}
            onClick={() => {
              setActiveTab('addresses')
              setMessage('')
              setError('')
              setShowAddressForm(false)
              setEditingAddress(null)
              setAddressForm(emptyAddress)
            }}
          >
            <span>⌖</span>
            Saved Addresses
            <span className="profile-sidebar-count">
              {addresses.length}
            </span>
          </button>

          <Link to="/customer/orders">
            <span>▣</span>
            My Orders
          </Link>

          <Link to="/customer/support">
            <span>♡</span>
            Customer Support
          </Link>

          <button
            type="button"
            className="profile-logout-button"
            onClick={handleLogout}
            disabled={signingOut}
          >
            <span>⎋</span>
            {signingOut ? 'Logging out...' : 'Logout'}
          </button>
        </aside>

        <main className="profile-details-panel">

          {/* NOTIFICATIONS */}

          {message && (
            <div className="profile-success-message" role="status">
              ✓ {message}
            </div>
          )}

          {error && (
            <div className="profile-error-message" role="alert">
              {error}
            </div>
          )}

          {/* PERSONAL INFORMATION */}

          {activeTab === 'profile' && (
            <section>
              <div className="profile-panel-heading">
                <div>
                  <h2>Personal Information</h2>
                  <p>Keep your account details up to date.</p>
                </div>
              </div>

              <form
                className="profile-form"
                onSubmit={handleProfileSave}
              >
                <div className="profile-form-field">
                  <label>Full Name *</label>

                  <input
                    type="text"
                    name="fullName"
                    value={profile.fullName}
                    onChange={handleProfileChange}
                    placeholder="Enter your full name"
                    disabled={savingProfile}
                    required
                  />
                </div>

                <div className="profile-form-field">
                  <label>Mobile Number *</label>

                  <input
                    type="tel"
                    name="mobile"
                    inputMode="numeric"
                    value={profile.mobile}
                    onChange={event =>
                      handleProfileChange({
                        target: {
                          name: 'mobile',
                          value: event.target.value
                            .replace(/\D/g, '')
                            .slice(0, 10)
                        }
                      })
                    }
                    placeholder="10-digit mobile number"
                    maxLength={10}
                    disabled={savingProfile}
                    required
                  />

                  <small>
                    Enter your 10-digit Indian mobile number for order updates.
                  </small>
                </div>

                <div className="profile-form-field">
                  <label>Email Address</label>

                  <input
                    type="email"
                    name="email"
                    value={profile.email}
                    onChange={handleProfileChange}
                    placeholder="Enter your email address"
                    disabled={savingProfile}
                  />
                </div>

                <button
                  type="submit"
                  className="profile-primary-button"
                  disabled={savingProfile}
                >
                  {savingProfile ? 'Saving...' : 'Save Changes'}
                </button>
              </form>
            </section>
          )}

          {/* SAVED ADDRESSES */}

          {activeTab === 'addresses' && (
            <section>

              <div className="profile-panel-heading address-heading">
                <div>
                  <h2>Saved Addresses</h2>
                  <p>
                    Manage your delivery addresses.
                  </p>
                </div>

                {!showAddressForm && (
                  <button
                    type="button"
                    className="profile-primary-button"
                    onClick={openAddAddress}
                  >
                    + Add Address
                  </button>
                )}
              </div>

              {/* ADDRESS FORM */}

              {showAddressForm && (
                <form
                  className="profile-address-form"
                  onSubmit={handleAddressSubmit}
                >
                  <h3>
                    {editingAddress
                      ? 'Edit Address'
                      : 'Add New Address'}
                  </h3>

                  <div className="profile-form-grid">

                    <div className="profile-form-field">
                      <label>Full Name *</label>

                      <input
                        name="fullName"
                        value={addressForm.fullName}
                        onChange={handleAddressChange}
                        placeholder="Recipient name"
                        disabled={savingAddress}
                        required
                      />
                    </div>

                    <div className="profile-form-field">
                      <label>Mobile Number *</label>

                      <input
                        name="mobile"
                        type="tel"
                        inputMode="numeric"
                        value={addressForm.mobile}
                        onChange={event =>
                          handleAddressChange({
                            target: {
                              name: 'mobile',
                              value: event.target.value
                                .replace(/\D/g, '')
                                .slice(0, 10)
                            }
                          })
                        }
                        placeholder="10-digit mobile number"
                        disabled={savingAddress}
                        required
                      />
                    </div>

                    <div className="profile-form-field full-width">
                      <label>House / Flat / Building *</label>

                      <input
                        name="house"
                        value={addressForm.house}
                        onChange={handleAddressChange}
                        placeholder="House number, flat or building"
                        disabled={savingAddress}
                        required
                      />
                    </div>

                    <div className="profile-form-field full-width">
                      <label>Street / Area *</label>

                      <input
                        name="street"
                        value={addressForm.street}
                        onChange={handleAddressChange}
                        placeholder="Street or area"
                        disabled={savingAddress}
                        required
                      />
                    </div>

                    <div className="profile-form-field full-width">
                      <label>Landmark</label>

                      <input
                        name="landmark"
                        value={addressForm.landmark}
                        onChange={handleAddressChange}
                        placeholder="Nearby landmark (optional)"
                        disabled={savingAddress}
                      />
                    </div>

                    <div className="profile-form-field">
                      <label>City *</label>

                      <input
                        name="city"
                        value={addressForm.city}
                        onChange={handleAddressChange}
                        placeholder="City"
                        disabled={savingAddress}
                        required
                      />
                    </div>

                    <div className="profile-form-field">
                      <label>State *</label>

                      <input
                        name="state"
                        value={addressForm.state}
                        onChange={handleAddressChange}
                        placeholder="State"
                        disabled={savingAddress}
                        required
                      />
                    </div>

                    <div className="profile-form-field">
                      <label>PIN Code *</label>

                      <input
                        name="pincode"
                        inputMode="numeric"
                        maxLength={6}
                        value={addressForm.pincode}
                        onChange={event =>
                          handleAddressChange({
                            target: {
                              name: 'pincode',
                              value: event.target.value
                                .replace(/\D/g, '')
                                .slice(0, 6)
                            }
                          })
                        }
                        placeholder="6-digit PIN code"
                        disabled={savingAddress}
                        required
                      />
                    </div>

                    <div className="profile-form-field">
                      <label>Address Type</label>

                      <select
                        name="type"
                        value={addressForm.type}
                        onChange={handleAddressChange}
                        disabled={savingAddress}
                      >
                        <option value="Home">Home</option>
                        <option value="Work">Work</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>

                  </div>

                  <div className="profile-address-form-actions">
                    <button
                      type="submit"
                      className="profile-primary-button"
                      disabled={savingAddress}
                    >
                      {savingAddress
                        ? 'Saving...'
                        : editingAddress
                          ? 'Update Address'
                          : 'Save Address'}
                    </button>

                    <button
                      type="button"
                      className="profile-secondary-button"
                      onClick={cancelAddressForm}
                      disabled={savingAddress}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {/* ADDRESS LIST */}

              {addresses.length === 0 && !showAddressForm && (
                <div className="profile-empty-address">
                  <div>⌖</div>
                  <h3>No saved addresses</h3>
                  <p>
                    Add a delivery address to make checkout easier.
                  </p>

                  <button
                    type="button"
                    className="profile-primary-button"
                    onClick={openAddAddress}
                  >
                    Add Your First Address
                  </button>
                </div>
              )}

              <div className="profile-address-list">
                {addresses.map(address => {
                  const isBusy = processingAddressId === address.id

                  return (
                    <article
                      className="profile-address-card"
                      key={address.id}
                    >
                      <div className="profile-address-card-top">
                        <div className="profile-address-type">
                          <span>⌖</span>
                          <strong>{address.type || 'Home'}</strong>
                        </div>

                        {address.isDefault && (
                          <span className="profile-default-badge">
                            DEFAULT
                          </span>
                        )}
                      </div>

                      <h3>{address.fullName}</h3>

                      <p>
                        {[address.house, address.street, address.landmark]
                          .filter(Boolean)
                          .join(', ')}
                      </p>

                      <p>
                        {[address.city, address.state]
                          .filter(Boolean)
                          .join(', ')}
                        {address.pincode ? ` - ${address.pincode}` : ''}
                      </p>

                      <p className="profile-address-mobile">
                        Mobile: {address.mobile}
                      </p>

                      <div className="profile-address-actions">
                        <button
                          type="button"
                          disabled={isBusy || savingAddress}
                          onClick={() => openEditAddress(address)}
                        >
                          Edit
                        </button>

                        {!address.isDefault && (
                          <button
                            type="button"
                            disabled={Boolean(processingAddressId) || savingAddress}
                            onClick={() => handleSetDefault(address.id)}
                          >
                            {isBusy ? 'Updating...' : 'Set as Default'}
                          </button>
                        )}

                        <button
                          type="button"
                          className="delete-action"
                          disabled={Boolean(processingAddressId) || savingAddress}
                          onClick={() => handleDeleteAddress(address.id)}
                        >
                          {isBusy ? 'Deleting...' : 'Delete'}
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>

            </section>
          )}

        </main>
      </div>

    </div>
  )
}

export default Profile
