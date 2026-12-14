import { supabase } from '../services/supabaseClient'

const ROLE_DESTINATION_MAP = {
  customer: '/customer',
  supplier: '/supplier',
  admin: '/admin',
}

const USER_BROWSER_STORAGE_KEYS = [
  'arogyaCustomerCart',
  'arogyaCustomerWishlist',
  'arogyaCustomerAddresses',
  'arogyaCustomerLocation',
]

/**
 * Maps UI business types onto the database suppliers_type_check values ('Farm' | 'Business').
 */
export function mapBusinessTypeToDbSupplierType(businessType) {
  return businessType === 'Farmer' ? 'Farm' : 'Business'
}

/**
 * Creates a pending, inactive supplier application row for an authenticated user
 * if one does not already exist. Role and approval status remain server-controlled.
 */
export async function createPendingSupplierRecord(user, applicationData) {
  if (!user?.id || !applicationData) {
    return {
      data: null,
      error: new Error('Missing authenticated user or supplier details.'),
    }
  }

  const { data: existing, error: lookupError } = await supabase
    .from('suppliers')
    .select('id, business_name, status, is_active, rejection_reason, created_at')
    .eq('user_id', user.id)
    .maybeSingle()

  if (lookupError) {
    return { data: null, error: lookupError }
  }

  if (existing) {
    return { data: existing, error: null }
  }

  const businessName = (
    applicationData.businessName ||
    applicationData.business_name ||
    ''
  ).trim()

  const payload = {
    user_id: user.id,
    business_name: businessName,
    contact_person: (
      applicationData.fullName ||
      applicationData.contact_person ||
      ''
    ).trim(),
    contact_phone: (
      applicationData.phone ||
      applicationData.contact_phone ||
      ''
    ).trim(),
    email: (applicationData.email || user.email || '').trim(),
    supplier_type: mapBusinessTypeToDbSupplierType(
      applicationData.businessType || applicationData.supplier_type
    ),
    description: (applicationData.description || '').trim() || null,
    address: (applicationData.address || '').trim(),
    city: (applicationData.city || '').trim(),
    state: (applicationData.state || '').trim(),
    pincode: (applicationData.pincode || '').trim(),
    business_categories: Array.isArray(applicationData.categories)
      ? applicationData.categories
      : Array.isArray(applicationData.business_categories)
        ? applicationData.business_categories
        : [],
    status: 'pending',
    is_active: false,
  }

  const { data, error } = await supabase
    .from('suppliers')
    .insert(payload)
    .select('id, business_name, status, is_active, rejection_reason, created_at')
    .single()

  return { data, error }
}

/**
 * Resolves the authenticated user's database profile, role, and account status.
 * Never trusts client-side role selections; always queries public.profiles and
 * public.suppliers where applicable.
 */
