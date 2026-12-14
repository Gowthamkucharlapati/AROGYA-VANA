import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../services/supabaseClient'

function Communities() {
  const [communities, setCommunities] = useState([])
  const [suppliersList, setSuppliersList] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [selectedCommunityId, setSelectedCommunityId] = useState(null)

  const [form, setForm] = useState({
    name: '',
    locality: '',
    city: '',
    state: '',
    pincodes: '',
    description: '',
  })

  const [assignSupplierId, setAssignSupplierId] = useState('')
  const [savingCommunity, setSavingCommunity] = useState(false)
  const [togglingId, setTogglingId] = useState(null)
  const [assigning, setAssigning] = useState(false)
  const [removingAssignmentId, setRemovingAssignmentId] = useState(null)
  const [formError, setFormError] = useState('')
  const [actionMessage, setActionMessage] = useState('')
  const [actionError, setActionError] = useState('')

  const toastTimerRef = useRef(null)

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    let isMounted = true

    const loadCommunitiesData = async () => {
      setLoading(true)
      setLoadError('')

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
          throw new Error('Please sign in as an administrator to manage communities.')
        }

        const [profileRes, adminCheckRes] = await Promise.all([
          supabase
            .from('profiles')
            .select('role, status')
            .eq('id', user.id)
            .maybeSingle(),
          supabase.rpc('is_admin'),
        ])

        if (
          profileRes.error ||
          !profileRes.data ||
          profileRes.data.role !== 'admin' ||
          profileRes.data.status !== 'active' ||
          adminCheckRes.error ||
          adminCheckRes.data !== true
        ) {
          throw new Error('Administrator authorization is required to manage communities.')
        }

        const [communitiesRes, linksRes, suppliersRes] = await Promise.all([
          supabase
            .from('communities')
            .select(
              'id, name, description, locality, city, state, pincode, pincodes, is_active, created_at'
            )
            .order('name', { ascending: true }),
          supabase
            .from('supplier_communities')
            .select('id, supplier_id, community_id, created_at'),
          supabase
            .from('suppliers')
            .select('id, business_name, city, status, is_active')
            .order('business_name', { ascending: true }),
        ])

        if (communitiesRes.error) {
          throw new Error(communitiesRes.error.message || 'Unable to load communities.')
        }

        if (linksRes.error) {
          throw new Error(linksRes.error.message || 'Unable to load supplier assignments.')
        }

        const suppliers = suppliersRes.data || []
        const supplierMap = suppliers.reduce((acc, sup) => {
          acc[sup.id] = sup
          return acc
        }, {})

        const linksByCommunity = (linksRes.data || []).reduce((acc, link) => {
          if (!acc[link.community_id]) acc[link.community_id] = []
          const sup = supplierMap[link.supplier_id]
          acc[link.community_id].push({
            linkId: link.id,
            supplierId: link.supplier_id,
            businessName: sup?.business_name || 'Supplier',
            city: sup?.city || '',
            status: sup?.status || '',
            isActive: Boolean(sup?.is_active),
          })
          return acc
        }, {})

        const enriched = (communitiesRes.data || []).map((com) => {
          const pinList = Array.isArray(com.pincodes) && com.pincodes.length > 0
            ? com.pincodes
            : com.pincode
              ? [com.pincode]
              : []

          return {
            id: com.id,
            name: com.name,
            description: com.description || '',
            locality: com.locality || com.city || '',
            city: com.city || '',
            state: com.state || '',
            pincodes: pinList,
            suppliers: linksByCommunity[com.id] || [],
            active: Boolean(com.is_active),
            status: com.is_active ? 'Active' : 'Inactive',
          }
        })

        if (!isMounted) return

        setCommunities(enriched)
        setSuppliersList(suppliers)
      } catch (err) {
        if (isMounted) {
          setLoadError(err.message || 'Failed to load communities.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadCommunitiesData()

    return () => {
      isMounted = false
    }
  }, [refreshKey])

  const showToast = (message) => {
    setActionMessage(message)
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = setTimeout(() => {
      setActionMessage('')
    }, 3500)
  }

  const filteredCommunities = communities.filter((community) => {
    const query = search.trim().toLowerCase()
    if (!query) return true
    return `${community.name} ${community.locality} ${community.city} ${community.pincodes.join(' ')}`
      .toLowerCase()
      .includes(query)
  })

  const updateForm = (field, value) => {
    setForm((previous) => ({ ...previous, [field]: value }))
  }

  const openCreateForm = () => {
    setEditingId(null)
    setForm({
      name: '',
      locality: '',
      city: '',
      state: '',
      pincodes: '',
      description: '',
    })
    setFormError('')
    setShowForm(true)
  }

  const openEditForm = (community) => {
    setEditingId(community.id)
    setForm({
      name: community.name,
      locality: community.locality,
      city: community.city,
      state: community.state,
      pincodes: community.pincodes.join(', '),
      description: community.description,
    })
    setFormError('')
    setShowForm(true)
  }

  const saveCommunity = async (e) => {
    e.preventDefault()

    const trimmedName = form.name.trim()
    const trimmedLocality = form.locality.trim()
    const parsedPincodes = [
      ...new Set(
        form.pincodes
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean)
      ),
    ]

    if (!trimmedName || !trimmedLocality || parsedPincodes.length === 0) {
      setFormError('Community name, area/locality, and at least one PIN code are required.')
      return
    }

    setSavingCommunity(true)
    setFormError('')
    setActionError('')

    try {
      const payload = {
        name: trimmedName,
        locality: trimmedLocality,
        city: form.city.trim() || null,
        state: form.state.trim() || null,
        pincode: parsedPincodes[0] || null,
        pincodes: parsedPincodes,
        description: form.description.trim() || null,
      }

      if (editingId) {
        const { error } = await supabase
          .from('communities')
          .update(payload)
          .eq('id', editingId)

        if (error) {
          throw new Error(error.message || 'Unable to update community.')
        }

        showToast(`Community "${trimmedName}" updated.`)
      } else {
        const { error } = await supabase.from('communities').insert({
          ...payload,
          is_active: true,
        })

        if (error) {
          throw new Error(error.message || 'Unable to create community.')
        }

        showToast(`Community "${trimmedName}" created.`)
      }

      setShowForm(false)
      setEditingId(null)
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setFormError(err.message || 'Failed to save community.')
    } finally {
      setSavingCommunity(false)
    }
  }

  const toggleStatus = async (community) => {
    setTogglingId(community.id)
    setActionError('')
    setActionMessage('')

    try {
      const nextActive = !community.active
      const { error } = await supabase
        .from('communities')
        .update({ is_active: nextActive })
        .eq('id', community.id)

      if (error) {
        throw new Error(error.message || 'Unable to update community status.')
      }

      showToast(
        `Community "${community.name}" ${nextActive ? 'activated' : 'deactivated'}.`
      )
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setActionError(err.message || 'Failed to update community status.')
    } finally {
      setTogglingId(null)
    }
  }

  const handleAssignSupplier = async (community) => {
    if (!assignSupplierId) {
      setActionError('Please select a supplier to assign.')
      return
    }

    const alreadyAssigned = community.suppliers.some(
      (s) => s.supplierId === assignSupplierId
    )
    if (alreadyAssigned) {
      setActionError('This supplier is already assigned to this community.')
      return
    }

    setAssigning(true)
    setActionError('')
    setActionMessage('')

    try {
      const { error } = await supabase.from('supplier_communities').insert({
        community_id: community.id,
        supplier_id: assignSupplierId,
      })

      if (error) {
        throw new Error(
          error.code === '23505'
            ? 'This supplier is already assigned to this community.'
            : error.message || 'Unable to assign supplier.'
        )
      }

      setAssignSupplierId('')
      showToast(`Supplier assigned to "${community.name}".`)
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setActionError(err.message || 'Failed to assign supplier.')
    } finally {
      setAssigning(false)
    }
  }

  const handleRemoveSupplier = async (community, link) => {
    setRemovingAssignmentId(link.linkId)
    setActionError('')
    setActionMessage('')

    try {
      const { error } = await supabase
        .from('supplier_communities')
        .delete()
        .eq('id', link.linkId)

      if (error) {
        throw new Error(error.message || 'Unable to remove supplier assignment.')
      }

      showToast(`Removed ${link.businessName} from "${community.name}".`)
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setActionError(err.message || 'Failed to remove supplier assignment.')
    } finally {
      setRemovingAssignmentId(null)
    }
  }

  const totalSuppliers = new Set(
    communities.flatMap((community) =>
      community.suppliers.map((s) => s.supplierId)
    )
  ).size

  const totalPincodes = new Set(
    communities.flatMap((community) => community.pincodes)
  ).size

  if (loading && communities.length === 0) {
    return (
      <div className="page-container">
        <div className="dashboard-heading community-heading">
          <div>
            <h1>Community Management</h1>
            <p>Loading delivery communities...</p>
          </div>
        </div>
        <section className="data-section">
          <p className="no-suppliers">Fetching communities from database...</p>
        </section>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="page-container">
        <div className="dashboard-heading community-heading">
          <div>
            <h1>Community Management</h1>
            <p>Create and manage location-based delivery communities.</p>
          </div>
        </div>
        <section className="data-section">
          <p className="no-suppliers" role="alert">
            {loadError}
          </p>
          <button
            type="button"
            className="approve-button"
            onClick={() => setRefreshKey((prev) => prev + 1)}
          >
            Retry
          </button>
        </section>
      </div>
    )
  }

  return (
    <div className="page-container">
      <div className="dashboard-heading community-heading">
        <div>
          <h1>Community Management</h1>
          <p>Create and manage location-based delivery communities.</p>
        </div>

        <button
          type="button"
          className="create-community-button"
          onClick={openCreateForm}
        >
          + Create Community
        </button>
      </div>

      <section className="summary-grid">
        <div className="summary-card">
          <p>Total Communities</p>
          <h2>{communities.length}</h2>
        </div>

        <div className="summary-card">
          <p>Active Communities</p>
          <h2>{communities.filter((c) => c.active).length}</h2>
        </div>

        <div className="summary-card">
          <p>Assigned Suppliers</p>
          <h2>{totalSuppliers}</h2>
        </div>

        <div className="summary-card">
          <p>Covered PIN Codes</p>
          <h2>{totalPincodes}</h2>
        </div>
      </section>

      {actionMessage && (
        <p
          className="status approved"
          style={{ display: 'inline-block', marginBottom: '14px' }}
          role="status"
        >
          {actionMessage}
        </p>
      )}

      {actionError && (
        <p
          className="status suspended"
          style={{ display: 'inline-block', marginBottom: '14px' }}
          role="alert"
        >
          {actionError}
        </p>
      )}

      {showForm && (
        <section className="data-section community-form-section">
          <h2>{editingId ? 'Edit Community' : 'Create New Community'}</h2>

          <form onSubmit={saveCommunity} className="community-form">
            <label htmlFor="com-name">Community Name</label>
            <input
              id="com-name"
              className="search-input"
              value={form.name}
              onChange={(e) => updateForm('name', e.target.value)}
              placeholder="e.g. Whitefield Community"
              disabled={savingCommunity}
              required
            />

            <label htmlFor="com-locality">Locality / Area</label>
            <input
              id="com-locality"
              className="search-input"
              value={form.locality}
              onChange={(e) => updateForm('locality', e.target.value)}
              placeholder="e.g. Whitefield"
              disabled={savingCommunity}
              required
            />

            <label htmlFor="com-city">City</label>
            <input
              id="com-city"
              className="search-input"
              value={form.city}
              onChange={(e) => updateForm('city', e.target.value)}
              placeholder="e.g. Bengaluru"
              disabled={savingCommunity}
            />

            <label htmlFor="com-state">State</label>
            <input
              id="com-state"
              className="search-input"
              value={form.state}
              onChange={(e) => updateForm('state', e.target.value)}
              placeholder="e.g. Karnataka"
              disabled={savingCommunity}
            />

            <label htmlFor="com-pincodes">
              PIN Codes (separate multiple PIN codes with commas)
            </label>
            <input
              id="com-pincodes"
              className="search-input"
              value={form.pincodes}
              onChange={(e) => updateForm('pincodes', e.target.value)}
              placeholder="e.g. 560066, 560067"
              disabled={savingCommunity}
              required
            />

            <label htmlFor="com-description">Description (optional)</label>
            <input
              id="com-description"
              className="search-input"
              value={form.description}
              onChange={(e) => updateForm('description', e.target.value)}
              placeholder="Delivery zone notes"
              disabled={savingCommunity}
            />

            {formError && (
              <p style={{ color: '#a33b32', fontSize: '13px' }} role="alert">
                {formError}
              </p>
            )}

            <div className="community-form-actions">
              <button
                type="submit"
                className="approve-button"
                disabled={savingCommunity}
              >
                {savingCommunity
                  ? 'Saving...'
                  : editingId
                    ? 'Save Changes'
                    : 'Create Community'}
              </button>

              <button
                type="button"
                className="view-button"
                disabled={savingCommunity}
                onClick={() => {
                  setShowForm(false)
                  setFormError('')
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="data-section">
        <h2>All Communities</h2>

        <input
          className="search-input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by community, locality, city or PIN code..."
          aria-label="Search communities"
        />

        <div className="supplier-list">
          {filteredCommunities.map((community) => {
            const isExpanded = selectedCommunityId === community.id
            const assignedIds = new Set(
              community.suppliers.map((s) => s.supplierId)
            )
            const availableSuppliers = suppliersList.filter(
              (s) => !assignedIds.has(s.id)
            )
            const locationDisplay = [
              community.locality,
              community.city,
              community.state,
            ]
              .filter(Boolean)
              .join(', ')

            return (
              <div className="community-card" key={community.id}>
                <div className="community-card-top">
                  <div className="supplier-info">
                    <h3>{community.name}</h3>
                    <p>ID: {community.id}</p>
                    <p>Location: {locationDisplay || 'Not specified'}</p>
                    <p>
                      PIN Codes:{' '}
                      {community.pincodes.length > 0
                        ? community.pincodes.join(', ')
                        : 'None'}
                    </p>
                    <p>Assigned Suppliers: {community.suppliers.length}</p>
                  </div>

                  <span
                    className={`status ${
                      community.active ? 'approved' : 'suspended'
                    }`}
                  >
                    {community.status}
                  </span>
                </div>

                <div className="community-card-actions">
                  <button
                    type="button"
                    className="view-button"
                    onClick={() => {
                      setSelectedCommunityId(isExpanded ? null : community.id)
                      setAssignSupplierId('')
                      setActionError('')
                    }}
                  >
                    {isExpanded ? 'Hide Suppliers' : 'Manage Suppliers'}
                  </button>

                  <button
                    type="button"
                    className="view-button"
                    onClick={() => openEditForm(community)}
                  >
                    Edit
                  </button>

                  <button
                    type="button"
                    className={
                      community.active ? 'suspend-button' : 'approve-button'
                    }
                    disabled={togglingId === community.id}
                    onClick={() => toggleStatus(community)}
                  >
                    {togglingId === community.id
                      ? 'Updating...'
                      : community.active
                        ? 'Deactivate'
                        : 'Activate'}
                  </button>
                </div>

                {isExpanded && (
                  <div className="supplier-details">
                    <h4>Assigned Suppliers ({community.suppliers.length})</h4>

                    {community.suppliers.length > 0 ? (
                      community.suppliers.map((sup) => (
                        <div
                          key={sup.linkId}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '10px',
                            padding: '6px 0',
                          }}
                        >
                          <p style={{ margin: 0 }}>
                            <strong>{sup.businessName}</strong>
                            {sup.city ? ` (${sup.city})` : ''} — {sup.status}
                          </p>
                          <button
                            type="button"
                            className="reject-button"
                            disabled={removingAssignmentId === sup.linkId}
                            onClick={() => handleRemoveSupplier(community, sup)}
                          >
                            {removingAssignmentId === sup.linkId
                              ? 'Removing...'
                              : 'Remove'}
                          </button>
                        </div>
                      ))
                    ) : (
                      <p>No suppliers assigned yet.</p>
                    )}

                    <div
                      style={{
                        display: 'flex',
                        gap: '10px',
                        flexWrap: 'wrap',
                        marginTop: '12px',
                      }}
                    >
                      <select
                        className="search-input"
                        style={{ flex: '1 1 220px', marginBottom: 0 }}
                        value={assignSupplierId}
                        onChange={(e) => setAssignSupplierId(e.target.value)}
                        disabled={assigning || availableSuppliers.length === 0}
                        aria-label="Select supplier to assign"
                      >
                        <option value="">
                          {availableSuppliers.length === 0
                            ? 'All suppliers already assigned'
                            : 'Select a supplier to assign...'}
                        </option>
                        {availableSuppliers.map((sup) => (
                          <option key={sup.id} value={sup.id}>
                            {sup.business_name} ({sup.status})
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        className="approve-button"
                        disabled={assigning || !assignSupplierId}
                        onClick={() => handleAssignSupplier(community)}
                      >
                        {assigning ? 'Assigning...' : 'Assign Supplier'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {filteredCommunities.length === 0 && (
          <p className="no-suppliers">
            {communities.length === 0
              ? 'No delivery communities created yet.'
              : 'No communities match your search.'}
          </p>
        )}
      </section>
    </div>
  )
}

export default Communities
