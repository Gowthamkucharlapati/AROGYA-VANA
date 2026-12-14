import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import logo from '../../assets/arogya-vana-logo.jpeg'
import { supabase } from '../../services/supabaseClient'
import {
  clearUserBrowserState,
  createPendingSupplierRecord,
  formatAuthError,
  resolveAuthenticatedAccount,
} from '../../utils/authSession'
import '../../styles/auth/SupplierRegister.css'

const BUSINESS_TYPE_OPTIONS = [
  'Farmer',
  'Organic Producer',
  'Organic Grocery Supplier',
  'Other',
]

const FALLBACK_CATEGORIES = [
  'Fresh Vegetables',
  'Fresh Fruits',
  'Grains & Millets',
  'Pulses & Lentils',
  'Cold-Pressed Oils',
  'Spices & Herbs',
  'Honey & Natural Sweeteners',
  'Dairy & Ghee',
]

export default function SupplierRegister() {
  const navigate = useNavigate()

  const [step, setStep] = useState(1)
  const [categories, setCategories] = useState(FALLBACK_CATEGORIES)
  const [categoriesLoading, setCategoriesLoading] = useState(true)

  // Section A — Personal Information
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  // Section B — Business Information
  const [businessName, setBusinessName] = useState('')
  const [businessType, setBusinessType] = useState('Farmer')
  const [description, setDescription] = useState('')

  // Section C — Business Address
  const [address, setAddress] = useState('')
  const [pincode, setPincode] = useState('')
  const [city, setCity] = useState('')
  const [stateName, setStateName] = useState('')

  // Section D — Products & Categories
  const [selectedCategories, setSelectedCategories] = useState([])

  // Section E — Acknowledgement & Submission State
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [pendingAuthUser, setPendingAuthUser] = useState(null)
  const [submittedApplication, setSubmittedApplication] = useState(null)

  useEffect(() => {
    let active = true

    const init = async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser()

        if (user && active) {
          const account = await resolveAuthenticatedAccount(user)
          if (!active) return
          if (account.ok) {
            navigate(account.destination, { replace: true })
            return
          }
        }
      } catch {
        // Proceed with supplier registration form
      }

      try {
        const { data, error: catError } = await supabase
          .from('categories')
          .select('id, name')
          .eq('is_active', true)
          .order('name', { ascending: true })

        if (
          active &&
          !catError &&
          Array.isArray(data) &&
          data.length > 0
        ) {
          setCategories(data.map((row) => row.name).filter(Boolean))
        }
      } catch {
        // Keep fallback categories if network fails
      } finally {
        if (active) setCategoriesLoading(false)
      }
    }

    init()

    return () => {
      active = false
    }
  }, [navigate])

  const cleanPhone = phone.replace(/\D/g, '')

  const validateStepOne = () => {
    if (fullName.trim().length < 2) {
      return 'Please enter your full name (at least 2 characters).'
    }
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      return 'Enter a valid 10-digit Indian mobile number.'
    }
    const trimmedEmail = email.trim()
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return 'Please enter a valid email address.'
    }
    if (password.length < 8) {
      return 'Password must contain at least 8 characters.'
    }
    if (password !== confirmPassword) {
      return 'Password and confirmation password do not match.'
    }
    return ''
  }

  const validateStepTwo = () => {
    if (businessName.trim().length < 2) {
      return 'Please enter your business or store name.'
    }
    if (!BUSINESS_TYPE_OPTIONS.includes(businessType)) {
      return 'Please select a valid business type.'
    }
    if (description.trim().length < 10) {
      return 'Please enter a brief business description (at least 10 characters).'
    }
    if (address.trim().length < 5) {
      return 'Please enter your complete business street or farm address.'
    }
    if (!/^[1-9][0-9]{5}$/.test(pincode.trim())) {
      return 'Please enter a valid 6-digit Indian PIN code.'
    }
    if (city.trim().length < 2) {
      return 'Please enter your city or district.'
    }
    if (stateName.trim().length < 2) {
      return 'Please enter your state.'
    }
    return ''
  }

  const validateStepThree = () => {
    if (selectedCategories.length === 0) {
      return 'Please select at least one product category you plan to supply.'
    }
    if (!acceptedTerms) {
      return 'Please acknowledge the AROGYA VANA supplier onboarding terms before submitting.'
    }
    return ''
  }

  const toggleCategory = (categoryName) => {
    setError('')
    setSelectedCategories((previous) =>
      previous.includes(categoryName)
        ? previous.filter((item) => item !== categoryName)
        : [...previous, categoryName]
    )
  }

  const handleNextStep = () => {
    setError('')
    const validationError = step === 1 ? validateStepOne() : validateStepTwo()
    if (validationError) {
      setError(validationError)
      return
    }
    setStep((prev) => Math.min(3, prev + 1))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const buildApplicationPayload = () => ({
    fullName: fullName.trim(),
    phone: `+91${cleanPhone}`,
    email: email.trim(),
    businessName: businessName.trim(),
    businessType,
    description: description.trim(),
    address: address.trim(),
    pincode: pincode.trim(),
    city: city.trim(),
    state: stateName.trim(),
    categories: selectedCategories,
  })

  const finalizeSupplierDatabaseRecords = async (user, application) => {
    let { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, full_name, phone, email, role, status')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile && !profileError) {
      await new Promise((resolve) => setTimeout(resolve, 350))
      const retry = await supabase
        .from('profiles')
        .select('id, full_name, phone, email, role, status')
        .eq('id', user.id)
        .maybeSingle()
      profile = retry.data
      profileError = retry.error
    }

    if (profileError || !profile) {
      throw new Error(
        'Your authentication account was created, but your profile could not be initialized. Please retry saving your application.'
      )
    }

    const profileUpdates = {}
    if (!profile.full_name?.trim() && application.fullName) {
      profileUpdates.full_name = application.fullName
    }
    if (!profile.phone?.trim() && application.phone) {
      profileUpdates.phone = application.phone
    }
    if (!profile.email?.trim() && application.email) {
      profileUpdates.email = application.email
    }

    if (Object.keys(profileUpdates).length > 0) {
      const { error: updateProfileError } = await supabase
        .from('profiles')
        .update(profileUpdates)
        .eq('id', user.id)

      if (updateProfileError) {
        throw updateProfileError
      }
    }

    const { data: supplierRow, error: supplierError } =
      await createPendingSupplierRecord(user, application)

    if (supplierError || !supplierRow) {
      throw (
        supplierError ||
        new Error('Unable to store your supplier application. Please retry.')
      )
    }

    // Verify status remains pending and inactive, then sign out temporary session
    await supabase.auth.signOut()
    clearUserBrowserState()
    setPendingAuthUser(null)

    setSubmittedApplication({
      reference: supplierRow.id,
      businessName: supplierRow.business_name,
      status: supplierRow.status || 'pending',
      submittedAt: supplierRow.created_at || new Date().toISOString(),
      emailVerificationRequired: false,
    })
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (loading) return

    setError('')

    const step1Error = validateStepOne()
    if (step1Error) {
      setStep(1)
      setError(step1Error)
      return
    }

    const step2Error = validateStepTwo()
    if (step2Error) {
      setStep(2)
      setError(step2Error)
      return
    }

    const step3Error = validateStepThree()
    if (step3Error) {
      setError(step3Error)
      return
    }

    const application = buildApplicationPayload()
    setLoading(true)

    try {
      // Safe retry path if auth user was already created on a previous attempt
      if (pendingAuthUser) {
        await finalizeSupplierDatabaseRecords(pendingAuthUser, application)
        return
      }

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: application.email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/login`,
          data: {
            full_name: application.fullName,
            phone: application.phone,
            supplier_application: application,
          },
        },
      })

      if (signUpError) {
        throw signUpError
      }

      if (
        data?.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        setError(
          'An account with this email already exists. Please sign in on the Login page.'
        )
        return
      }

      if (!data?.user) {
        throw new Error(
          'Unable to create your authentication account. Please try again.'
        )
      }

      if (data.session) {
        setPendingAuthUser(data.user)
        await finalizeSupplierDatabaseRecords(data.user, application)
        return
      }

      // Email confirmation required before authenticated insert into public.suppliers
      setSubmittedApplication({
        reference: 'Pending Email Verification',
        businessName: application.businessName,
        status: 'pending',
        submittedAt: new Date().toISOString(),
        emailVerificationRequired: true,
        email: application.email,
      })
    } catch (err) {
      setError(
        formatAuthError(
          err,
          'Unable to submit your supplier application right now. Please try again.'
        )
      )
    } finally {
      setLoading(false)
    }
  }

  const formatSubmittedDate = (isoValue) => {
    const parsed = new Date(isoValue)
    if (Number.isNaN(parsed.getTime())) return 'Just now'
    return parsed.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  if (submittedApplication) {
    return (
      <div className="sr-page">
        <div className="sr-card sr-confirmation-card">
          <div className="sr-brand">
            <div className="sr-logo">
              <img src={logo} alt="AROGYA VANA" />
            </div>
            <h1>AROGYA VANA</h1>
            <p>Supplier Partner Onboarding</p>
          </div>

          <div className="sr-success-badge" aria-hidden="true">
            ✓
          </div>

          <div className="sr-confirm-heading">
            <h2>Application Submitted Successfully</h2>
            <p>
              Your supplier application has been submitted successfully. Our
              team will review your application, and you will be notified when
              your account is approved.
            </p>
          </div>

          {submittedApplication.emailVerificationRequired && (
            <div className="sr-email-notice" role="status">
              <strong>Verify Your Email First:</strong> We sent a verification
              link to <strong>{submittedApplication.email}</strong>. Please
              confirm your email before attempting to sign in. Once confirmed,
              your store enters administrator review (you cannot access the
              Supplier Dashboard until approved).
            </div>
          )}

          <div className="sr-summary-box">
            <div className="sr-summary-row">
              <span>Application Reference</span>
              <strong>{submittedApplication.reference}</strong>
            </div>
            <div className="sr-summary-row">
              <span>Business Name</span>
              <strong>{submittedApplication.businessName}</strong>
            </div>
            <div className="sr-summary-row">
              <span>Application Status</span>
              <span className="sr-pending-pill">Pending Approval</span>
            </div>
            <div className="sr-summary-row">
              <span>Submitted Date</span>
              <strong>{formatSubmittedDate(submittedApplication.submittedAt)}</strong>
            </div>
          </div>

          <button
            type="button"
            className="sr-primary-btn"
            onClick={() => navigate('/login', { replace: true })}
          >
            Return to Login
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="sr-page">
      <div className="sr-card">
        <div className="sr-brand">
          <div className="sr-logo">
            <img src={logo} alt="AROGYA VANA" />
          </div>
          <h1>AROGYA VANA</h1>
          <p>Fresh from Farms. Healthy for Communities.</p>
        </div>

        <div className="sr-heading">
          <h2>Become a Verified Supplier</h2>
          <p>
            Submit your farm or organic store application for administrator
            review.
          </p>
        </div>

        <div className="sr-stepper" aria-label="Registration steps">
          <button
            type="button"
            className={`sr-step-pill ${step === 1 ? 'active' : step > 1 ? 'done' : ''}`}
            onClick={() => {
              if (!loading && !pendingAuthUser) {
                setError('')
                setStep(1)
              }
            }}
          >
            <span>1</span>
            Personal
          </button>
          <button
            type="button"
            className={`sr-step-pill ${step === 2 ? 'active' : step > 2 ? 'done' : ''}`}
            onClick={() => {
              if (!loading && !pendingAuthUser && step > 2) {
                setError('')
                setStep(2)
              }
            }}
          >
            <span>2</span>
            Business &amp; Address
          </button>
          <div className={`sr-step-pill ${step === 3 ? 'active' : ''}`}>
            <span>3</span>
            Categories &amp; Submit
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          {step === 1 && (
            <section className="sr-section" aria-label="Personal Information">
              <div className="sr-section-title">
                <h3>Section A — Personal Information</h3>
                <p>Account credentials for the primary store contact.</p>
              </div>

              <div className="sr-field">
                <label htmlFor="sr-fullname">Full Name *</label>
                <input
                  id="sr-fullname"
                  type="text"
                  autoComplete="name"
                  placeholder="Enter contact person's full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  disabled={loading || Boolean(pendingAuthUser)}
                  required
                />
              </div>

              <div className="sr-field-grid">
                <div className="sr-field">
                  <label htmlFor="sr-phone">Mobile Number *</label>
                  <div className="sr-phone-input">
                    <span>+91</span>
                    <input
                      id="sr-phone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      placeholder="10-digit number"
                      value={phone}
                      onChange={(e) =>
                        setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                      }
                      maxLength={10}
                      disabled={loading || Boolean(pendingAuthUser)}
                      required
                    />
                  </div>
                </div>

                <div className="sr-field">
                  <label htmlFor="sr-email">Email Address *</label>
                  <input
                    id="sr-email"
                    type="email"
                    autoComplete="email"
                    placeholder="store@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={loading || Boolean(pendingAuthUser)}
                    required
                  />
                </div>
              </div>

              <div className="sr-field-grid">
                <div className="sr-field">
                  <label htmlFor="sr-password">Password *</label>
                  <input
                    id="sr-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={loading || Boolean(pendingAuthUser)}
                    required
                  />
                </div>

                <div className="sr-field">
                  <label htmlFor="sr-confirm-password">Confirm Password *</label>
                  <input
                    id="sr-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Re-enter password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    disabled={loading || Boolean(pendingAuthUser)}
                    required
                  />
                </div>
              </div>
            </section>
          )}

          {step === 2 && (
            <section
              className="sr-section"
              aria-label="Business Information and Address"
            >
              <div className="sr-section-title">
                <h3>Section B — Business Information</h3>
                <p>Tell customers and reviewers about your farm or store.</p>
              </div>

              <div className="sr-field-grid">
                <div className="sr-field">
                  <label htmlFor="sr-business-name">
                    Business / Store Name *
                  </label>
                  <input
                    id="sr-business-name"
                    type="text"
                    placeholder="e.g. Green Valley Organic Farms"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    disabled={loading}
                    required
                  />
                </div>

                <div className="sr-field">
                  <label htmlFor="sr-business-type">Business Type *</label>
                  <select
                    id="sr-business-type"
                    value={businessType}
                    onChange={(e) => setBusinessType(e.target.value)}
                    disabled={loading}
                  >
                    {BUSINESS_TYPE_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="sr-field">
                <label htmlFor="sr-description">Business Description *</label>
                <textarea
                  id="sr-description"
                  rows={3}
                  placeholder="Describe your organic farming practices, sourcing, or product specialties..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  disabled={loading}
                  required
                />
              </div>

              <div className="sr-section-title sr-section-divider">
                <h3>Section C — Business Address</h3>
                <p>Primary location where products are harvested or packed.</p>
              </div>

              <div className="sr-field">
                <label htmlFor="sr-address">Address Line *</label>
                <input
                  id="sr-address"
                  type="text"
                  autoComplete="street-address"
                  placeholder="Plot / Survey No., Street, Village / Locality"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  disabled={loading}
                  required
                />
              </div>

              <div className="sr-field-grid sr-three-col">
                <div className="sr-field">
                  <label htmlFor="sr-pincode">PIN Code *</label>
                  <input
                    id="sr-pincode"
                    type="text"
                    inputMode="numeric"
                    autoComplete="postal-code"
                    placeholder="6-digit PIN"
                    value={pincode}
                    onChange={(e) =>
                      setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    maxLength={6}
                    disabled={loading}
                    required
                  />
                </div>

                <div className="sr-field">
                  <label htmlFor="sr-city">City *</label>
                  <input
                    id="sr-city"
                    type="text"
                    autoComplete="address-level2"
                    placeholder="City / District"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    disabled={loading}
                    required
                  />
                </div>

                <div className="sr-field">
                  <label htmlFor="sr-state">State *</label>
                  <input
                    id="sr-state"
                    type="text"
                    autoComplete="address-level1"
                    placeholder="State"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    disabled={loading}
                    required
                  />
                </div>
              </div>
            </section>
          )}

          {step === 3 && (
            <section
              className="sr-section"
              aria-label="Product Categories and Submission"
            >
              <div className="sr-section-title">
                <h3>Section D — Products &amp; Categories</h3>
                <p>
                  Select all categories you intend to list on AROGYA VANA (
                  {selectedCategories.length} selected).
                </p>
              </div>

              {categoriesLoading ? (
                <p className="sr-muted-note">Loading marketplace categories...</p>
              ) : (
                <div className="sr-category-grid">
                  {categories.map((cat) => {
                    const isSelected = selectedCategories.includes(cat)
                    return (
                      <button
                        key={cat}
                        type="button"
                        className={`sr-category-chip ${
                          isSelected ? 'selected' : ''
                        }`}
                        aria-pressed={isSelected}
                        onClick={() => toggleCategory(cat)}
                        disabled={loading}
                      >
                        <span>{isSelected ? '✓' : '+'}</span>
                        {cat}
                      </button>
                    )
                  })}
                </div>
              )}

              <div className="sr-review-summary">
                <strong>Application Preview</strong>
                <p>
                  {businessName.trim()} ({businessType}) · {city.trim()},{' '}
                  {stateName.trim()} {pincode.trim()}
                </p>
                <p>
                  Contact: {fullName.trim()} · +91{cleanPhone} · {email.trim()}
                </p>
              </div>

              <label className="sr-terms-check">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  disabled={loading}
                />
                <span>
                  I confirm that the business details provided are accurate and
                  understand that my store will remain <strong>Pending</strong>{' '}
                  until reviewed and approved by an AROGYA VANA administrator.
                </span>
              </label>
            </section>
          )}

          {error && (
            <div className="sr-error" role="alert">
              {error}
            </div>
          )}

          <div className="sr-actions">
            {step > 1 && !pendingAuthUser && (
              <button
                type="button"
                className="sr-secondary-btn"
                onClick={() => {
                  setError('')
                  setStep((prev) => Math.max(1, prev - 1))
                }}
                disabled={loading}
              >
                ← Back
              </button>
            )}

            {step < 3 ? (
              <button
                type="button"
                className="sr-primary-btn"
                onClick={handleNextStep}
                disabled={loading}
              >
                Continue →
              </button>
            ) : (
              <button
                type="submit"
                className="sr-primary-btn"
                disabled={loading}
              >
                {loading
                  ? 'Submitting Application...'
                  : pendingAuthUser
                    ? 'Retry Saving Application'
                    : 'Submit Application'}
              </button>
            )}
          </div>
        </form>

        <div className="sr-footer">
          <span>Already applied or have an approved account?</span>
          <Link to="/login">Sign In</Link>
        </div>
      </div>
    </div>
  )
}
