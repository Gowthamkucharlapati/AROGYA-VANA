import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { getCart, clearCart } from '../../utils/customerCart'
import { supabase } from '../../services/supabaseClient'
import {
  IconCart,
  IconLeaf,
  IconShield,
  IconTruck
} from '../../components/customer/CustomerIcons'

import '../../styles/Customer/Checkout.css'

function Checkout() {
  const navigate = useNavigate()

  const [cartItems] = useState(() => getCart())

  // AUTHENTICATION
  const [user, setUser] = useState(null)
  const [mobile, setMobile] = useState('')
  const [otp, setOtp] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [mobileVerified, setMobileVerified] = useState(false)
  const [sendingOtp, setSendingOtp] = useState(false)
  const [verifyingOtp, setVerifyingOtp] = useState(false)

  // DELIVERY ADDRESSES
  const [addresses, setAddresses] = useState([])
  const [selectedAddress, setSelectedAddress] = useState(null)
  const [loadingAddresses, setLoadingAddresses] = useState(true)
  const [showAddressForm, setShowAddressForm] = useState(false)
  const [savingAddress, setSavingAddress] = useState(false)

  const [newAddress, setNewAddress] = useState({
    name: '',
    phone: '',
    address: '',
    area: '',
    pincode: '',
    landmark: ''
  })

  // PAYMENT
  const [paymentMethod, setPaymentMethod] = useState('cod')

  // DELIVERY INSTRUCTIONS
  const [deliveryInstructions, setDeliveryInstructions] = useState('')

  // ORDER
  const [placingOrder, setPlacingOrder] = useState(false)

  // MESSAGES
  const [error, setError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  // TOTALS
  const subtotal = cartItems.reduce(
    (total, item) =>
      total + Number(item.price) * Number(item.quantity),
    0
  )

  const totalItems = cartItems.reduce(
    (total, item) => total + Number(item.quantity),
    0
  )

  // -----------------------------------------
  // RESTORE AUTHENTICATION SESSION
  // -----------------------------------------

  useEffect(() => {
    let mounted = true

    const restoreSession = async () => {
      const { data, error } = await supabase.auth.getUser()

      if (!mounted) return

      if (!error && data?.user) {
        setUser(data.user)

        if (data.user.phone) {
          setMobile(data.user.phone.replace(/^\+91/, ''))
          setMobileVerified(true)
        }
      }
    }

    restoreSession()

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return

      const authenticatedUser = session?.user || null

      setUser(authenticatedUser)

      if (authenticatedUser?.phone) {
        setMobile(authenticatedUser.phone.replace(/^\+91/, ''))
        setMobileVerified(true)
      }
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  // -----------------------------------------
  // LOAD CUSTOMER ADDRESSES
  // -----------------------------------------

  useEffect(() => {
    let mounted = true

    const loadAddresses = async () => {
      if (!user?.id) {
        setAddresses([])
        setLoadingAddresses(false)
        return
      }

      setLoadingAddresses(true)

      const { data, error } = await supabase
        .from('customer_addresses')
        .select('*')
        .eq('customer_id', user.id)
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: false })

      if (!mounted) return

      if (error) {
        console.error('Address loading error:', error)
        setError('Unable to load your saved addresses.')
        setLoadingAddresses(false)
        return
      }

      const formattedAddresses = (data || []).map(address => ({
        id: address.id,
        name: address.full_name,
        phone: address.phone,
        address: address.address,
        area: address.area,
        pincode: address.pincode,
        landmark: address.landmark,
        isDefault: address.is_default
      }))

      setAddresses(formattedAddresses)

      const defaultAddress =
        formattedAddresses.find(item => item.isDefault) ||
        formattedAddresses[0]

      setSelectedAddress(defaultAddress?.id || null)
      setLoadingAddresses(false)
    }

    loadAddresses()

    return () => {
      mounted = false
    }
  }, [user?.id])

  // -----------------------------------------
  // SEND OTP
  // -----------------------------------------

  const handleSendOtp = async event => {
    event.preventDefault()

    if (!/^[6-9][0-9]{9}$/.test(mobile)) {
      setError('Please enter a valid 10-digit Indian mobile number.')
      return
    }

    setSendingOtp(true)
    setError('')
    setSuccessMessage('')

    try {
      const { error } = await supabase.auth.signInWithOtp({
        phone: `+91${mobile}`
      })

      if (error) throw error

      setOtpSent(true)
      setSuccessMessage(
        'OTP request successful. Please check your mobile.'
      )
    } catch (err) {
      console.error('OTP sending error:', err)
      setError(err.message || 'Unable to send OTP.')
    } finally {
      setSendingOtp(false)
    }
  }

  // -----------------------------------------
  // VERIFY OTP
  // -----------------------------------------

  const handleVerifyOtp = async event => {
    event.preventDefault()

    if (!/^[0-9]{6}$/.test(otp)) {
      setError('Please enter a valid 6-digit OTP.')
      return
    }

    setVerifyingOtp(true)
    setError('')
    setSuccessMessage('')

    try {
      const { data, error } = await supabase.auth.verifyOtp({
        phone: `+91${mobile}`,
        token: otp,
        type: 'sms'
      })

      if (error) throw error

      if (!data?.user) {
        throw new Error('Unable to verify your mobile number.')
      }

      setUser(data.user)
      setMobileVerified(true)
      setOtpSent(false)
      setOtp('')

      setSuccessMessage(
        'Your mobile number has been verified successfully.'
      )
    } catch (err) {
      console.error('OTP verification error:', err)
      setError(err.message || 'Invalid OTP. Please try again.')
    } finally {
      setVerifyingOtp(false)
    }
  }

  // -----------------------------------------
  // RESEND OTP
  // -----------------------------------------

  const handleResendOtp = async () => {
    setError('')
    setSuccessMessage('')
    setSendingOtp(true)
    setOtp('')

    try {
      const { error } = await supabase.auth.signInWithOtp({
        phone: `+91${mobile}`
      })

      if (error) throw error

      setSuccessMessage('A new OTP has been requested.')
    } catch (err) {
      console.error('Resend OTP error:', err)
      setError(err.message || 'Unable to resend OTP.')
    } finally {
      setSendingOtp(false)
    }
  }

  // -----------------------------------------
  // SAVE DELIVERY ADDRESS
  // -----------------------------------------

  const handleSaveAddress = async event => {
    event.preventDefault()

    if (!user?.id) {
      setError('Please verify your mobile number first.')
      return
    }

    const {
      name,
      phone,
      address,
      area,
      pincode,
      landmark
    } = newAddress

    if (
      !name.trim() ||
      !phone.trim() ||
      !address.trim() ||
      !area.trim()
    ) {
      setError('Please complete all required address fields.')
      return
    }

    if (!/^[6-9][0-9]{9}$/.test(phone)) {
      setError('Please enter a valid 10-digit mobile number.')
      return
    }

    if (!/^[1-9][0-9]{5}$/.test(pincode)) {
      setError('Please enter a valid 6-digit PIN code.')
      return
    }

    setSavingAddress(true)
    setError('')
    setSuccessMessage('')

    try {
      // Make the new address the default address.
      const { error: updateError } = await supabase
        .from('customer_addresses')
        .update({ is_default: false })
        .eq('customer_id', user.id)

      if (updateError) throw updateError

      const { data, error } = await supabase
        .from('customer_addresses')
        .insert({
          customer_id: user.id,
          full_name: name.trim(),
          phone: phone.trim(),
          address: address.trim(),
          area: area.trim(),
          pincode: pincode.trim(),
          landmark: landmark.trim() || null,
          address_type: 'Home',
          is_default: true
        })
        .select()
        .single()

      if (error) throw error

      const savedAddress = {
        id: data.id,
        name: data.full_name,
        phone: data.phone,
        address: data.address,
        area: data.area,
        pincode: data.pincode,
        landmark: data.landmark,
        isDefault: data.is_default
      }

      setAddresses(previous => [
        savedAddress,
        ...previous.map(item => ({
          ...item,
          isDefault: false
        }))
      ])

      setSelectedAddress(savedAddress.id)
      setShowAddressForm(false)

      setNewAddress({
        name: '',
        phone: '',
        address: '',
        area: '',
        pincode: '',
        landmark: ''
      })

      setSuccessMessage('Delivery address saved successfully.')
    } catch (err) {
      console.error('Address saving error:', err)
      setError(err.message || 'Unable to save your address.')
    } finally {
      setSavingAddress(false)
    }
  }

  // -----------------------------------------
  // PLACE ORDER
  // -----------------------------------------

  const handlePlaceOrder = async () => {
    setError('')
    setSuccessMessage('')

    if (!mobileVerified || !user?.id) {
      setError('Please complete mobile number verification.')
      return
    }

    if (!selectedAddress) {
      setError('Please select a delivery address.')
      return
    }

    if (!paymentMethod) {
      setError('Please select a payment method.')
      return
    }

    if (cartItems.length === 0) {
      setError('Your cart is empty.')
      return
    }

    setPlacingOrder(true)

    try {
      const { data, error } = await supabase.rpc(
        'place_customer_order_unscheduled',
        {
          p_address_id: selectedAddress,
          p_payment_method: paymentMethod,
          p_delivery_instructions: deliveryInstructions.trim(),
          p_items: cartItems.map(item => ({
            product_id: item.id,
            quantity: Number(item.quantity)
          }))
        }
      )

      if (error) throw error

      const order = Array.isArray(data) ? data[0] : data

      if (!order?.order_id) {
        throw new Error('Order could not be created. Please try again.')
      }

      // Clear local cart after successful order creation.
      clearCart()

      window.dispatchEvent(
        new Event('arogyaCartUpdated')
      )

      navigate('/customer/orders', {
        state: {
          orderId: order.order_id,
          orderNumber: order.order_number,
          totalAmount: order.total_amount,
          paymentMethod
        }
      })

    } catch (err) {
      console.error('Order placement error:', err)

      setError(
        err.message ||
        'Something went wrong while placing your order.'
      )
    } finally {
      setPlacingOrder(false)
    }
  }

  // -----------------------------------------
  // EMPTY CART
  // -----------------------------------------

  if (cartItems.length === 0) {
    return (
      <div className="checkout-empty">

        <span className="checkout-empty-icon">
          <IconCart size={34} />
        </span>

        <h2>Your cart is empty</h2>

        <p>Add products before proceeding to checkout.</p>

        <Link to="/customer/products">
          Explore Products →
        </Link>

      </div>
    )
  }

  // -----------------------------------------
  // CHECKOUT PAGE
  // -----------------------------------------

  return (
    <div className="customer-checkout">

      {/* HEADER */}

      <div className="checkout-heading">

        <div>
          <span>AROGYA VANA CHECKOUT</span>

          <h1>Complete Your Order</h1>

          <p>
            Just a few more steps to receive your fresh products.
          </p>
        </div>

        <Link to="/customer/cart">
          ← Back to Cart
        </Link>

      </div>

      <div className="checkout-layout">

        <div className="checkout-main">

          {/* STEP 1: MOBILE VERIFICATION */}

          <section className="checkout-section">

            <div className="checkout-section-heading">

              <span className="checkout-step-number">1</span>

              <div>
                <h2>Mobile Number</h2>
                <p>Verify your mobile number to continue.</p>
              </div>

              {mobileVerified && (
                <span className="checkout-complete">
                  ✓ Verified
                </span>
              )}

            </div>

            {!mobileVerified ? (

              <form
                className="checkout-mobile-form"
                onSubmit={otpSent ? handleVerifyOtp : handleSendOtp}
              >

                <label htmlFor="checkout-mobile">
                  Mobile Number
                </label>

                <div className="checkout-mobile-input">

                  <span>+91</span>

                  <input
                    id="checkout-mobile"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="Enter 10-digit mobile number"
                    value={mobile}
                    disabled={otpSent}
                    onChange={event =>
                      setMobile(
                        event.target.value.replace(/\D/g, '').slice(0, 10)
                      )
                    }
                  />

                </div>

                {otpSent && (
                  <>

                    <label htmlFor="checkout-otp">
                      Enter 6-digit OTP
                    </label>

                    <input
                      id="checkout-otp"
                      className="checkout-otp-input"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="Enter OTP"
                      value={otp}
                      onChange={event =>
                        setOtp(
                          event.target.value.replace(/\D/g, '').slice(0, 6)
                        )
                      }
                    />

                    <button
                      type="button"
                      className="checkout-resend"
                      onClick={handleResendOtp}
                      disabled={sendingOtp}
                    >
                      {sendingOtp ? 'Sending...' : 'Resend OTP'}
                    </button>

                  </>
                )}

                <button
                  type="submit"
                  className="checkout-primary-button"
                  disabled={sendingOtp || verifyingOtp}
                >
                  {sendingOtp
                    ? 'Sending OTP...'
                    : verifyingOtp
                      ? 'Verifying...'
                      : otpSent
                        ? 'Verify OTP'
                        : 'Send OTP'}
                </button>

              </form>

            ) : (

              <div className="checkout-verified-mobile">
                <span>✓</span>
                +91 {mobile}
              </div>

            )}

          </section>

          {/* STEP 2: DELIVERY ADDRESS */}

          <section className="checkout-section">

            <div className="checkout-section-heading">

              <span className="checkout-step-number">2</span>

              <div>
                <h2>Delivery Address</h2>
                <p>Where should we deliver your order?</p>
              </div>

            </div>

            {loadingAddresses ? (

              <p className="checkout-info-note">
                Loading your saved addresses...
              </p>

            ) : addresses.length > 0 ? (

              <div className="checkout-address-list">

                {addresses.map(address => (

                  <label
                    key={address.id}
                    className={`checkout-address-card ${
                      selectedAddress === address.id ? 'selected' : ''
                    }`}
                  >

                    <input
                      type="radio"
                      name="delivery-address"
                      checked={selectedAddress === address.id}
                      onChange={() => setSelectedAddress(address.id)}
                    />

                    <div>

                      <strong>{address.name}</strong>

                      <p>{address.address}</p>

                      <p>
                        {address.area} - {address.pincode}
                      </p>

                      {address.landmark && (
                        <small>
                          Landmark: {address.landmark}
                        </small>
                      )}

                      <small>
                        Mobile: {address.phone}
                      </small>

                      {address.isDefault && (
                        <small>Default Address</small>
                      )}

                    </div>

                    {selectedAddress === address.id && (
                      <span className="checkout-address-selected">
                        ✓
                      </span>
                    )}

                  </label>

                ))}

              </div>

            ) : (

              <p className="checkout-info-note">
                No saved delivery addresses. Please add an address.
              </p>

            )}

            <button
              type="button"
              className="checkout-add-address-button"
              onClick={() => setShowAddressForm(!showAddressForm)}
            >
              {showAddressForm
                ? '− Close Address Form'
                : '+ Add New Address'}
            </button>

            {showAddressForm && (

              <form
                className="checkout-address-form"
                onSubmit={handleSaveAddress}
              >

                <div className="checkout-form-grid">

                  <div>
                    <label>Full Name *</label>

                    <input
                      type="text"
                      value={newAddress.name}
                      onChange={event =>
                        setNewAddress({
                          ...newAddress,
                          name: event.target.value
                        })
                      }
                      placeholder="Enter full name"
                    />
                  </div>

                  <div>
                    <label>Mobile Number *</label>

                    <input
                      type="tel"
                      maxLength={10}
                      value={newAddress.phone}
                      onChange={event =>
                        setNewAddress({
                          ...newAddress,
                          phone: event.target.value.replace(/\D/g, '').slice(0, 10)
                        })
                      }
                      placeholder="10-digit mobile number"
                    />
                  </div>

                  <div className="checkout-full-width">
                    <label>House / Flat / Street Address *</label>

                    <textarea
                      rows="2"
                      value={newAddress.address}
                      onChange={event =>
                        setNewAddress({
                          ...newAddress,
                          address: event.target.value
                        })
                      }
                      placeholder="Enter complete address"
                    />
                  </div>

                  <div>
                    <label>Area / Locality *</label>

                    <input
                      type="text"
                      value={newAddress.area}
                      onChange={event =>
                        setNewAddress({
                          ...newAddress,
                          area: event.target.value
                        })
                      }
                      placeholder="Enter area"
                    />
                  </div>

                  <div>
                    <label>PIN Code *</label>

                    <input
                      type="text"
                      maxLength={6}
                      value={newAddress.pincode}
                      onChange={event =>
                        setNewAddress({
                          ...newAddress,
                          pincode: event.target.value.replace(/\D/g, '').slice(0, 6)
                        })
                      }
                      placeholder="6-digit PIN code"
                    />
                  </div>

                  <div className="checkout-full-width">
                    <label>Landmark (Optional)</label>

                    <input
                      type="text"
                      value={newAddress.landmark}
                      onChange={event =>
                        setNewAddress({
                          ...newAddress,
                          landmark: event.target.value
                        })
                      }
                      placeholder="Nearby landmark"
                    />
                  </div>

                </div>

                <button
                  type="submit"
                  className="checkout-primary-button"
                  disabled={savingAddress}
                >
                  {savingAddress ? 'Saving Address...' : 'Save Address'}
                </button>

              </form>

            )}

          </section>

          {/* STEP 3: PAYMENT METHOD */}

          <section className="checkout-section">

            <div className="checkout-section-heading">

              <span className="checkout-step-number">3</span>

              <div>
                <h2>Payment Method</h2>
                <p>Choose how you would like to pay.</p>
              </div>

            </div>

            <div className="checkout-payment-options">

              <label
                className={`checkout-payment-card ${
                  paymentMethod === 'cod' ? 'selected' : ''
                }`}
              >

                <input
                  type="radio"
                  name="payment"
                  value="cod"
                  checked={paymentMethod === 'cod'}
                  onChange={() => setPaymentMethod('cod')}
                />

                <span className="checkout-payment-icon">
                  <IconTruck size={20} />
                </span>

                <span>
                  <strong>Cash on Delivery</strong>
                  <small>Pay when your order arrives.</small>
                </span>

              </label>

              <label
                className={`checkout-payment-card ${
                  paymentMethod === 'online' ? 'selected' : ''
                }`}
              >

                <input
                  type="radio"
                  name="payment"
                  value="online"
                  checked={paymentMethod === 'online'}
                  onChange={() => setPaymentMethod('online')}
                />

                <span className="checkout-payment-icon">
                  <IconShield size={20} />
                </span>

                <span>
                  <strong>Online Payment</strong>
                  <small>UPI, cards and other available methods.</small>
                </span>

              </label>

            </div>

            <p className="checkout-info-note">
              Payments will be made directly to the respective supplier.
            </p>

          </section>

          {/* STEP 4: DELIVERY INSTRUCTIONS */}

          <section className="checkout-section">

            <div className="checkout-section-heading">

              <span className="checkout-step-number">4</span>

              <div>
                <h2>Delivery Instructions</h2>
                <p>Share any special instructions for delivery.</p>
              </div>

            </div>

            <textarea
              className="checkout-instructions"
              rows="3"
              placeholder="Example: Please call when you arrive. (Optional)"
              value={deliveryInstructions}
              onChange={event =>
                setDeliveryInstructions(event.target.value)
              }
            />

          </section>

          {/* STATUS MESSAGES */}

          {successMessage && (
            <div className="checkout-success-message">
              ✓ {successMessage}
            </div>
          )}

          {error && (
            <div className="checkout-error-message">
              {error}
            </div>
          )}

          {/* PLACE ORDER */}

          <button
            type="button"
            className="checkout-place-order"
            onClick={handlePlaceOrder}
            disabled={
              placingOrder ||
              !mobileVerified ||
              !selectedAddress ||
              loadingAddresses
            }
          >
            {placingOrder
              ? 'Placing Your Order...'
              : `Place Order · ₹${subtotal.toLocaleString('en-IN')}`}
          </button>

          {paymentMethod === 'online' && (
            <p className="checkout-demo-note">
              Online payment gateway integration is still pending.
              Payment will not be collected until the gateway is connected.
            </p>
          )}

        </div>

        {/* ORDER SUMMARY */}

        <aside className="checkout-summary">

          <h2>Order Summary</h2>

          <p className="checkout-summary-count">
            {totalItems} {totalItems === 1 ? 'item' : 'items'} in your cart
          </p>

          <div className="checkout-summary-products">

            {cartItems.map(item => (

              <div
                className="checkout-summary-product"
                key={item.id}
              >

                <img
                  src={item.image || item.images?.[0]}
                  alt={item.name}
                />

                <div>
                  <strong>{item.name}</strong>
                  <small>Qty: {item.quantity}</small>
                </div>

                <strong>
                  ₹{(
                    Number(item.price) * Number(item.quantity)
                  ).toLocaleString('en-IN')}
                </strong>

              </div>

            ))}

          </div>

          <div className="checkout-summary-divider"></div>

          <div className="checkout-summary-row">
            <span>Subtotal</span>

            <strong>
              ₹{subtotal.toLocaleString('en-IN')}
            </strong>
          </div>

          <div className="checkout-summary-row">
            <span>Delivery Charges</span>
            <small>Calculated later</small>
          </div>

          <div className="checkout-summary-divider"></div>

          <div className="checkout-summary-total">
            <span>Product Total</span>

            <strong>
              ₹{subtotal.toLocaleString('en-IN')}
            </strong>
          </div>

          <Link
            to="/customer/cart"
            className="checkout-edit-cart"
          >
            Edit Cart
          </Link>

          <div className="checkout-summary-trust">
            <IconLeaf size={16} />
            <span>Fresh from farms. Healthy for communities.</span>
          </div>

        </aside>

      </div>

    </div>
  )
}

export default Checkout