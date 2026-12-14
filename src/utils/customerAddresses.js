const ADDRESS_KEY = 'arogyaCustomerAddresses'

export function normalizeAddress(raw = {}) {
  const fullName = String(raw.fullName || raw.name || '').trim()
  const mobile = String(raw.mobile || raw.phone || '').trim()
  const house = String(raw.house || raw.address || '').trim()
  const street = String(raw.street || raw.area || '').trim()
  const city = String(raw.city || '').trim()
  const state = String(raw.state || '').trim()
  const pincode = String(raw.pincode || '').trim()
  const landmark = String(raw.landmark || '').trim()

  const combinedAddress =
    String(raw.address || '').trim() ||
    [house, street].filter(Boolean).join(', ')

  const combinedArea =
    String(raw.area || '').trim() ||
    [street, city, state].filter(Boolean).join(', ')

  return {
    id: raw.id || `address-${Date.now()}`,
    fullName,
    name: fullName,
    mobile,
    phone: mobile,
    house,
    street,
    address: combinedAddress,
    area: combinedArea,
    landmark,
    city: city || combinedArea,
    state,
    pincode,
    type: raw.type || 'Home',
    isDefault: Boolean(raw.isDefault)
  }
}

export function getSavedAddresses() {
  try {
    const saved = JSON.parse(localStorage.getItem(ADDRESS_KEY) || '[]')
    if (!Array.isArray(saved)) return []
    return saved.map(normalizeAddress)
  } catch (error) {
    console.error('Unable to read saved addresses:', error)
    return []
  }
}

export function saveSavedAddresses(addresses) {
  const normalized = (Array.isArray(addresses) ? addresses : []).map(normalizeAddress)
  localStorage.setItem(ADDRESS_KEY, JSON.stringify(normalized))
  return normalized
}