export async function resolveAuthenticatedAccount(user) {
  if (!user?.id) {
    return {
      ok: false,
      reason: 'unauthenticated',
      message: 'Please sign in to continue.',
    }
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, full_name, phone, email, role, status')
    .eq('id', user.id)
    .maybeSingle()

  if (profileError) {
    return {
      ok: false,
      reason: 'profile_error',
      message: 'Unable to verify your account right now. Please try again.',
    }
  }

  if (!profile) {
    return {
      ok: false,
      reason: 'missing_profile',
      message: 'Your account profile could not be found. Please contact support.',
    }
  }

  if (profile.status !== 'active') {
    return {
      ok: false,
      reason: 'inactive',
      message:
        'Your account is currently inactive or suspended. Please contact support.',
    }
  }

  if (profile.role === 'admin') {
    return {
      ok: true,
      role: 'admin',
      destination: ROLE_DESTINATION_MAP.admin,
      profile,
    }
  }

  if (profile.role === 'customer' || profile.role === 'supplier') {
    const { data: existingSupplier, error: supplierError } = await supabase
      .from('suppliers')
      .select('id, business_name, status, is_active, rejection_reason')
      .eq('user_id', user.id)
      .maybeSingle()

    if (supplierError) {
      return {
        ok: false,
        reason: 'supplier_error',
        message: 'Unable to verify your supplier status right now. Please try again.',
      }
    }

    let supplier = existingSupplier

    // Complete pending supplier onboarding if user just verified email after signup
    if (!supplier && user.user_metadata?.supplier_application) {
      const { data: createdSupplier, error: createError } =
        await createPendingSupplierRecord(
          user,
          user.user_metadata.supplier_application
        )

      if (createError) {
        return {
          ok: false,
          reason: 'supplier_registration_incomplete',
          message:
            'Your supplier application could not be finalized. Please contact support or submit your application again.',
        }
      }

      supplier = createdSupplier
    }

    if (supplier) {
      if (supplier.status === 'pending') {
        return {
          ok: false,
          reason: 'supplier_pending',
          message:
            'Your supplier account is pending admin approval. You will be able to access the Supplier Dashboard once approved.',
        }
      }

      if (supplier.status === 'rejected') {
        return {
          ok: false,
          reason: 'supplier_rejected',
          message: supplier.rejection_reason
            ? `Your supplier application was not approved: ${supplier.rejection_reason}`
            : 'Your supplier application was not approved. Please contact AROGYA VANA support.',
        }
      }

      if (supplier.status === 'suspended' || supplier.is_active !== true) {
        return {
          ok: false,
          reason: 'supplier_suspended',
          message:
            'Your supplier account is currently suspended or inactive. Please contact support.',
        }
      }

      if (supplier.status === 'approved' && profile.role === 'supplier') {
        return {
          ok: true,
          role: 'supplier',
          destination: ROLE_DESTINATION_MAP.supplier,
          profile,
          supplier,
        }
      }

      return {
        ok: false,
        reason: 'supplier_role_mismatch',
        message:
          'Your supplier role is still syncing. Please contact support if this persists.',
      }
    }

    if (profile.role === 'supplier') {
      return {
        ok: false,
        reason: 'supplier_pending',
        message:
          'Your supplier store record was not found or is pending approval.',
      }
    }

    return {
      ok: true,
      role: 'customer',
      destination: ROLE_DESTINATION_MAP.customer,
      profile,
    }
  }

  return {
    ok: false,
    reason: 'unknown_role',
    message: 'Your account role is not recognized. Please contact support.',
  }
}

/**
 * Returns the requested destination only if it belongs to the user's authorized
 * role prefix; otherwise falls back to the role's default dashboard/storefront.
 */
export function getAuthorizedDestination(account, requestedFrom) {
  const defaultDestination = account?.destination || '/login'
  const allowedPrefix = ROLE_DESTINATION_MAP[account?.role]

  if (
    typeof requestedFrom === 'string' &&
    allowedPrefix &&
    (requestedFrom === allowedPrefix ||
      requestedFrom.startsWith(`${allowedPrefix}/`))
  ) {
    return requestedFrom
  }

  return defaultDestination
}

/**
 * Clears browser-cached customer UI state on sign-out or role mismatch so
 * another user logging in on the same browser does not inherit stale state.
 * Never deletes any database records.
 */
export function clearUserBrowserState() {
  if (typeof window === 'undefined') return

  try {
    for (const key of USER_BROWSER_STORAGE_KEYS) {
      window.localStorage.removeItem(key)
    }
    window.dispatchEvent(new Event('arogyaCartUpdated'))
    window.dispatchEvent(new Event('arogyaWishlistUpdated'))
  } catch (error) {
    console.error('Unable to clear browser cache state:', error)
  }
}

/**
 * Terminates the active Supabase session, clears browser state, and redirects
 * immediately to the central Login page.
 */
export async function performLogout(navigate, state) {
  try {
    await supabase.auth.signOut()
  } catch (error) {
    console.error('Sign out error:', error)
  } finally {
    clearUserBrowserState()
    if (typeof navigate === 'function') {
      navigate('/login', { replace: true, ...(state ? { state } : {}) })
    }
  }
}

/**
 * Translates raw Supabase Auth, database trigger, and network errors into
 * understandable user-facing messages without exposing internal SQL details.
 */
export function formatAuthError(
  error,
  fallbackMessage = 'Authentication could not be completed. Please try again.'
) {
  const rawMessage =
    typeof error === 'string' ? error : error?.message || ''
  const lower = rawMessage.toLowerCase()

  if (!rawMessage) return fallbackMessage

  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password. Please check your credentials and try again.'
  }

  if (lower.includes('email not confirmed')) {
    return 'Please verify your email address using the link sent to your inbox before logging in.'
  }

  if (
    lower.includes('otp') &&
    (lower.includes('expired') || lower.includes('invalid'))
  ) {
    return 'The OTP is invalid or has expired. Please request a new OTP and try again.'
  }

  if (lower.includes('token has expired') || lower.includes('invalid token')) {
    return 'Your verification code is invalid or expired. Please request a new one.'
  }

  if (
    lower.includes('user already registered') ||
    lower.includes('already been registered')
  ) {
    return 'An account with this email or mobile number already exists. Please log in instead.'
  }

  if (
    lower.includes('database error saving new user') ||
    lower.includes('profiles_phone_key') ||
    lower.includes('duplicate key')
  ) {
    return 'This mobile number or email is already linked to another account. Please sign in or use a different mobile number.'
  }

  if (
    lower.includes('phone') &&
    (lower.includes('unsupported') || lower.includes('provider'))
  ) {
    return 'Mobile OTP login is currently unavailable. Please use Email & Password.'
  }

  if (
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('for security purposes')
  ) {
    return 'Too many attempts. Please wait a moment before trying again.'
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('fetch')
  ) {
    return 'Unable to reach AROGYA VANA right now. Please check your internet connection and try again.'
  }

  if (
    lower.includes('postgres') ||
    lower.includes('sql') ||
    lower.includes('relation') ||
    lower.includes('constraint') ||
    lower.includes('permission denied')
  ) {
    return fallbackMessage
  }

  return rawMessage
}
