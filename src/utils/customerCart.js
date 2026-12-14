const CART_KEY = 'arogyaCustomerCart'

// GET CART ITEMS
export function getCart() {
  try {
    const cart = JSON.parse(localStorage.getItem(CART_KEY) || '[]')
    return Array.isArray(cart) ? cart : []
  } catch (error) {
    console.error('Unable to read cart:', error)
    return []
  }
}

// SAVE CART ITEMS
export function saveCart(cart) {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(cart))

    window.dispatchEvent(
      new CustomEvent('arogyaCartUpdated', {
        detail: cart
      })
    )

    return cart
  } catch (error) {
    console.error('Unable to save cart:', error)
    return null
  }
}

// ADD PRODUCT TO CART
export function addProductToCart(product) {
  const cart = getCart()

  const existingProduct = cart.find(
    item => String(item.id) === String(product.id)
  )

  let updatedCart

  if (existingProduct) {
    updatedCart = cart.map(item =>
      String(item.id) === String(product.id)
        ? {
            ...item,
            quantity: item.quantity + 1
          }
        : item
    )
  } else {
    updatedCart = [
      ...cart,
      {
        ...product,
        quantity: 1
      }
    ]
  }

  return saveCart(updatedCart)
}

// UPDATE PRODUCT QUANTITY
export function updateCartQuantity(productId, quantity) {
  const cart = getCart()

  const updatedCart = cart.map(item =>
    String(item.id) === String(productId)
      ? {
          ...item,
          quantity: Math.max(1, quantity)
        }
      : item
  )

  return saveCart(updatedCart)
}

// REMOVE PRODUCT
export function removeCartItem(productId) {
  const cart = getCart()

  const updatedCart = cart.filter(
    item => String(item.id) !== String(productId)
  )

  return saveCart(updatedCart)
}

// CLEAR CART
export function clearCart() {
  return saveCart([])
}

// GET TOTAL ITEM COUNT
export function getCartItemCount() {
  return getCart().reduce(
    (total, item) => total + Number(item.quantity || 0),
    0
  )
}

// GET CART SUBTOTAL
export function getCartSubtotal() {
  return getCart().reduce(
    (total, item) =>
      total + Number(item.price || 0) * Number(item.quantity || 0),
    0
  )
}