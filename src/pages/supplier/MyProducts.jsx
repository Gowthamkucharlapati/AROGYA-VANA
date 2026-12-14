import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../../services/supabaseClient'
import '../../styles/Supplier/MyProducts.css'

const PRODUCT_IMAGES_BUCKET = 'product-images'
const MAX_PRODUCT_IMAGES = 3
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

// =========================================
// CUSTOM DROPDOWN
// =========================================

function CustomDropdown({
  value,
  options,
  onChange,
  placeholder = 'Select an option',
  className = ''
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [position, setPosition] = useState(null)

  const dropdownRef = useRef(null)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)

  const selectedOption = options.find(
    option => option.value === value
  )

  const updatePosition = () => {
    if (!triggerRef.current || !menuRef.current) return

    const rect = triggerRef.current.getBoundingClientRect()
    const menuHeight = Math.min(
      menuRef.current.scrollHeight,
      210
    )

    const spaceBelow = window.innerHeight - rect.bottom
    const spaceAbove = rect.top

    const openUp =
      spaceBelow < menuHeight + 12 &&
      spaceAbove > spaceBelow

    const top = openUp
      ? Math.max(8, rect.top - menuHeight - 6)
      : Math.min(
          window.innerHeight - menuHeight - 8,
          rect.bottom + 6
        )

    setPosition({
      top,
      left: rect.left,
      width: rect.width,
      maxHeight: Math.max(
        100,
        openUp ? spaceAbove - 12 : spaceBelow - 12
      )
    })
  }

  useEffect(() => {
    if (!isOpen) return

    const handleOutsideClick = event => {
      if (
        dropdownRef.current?.contains(event.target) ||
        menuRef.current?.contains(event.target)
      ) {
        return
      }

      setIsOpen(false)
    }

    const handleEscape = event => {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }

    const handleScroll = () => {
      updatePosition()
    }

    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('touchstart', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)
    window.addEventListener('resize', handleScroll, true)
    window.addEventListener('scroll', handleScroll, true)

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('touchstart', handleOutsideClick)
      document.removeEventListener('keydown', handleEscape)
      window.removeEventListener('resize', handleScroll, true)
      window.removeEventListener('scroll', handleScroll, true)
    }
  }, [isOpen])

  useEffect(() => {
    if (isOpen) {
      requestAnimationFrame(updatePosition)
    }
  }, [isOpen])

  const toggleDropdown = () => {
    if (!isOpen) {
      setPosition(null)
    }

    setIsOpen(previous => !previous)
  }

  return (
    <div
      className={`supplier-custom-dropdown ${className}`}
      ref={dropdownRef}
    >
      <button
        ref={triggerRef}
        type="button"
        className={`supplier-custom-dropdown-trigger ${
          isOpen ? 'open' : ''
        }`}
        onClick={toggleDropdown}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        <span>
          {selectedOption?.label || placeholder}
        </span>

        <span className="supplier-custom-dropdown-arrow">
          ⌄
        </span>
      </button>

      {isOpen && createPortal(
        <div
          ref={menuRef}
          className="supplier-custom-dropdown-menu"
          role="listbox"
          style={{
            position: 'fixed',
            top: position?.top ?? 0,
            left: position?.left ?? 0,
            width: position?.width ?? 0,
            maxHeight: position?.maxHeight ?? 210,
            visibility: position ? 'visible' : 'hidden'
          }}
        >
          {options.map(option => (
            <button
              type="button"
              key={option.value}
              className={`supplier-custom-dropdown-option ${
                value === option.value ? 'selected' : ''
              }`}
              role="option"
              aria-selected={value === option.value}
              onClick={() => {
                onChange(option.value)
                setIsOpen(false)
              }}
            >
              {option.label}

              {value === option.value && (
                <span>✓</span>
              )}
            </button>
          ))}
        </div>,
        document.body
      )}
    </div>
  )
}

function getStoragePathFromUrl(url) {
  if (!url || typeof url !== 'string') return null
  const marker = `/object/public/${PRODUCT_IMAGES_BUCKET}/`
  const index = url.indexOf(marker)
  if (index === -1) return null
  return decodeURIComponent(url.slice(index + marker.length))
}

function sanitizeFileName(name) {
  return String(name || 'product-image')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '-')
}

const emptyForm = {
  name: '',
  categoryId: '',
  price: '',
  unit: 'kg',
  stock: '',
  description: ''
}

