import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import logo from '../../assets/arogya-vana-logo.jpeg'
import { supabase } from '../../services/supabaseClient'
import {
  clearUserBrowserState,
  formatAuthError,
  resolveAuthenticatedAccount,
} from '../../utils/authSession'
import '../../styles/Auth/Register.css'

export default function Register() {
  const navigate = useNavigate()

  const [method, setMethod] = useState('email')
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [otp, setOtp] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const cleanPhone = phone.replace(/\D/g, '')

  useEffect(() => {
    let active = true

    const redirectIfAuthenticated = async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser()

        if (!user || !active) return

        const account = await resolveAuthenticatedAccount(user)
        if (!active) return

        if (account.ok) {
          navigate(account.destination, { replace: true })
        }
      } catch {
        // Stay on registration page if no active session
      }
    }

    redirectIfAuthenticated()

    return () => {
      active = false
    }
  }, [navigate])

  const validateName = () => {
    if (fullName.trim().length < 2) {
      setError('Please enter your full name (at least 2 characters).')
      return false
    }
    return true
  }

  const syncCustomerProfileAndRedirect = async (
    user,
    expectedName,
    expectedPhone,
    expectedEmail
  ) => {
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
      await supabase.auth.signOut()
      clearUserBrowserState()
      setError(
        'Your account was created, but your customer profile could not be initialized. Please try signing in.'
      )
      return false
    }

    // Ensure profile fields (full_name, phone, email) are stored accurately without touching role/status
    const updates = {}
    if (!profile.full_name?.trim() && expectedName) {
      updates.full_name = expectedName
    }
    if (!profile.phone?.trim() && expectedPhone) {
      updates.phone = expectedPhone
    }
    if (!profile.email?.trim() && expectedEmail) {
      updates.email = expectedEmail
    }

    if (Object.keys(updates).length > 0) {
      const { error: updateError } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', user.id)

      if (updateError) {
        setError(
          formatAuthError(
            updateError,
            'Your mobile number may already be registered with another account.'
          )
        )
        return false
      }
    }

    const account = await resolveAuthenticatedAccount(user)
    if (!account.ok || account.role !== 'customer') {
      await supabase.auth.signOut()
      clearUserBrowserState()
      setError(
        account.message ||
          'This registration is not eligible for customer access.'
      )
      return false
    }

    navigate('/customer', { replace: true })
    return true
  }

  const handleSendOTP = async () => {
    if (loading) return
    setError('')
    setMessage('')

    if (!validateName()) return

    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setError('Enter a valid 10-digit Indian mobile number.')
      return
    }

    setLoading(true)

    try {
      const { error: otpError } = await supabase.auth.signInWithOtp({
        phone: `+91${cleanPhone}`,
        options: {
          shouldCreateUser: true,
          data: {
            full_name: fullName.trim(),
            phone: `+91${cleanPhone}`,
          },
        },
      })

      if (otpError) throw otpError

      setOtpSent(true)
      setMessage('OTP sent successfully. Please check your mobile phone.')
    } catch (err) {
      setError(
        formatAuthError(
          err,
          'Unable to send OTP right now. Please try Email & Password registration.'
        )
      )
    } finally {
      setLoading(false)
    }
  }

  const handleVerifyOTP = async (e) => {
    e.preventDefault()
    if (loading) return

    setError('')
    setMessage('')

    const cleanedOtp = otp.replace(/\D/g, '')
    if (!/^\d{6}$/.test(cleanedOtp)) {
      setError('Enter the valid 6-digit OTP.')
      return
    }

    setLoading(true)

    try {
      const e164Phone = `+91${cleanPhone}`
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        phone: e164Phone,
        token: cleanedOtp,
        type: 'sms',
      })

      if (verifyError) throw verifyError
      if (!data?.user) {
        throw new Error('Verification could not be completed. Please try again.')
      }

      await syncCustomerProfileAndRedirect(
        data.user,
        fullName.trim(),
        e164Phone,
        ''
      )
    } catch (err) {
      setError(formatAuthError(err, 'Invalid or expired OTP. Please try again.'))
    } finally {
      setLoading(false)
    }
  }

  const handleEmailRegistration = async (e) => {
    e.preventDefault()
    if (loading) return

    setError('')
    setMessage('')

    const trimmedName = fullName.trim()
    const trimmedEmail = email.trim()
    const e164Phone = `+91${cleanPhone}`

    if (!validateName()) return

    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setError('Enter a valid 10-digit Indian mobile number.')
      return
    }

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.')
      return
    }

    if (password.length < 8) {
      setError('Password must contain at least 8 characters.')
      return
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setLoading(true)

    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/login`,
          data: {
            full_name: trimmedName,
            phone: e164Phone,
          },
        },
      })

      if (signUpError) throw signUpError

      // Supabase returns an empty identities array when email already exists and confirmation is enabled
      if (
        data?.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        setError(
          'An account with this email already exists. Please log in instead.'
        )
        return
      }

      if (data?.session && data?.user) {
        await syncCustomerProfileAndRedirect(
          data.user,
          trimmedName,
          e164Phone,
          trimmedEmail
        )
        return
      }

      setMessage(
        'Registration successful! Please check your email inbox to verify your account, then sign in on the Login page.'
      )
    } catch (err) {
      setError(
        formatAuthError(
          err,
          'Unable to create your account right now. Please try again.'
        )
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="register-page">
      <div className="register-card">
        <div className="register-brand">
          <div className="register-logo">
            <img src={logo} alt="AROGYA VANA" />
          </div>
          <h1>AROGYA VANA</h1>
          <p>Fresh from Farms. Healthy for Communities.</p>
        </div>

        <div className="register-heading">
          <h2>Create Customer Account</h2>
          <p>Join AROGYA VANA and discover fresh organic products.</p>
        </div>

        <div className="register-tabs" role="tablist" aria-label="Registration method">
          <button
            type="button"
            role="tab"
            aria-selected={method === 'email'}
            className={method === 'email' ? 'active' : ''}
            onClick={() => {
              setMethod('email')
              setOtpSent(false)
              setOtp('')
              setError('')
              setMessage('')
            }}
          >
            Email &amp; Password
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={method === 'phone'}
            className={method === 'phone' ? 'active' : ''}
            onClick={() => {
              setMethod('phone')
              setError('')
              setMessage('')
            }}
          >
            Mobile OTP
          </button>
        </div>

        <form
          onSubmit={
            method === 'phone'
              ? otpSent
                ? handleVerifyOTP
                : (e) => {
                    e.preventDefault()
                    handleSendOTP()
                  }
              : handleEmailRegistration
          }
          noValidate
        >
          <div className="register-field">
            <label htmlFor="register-fullname">Full Name</label>
            <input
              id="register-fullname"
              type="text"
              autoComplete="name"
              placeholder="Enter your full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={loading || otpSent}
              required
            />
          </div>

          <div className="register-field">
            <label htmlFor="register-phone">Mobile Number</label>
            <div className="register-phone-input">
              <span>+91</span>
              <input
                id="register-phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="Enter 10-digit mobile number"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                }}
                maxLength={10}
                disabled={loading || otpSent}
                required
              />
            </div>
          </div>

          {method === 'phone' && otpSent && (
            <div className="register-field">
              <label htmlFor="register-otp">Enter 6-Digit OTP</label>
              <input
                id="register-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="Enter 6-digit OTP"
                value={otp}
                onChange={(e) => {
                  setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                }}
                maxLength={6}
                disabled={loading}
                required
              />
            </div>
          )}

          {method === 'email' && (
            <>
              <div className="register-field">
                <label htmlFor="register-email">Email Address</label>
                <input
                  id="register-email"
                  type="email"
                  autoComplete="email"
                  placeholder="Enter your email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={loading}
                  required
                />
              </div>

              <div className="register-field">
                <label htmlFor="register-password">Password</label>
                <input
                  id="register-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Create a password (minimum 8 characters)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loading}
                  required
                />
              </div>

              <div className="register-field">
                <label htmlFor="register-confirm-password">Confirm Password</label>
                <input
                  id="register-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={loading}
                  required
                />
              </div>
            </>
          )}

          {error && (
            <div className="register-error" role="alert">
              {error}
            </div>
          )}
          {message && (
            <div className="register-message" role="status">
              {message}{' '}
              {!otpSent && (
                <Link
                  to="/login"
                  style={{ color: '#174c3c', fontWeight: 800, textDecoration: 'underline' }}
                >
                  Go to Login →
                </Link>
              )}
            </div>
          )}

          <button
            type="submit"
            className="register-submit"
            disabled={loading}
          >
            {loading
              ? 'Please wait...'
              : method === 'phone'
                ? otpSent
                  ? 'Verify OTP & Create Account'
                  : 'Send OTP'
                : 'Create Account'}
          </button>
        </form>

        {method === 'phone' && otpSent && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: '16px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="register-resend"
              onClick={handleSendOTP}
              disabled={loading}
            >
              Resend OTP
            </button>
            <button
              type="button"
              className="register-resend"
              onClick={() => {
                setOtpSent(false)
                setOtp('')
                setError('')
                setMessage('')
              }}
              disabled={loading}
            >
              Change Number
            </button>
          </div>
        )}

        <div className="register-footer">
          Already have an account? <Link to="/login">Sign In</Link>
        </div>
      </div>
    </div>
  )
}
