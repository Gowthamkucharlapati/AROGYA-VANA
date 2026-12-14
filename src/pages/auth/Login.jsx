import { useState } from 'react'
import { useLocation, useNavigate, Link } from 'react-router-dom'
import { supabase } from '../../services/supabaseClient'
import '../../styles/auth/Login.css'

function Login() {
  const navigate = useNavigate()
  const location = useLocation()

  const requiredRole = location.state?.requiredRole || ''
  const routeMessage = location.state?.message || ''

  const [method, setMethod] = useState(
    requiredRole === 'admin' || requiredRole === 'supplier' ? 'email' : 'phone'
  )
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [otp, setOtp] = useState('')

  const [otpSent, setOtpSent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const redirectUser = async user => {
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('role, status')
      .eq('id', user.id)
      .maybeSingle()

    if (profileError) throw profileError

    if (!profile) {
      throw new Error('Your account profile was not found.')
    }

    if (profile.status !== 'active') {
      await supabase.auth.signOut()
      throw new Error('Your account is inactive. Please contact support.')
    }

    if (profile.role === 'supplier') {
      const { data: supplier, error: supplierError } = await supabase
        .from('suppliers')
        .select('id, status, is_active')
        .eq('user_id', user.id)
        .maybeSingle()

      if (supplierError) throw supplierError

      if (!supplier || supplier.status !== 'approved' || !supplier.is_active) {
        await supabase.auth.signOut()
        throw new Error('Your supplier account is not approved or active.')
      }

      navigate('/supplier', { replace: true })
      return
    }

    if (profile.role === 'admin') {
      navigate('/admin', { replace: true })
      return
    }

    if (profile.role === 'customer') {
      navigate('/customer', { replace: true })
      return
    }

    throw new Error('Your account role is not recognized.')
  }

  const sendOTP = async event => {
    event.preventDefault()
    setError('')
    setMessage('')

    const cleanedPhone = phone.replace(/\D/g, '')

    if (!/^[6-9]\d{9}$/.test(cleanedPhone)) {
      setError('Enter a valid 10-digit Indian mobile number.')
      return
    }

    setLoading(true)

    try {
      const { error } = await supabase.auth.signInWithOtp({
        phone: `+91${cleanedPhone}`
      })

      if (error) throw error

      setOtpSent(true)
      setMessage('OTP sent. Please check your mobile phone.')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const verifyOTP = async event => {
    event.preventDefault()
    setError('')
    setMessage('')

    if (!/^\d{6}$/.test(otp)) {
      setError('Enter the valid 6-digit OTP.')
      return
    }

    setLoading(true)

    try {
      const { data, error } = await supabase.auth.verifyOtp({
        phone: `+91${phone.replace(/\D/g, '')}`,
        token: otp,
        type: 'sms'
      })

      if (error) throw error

      await redirectUser(data.user)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const loginWithEmail = async event => {
    event.preventDefault()
    setError('')
    setMessage('')

    if (!email.trim() || !password) {
      setError('Enter your email and password.')
      return
    }

    setLoading(true)

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password
      })

      if (error) throw error

      await redirectUser(data.user)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="av-login-page">
      <div className="av-login-card">
        <div className="av-login-brand">
          <div className="av-login-logo">🌿</div>
          <h1>AROGYA VANA</h1>
          <p>Fresh from Farms. Healthy for Communities.</p>
        </div>

        <div className="av-login-heading">
          <h2>Welcome Back</h2>
          <p>Sign in to continue to your account.</p>
        </div>

        <div className="av-login-tabs">
          <button
            type="button"
            className={method === 'phone' ? 'active' : ''}
            onClick={() => {
              setMethod('phone')
              setError('')
              setMessage('')
            }}
          >
            Mobile OTP
          </button>

          <button
            type="button"
            className={method === 'email' ? 'active' : ''}
            onClick={() => {
              setMethod('email')
              setError('')
              setMessage('')
            }}
          >
            Email &amp; Password
          </button>
        </div>

        {routeMessage && !error && (
          <div className="av-login-success">{routeMessage}</div>
        )}

        {error && <div className="av-login-error">{error}</div>}

        {message && <div className="av-login-success">{message}</div>}

        {method === 'phone' && !otpSent && (
          <form onSubmit={sendOTP}>
            <label>Mobile Number</label>

            <div className="av-phone-input">
              <span>+91</span>
              <input
                type="tel"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="Enter 10-digit mobile number"
                maxLength="10"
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
          <form onSubmit={verifyOTP}>
            <label>Enter OTP</label>

            <input
              className="av-login-input"
              type="text"
              value={otp}
              onChange={e => setOtp(e.target.value)}
              placeholder="6-digit OTP"
              maxLength="6"
              inputMode="numeric"
              required
            />

            <button
              type="submit"
              className="av-login-submit"
              disabled={loading}
            >
              {loading ? 'Verifying...' : 'Verify & Login'}
            </button>

            <button
              type="button"
              className="av-login-back"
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

        {method === 'email' && (
          <form onSubmit={loginWithEmail}>
            <label>Email Address</label>

            <input
              className="av-login-input"
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="Enter your email"
              required
            />

            <label>Password</label>

            <input
              className="av-login-input"
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Enter your password"
              required
            />

            <button
              type="submit"
              className="av-login-submit"
              disabled={loading}
            >
              {loading ? 'Signing in...' : 'Login'}
            </button>
          </form>
        )}

        <div className="av-login-footer">
          <span>New to AROGYA VANA?</span>
          <Link to="/register">Create an Account</Link>
        </div>
      </div>
    </div>
  )
}

export default Login
