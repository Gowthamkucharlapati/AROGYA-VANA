import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../services/supabaseClient'

function Categories() {
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)

  const [form, setForm] = useState({
    name: '',
    description: '',
    image_url: '',
  })

  const [saving, setSaving] = useState(false)
  const [togglingId, setTogglingId] = useState(null)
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

    const loadCategories = async () => {
      setLoading(true)
      setLoadError('')

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
          throw new Error('Please sign in as an administrator to manage categories.')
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
          throw new Error('Administrator authorization is required to manage categories.')
        }

        const [catRes, prodRes] = await Promise.all([
          supabase
            .from('categories')
            .select('id, name, description, image_url, is_active, created_at')
            .order('name', { ascending: true }),
          supabase.from('products').select('category_id'),
        ])

        if (catRes.error) {
          throw new Error(catRes.error.message || 'Unable to load categories.')
        }

        const countMap = (prodRes.data || []).reduce((acc, row) => {
          if (row.category_id) {
            acc[row.category_id] = (acc[row.category_id] || 0) + 1
          }
          return acc
        }, {})

        const enriched = (catRes.data || []).map((cat) => ({
          id: cat.id,
          name: cat.name,
          description: cat.description || '',
          image: cat.image_url || '',
          active: Boolean(cat.is_active),
          productCount: countMap[cat.id] || 0,
        }))

        if (isMounted) {
          setCategories(enriched)
        }
      } catch (err) {
        if (isMounted) {
          setLoadError(err.message || 'Failed to load categories.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadCategories()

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

  const filteredCategories = categories.filter((category) => {
    const query = search.trim().toLowerCase()
    const matchesSearch =
      !query ||
      `${category.name} ${category.description} ${category.id}`
        .toLowerCase()
        .includes(query)

    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'active' && category.active) ||
      (statusFilter === 'inactive' && !category.active)

    return matchesSearch && matchesStatus
  })

  const activeCount = categories.filter((category) => category.active).length

  const openAddForm = () => {
    setEditingId(null)
    setForm({ name: '', description: '', image_url: '' })
    setFormError('')
    setShowForm(true)
  }

  const openEditForm = (category) => {
    setEditingId(category.id)
    setForm({
      name: category.name,
      description: category.description,
      image_url: category.image,
    })
    setFormError('')
    setShowForm(true)
  }

  const handleInputChange = (e) => {
    const { name, value } = e.target
    setForm((previous) => ({
      ...previous,
      [name]: value,
    }))
  }

  const saveCategory = async (e) => {
    e.preventDefault()

    const trimmedName = form.name.trim()
    const trimmedDescription = form.description.trim()
    const trimmedImage = form.image_url.trim()

    if (!trimmedName) {
      setFormError('Category name is required.')
      return
    }

    const duplicate = categories.some(
      (category) =>
        category.name.toLowerCase() === trimmedName.toLowerCase() &&
        category.id !== editingId
    )

    if (duplicate) {
      setFormError('A category with this name already exists.')
      return
    }

    setSaving(true)
    setFormError('')
    setActionError('')

    try {
      if (editingId) {
        const { error } = await supabase
          .from('categories')
          .update({
            name: trimmedName,
            description: trimmedDescription || null,
            image_url: trimmedImage || null,
          })
          .eq('id', editingId)

        if (error) {
          throw new Error(
            error.code === '23505'
              ? 'A category with this name already exists.'
              : error.message || 'Unable to update category.'
          )
        }

        showToast(`Category "${trimmedName}" updated.`)
      } else {
        const { error } = await supabase.from('categories').insert({
          name: trimmedName,
          description: trimmedDescription || null,
          image_url: trimmedImage || null,
          is_active: true,
        })

        if (error) {
          throw new Error(
            error.code === '23505'
              ? 'A category with this name already exists.'
              : error.message || 'Unable to create category.'
          )
        }

        showToast(`Category "${trimmedName}" created.`)
      }

      setShowForm(false)
      setEditingId(null)
      setForm({ name: '', description: '', image_url: '' })
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setFormError(err.message || 'Failed to save category.')
    } finally {
      setSaving(false)
    }
  }

  const toggleCategoryStatus = async (category) => {
    setTogglingId(category.id)
    setActionError('')
    setActionMessage('')

    try {
      const nextActive = !category.active
      const { error } = await supabase
        .from('categories')
        .update({ is_active: nextActive })
        .eq('id', category.id)

      if (error) {
        throw new Error(error.message || 'Unable to update category status.')
      }

      showToast(
        `Category "${category.name}" ${nextActive ? 'activated' : 'deactivated'}.`
      )
      setRefreshKey((prev) => prev + 1)
    } catch (err) {
      setActionError(err.message || 'Failed to update category status.')
    } finally {
      setTogglingId(null)
    }
  }

  if (loading && categories.length === 0) {
    return (
      <div className="page-container categories-page">
        <div className="categories-heading">
          <div>
            <h1>Categories Management</h1>
            <p>Loading product categories...</p>
          </div>
        </div>
        <section className="categories-list-section">
          <p className="categories-empty">Fetching categories from database...</p>
        </section>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="page-container categories-page">
        <div className="categories-heading">
          <div>
            <h1>Categories Management</h1>
            <p>Organise and manage product categories in AROGYA VANA.</p>
          </div>
        </div>
        <section className="categories-list-section">
          <p className="categories-empty" role="alert">
            {loadError}
          </p>
          <button
            type="button"
            className="categories-save-button"
            onClick={() => setRefreshKey((prev) => prev + 1)}
          >
            Retry
          </button>
        </section>
      </div>
    )
  }

  return (
    <div className="page-container categories-page">
      <div className="categories-heading">
        <div>
          <h1>Categories Management</h1>
          <p>Organise and manage product categories in AROGYA VANA.</p>
        </div>

        <button
          type="button"
          className="categories-add-button"
          onClick={openAddForm}
        >
          + Add Category
        </button>
      </div>

      <section className="categories-summary">
        <div className="categories-summary-card">
          <span>Total Categories</span>
          <h2>{categories.length}</h2>
        </div>

        <div className="categories-summary-card">
          <span>Active Categories</span>
          <h2>{activeCount}</h2>
        </div>

        <div className="categories-summary-card">
          <span>Inactive Categories</span>
          <h2>{categories.length - activeCount}</h2>
        </div>
      </section>

      {actionMessage && (
        <p
          className="category-status active"
          style={{ display: 'inline-block', marginBottom: '14px' }}
          role="status"
        >
          {actionMessage}
        </p>
      )}

      {actionError && (
        <p
          className="category-status inactive"
          style={{ display: 'inline-block', marginBottom: '14px' }}
          role="alert"
        >
          {actionError}
        </p>
      )}

      {showForm && (
        <section className="categories-form-section">
          <h2>{editingId ? 'Edit Category' : 'Add New Category'}</h2>

          <form onSubmit={saveCategory} className="categories-form">
            <label htmlFor="category-name">Category Name</label>
            <input
              id="category-name"
              type="text"
              name="name"
              placeholder="Enter category name"
              value={form.name}
              onChange={handleInputChange}
              disabled={saving}
              required
            />

            <label htmlFor="category-description">Description</label>
            <textarea
              id="category-description"
              name="description"
              placeholder="Enter category description"
              value={form.description}
              onChange={handleInputChange}
              rows="3"
              disabled={saving}
            />

            <label htmlFor="category-image">Image URL (optional)</label>
            <input
              id="category-image"
              type="url"
              name="image_url"
              placeholder="https://..."
              value={form.image_url}
              onChange={handleInputChange}
              disabled={saving}
            />

            {formError && (
              <p style={{ color: '#a33b32', fontSize: '13px' }} role="alert">
                {formError}
              </p>
            )}

            <div className="categories-form-actions">
              <button
                type="submit"
                className="categories-save-button"
                disabled={saving}
              >
                {saving
                  ? 'Saving...'
                  : editingId
                    ? 'Save Changes'
                    : 'Create Category'}
              </button>

              <button
                type="button"
                className="categories-cancel-button"
                disabled={saving}
                onClick={() => {
                  setShowForm(false)
                  setEditingId(null)
                  setFormError('')
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="categories-list-section">
        <div className="categories-list-heading">
          <div>
            <h2>All Categories</h2>
            <p>Browse and manage your marketplace categories.</p>
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="categories-search"
              placeholder="Search categories..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search categories"
            />
            <select
              className="categories-search"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter categories by status"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </div>

        {filteredCategories.length === 0 ? (
          <p className="categories-empty">
            {categories.length === 0
              ? 'No categories created yet.'
              : 'No categories match your search or status filter.'}
          </p>
        ) : (
          <div className="categories-grid">
            {filteredCategories.map((category) => (
              <article className="category-admin-card" key={category.id}>
                <div className="category-admin-image">
                  {category.image ? (
                    <img
                      src={category.image}
                      alt={category.name}
                      onError={(e) => {
                        e.currentTarget.style.display = 'none'
                      }}
                    />
                  ) : (
                    <div className="category-image-placeholder">
                      {category.name.charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>

                <div className="category-admin-content">
                  <div className="category-admin-title">
                    <div>
                      <h3>{category.name}</h3>
                      <span>{category.id}</span>
                    </div>

                    <span
                      className={`category-status ${
                        category.active ? 'active' : 'inactive'
                      }`}
                    >
                      {category.active ? 'Active' : 'Inactive'}
                    </span>
                  </div>

                  <p className="category-admin-description">
                    {category.description || 'No description provided'}
                  </p>

                  <div className="category-admin-meta">
                    <span>{category.productCount} Products</span>
                  </div>

                  <div className="category-admin-actions">
                    <button
                      type="button"
                      className="category-edit-button"
                      onClick={() => openEditForm(category)}
                    >
                      Edit Category
                    </button>

                    <button
                      type="button"
                      className={
                        category.active
                          ? 'category-deactivate-button'
                          : 'category-activate-button'
                      }
                      disabled={togglingId === category.id}
                      onClick={() => toggleCategoryStatus(category)}
                    >
                      {togglingId === category.id
                        ? 'Updating...'
                        : category.active
                          ? 'Deactivate'
                          : 'Activate'}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

export default Categories
