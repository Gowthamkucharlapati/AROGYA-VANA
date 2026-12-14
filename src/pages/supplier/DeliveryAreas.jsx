import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../services/supabaseClient'
import '../../styles/Supplier/DeliveryAreas.css'

function DeliveryAreas() {
  const [supplier, setSupplier] = useState(null)
  const [areas, setAreas] = useState([])

  const [initialLoading, setInitialLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [pincode, setPincode] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let isMounted = true

    const loadDeliveryAreas = async () => {
      try {
        const {
          data: { user },
          error: authError
        } = await supabase.auth.getUser()

        if (authError) throw authError

        if (!user) {
          if (isMounted) {
            setSupplier(null)
            setAreas([])
            setLoadError('Please sign in to manage your delivery areas.')
          }
          return
        }

        const { data: supplierRecord, error: supplierError } = await supabase
          .from('suppliers')
          .select('id, business_name, status, is_active')
          .eq('user_id', user.id)
          .maybeSingle()

        if (supplierError) throw supplierError

        if (!supplierRecord) {
          if (isMounted) {
            setSupplier(null)
            setAreas([])
            setLoadError('No supplier store profile was found for this account.')
          }
          return
        }

        const { data: areasData, error: areasError } = await supabase
          .from('supplier_delivery_areas')
          .select('id, supplier_id, pincode, post_office, district, state, office_count, is_active, created_at')
          .eq('supplier_id', supplierRecord.id)
          .order('created_at', { ascending: false })

        if (areasError) throw areasError

        const mappedAreas = (areasData || []).map(item => ({
          id: item.id,
          pincode: item.pincode,
          postOffice: item.post_office || 'Post office not specified',
          district: item.district || '',
          state: item.state || '',
          officeCount: Number(item.office_count ?? 1),
          active: Boolean(item.is_active),
          addedAt: item.created_at
        }))

        if (isMounted) {
          setSupplier(supplierRecord)
          setAreas(mappedAreas)
          setLoadError('')
        }
      } catch (err) {
        console.error('Delivery areas loading error:', err)
        if (isMounted) {
          setLoadError(err.message || 'Unable to load delivery areas.')
        }
      } finally {
        if (isMounted) {
          setInitialLoading(false)
        }
      }
    }

    loadDeliveryAreas()

    return () => {
      isMounted = false
    }
  }, [refreshKey])

  const isApprovedSupplier =
    supplier?.status === 'approved' && Boolean(supplier?.is_active)

  const activeCount = areas.filter(area => area.active).length

  const filteredAreas = useMemo(() => {
    const term = search.trim().toLowerCase()

    if (!term) return areas

    return areas.filter(area =>
      [
        area.pincode,
        area.postOffice,
        area.district,
        area.state
      ].some(value =>
        String(value || '').toLowerCase().includes(term)
      )
    )
  }, [areas, search])

  const addArea = async event => {
    event.preventDefault()

    setError('')
    setSuccess('')

    if (!supplier || !isApprovedSupplier) {
      setError('Your supplier account must be approved and active to add delivery areas.')
      return
    }

    const code = pincode.trim()

    if (!/^[1-9][0-9]{5}$/.test(code)) {
      setError('Enter a valid six-digit Indian PIN code.')
      return
    }

    if (areas.some(area => area.pincode === code)) {
      setError('This PIN code is already in your delivery areas.')
      return
    }

    setLoading(true)

    try {
      const response = await fetch(
        `https://api.postalpincode.in/pincode/${code}`
      )

      if (!response.ok) {
        throw new Error('Lookup request failed')
      }

      const result = await response.json()
      const offices = result?.[0]?.PostOffice

      if (
        result?.[0]?.Status !== 'Success' ||
        !Array.isArray(offices) ||
        offices.length === 0
      ) {
        setError('This PIN code was not found. Check it and try again.')
        return
      }

      const first = offices[0]

      const { data: insertedArea, error: insertError } = await supabase
        .from('supplier_delivery_areas')
        .insert({
          supplier_id: supplier.id,
          pincode: code,
          post_office: first.Name || 'Post office not specified',
          district: first.District || '',
          state: first.State || '',
          office_count: offices.length,
          is_active: true
        })
        .select('id, pincode, post_office, district, state, office_count, is_active, created_at')
        .single()

      if (insertError) {
        if (insertError.code === '23505') {
          setError('This PIN code is already in your delivery areas.')
          return
        }
        throw insertError
      }

      const newArea = {
        id: insertedArea.id,
        pincode: insertedArea.pincode,
        postOffice: insertedArea.post_office || 'Post office not specified',
        district: insertedArea.district || '',
        state: insertedArea.state || '',
        officeCount: Number(insertedArea.office_count ?? 1),
        active: Boolean(insertedArea.is_active),
        addedAt: insertedArea.created_at
      }

      setAreas(previous => [newArea, ...previous])
      setPincode('')

      setSuccess(
        `${code} verified and added to your delivery areas.`
      )
    } catch (lookupError) {
      console.error('Delivery PIN lookup/save failed:', lookupError)

      setError(
        lookupError.message ||
          'Could not verify or save this PIN code. Please try again.'
      )
    } finally {
      setLoading(false)
    }
  }

  const toggleArea = async area => {
    if (!supplier || !isApprovedSupplier || busyId) {
      if (!isApprovedSupplier) {
        setError('Your supplier account must be approved and active to update delivery areas.')
      }
      return
    }

    setBusyId(area.id)
    setError('')
    setSuccess('')

    try {
      const nextActive = !area.active

      const { error: updateError } = await supabase
        .from('supplier_delivery_areas')
        .update({ is_active: nextActive })
        .eq('id', area.id)
        .eq('supplier_id', supplier.id)

      if (updateError) throw updateError

      setAreas(previous =>
        previous.map(item =>
          item.id === area.id
            ? { ...item, active: nextActive }
            : item
        )
      )

      setSuccess(
        nextActive
          ? `${area.pincode} activated for delivery.`
          : `${area.pincode} paused.`
      )
    } catch (err) {
      console.error('Toggle delivery area failed:', err)
      setError(err.message || 'Unable to update delivery area.')
    } finally {
      setBusyId(null)
    }
  }

  const removeArea = async id => {
    if (!supplier || !isApprovedSupplier || busyId) {
      if (!isApprovedSupplier) {
        setError('Your supplier account must be approved and active to remove delivery areas.')
      }
      return
    }

    const confirmed = window.confirm(
      'Remove this PIN code from your delivery areas?'
    )

    if (!confirmed) return

    setBusyId(id)
    setError('')
    setSuccess('')

    try {
      const { error: deleteError } = await supabase
        .from('supplier_delivery_areas')
        .delete()
        .eq('id', id)
        .eq('supplier_id', supplier.id)

      if (deleteError) throw deleteError

      setAreas(previous =>
        previous.filter(area => area.id !== id)
      )

      setSuccess('Delivery area removed.')
    } catch (err) {
      console.error('Remove delivery area failed:', err)
      setError(err.message || 'Unable to remove delivery area.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="delivery-areas-page">

      <div className="da-page-heading">
        <div>
          <span className="da-eyebrow">
            SUPPLIER MANAGEMENT
          </span>

          <h2>Delivery Areas</h2>

          <p>
            Choose the PIN codes where your store can reliably
            deliver orders.
          </p>
        </div>

        <span className="da-heading-icon" aria-hidden="true">
          📍
        </span>
      </div>

      <div className="da-summary-grid">

        <article className="da-summary-card">
          <span className="da-summary-icon">⌖</span>

          <div>
            <small>Total PIN codes</small>
            <strong>{areas.length}</strong>
          </div>
        </article>

        <article className="da-summary-card">
          <span className="da-summary-icon da-icon-active">
            ✓
          </span>

          <div>
            <small>Active delivery areas</small>
            <strong>{activeCount}</strong>
          </div>
        </article>

        <article className="da-summary-card">
          <span className="da-summary-icon da-icon-paused">
            Ⅱ
          </span>

          <div>
            <small>Paused areas</small>
            <strong>{areas.length - activeCount}</strong>
          </div>
        </article>

      </div>

      <div className="da-panel">

        <div className="da-panel-heading">
          <div>
            <h3>Add a delivery area</h3>

            <p>
              Enter a PIN code. We'll verify it and fill in
              its postal details.
            </p>
          </div>
        </div>

        <form className="da-add-form" onSubmit={addArea}>

          <label htmlFor="supplier-delivery-pincode">
            Indian PIN code
          </label>

          <div className="da-input-row">

            <input
              id="supplier-delivery-pincode"
              type="text"
              inputMode="numeric"
              autoComplete="postal-code"
              maxLength={6}
              placeholder="Enter 6-digit PIN code"
              value={pincode}
              disabled={loading || initialLoading || !isApprovedSupplier}
              onChange={event => {
                setPincode(
                  event.target.value
                    .replace(/\D/g, '')
                    .slice(0, 6)
                )

                setError('')
                setSuccess('')
              }}
            />

            <button
              type="submit"
              disabled={loading || initialLoading || !isApprovedSupplier}
            >
              {loading ? 'Verifying…' : 'Verify & Add PIN'}
            </button>

          </div>

          <span className="da-field-help">
            {supplier && !isApprovedSupplier
              ? 'Your supplier account must be approved and active to manage delivery areas.'
              : 'Only add areas your store can consistently serve.'}
          </span>

        </form>

        {error && (
          <div className="da-message da-error" role="alert">
            {error}
          </div>
        )}

        {success && (
          <div className="da-message da-success" role="status">
            {success}
          </div>
        )}

      </div>

      <div className="da-panel">

        <div className="da-list-heading">

          <div>
            <h3>Your delivery coverage</h3>

            <p>
              Customers in active PIN codes may see your
              available products.
            </p>
          </div>

          <span className="da-count-pill">
            {areas.length} {areas.length === 1 ? 'area' : 'areas'}
          </span>

        </div>

        <div className="da-search-wrap">
          <span aria-hidden="true">⌕</span>

          <input
            type="search"
            placeholder="Search PIN code, post office or district"
            value={search}
            onChange={event => setSearch(event.target.value)}
            aria-label="Search delivery areas"
          />
        </div>

        {initialLoading ? (
          <div className="da-empty-state">
            <span>🌿</span>
            <strong>Loading delivery areas...</strong>
            <p>Please wait while we fetch your configured PIN codes.</p>
          </div>
        ) : loadError ? (
          <div className="da-empty-state">
            <span>⚠️</span>
            <strong>Unable to load delivery areas</strong>
            <p>{loadError}</p>
            <button
              type="button"
              className="da-toggle-button"
              onClick={() => {
                setInitialLoading(true)
                setRefreshKey(previous => previous + 1)
              }}
            >
              Try Again
            </button>
          </div>
        ) : filteredAreas.length === 0 ? (

          <div className="da-empty-state">

            <span>📍</span>

            <strong>
              {areas.length === 0
                ? 'No delivery areas added yet'
                : 'No matching areas found'}
            </strong>

            <p>
              {areas.length === 0
                ? 'Verify and add the PIN codes your store is able to deliver to.'
                : 'Try another PIN code, post office or district.'}
            </p>

          </div>

        ) : (

          <div className="da-area-list">

            {filteredAreas.map(area => (

              <article className="da-area-row" key={area.id}>

                <div className="da-area-pin-icon">
                  📍
                </div>

                <div className="da-area-details">

                  <div className="da-area-title">

                    <strong>{area.pincode}</strong>

                    <span
                      className={`da-status ${
                        area.active ? 'is-active' : 'is-paused'
                      }`}
                    >
                      {area.active ? 'Active' : 'Paused'}
                    </span>

                  </div>

                  <p>{area.postOffice}</p>

                  <small>
                    {[area.district, area.state]
                      .filter(Boolean)
                      .join(', ')}
                  </small>

                </div>

                <div className="da-area-actions">

                  <button
                    type="button"
                    className="da-toggle-button"
                    disabled={!isApprovedSupplier || busyId === area.id}
                    onClick={() => toggleArea(area)}
                  >
                    {area.active ? 'Pause' : 'Activate'}
                  </button>

                  <button
                    type="button"
                    className="da-remove-button"
                    disabled={!isApprovedSupplier || busyId === area.id}
                    onClick={() => removeArea(area.id)}
                    aria-label={`Remove PIN ${area.pincode}`}
                  >
                    Remove
                  </button>

                </div>

              </article>

            ))}

          </div>

        )}

      </div>

      <div className="da-info-note">

        <strong>Important</strong>

        <p>
          PIN verification confirms that a postal code exists.
          It does not confirm delivery coverage by itself.
          Keep only locations your store can reliably serve.
        </p>

      </div>

    </section>
  )
}

export default DeliveryAreas
