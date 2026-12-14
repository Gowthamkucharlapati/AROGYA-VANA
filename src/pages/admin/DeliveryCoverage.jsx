import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../services/supabaseClient'
import '../../styles/Admin/DeliveryCoverage.css'

function DeliveryCoverage() {
  const [currentUser, setCurrentUser] = useState(null)
  const [areas, setAreas] = useState([])
  const [watchlist, setWatchlist] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All')
  const [watchPin, setWatchPin] = useState('')
  const [watchLoading, setWatchLoading] = useState(false)
  const [togglingId, setTogglingId] = useState(null)
  const [removingWatchId, setRemovingWatchId] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let isMounted = true

    const loadCoverageData = async () => {
      setLoading(true)
      setLoadError('')

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
          throw new Error('Please sign in as an administrator to manage delivery coverage.')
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
          throw new Error('Administrator authorization is required to manage delivery coverage.')
        }

        const [areasRes, watchlistRes] = await Promise.all([
          supabase
            .from('supplier_delivery_areas')
            .select(
              'id, supplier_id, pincode, post_office, district, state, office_count, is_active, created_at, suppliers(id, business_name)'
            )
            .order('pincode', { ascending: true }),
          supabase
            .from('coverage_watchlist')
            .select('id, pincode, post_office, district, state, notes, created_at')
            .order('created_at', { ascending: false }),
        ])

        if (areasRes.error) {
          throw new Error(areasRes.error.message || 'Unable to load supplier delivery areas.')
        }

        if (watchlistRes.error) {
          throw new Error(watchlistRes.error.message || 'Unable to load coverage watchlist.')
        }

        if (!isMounted) return

        setCurrentUser(user)
        setAreas(
          (areasRes.data || []).map((row) => ({
            id: row.id,
            supplierId: row.supplier_id,
            supplierName: row.suppliers?.business_name || 'Supplier',
            pincode: row.pincode,
            postOffice: row.post_office || '',
            district: row.district || '',
            state: row.state || '',
            officeCount: row.office_count ?? 1,
            active: Boolean(row.is_active),
          }))
        )

        setWatchlist(
          (watchlistRes.data || []).map((row) => ({
            id: row.id,
            pincode: row.pincode,
            postOffice: row.post_office || 'Post office not specified',
            district: row.district || '',
            state: row.state || '',
            notes: row.notes || '',
            addedAt: row.created_at,
          }))
        )
      } catch (err) {
        if (isMounted) {
          setLoadError(err.message || 'Failed to load delivery coverage.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadCoverageData()

    return () => {
      isMounted = false
    }
  }, [refreshKey])

  const activeAreas = areas.filter((area) => area.active)
  const pausedAreas = areas.filter((area) => !area.active)

  const uniquePins = new Set(areas.map((area) => area.pincode))
  const activePins = new Set(activeAreas.map((area) => area.pincode))

  const uncoveredLocations = watchlist.filter(
    (location) => !activePins.has(location.pincode)
  )

  const coveredWatchlist = watchlist.filter((location) =>
    activePins.has(location.pincode)
  )

  const filteredAreas = useMemo(() => {
    const term = search.trim().toLowerCase()

    return areas.filter((area) => {
      const matchesSearch = [
        area.pincode,
        area.postOffice,
        area.district,
        area.state,
        area.supplierName,
      ].some((value) => String(value || '').toLowerCase().includes(term))

      const matchesFilter =
        filter === 'All' ||
        (filter === 'Active' && area.active) ||
        (filter === 'Paused' && !area.active)

      return matchesSearch && matchesFilter
    })
  }, [areas, search, filter])

  const toggleArea = async (area) => {
    setTogglingId(area.id)
    setMessage('')
    setError('')

    try {
      const nextActive = !area.active
      const { error: updateError } = await supabase
        .from('supplier_delivery_areas')
        .update({ is_active: nextActive })
        .eq('id', area.id)

      if (updateError) {
        throw new Error(updateError.message || 'Unable to update delivery area status.')
      }

      setMessage(
        nextActive
          ? `Activated PIN ${area.pincode} for ${area.supplierName}.`
          : `Paused PIN ${area.pincode} for ${area.supplierName}.`
      )
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setError(err.message || 'Failed to update delivery coverage.')
    } finally {
      setTogglingId(null)
    }
  }

  const addWatchPin = async (event) => {
    event.preventDefault()

    setMessage('')
    setError('')

    const code = watchPin.trim()

    if (!/^[1-9][0-9]{5}$/.test(code)) {
      setError('Enter a valid six-digit Indian PIN code.')
      return
    }

    if (watchlist.some((location) => location.pincode === code)) {
      setError('This PIN code is already in your coverage watchlist.')
      return
    }

    setWatchLoading(true)

    try {
      const response = await fetch(
        `https://api.postalpincode.in/pincode/${code}`
      )

      if (!response.ok) {
        throw new Error('PIN lookup failed')
      }

      const result = await response.json()
      const offices = result?.[0]?.PostOffice

      if (
        result?.[0]?.Status !== 'Success' ||
        !Array.isArray(offices) ||
        offices.length === 0
      ) {
        setError('PIN code not found. Please check and try again.')
        return
      }

      const first = offices[0]

      const { error: insertError } = await supabase
        .from('coverage_watchlist')
        .insert({
          pincode: code,
          post_office: first.Name || 'Post office not specified',
          district: first.District || '',
          state: first.State || '',
          created_by: currentUser?.id || null,
        })

      if (insertError) {
        throw new Error(
          insertError.code === '23505'
            ? 'This PIN code is already in the coverage watchlist.'
            : insertError.message || 'Unable to save PIN code to watchlist.'
        )
      }

      setWatchPin('')
      setMessage(`${code} added to the coverage watchlist.`)
      setRefreshKey((prev) => prev + 1)
    } catch (lookupError) {
      setError(
        lookupError.message || 'Unable to verify this PIN code. Check your connection.'
      )
    } finally {
      setWatchLoading(false)
    }
  }

  const removeWatchPin = async (id) => {
    setRemovingWatchId(id)
    setMessage('')
    setError('')

    try {
      const { error: deleteError } = await supabase
        .from('coverage_watchlist')
        .delete()
        .eq('id', id)

      if (deleteError) {
        throw new Error(deleteError.message || 'Unable to remove watchlist PIN.')
      }

      setMessage('Location removed from the coverage watchlist.')
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setError(err.message || 'Failed to remove watchlist entry.')
    } finally {
      setRemovingWatchId(null)
    }
  }

  const suppliers = [
    ...new Map(
      areas.map((area) => [
        area.supplierId,
        {
          id: area.supplierId,
          name: area.supplierName,
          areas: areas.filter((item) => item.supplierId === area.supplierId),
        },
      ])
    ).values(),
  ]

  if (loading && areas.length === 0 && watchlist.length === 0) {
    return (
      <section className="coverage-page">
        <div className="coverage-heading">
          <div>
            <span className="coverage-eyebrow">ADMIN MANAGEMENT</span>
            <h1>Delivery Coverage</h1>
            <p>Loading supplier delivery areas and watchlist...</p>
          </div>
        </div>
        <div className="coverage-panel">
          <div className="coverage-empty">
            <strong>Loading delivery coverage</strong>
            <p>Fetching serviceable PIN codes from Supabase...</p>
          </div>
        </div>
      </section>
    )
  }

  if (loadError) {
    return (
      <section className="coverage-page">
        <div className="coverage-heading">
          <div>
            <span className="coverage-eyebrow">ADMIN MANAGEMENT</span>
            <h1>Delivery Coverage</h1>
            <p>Monitor supplier delivery areas and identify uncovered locations.</p>
          </div>
        </div>
        <div className="coverage-panel">
          <div className="coverage-empty" role="alert">
            <strong>Unable to load delivery coverage</strong>
            <p>{loadError}</p>
            <button
              type="button"
              className="coverage-action-button activate"
              onClick={() => setRefreshKey((prev) => prev + 1)}
            >
              Retry
            </button>
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="coverage-page">
      <div className="coverage-heading">
        <div>
          <span className="coverage-eyebrow">ADMIN MANAGEMENT</span>

          <h1>Delivery Coverage</h1>

          <p>
            Monitor supplier delivery areas and identify locations without
            active delivery coverage.
          </p>
        </div>

        <div className="coverage-heading-badge">
          <span>⌖</span>
          <div>
            <strong>{suppliers.length}</strong>
            <small>Suppliers tracked</small>
          </div>
        </div>
      </div>

      {/* OVERVIEW */}
      <div className="coverage-stats-grid">
        <article className="coverage-stat-card">
          <div className="coverage-stat-icon">⌖</div>
          <div>
            <span>Total PIN codes</span>
            <strong>{uniquePins.size}</strong>
            <small>Across supplier areas</small>
          </div>
        </article>

        <article className="coverage-stat-card">
          <div className="coverage-stat-icon coverage-green">✓</div>
          <div>
            <span>Active supplier areas</span>
            <strong>{activeAreas.length}</strong>
            <small>Currently enabled</small>
          </div>
        </article>

        <article className="coverage-stat-card">
          <div className="coverage-stat-icon coverage-orange">Ⅱ</div>
          <div>
            <span>Paused supplier areas</span>
            <strong>{pausedAreas.length}</strong>
            <small>Currently disabled</small>
          </div>
        </article>

        <article className="coverage-stat-card">
          <div className="coverage-stat-icon coverage-red">!</div>
          <div>
            <span>Uncovered locations</span>
            <strong>{uncoveredLocations.length}</strong>
            <small>From Admin watchlist</small>
          </div>
        </article>
      </div>

      {/* COVERAGE STATUS */}
      <div className="coverage-panel">
        <div className="coverage-panel-heading">
          <div>
            <h2>Coverage Status</h2>
            <p>Summary of locations maintained in the Admin watchlist.</p>
          </div>
        </div>

        <div className="coverage-status-grid">
          <div className="coverage-status-item">
            <span className="coverage-status-dot is-covered"></span>
            <div>
              <strong>{coveredWatchlist.length}</strong>
              <small>Watchlist locations covered</small>
            </div>
          </div>

          <div className="coverage-status-item">
            <span className="coverage-status-dot is-uncovered"></span>
            <div>
              <strong>{uncoveredLocations.length}</strong>
              <small>Watchlist locations uncovered</small>
            </div>
          </div>

          <div className="coverage-status-item">
            <span className="coverage-status-dot is-paused-dot"></span>
            <div>
              <strong>{pausedAreas.length}</strong>
              <small>Paused supplier areas</small>
            </div>
          </div>
        </div>
      </div>

      {/* SUPPLIER SUMMARY */}
      <div className="coverage-panel">
        <div className="coverage-panel-heading">
          <div>
            <h2>Supplier Coverage</h2>
            <p>Delivery coverage grouped by supplier.</p>
          </div>

          <span className="coverage-count">{suppliers.length} suppliers</span>
        </div>

        {suppliers.length === 0 ? (
          <div className="coverage-empty">
            <span>⌖</span>
            <strong>No supplier coverage available</strong>
            <p>Delivery areas added by suppliers will appear here.</p>
          </div>
        ) : (
          <div className="coverage-supplier-grid">
            {suppliers.map((supplier) => {
              const active = supplier.areas.filter((area) => area.active).length
              const paused = supplier.areas.length - active

              return (
                <article className="coverage-supplier-card" key={supplier.id}>
                  <div className="coverage-supplier-top">
                    <div className="coverage-supplier-avatar">
                      {supplier.name.charAt(0).toUpperCase()}
                    </div>

                    <div>
                      <strong>{supplier.name}</strong>
                      <small>Supplier coverage</small>
                    </div>
                  </div>

                  <div className="coverage-supplier-numbers">
                    <div>
                      <strong>{supplier.areas.length}</strong>
                      <span>Total PINs</span>
                    </div>

                    <div>
                      <strong>{active}</strong>
                      <span>Active</span>
                    </div>

                    <div>
                      <strong>{paused}</strong>
                      <span>Paused</span>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>

      {/* ALL SUPPLIER AREAS */}
      <div className="coverage-panel">
        <div className="coverage-panel-heading">
          <div>
            <h2>All Delivery Areas</h2>
            <p>Search and manage delivery coverage across suppliers.</p>
          </div>

          <span className="coverage-count">{areas.length} records</span>
        </div>

        <div className="coverage-toolbar">
          <div className="coverage-search">
            <span>⌕</span>
            <input
              type="search"
              placeholder="Search PIN, supplier, post office or district"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            aria-label="Filter delivery areas"
          >
            <option value="All">All areas</option>
            <option value="Active">Active</option>
            <option value="Paused">Paused</option>
          </select>
        </div>

        {message && (
          <div className="coverage-message success" role="status">
            {message}
          </div>
        )}

        {error && (
          <div className="coverage-message error" role="alert">
            {error}
          </div>
        )}

        {filteredAreas.length === 0 ? (
          <div className="coverage-empty">
            <span>⌕</span>
            <strong>
              {areas.length === 0
                ? 'No delivery areas have been added yet'
                : 'No matching delivery areas'}
            </strong>
            <p>
              {areas.length === 0
                ? 'Supplier delivery areas will appear here once added.'
                : 'Try changing your search or filter.'}
            </p>
          </div>
        ) : (
          <div className="coverage-table-wrap">
            <table className="coverage-table">
              <thead>
                <tr>
                  <th>PIN Code</th>
                  <th>Post Office</th>
                  <th>District / State</th>
                  <th>Supplier</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                {filteredAreas.map((area) => (
                  <tr key={area.id}>
                    <td>
                      <strong>{area.pincode}</strong>
                    </td>

                    <td>{area.postOffice || '—'}</td>

                    <td>
                      <span>
                        {[area.district, area.state]
                          .filter(Boolean)
                          .join(', ') || '—'}
                      </span>
                    </td>

                    <td>{area.supplierName}</td>

                    <td>
                      <span
                        className={`coverage-status-pill ${
                          area.active ? 'active' : 'paused'
                        }`}
                      >
                        {area.active ? 'Active' : 'Paused'}
                      </span>
                    </td>

                    <td>
                      <button
                        type="button"
                        className={`coverage-action-button ${
                          area.active ? 'pause' : 'activate'
                        }`}
                        disabled={togglingId === area.id}
                        onClick={() => toggleArea(area)}
                      >
                        {togglingId === area.id
                          ? 'Updating...'
                          : area.active
                            ? 'Pause'
                            : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* UNCOVERED LOCATIONS */}
      <div className="coverage-panel">
        <div className="coverage-panel-heading">
          <div>
            <h2>Uncovered Locations</h2>
            <p>
              Maintain PIN codes that AROGYA VANA should be able to serve.
            </p>
          </div>

          <span className="coverage-count">
            {uncoveredLocations.length} uncovered
          </span>
        </div>

        <form className="coverage-watch-form" onSubmit={addWatchPin}>
          <div>
            <label htmlFor="coverage-watch-pin">
              Add a location to monitor
            </label>

            <input
              id="coverage-watch-pin"
              type="text"
              inputMode="numeric"
              maxLength={6}
              placeholder="Enter 6-digit PIN code"
              value={watchPin}
              onChange={(event) =>
                setWatchPin(
                  event.target.value.replace(/\D/g, '').slice(0, 6)
                )
              }
            />
          </div>

          <button type="submit" disabled={watchLoading}>
            {watchLoading ? 'Verifying…' : '+ Add PIN code'}
          </button>
        </form>

        {uncoveredLocations.length === 0 ? (
          <div className="coverage-empty compact">
            <strong>No uncovered locations in the watchlist</strong>
            <p>
              Add PIN codes above to monitor whether suppliers serve them.
            </p>
          </div>
        ) : (
          <div className="coverage-watch-list">
            {uncoveredLocations.map((location) => (
              <div className="coverage-watch-row" key={location.id}>
                <div>
                  <strong>{location.pincode}</strong>
                  <span>{location.postOffice}</span>
                  <small>
                    {[location.district, location.state]
                      .filter(Boolean)
                      .join(', ')}
                  </small>
                </div>

                <div className="coverage-watch-actions">
                  <span className="coverage-status-pill uncovered">
                    Uncovered
                  </span>

                  <button
                    type="button"
                    disabled={removingWatchId === location.id}
                    onClick={() => removeWatchPin(location.id)}
                  >
                    {removingWatchId === location.id ? 'Removing...' : 'Remove'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

export default DeliveryCoverage
