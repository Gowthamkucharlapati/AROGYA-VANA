import { useEffect, useState } from 'react'
import { useLocation, useNavigate, Link } from 'react-router-dom'
import logo from '../../assets/arogya-vana-logo.jpeg'
import { supabase } from '../../services/supabaseClient'
import {
  clearUserBrowserState,
  formatAuthError,
  getAuthorizedDestination,
  resolveAuthenticatedAccount,
} from '../../utils/authSession'
import '../../styles/Auth/Login.css'

const ROLE_DASHBOARDS = {
  customer: '/customer',
  supplier: '/supplier',
  admin: '/admin',
}

function Login() {
  const navigate = useNavigate()
  const location = useLocation()

  const requiredRole = location.state?.requiredRole || ''
  const currentRole = location.state?.currentRole || ''
  const routeMessage = location.state?.message || ''
  const requestedFrom = location.state?.from || ''

  const [method, setMethod] = useState(
    requiredRole === 'phone' ? 'phone' : 'email'
  )
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [otp, setOtp] = useState('')

  const [otpSent, setOtpSent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (routeMessage) return

    let active = true

    const redirectExistingSession = async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser()

        if (!user || !active) return

        const account = await resolveAuthenticatedAccount(user)
        if (!active) return

        if (account.ok) {
          navigate(getAuthorizedDestination(account, requestedFrom), {
            replace: true,
          })
        } else {
          await supabase.auth.signOut()
          clearUserBrowserState()
          setError(account.message)
        }
      } catch {
        // Ignore silent check errors and let user sign in normally
      }
    }

    redirectExistingSession()

    return () => {
      active = false
    }
  }, [navigate, requestedFrom, routeMessage])

  const completeAuthentication = async (user) => {
    const account = await resolveAuthenticatedAccount(user)

    if (!account.ok) {
      await supabase.auth.signOut()
      clearUserBrowserState()
      throw new Error(account.message)
    }

    navigate(getAuthorizedDestination(account, requestedFrom), {
      replace: true,
    })
  }

  const sendOTP = async (event) => {
    event.preventDefault()
    if (loading) return

    setError('')
    setMessage('')

    const cleanedPhone = phone.replace(/\D/g, '')

    if (!/^[6-9]\d{9}$/.test(cleanedPhone)) {
      setError('Enter a valid 10-digit Indian mobile number.')
      return
    }

    setLoading(true)

    try {
      const { error: otpError } = await supabase.auth.signInWithOtp({
        phone: `+91${cleanedPhone}`,
        options: {
          shouldCreateUser: false,
        },
      })

      if (otpError) throw otpError

      setOtpSent(true)
      setMessage('OTP sent. Please check your mobile phone.')
    } catch (err) {
      setError(
        formatAuthError(
          err,
          'Unable to send OTP right now. Please try again or sign in with Email & Password.'
        )
      )
    } finally {
      setLoading(false)
    }
  }

  const verifyOTP = async (event) => {
    event.preventDefault()
    if (loading) return

    setError('')
    setMessage('')

    const cleanedOtp = otp.replace(/\D/g, '')
    if (!/^\d{6}$/.test(cleanedOtp)) {
      setError('Enter a valid 6-digit OTP.')
      return
    }

    setLoading(true)

    try {
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        phone: `+91${phone.replace(/\D/g, '')}`,
        token: cleanedOtp,
        type: 'sms',
      })

      if (verifyError) throw verifyError
      if (!data?.user) {
        throw new Error('Verification could not be completed. Please try again.')
      }

      await completeAuthentication(data.user)
    } catch (err) {
      setError(formatAuthError(err, 'Invalid or expired OTP. Please try again.'))
    } finally {
      setLoading(false)
    }
  }

  const loginWithEmail = async (event) => {
    event.preventDefault()
    if (loading) return

    setError('')
    setMessage('')

    const trimmedEmail = email.trim()

    if (!trimmedEmail || !password) {
      setError('Enter your email address and password.')
      return
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.')
      return
    }

    setLoading(true)

    try {
      const { data, error: signInError } =
        await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        })

      if (signInError) throw signInError
      if (!data?.user) {
        throw new Error('Authentication could not be completed. Please try again.')
      }

      await completeAuthentication(data.user)
    } catch (err) {
      setError(
        formatAuthError(
          err,
          'Unable to sign in right now. Please check your credentials and try again.'
        )
      )
    } finally {
      setLoading(false)
    }
  }

  const currentDashboardPath = ROLE_DASHBOARDS[currentRole] || ''

  return (
    <div className="av-login-page">
      <div className="av-login-card">
        <div className="av-login-brand">
          <div className="av-login-logo">
            <img src={logo} alt="AROGYA VANA" />
          </div>
          <h1>AROGYA VANA</h1>
          <p>Fresh from Farms. Healthy for Communities.</p>
        </div>

        <div className="av-login-heading">
          <h2>Welcome Back</h2>
          <p>
            Sign in with your Customer, Supplier, or Administrator account.
          </p>
        </div>

        <div className="av-login-tabs" role="tablist" aria-label="Sign in method">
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

        {routeMessage && !error && (
          <div className="av-login-notice" role="status">
            <p>{routeMessage}</p>
            {currentDashboardPath && (
              <Link to={currentDashboardPath} className="av-login-return-link">
                Return to {currentRole} interface →
              </Link>
            )}
          </div>
        )}

        {error && (
          <div className="av-login-error" role="alert">
            {error}
          </div>
        )}

        {message && (
          <div className="av-login-success" role="status">
            {message}
          </div>
        )}

        {method === 'email' && (
          <form onSubmit={loginWithEmail} noValidate>
            <label htmlFor="av-login-email">Email Address</label>

            <input
              id="av-login-email"
              className="av-login-input"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email address"
              disabled={loading}
              required
            />

            <label htmlFor="av-login-password">Password</label>

            <input
              id="av-login-password"
              className="av-login-input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              disabled={loading}
              required
            />

            <button
              type="submit"
              className="av-login-submit"
              disabled={loading}
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        )}

        {method === 'phone' && !otpSent && (
          <form onSubmit={sendOTP} noValidate>
            <label htmlFor="av-login-phone">Mobile Number</label>

            <div className="av-phone-input">
              <span>+91</span>
              <input
                id="av-login-phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                value={phone}
                onChange={(e) =>
                  setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                }
                placeholder="Enter 10-digit mobile number"
                maxLength={10}
                disabled={loading}
                required
              />
            </div>

            <button
              type="submit"
              className="av-login-submit"
              disabled={loading}
            >
              {loading ? 'Sending OTP...' : 'Send OTP'}
            </button>
          </form>
        )}

        {method === 'phone' && otpSent && (
          <form onSubmit={verifyOTP} noValidate>
            <label htmlFor="av-login-otp">Enter 6-Digit OTP</label>

            <input
              id="av-login-otp"
              className="av-login-input"
              type="text"
              value={otp}
              onChange={(e) =>
                setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
              }
              placeholder="6-digit OTP"
              maxLength={6}
              inputMode="numeric"
              autoComplete="one-time-code"
              disabled={loading}
              required
            />

            <button
              type="submit"
              className="av-login-submit"
              disabled={loading}
            >
              {loading ? 'Verifying...' : 'Verify & Sign In'}
            </button>

            <button
              type="button"
              className="av-login-back"
              disabled={loading}
              onClick={() => {
                setOtpSent(false)
                setOtp('')
                setMessage('')
                setError('')
              }}
            >
              Change Mobile Number
            </button>
          </form>
        )}

        <div className="av-login-footer">
          <div className="av-login-footer-row">
            <span>New Customer to AROGYA VANA?</span>
            <Link to="/register">Create a New Account</Link>
          </div>
          <div className="av-login-supplier-cta">
            <span>Want to sell your farm or organic produce?</span>
            <Link to="/supplier-register" className="av-supplier-link">
              Become a Supplier →
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Login