// =========================================
// MY PRODUCTS COMPONENT
// =========================================

function MyProducts() {
  const [supplier, setSupplier] = useState(null)
  const [userId, setUserId] = useState('')
  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All')

  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)

  const [imagePreviews, setImagePreviews] = useState([])
  const [removedStoragePaths, setRemovedStoragePaths] = useState([])

  const fileInputRef = useRef(null)
  const [form, setForm] = useState(emptyForm)

  // =========================================
  // FETCH SUPPLIER, CATEGORIES & PRODUCTS
  // =========================================

  useEffect(() => {
    let isMounted = true

    const loadProductsData = async () => {
      try {
        const {
          data: { user },
          error: authError
        } = await supabase.auth.getUser()

        if (authError) throw authError

        if (!user) {
          if (isMounted) {
            setLoadError('Please sign in to manage your products.')
            setProducts([])
          }
          return
        }

        const [supplierResult, categoriesResult] = await Promise.all([
          supabase
            .from('suppliers')
            .select('id, business_name, status, is_active')
            .eq('user_id', user.id)
            .maybeSingle(),

          supabase
            .from('categories')
            .select('id, name')
            .eq('is_active', true)
            .order('name')
        ])

        if (supplierResult.error) throw supplierResult.error
        if (categoriesResult.error) throw categoriesResult.error

        if (!supplierResult.data) {
          if (isMounted) {
            setSupplier(null)
            setCategories(categoriesResult.data || [])
            setProducts([])
            setLoadError('No supplier store profile was found for this account.')
          }
          return
        }

        const { data: productsData, error: productsError } = await supabase
          .from('products')
          .select(`
            id,
            supplier_id,
            category_id,
            name,
            description,
            price,
            old_price,
            unit,
            stock_quantity,
            low_stock_threshold,
            images,
            status,
            moderation_status,
            moderation_note,
            created_at
          `)
          .eq('supplier_id', supplierResult.data.id)
          .order('created_at', { ascending: false })

        if (productsError) throw productsError

        const categoryMap = Object.fromEntries(
          (categoriesResult.data || []).map(category => [
            category.id,
            category.name
          ])
        )

        const mappedProducts = (productsData || []).map(item => ({
          id: item.id,
          name: item.name,
          categoryId: item.category_id || '',
          category: categoryMap[item.category_id] || 'Uncategorized',
          price: Number(item.price || 0),
          unit: item.unit || 'kg',
          stock: Number(item.stock_quantity ?? 0),
          description: item.description || '',
          status: item.status || 'draft',
          moderationStatus: item.moderation_status || 'pending',
          moderationNote: item.moderation_note || '',
          images: (Array.isArray(item.images) ? item.images : [])
            .filter(Boolean)
            .map((url, index) => ({
              name: `Image ${index + 1}`,
              url,
              isExisting: true
            }))
        }))

        if (isMounted) {
          setUserId(user.id)
          setSupplier(supplierResult.data)
          setCategories(categoriesResult.data || [])
          setProducts(mappedProducts)
          setLoadError('')
        }
      } catch (error) {
        console.error('Supplier products loading error:', error)
        if (isMounted) {
          setLoadError(error.message || 'Unable to load your products.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadProductsData()

    return () => {
      isMounted = false
    }
  }, [refreshKey])

  // =========================================
  // PRODUCT STATUS
  // =========================================

  const getProductStatus = product => {
    if (product.status === 'draft') {
      return 'Draft'
    }

    if (product.moderationStatus === 'rejected') {
      return 'Rejected'
    }

    if (product.moderationStatus === 'suspended') {
      return 'Suspended'
    }

    if (product.moderationStatus === 'pending') {
      return 'Pending Approval'
    }

    if (Number(product.stock) === 0) {
      return 'Out of Stock'
    }

    return 'Approved'
  }

  const getStatusClass = statusLabel => {
    if (statusLabel === 'Draft' || statusLabel === 'Pending Approval') {
      return 'draft'
    }

    if (
      statusLabel === 'Out of Stock' ||
      statusLabel === 'Rejected' ||
      statusLabel === 'Suspended'
    ) {
      return 'out-of-stock'
    }

    return 'approved'
  }

  // =========================================
  // SUMMARY COUNTS
  // =========================================

  const publishedCount = products.filter(
    product => product.status === 'published'
  ).length

  const draftCount = products.filter(
    product => product.status === 'draft'
  ).length

  const outOfStockCount = products.filter(
    product => Number(product.stock) === 0
  ).length

  // =========================================
  // PRODUCT FILTERING
  // =========================================

  const filteredProducts = products.filter(product => {
    const matchesSearch =
      product.name.toLowerCase().includes(search.toLowerCase()) ||
      product.category.toLowerCase().includes(search.toLowerCase())

    const displayStatus = getProductStatus(product)

    const matchesFilter =
      filter === 'All' ||
      (filter === 'Published' && product.status === 'published') ||
      (filter === 'Draft' && product.status === 'draft') ||
      (filter === 'Out of Stock' && Number(product.stock) === 0) ||
      displayStatus === filter

    return matchesSearch && matchesFilter
  })

  // =========================================
  // FORM HANDLING
  // =========================================

  const handleInputChange = event => {
    const { name, value } = event.target

    setForm(previous => ({
      ...previous,
      [name]: value
    }))
    setFormError('')
  }

  const revokeBlobPreviews = previews => {
    previews.forEach(item => {
      if (item?.url?.startsWith('blob:')) {
        URL.revokeObjectURL(item.url)
      }
    })
  }

  const openAddForm = () => {
    setEditingId(null)
    setForm(emptyForm)
    setImagePreviews([])
    setRemovedStoragePaths([])
    setFormError('')
    setShowForm(true)
  }

  const openEditForm = product => {
    setEditingId(product.id)

    setForm({
      name: product.name,
      categoryId: product.categoryId,
      price: String(product.price),
      unit: product.unit,
      stock: String(product.stock),
      description: product.description
    })

    setImagePreviews(product.images || [])
    setRemovedStoragePaths([])
    setFormError('')
    setShowForm(true)
  }

  // =========================================
  // IMAGE HANDLING
  // =========================================

  const handleImageChange = event => {
    const files = Array.from(event.target.files || [])
    setFormError('')

    const remainingSlots = MAX_PRODUCT_IMAGES - imagePreviews.length
    const selectedFiles = files.slice(0, remainingSlots)

    const validPreviews = []

    for (const file of selectedFiles) {
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        setFormError('Only JPEG, PNG, and WebP images are supported.')
        continue
      }

      if (file.size > MAX_IMAGE_BYTES) {
        setFormError('Each image must be 5 MB or smaller.')
        continue
      }

      validPreviews.push({
        name: file.name,
        url: URL.createObjectURL(file),
        file,
        isExisting: false
      })
    }

    if (validPreviews.length > 0) {
      setImagePreviews(previous => [...previous, ...validPreviews])
    }

    event.target.value = ''
  }

  const removeImage = index => {
    setImagePreviews(previous => {
      const imageToRemove = previous[index]

      if (imageToRemove?.url?.startsWith('blob:')) {
        URL.revokeObjectURL(imageToRemove.url)
      } else if (imageToRemove?.isExisting) {
        const storagePath = getStoragePathFromUrl(imageToRemove.url)
        if (storagePath && storagePath.startsWith(`${userId}/`)) {
          setRemovedStoragePaths(paths => [...paths, storagePath])
        }
      }

      return previous.filter((_, imageIndex) => imageIndex !== index)
    })
  }

  // =========================================
  // SAVE PRODUCT
  // =========================================

  const saveProduct = async targetStatus => {
    if (saving || !supplier) return

    setFormError('')

    if (
      !form.name.trim() ||
      !form.categoryId ||
      form.price === '' ||
      form.stock === ''
    ) {
      setFormError('Please fill in all required fields.')
      return
    }

    const price = Number(form.price)
    const stock = Number(form.stock)

    if (
      !Number.isFinite(price) ||
      price <= 0 ||
      !Number.isInteger(stock) ||
      stock < 0
    ) {
      setFormError('Enter a valid price (> 0) and whole-number stock quantity (>= 0).')
      return
    }

    const hasNewFiles = imagePreviews.some(item => Boolean(item.file))
    if (
      hasNewFiles &&
      (supplier.status !== 'approved' || !supplier.is_active)
    ) {
      setFormError(
        'Your supplier account must be approved and active before uploading product images.'
      )
      return
    }

    setSaving(true)

    try {
      const finalImageUrls = []

      for (const item of imagePreviews.slice(0, MAX_PRODUCT_IMAGES)) {
        if (item.file) {
          const storagePath = `${userId}/${Date.now()}-${sanitizeFileName(item.file.name)}`
          const { error: uploadError } = await supabase.storage
            .from(PRODUCT_IMAGES_BUCKET)
            .upload(storagePath, item.file, {
              contentType: item.file.type,
              upsert: false
            })

          if (uploadError) throw uploadError

          const { data: publicUrlData } = supabase.storage
            .from(PRODUCT_IMAGES_BUCKET)
            .getPublicUrl(storagePath)

          finalImageUrls.push(publicUrlData.publicUrl)
        } else if (item.url) {
          finalImageUrls.push(item.url)
        }
      }

      // Note: moderation_status & moderation_note are intentionally omitted
      // so the database trigger sets 'pending' on INSERT and preserves admin moderation on UPDATE.
      const dbPayload = {
        category_id: form.categoryId,
        name: form.name.trim(),
        description: form.description.trim() || null,
        price,
        unit: form.unit,
        stock_quantity: stock,
        images: finalImageUrls,
        status: targetStatus
      }

      if (editingId !== null) {
        const { error: updateError } = await supabase
          .from('products')
          .update(dbPayload)
          .eq('id', editingId)
          .eq('supplier_id', supplier.id)

        if (updateError) throw updateError
      } else {
        const { error: insertError } = await supabase
          .from('products')
          .insert({
            ...dbPayload,
            supplier_id: supplier.id
          })

        if (insertError) throw insertError
      }

      if (removedStoragePaths.length > 0) {
        await supabase.storage
          .from(PRODUCT_IMAGES_BUCKET)
          .remove(removedStoragePaths)
          .catch(() => {})
      }

      revokeBlobPreviews(imagePreviews)
      setShowForm(false)
      setEditingId(null)
      setForm(emptyForm)
      setImagePreviews([])
      setRemovedStoragePaths([])
      setLoading(true)
      setRefreshKey(previous => previous + 1)
    } catch (error) {
      console.error('Save product error:', error)
      setFormError(error.message || 'Unable to save product.')
    } finally {
      setSaving(false)
    }
  }

  // =========================================
  // DELETE PRODUCT
  // =========================================

  const deleteProduct = async product => {
    if (!supplier) return

    const confirmed = window.confirm(
      `Are you sure you want to delete "${product.name}"?`
    )

    if (!confirmed) return

    try {
      const { error: deleteError } = await supabase
        .from('products')
        .delete()
        .eq('id', product.id)
        .eq('supplier_id', supplier.id)

      if (deleteError) throw deleteError

      const ownedPaths = (product.images || [])
        .map(img => getStoragePathFromUrl(img.url))
        .filter(path => path && path.startsWith(`${userId}/`))

      if (ownedPaths.length > 0) {
        await supabase.storage
          .from(PRODUCT_IMAGES_BUCKET)
          .remove(ownedPaths)
          .catch(() => {})
      }

      setProducts(previous =>
        previous.filter(item => item.id !== product.id)
      )
    } catch (error) {
      console.error('Delete product error:', error)
      setLoadError(error.message || 'Unable to delete product.')
    }
  }

  // =========================================
  // CLOSE MODAL
  // =========================================

  const closeForm = () => {
    if (saving) return
    revokeBlobPreviews(imagePreviews)
    setShowForm(false)
    setEditingId(null)
    setForm(emptyForm)
    setImagePreviews([])
    setRemovedStoragePaths([])
    setFormError('')
  }

  // =========================================
  // RENDER
  // =========================================

  return (
    <div className="supplier-products-page">

      {/* PAGE HEADER */}

      <section className="supplier-products-heading">

        <div>
          <span className="supplier-page-label">
            STORE MANAGEMENT
          </span>

          <h2>My Products</h2>

          <p>
            Add, publish and manage the products available in your store.
          </p>
        </div>

        <button
          className="supplier-add-product-button"
          onClick={openAddForm}
          disabled={loading || !supplier}
        >
          ＋ Add New Product
        </button>

      </section>

      {/* SUMMARY CARDS */}

      <section className="supplier-product-summary">

        <div className="supplier-product-stat">
          <span>Total Products</span>
          <strong>{products.length}</strong>
        </div>

        <div className="supplier-product-stat">
          <span>Published</span>
          <strong>{publishedCount}</strong>
        </div>

        <div className="supplier-product-stat">
          <span>Drafts</span>
          <strong>{draftCount}</strong>
        </div>

        <div className="supplier-product-stat">
          <span>Out of Stock</span>
          <strong>{outOfStockCount}</strong>
        </div>

      </section>

      {/* PRODUCT CATALOGUE */}

      <section className="supplier-products-panel">

        <div className="supplier-products-toolbar">

          <div>
            <h3>Product Catalogue</h3>
            <p>
              Manage your listed products and availability.
            </p>
          </div>

          <div className="supplier-product-controls">

            <input
              type="search"
              placeholder="Search products..."
              value={search}
              onChange={event => setSearch(event.target.value)}
            />

            <CustomDropdown
              className="supplier-filter-dropdown"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'All', label: 'All Products' },
                { value: 'Published', label: 'Published' },
                { value: 'Draft', label: 'Drafts' },
                { value: 'Pending Approval', label: 'Pending Approval' },
                { value: 'Approved', label: 'Approved' },
                { value: 'Rejected', label: 'Rejected' },
                { value: 'Out of Stock', label: 'Out of Stock' }
              ]}
            />

          </div>

        </div>

        {/* LOADING / ERROR / PRODUCT CARDS */}

        {loading ? (
          <div className="supplier-products-empty">
            <span>🌿</span>
            <h4>Loading your products...</h4>
            <p>Please wait while we fetch your product catalogue.</p>
          </div>
        ) : loadError ? (
          <div className="supplier-products-empty">
            <span>⚠️</span>
            <h4>Unable to load products</h4>
            <p>{loadError}</p>
            <button
              type="button"
              className="supplier-products-edit-button"
              onClick={() => {
                setLoading(true)
                setRefreshKey(previous => previous + 1)
              }}
            >
              Try Again
            </button>
          </div>
        ) : filteredProducts.length > 0 ? (
          <div className="supplier-products-card-grid">
            {filteredProducts.map(product => {
              const displayStatus = getProductStatus(product)
              const statusClass = getStatusClass(displayStatus)

              return (
                <article
                  className="supplier-products-product-card"
                  key={product.id}
                >
                  <div className="supplier-products-card-image">

                    {product.images?.[0]?.url ? (
                      <img
                        src={product.images[0].url}
                        alt={product.name}
                        loading="lazy"
                      />
                    ) : (
                      <div className="supplier-products-image-placeholder">
                        🥬
                      </div>
                    )}

                    <span
                      className={`supplier-products-image-badge ${statusClass}`}
                    >
                      {displayStatus}
                    </span>

                  </div>

                  <div className="supplier-products-card-details">

                    <span className="supplier-products-card-category">
                      {product.category}
                    </span>

                    <h4>{product.name}</h4>

                    <div className="supplier-products-card-pricing">
                      <strong>
                        ₹{Number(product.price).toLocaleString('en-IN')}
                      </strong>

                      <span> / {product.unit}</span>
                    </div>

                    <div className="supplier-products-card-meta">
                      <span>Available stock</span>
                      <strong>
                        {product.stock} {product.unit}
                      </strong>
                    </div>

                    {product.moderationNote && (
                      <p style={{ margin: '6px 0 0', fontSize: '12px', color: '#a52e28' }}>
                        Note: {product.moderationNote}
                      </p>
                    )}

                    <div className="supplier-products-card-footer">

                      <span
                        className={`supplier-products-status ${statusClass}`}
                      >
                        {displayStatus}
                      </span>

                      <div className="supplier-products-card-actions">

                        <button
                          type="button"
                          className="supplier-products-edit-button"
                          onClick={() => openEditForm(product)}
                        >
                          Edit
                        </button>

                        <button
                          type="button"
                          className="supplier-products-delete-button"
                          onClick={() => deleteProduct(product)}
                        >
                          Delete
                        </button>

                      </div>

                    </div>

                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <div className="supplier-products-empty">
            <span>🥬</span>
            <h4>No products found</h4>
            <p>
              {products.length === 0
                ? 'You have not added any products yet.'
                : 'Try changing your search or product filter.'}
            </p>
          </div>
        )}

      </section>

      {/* ADD / EDIT PRODUCT MODAL */}

      {showForm && (

        <div
          className="supplier-product-modal-overlay"
          onClick={closeForm}
        >

          <div
            className="supplier-product-modal"
            onClick={event => event.stopPropagation()}
          >

            {/* MODAL HEADER */}

            <div className="supplier-product-modal-header">

              <div>
                <h3>
                  {editingId !== null
                    ? 'Edit Product'
                    : 'Add New Product'}
                </h3>

                <p>
                  Enter your product information below.
                </p>
              </div>

              <button
                className="supplier-product-modal-close"
                onClick={closeForm}
                aria-label="Close form"
                disabled={saving}
              >
                ×
              </button>

            </div>

            {/* PRODUCT FORM */}

            <div className="supplier-product-form">

              {formError && (
                <p style={{ margin: '0 0 8px', fontSize: '13px', color: '#a52e28' }} role="alert">
                  {formError}
                </p>
              )}

              <label>
                Product Name *

                <input
                  name="name"
                  value={form.name}
                  onChange={handleInputChange}
                  placeholder="Enter product name"
                  disabled={saving}
                />
              </label>

              {/* CATEGORY */}

              <label>
                Category *

                <CustomDropdown
                  value={form.categoryId}
                  placeholder="Select category"
                  onChange={value => {
                    setForm(previous => ({
                      ...previous,
                      categoryId: value
                    }))
                    setFormError('')
                  }}
                  options={categories.map(category => ({
                    value: category.id,
                    label: category.name
                  }))}
                />

              </label>

              {/* PRICE AND UNIT */}

              <div className="supplier-product-form-row">

                <label>
                  Price (₹) *

                  <input
                    type="number"
                    name="price"
                    min="0.01"
                    step="0.01"
                    value={form.price}
                    onChange={handleInputChange}
                    placeholder="Enter price"
                    disabled={saving}
                  />
                </label>

                <label>
                  Unit

                  <CustomDropdown
                    value={form.unit}
                    onChange={value =>
                      setForm(previous => ({
                        ...previous,
                        unit: value
                      }))
                    }
                    options={[
                      { value: 'kg', label: 'Kilogram (kg)' },
                      { value: 'g', label: 'Gram (g)' },
                      { value: 'dozen', label: 'Dozen' },
                      { value: 'bunch', label: 'Bunch' },
                      { value: 'piece', label: 'Piece' },
                      { value: 'litre', label: 'Litre' },
                      { value: 'pack', label: 'Pack' }
                    ]}
                  />

                </label>

              </div>

              {/* STOCK */}

              <label>
                Available Stock *

                <input
                  type="number"
                  name="stock"
                  min="0"
                  step="1"
                  value={form.stock}
                  onChange={handleInputChange}
                  placeholder="Enter available quantity"
                  disabled={saving}
                />
              </label>

              {/* DESCRIPTION */}

              <label>
                Product Description

                <textarea
                  name="description"
                  value={form.description}
                  onChange={handleInputChange}
                  placeholder="Describe your product..."
                  rows="3"
                  disabled={saving}
                />
              </label>

              {/* PRODUCT PHOTOS */}

              <div className="supplier-product-image-section">

                <div>
                  <strong>Product Photos</strong>
                  <span>Upload up to 3 images (JPEG, PNG, WebP, max 5 MB).</span>
                </div>

                <div className="supplier-product-image-grid">

                  {imagePreviews.map((image, index) => (

                    <div
                      className="supplier-product-image-preview"
                      key={`${image.name}-${index}`}
                    >

                      <img
                        src={image.url}
                        alt="Product preview"
                      />

                      <button
                        type="button"
                        onClick={() => removeImage(index)}
                        aria-label="Remove image"
                        disabled={saving}
                      >
                        ×
                      </button>

                    </div>

                  ))}

                  {imagePreviews.length < MAX_PRODUCT_IMAGES && (

                    <button
                      type="button"
                      className="supplier-upload-image-button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={saving}
                    >
                      <span>＋</span>
                      Add Photo
                    </button>

                  )}

                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  hidden
                  onChange={handleImageChange}
                />

              </div>

            </div>

            {/* FORM FOOTER */}

            <div className="supplier-product-form-actions">

              <button
                className="supplier-product-cancel"
                onClick={closeForm}
                disabled={saving}
              >
                Cancel
              </button>

              <button
                className="supplier-product-draft"
                onClick={() => saveProduct('draft')}
                disabled={saving}
              >
                {saving ? 'Saving...' : 'Save Draft'}
              </button>

              <button
                className="supplier-product-publish"
                onClick={() => saveProduct('published')}
                disabled={saving}
              >
                {saving
                  ? 'Saving...'
                  : editingId !== null
                    ? 'Update Product'
                    : 'Publish Product'}
              </button>

            </div>

          </div>

        </div>

      )}

    </div>
  )
}

export default MyProducts
