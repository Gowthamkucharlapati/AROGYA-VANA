import { supabase } from '../services/supabaseClient'

const WISHLIST_KEY = 'arogyaCustomerWishlist'

function notifyWishlistUpdate() {
  window.dispatchEvent(new Event('arogyaWishlistUpdated'))
}

// Get wishlist from localStorage
export function getWishlist() {
  try {
    const saved = localStorage.getItem(WISHLIST_KEY)

    if (!saved) return []

    const parsed = JSON.parse(saved)

    if (!Array.isArray(parsed)) return []

    return parsed.filter(
      product => product && product.id != null
    )
  } catch (error) {
    console.error('Unable to load wishlist:', error)
    return []
  }
}

// Save wishlist to localStorage
export function saveWishlist(products) {
  try {
    const uniqueProducts = []
    const seen = new Set()

    products.forEach(product => {
      if (!product || product.id == null) return

      const productId = String(product.id)

      if (seen.has(productId)) return

      seen.add(productId)
      uniqueProducts.push(product)
    })

    localStorage.setItem(
      WISHLIST_KEY,
      JSON.stringify(uniqueProducts)
    )

    notifyWishlistUpdate()

    return true
  } catch (error) {
    console.error('Unable to save wishlist:', error)
    return false
  }
}

// Get authenticated customer
async function getCurrentUser() {
  try {
    const { data, error } = await supabase.auth.getUser()

    if (error || !data?.user) return null

    return data.user
  } catch (error) {
    console.error('Unable to get customer:', error)
    return null
  }
}

// Add wishlist item to Supabase
async function addWishlistItemToDatabase(productId) {
  try {
    const user = await getCurrentUser()

    if (!user) return

    const { error } = await supabase
      .from('wishlists')
      .upsert(
        {
          customer_id: user.id,
          product_id: productId
        },
        {
          onConflict: 'customer_id,product_id',
          ignoreDuplicates: true
        }
      )

    if (error) throw error
  } catch (error) {
    console.error('Unable to sync wishlist item:', error)
  }
}

// Remove wishlist item from Supabase
async function removeWishlistItemFromDatabase(productId) {
  try {
    const user = await getCurrentUser()

    if (!user) return

    const { error } = await supabase
      .from('wishlists')
      .delete()
      .eq('customer_id', user.id)
      .eq('product_id', productId)

    if (error) throw error
  } catch (error) {
    console.error('Unable to remove wishlist item:', error)
  }
}

// Clear customer's Supabase wishlist
async function clearWishlistFromDatabase() {
  try {
    const user = await getCurrentUser()

    if (!user) return

    const { error } = await supabase
      .from('wishlists')
      .delete()
      .eq('customer_id', user.id)

    if (error) throw error
  } catch (error) {
    console.error('Unable to clear database wishlist:', error)
  }
}

// Synchronize local wishlist with Supabase
export async function syncWishlistFromDatabase() {
  try {
    const user = await getCurrentUser()

    if (!user) {
      return getWishlist().map(product => String(product.id))
    }

    const { data, error } = await supabase
      .from('wishlists')
      .select('product_id')
      .eq('customer_id', user.id)

    if (error) throw error

    const databaseIds = (data || []).map(
      item => String(item.product_id)
    )

    const localWishlist = getWishlist()

    const localIds = localWishlist.map(
      product => String(product.id)
    )

    // Upload locally saved products that are not in Supabase
    const localOnlyItems = localWishlist.filter(
      product => !databaseIds.includes(String(product.id))
    )

    if (localOnlyItems.length > 0) {
      const { error: uploadError } = await supabase
        .from('wishlists')
        .upsert(
          localOnlyItems.map(product => ({
            customer_id: user.id,
            product_id: product.id
          })),
          {
            onConflict: 'customer_id,product_id',
            ignoreDuplicates: true
          }
        )

      if (uploadError) throw uploadError
    }

    // Return unique product IDs from both sources
    return [
      ...new Set([
        ...databaseIds,
        ...localIds
      ])
    ]
  } catch (error) {
    console.error('Unable to synchronize wishlist:', error)

    return getWishlist().map(
      product => String(product.id)
    )
  }
}

// Check whether a product is in wishlist
export function isInWishlist(productId) {
  return getWishlist().some(
    product => String(product.id) === String(productId)
  )
}

// Add product to wishlist
export function addToWishlist(product) {
  if (!product || product.id == null) return false

  const wishlist = getWishlist()

  const alreadyExists = wishlist.some(
    item => String(item.id) === String(product.id)
  )

  if (alreadyExists) return true

  const saved = saveWishlist([
    ...wishlist,
    product
  ])

  if (saved) {
    addWishlistItemToDatabase(product.id)
  }

  return saved
}

// Remove product from wishlist
export function removeFromWishlist(productId) {
  const updatedWishlist = getWishlist().filter(
    product => String(product.id) !== String(productId)
  )

  const saved = saveWishlist(updatedWishlist)

  if (saved) {
    removeWishlistItemFromDatabase(productId)
  }

  return saved
}

// Toggle wishlist
export function toggleWishlist(product) {
  if (!product || product.id == null) return false

  if (isInWishlist(product.id)) {
    removeFromWishlist(product.id)
    return false
  }

  return addToWishlist(product)
}

// Clear entire wishlist
export function clearWishlist() {
  const saved = saveWishlist([])

  if (saved) {
    clearWishlistFromDatabase()
  }

  return saved
}

// Get wishlist count
export function getWishlistCount() {
  return getWishlist().length
}