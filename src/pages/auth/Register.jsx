import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../services/supabaseClient'
import '../../styles/Auth/Register.css'

export default function Register() {
  const navigate = useNavigate()

  const [method, setMethod] = useState('phone')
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

  const validateName = () => {
    if (fullName.trim().length < 2) {
      setError('Please enter your full name.')
      return false
    }
    return true
  }

  const handleSendOTP = async () => {
    setError('')
    setMessage('')

    if (!validateName()) return

    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setError('Enter a valid 10-digit Indian mobile number.')
      return
    }

    setLoading(true)

    const { error } = await supabase.auth.signInWithOtp({
      phone: `+91${cleanPhone}`,
      options: {
        shouldCreateUser: true,
        data: {
          full_name: fullName.trim(),
        },
      },
    })

    setLoading(false)

    if (error) {
      setError(error.message)
      return
    }

    setOtpSent(true)
    setMessage('OTP sent successfully. Please check your mobile.')
  }

  const handleVerifyOTP = async (e) => {
    e.preventDefault()
    setError('')
    setMessage('')

    if (!/^\d{6}$/.test(otp)) {
      setError('Enter the valid 6-digit OTP.')
      return
    }

    setLoading(true)

    const { data, error } = await supabase.auth.verifyOtp({
      phone: `+91${cleanPhone}`,
      token: otp,
      type: 'sms',
    })

    if (error) {
      setLoading(false)
      setError(error.message)
      return
    }

    if (data.user) {
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role, status')
        .eq('id', data.user.id)
        .maybeSingle()

      setLoading(false)

      if (profileError || !profile) {
        setError('Account created, but your profile could not be loaded. Please try logging in.')
        return
      }

      if (profile.role !== 'customer' || profile.status !== 'active') {
        await supabase.auth.signOut()
        setError('This registration is not eligible for customer access.')
        return
      }

      navigate('/customer')
    } else {
      setLoading(false)
      setError('Verification could not be completed. Please try again.')
    }
  }

  const handleEmailRegistration = async (e) => {
    e.preventDefault()
    setError('')
    setMessage('')

    if (!validateName()) return

    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setError('Enter a valid 10-digit Indian mobile number.')
      return
    }

    if (!email.trim()) {
      setError('Please enter your email address.')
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

    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          full_name: fullName.trim(),
          phone: `+91${cleanPhone}`,
        },
      },
    })

    setLoading(false)

    if (error) {
      setError(error.message)
      return
    }

    if (data.session) {
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role, status')
        .eq('id', data.user.id)
        .maybeSingle()

      if (profileError || !profile) {
        setMessage('Account created. Please log in after your email is verified.')
        return
      }

      if (profile.role !== 'customer' || profile.status !== 'active') {
        await supabase.auth.signOut()
        setError('This registration is not eligible for customer access.')
        return
      }

      navigate('/customer')
    } else {
      setMessage('Registration successful! Please check your email to verify your account before logging in.')
    }
  }

  return (
    <div className="register-page">
      <div className="register-card">

        <div className="register-brand">
          <div className="register-logo">🌿</div>
          <h1>AROGYA VANA</h1>
          <p>Fresh from Farms. Healthy for Communities.</p>
        </div>

        <div className="register-heading">
          <h2>Create Account</h2>
          <p>Join AROGYA VANA and discover fresh organic products.</p>
        </div>

        <div className="register-tabs">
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
            Email & Password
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
        >
          <div className="register-field">
            <label>Full Name</label>
            <input
              type="text"
              placeholder="Enter your full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>

          <div className="register-field">
            <label>Mobile Number</label>
            <div className="register-phone-input">
              <span>+91</span>
              <input
                type="tel"
                placeholder="Enter 10-digit mobile number"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                }}
                disabled={otpSent}
                required
              />
            </div>
          </div>

          {method === 'phone' && otpSent && (
            <div className="register-field">
              <label>Enter OTP</label>
              <input
                type="text"
                placeholder="Enter 6-digit OTP"
                value={otp}
                onChange={(e) => {
                  setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                }}
                required
              />
            </div>
          )}

          {method === 'email' && (
            <>
              <div className="register-field">
                <label>Email Address</label>
                <input
                  type="email"
                  placeholder="Enter your email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="register-field">
                <label>Password</label>
                <input
                  type="password"
                  placeholder="Create a password (minimum 8 characters)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              <div className="register-field">
                <label>Confirm Password</label>
                <input
                  type="password"
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
            </>
          )}

          {error && <div className="register-error">{error}</div>}
          {message && <div className="register-message">{message}</div>}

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
          <button
            type="button"
            className="register-resend"
            onClick={handleSendOTP}
            disabled={loading}
          >
            Resend OTP
          </button>
        )}

        <div className="register-footer">
          Already have an account? <Link to="/login">Login</Link>
        </div>

      </div>
    </div>
  )
}