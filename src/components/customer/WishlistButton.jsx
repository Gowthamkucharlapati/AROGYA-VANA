import { useEffect, useState } from 'react'

import {
  isInWishlist,
  toggleWishlist
} from '../../utils/customerWishlist'
import { IconHeart } from './CustomerIcons'

import '../../styles/Customer/WishlistButton.css'

function WishlistButton({ product, className = '' }) {
  const [saved, setSaved] = useState(
    () => isInWishlist(product.id)
  )

  useEffect(() => {
    const syncWishlist = () => {
      setSaved(isInWishlist(product.id))
    }

    window.addEventListener('arogyaWishlistUpdated', syncWishlist)
    window.addEventListener('storage', syncWishlist)

    return () => {
      window.removeEventListener('arogyaWishlistUpdated', syncWishlist)
      window.removeEventListener('storage', syncWishlist)
    }
  }, [product.id])

  const handleToggle = event => {
    event.preventDefault()
    event.stopPropagation()

    const updatedState = toggleWishlist(product)
    setSaved(updatedState)
  }

  return (
    <button
      type="button"
      className={`av-wishlist-button ${saved ? 'saved' : ''} ${className}`}
      onClick={handleToggle}
      aria-label={
        saved
          ? `Remove ${product.name} from wishlist`
          : `Add ${product.name} to wishlist`
      }
      aria-pressed={saved}
      title={saved ? 'Remove from Wishlist' : 'Add to Wishlist'}
    >
      <IconHeart size={18} filled={saved} />
    </button>
  )
}

export default WishlistButton
