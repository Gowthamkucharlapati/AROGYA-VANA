import { useState, useEffect, useRef } from 'react';
import { supabase } from '../../services/supabaseClient';
import '../../styles/Supplier/CustomerReviews.css';

const StarRating = ({ rating }) => {
  const safeRating = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));

  return (
    <span className="supplier-review-stars" aria-label={`${safeRating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <span
          key={star}
          className={star <= safeRating ? 'supplier-star-filled' : 'supplier-star-empty'}
          aria-hidden="true"
        >
          ★
        </span>
      ))}
    </span>
  );
};

const formatReviewDate = (dateValue) => {
  if (!dateValue) {
    return '—';
  }
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const CustomerReviews = () => {
  const [supplier, setSupplier] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const [ratingFilter, setRatingFilter] = useState('all');
  const [replyFilter, setReplyFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [replyingTo, setReplyingTo] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [editingReply, setEditingReply] = useState(false);
  const [savingReply, setSavingReply] = useState(false);
  const [replyError, setReplyError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const toastTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadReviews = async () => {
      setLoading(true);
      setLoadError('');

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError || !user) {
          throw new Error('Please sign in as a supplier to view customer reviews.');
        }

        const { data: supplierData, error: supplierError } = await supabase
          .from('suppliers')
          .select('id, business_name, status, is_active')
          .eq('user_id', user.id)
          .maybeSingle();

        if (supplierError) {
          throw new Error(supplierError.message || 'Unable to load supplier profile.');
        }

        if (!supplierData) {
          throw new Error('Supplier profile not found. Please complete your store setup.');
        }

        const { data: productRows, error: productsError } = await supabase
          .from('products')
          .select('id, name, category_id, images')
          .eq('supplier_id', supplierData.id);

        if (productsError) {
          throw new Error(productsError.message || 'Unable to load supplier products.');
        }

        const products = productRows || [];
        const productIds = products.map((product) => product.id);

        let categoryMap = {};
        const { data: categoryRows } = await supabase
          .from('categories')
          .select('id, name')
          .eq('is_active', true);

        if (categoryRows) {
          categoryMap = categoryRows.reduce((acc, category) => {
            acc[category.id] = category.name;
            return acc;
          }, {});
        }

        const productMap = products.reduce((acc, product) => {
          acc[product.id] = product;
          return acc;
        }, {});

        let mappedReviews = [];
        if (productIds.length > 0) {
          const { data: reviewRows, error: reviewsError } = await supabase
            .from('reviews')
            .select('*')
            .in('product_id', productIds)
            .order('created_at', { ascending: false });

          if (reviewsError) {
            throw new Error(reviewsError.message || 'Unable to load customer reviews.');
          }

          mappedReviews = (reviewRows || []).map((review) => {
            const product = productMap[review.product_id];
            const productImages = Array.isArray(product?.images) ? product.images : [];
            const customerLabel =
              review.reviewer_name ||
              (review.is_verified_purchase ? 'Verified Customer' : 'Customer');

            return {
              id: review.id,
              customerName: customerLabel,
              productId: review.product_id,
              productName: product?.name || 'Product',
              category: categoryMap[product?.category_id] || 'Ayurveda',
              productImage: productImages[0] || '/placeholder-product.svg',
              rating: Number(review.rating || 0),
              reviewText: review.review_text || '',
              status: review.status || 'published',
              reviewDate: review.created_at,
              verifiedPurchase: Boolean(review.is_verified_purchase),
              supplierReply: review.supplier_reply || '',
              replyDate: review.replied_at || null,
            };
          });
        }

        if (!isMounted) {
          return;
        }

        setSupplier(supplierData);
        setReviews(mappedReviews);
      } catch (err) {
        if (isMounted) {
          setLoadError(err.message || 'Failed to load customer reviews.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadReviews();

    return () => {
      isMounted = false;
    };
  }, [refreshKey]);

  const showNotice = (message) => {
    setStatusMessage(message);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setStatusMessage('');
    }, 3500);
  };

  const totalReviews = reviews.length;
  const averageRating =
    totalReviews > 0
      ? (reviews.reduce((sum, review) => sum + review.rating, 0) / totalReviews).toFixed(1)
      : '0.0';
  const repliedCount = reviews.filter((review) => Boolean(review.supplierReply)).length;
  const pendingReplyCount = reviews.filter((review) => !review.supplierReply).length;

  const ratingBreakdown = [5, 4, 3, 2, 1].map((star) => {
    const count = reviews.filter((review) => review.rating === star).length;
    const percentage = totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;
    return { star, count, percentage };
  });

  const filteredReviews = reviews.filter((review) => {
    const matchesRating =
      ratingFilter === 'all' || review.rating === Number(ratingFilter);
    const matchesReply =
      replyFilter === 'all' ||
      (replyFilter === 'replied' && Boolean(review.supplierReply)) ||
      (replyFilter === 'pending' && !review.supplierReply);

    const query = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !query ||
      review.productName.toLowerCase().includes(query) ||
      review.customerName.toLowerCase().includes(query) ||
      review.category.toLowerCase().includes(query) ||
      review.reviewText.toLowerCase().includes(query) ||
      review.supplierReply.toLowerCase().includes(query);

    return matchesRating && matchesReply && matchesSearch;
  });

  const startReply = (review) => {
    setReplyingTo(review.id);
    setReplyText(review.supplierReply || '');
    setEditingReply(Boolean(review.supplierReply));
    setReplyError('');
  };

  const cancelReply = () => {
    setReplyingTo(null);
    setReplyText('');
    setEditingReply(false);
    setReplyError('');
  };

  const submitReply = async (event) => {
    event.preventDefault();
    const trimmedReply = replyText.trim();

    if (!trimmedReply) {
      setReplyError('Please enter a response before submitting.');
      return;
    }

    if (trimmedReply.length > 500) {
      setReplyError('Reply cannot exceed 500 characters.');
      return;
    }

    if (!supplier || supplier.status !== 'approved' || !supplier.is_active) {
      setReplyError('Only approved and active suppliers can reply to customer reviews.');
      return;
    }

    setSavingReply(true);
    setReplyError('');

    try {
      const repliedAt = new Date().toISOString();

      const { data: updatedRow, error: updateError } = await supabase
        .from('reviews')
        .update({
          supplier_reply: trimmedReply,
          replied_at: repliedAt,
        })
        .eq('id', replyingTo)
        .select('id, supplier_reply, replied_at')
        .single();

      if (updateError) {
        throw new Error(updateError.message || 'Unable to save reply.');
      }

      setReviews((prev) =>
        prev.map((review) =>
          review.id === replyingTo
            ? {
                ...review,
                supplierReply: updatedRow?.supplier_reply ?? trimmedReply,
                replyDate: updatedRow?.replied_at ?? repliedAt,
              }
            : review
        )
      );

      showNotice(
        editingReply
          ? 'Your reply has been updated.'
          : 'Your reply has been published to the customer review.'
      );
      cancelReply();
    } catch (err) {
      setReplyError(err.message || 'Failed to save your reply.');
    } finally {
      setSavingReply(false);
    }
  };

  if (loading) {
    return (
      <div className="supplier-reviews-page">
        <div className="supplier-reviews-heading">
          <div>
            <p className="supplier-reviews-eyebrow">Customer Feedback</p>
            <h1>Customer Reviews</h1>
            <p>Loading reviews for your products...</p>
          </div>
        </div>
        <div className="supplier-reviews-empty">
          <h3>Loading customer reviews</h3>
          <p>Fetching verified ratings and feedback from your store catalog.</p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="supplier-reviews-page">
        <div className="supplier-reviews-heading">
          <div>
            <p className="supplier-reviews-eyebrow">Customer Feedback</p>
            <h1>Customer Reviews</h1>
            <p>Read feedback from verified buyers and respond professionally.</p>
          </div>
        </div>
        <div className="supplier-reviews-empty">
          <h3>Unable to load reviews</h3>
          <p>{loadError}</p>
          <button
            type="button"
            className="supplier-review-submit-button"
            onClick={() => setRefreshKey((prev) => prev + 1)}
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="supplier-reviews-page">
      <div className="supplier-reviews-heading">
        <div>
          <p className="supplier-reviews-eyebrow">
            {supplier?.business_name ? `${supplier.business_name} • Customer Feedback` : 'Customer Feedback'}
          </p>
          <h1>Customer Reviews</h1>
          <p>Read feedback from verified buyers and respond professionally to build trust.</p>
        </div>
      </div>

      <section className="supplier-reviews-summary" aria-label="Review overview">
        <div className="supplier-review-stat supplier-review-rating-stat">
          <span>Average Rating</span>
          <div className="supplier-review-rating-value">
            <strong>{averageRating}</strong>
            <StarRating rating={Math.round(Number(averageRating))} />
          </div>
          <small>
            Based on {totalReviews} {totalReviews === 1 ? 'review' : 'reviews'}
          </small>
        </div>

        <div className="supplier-review-stat">
          <span>Total Reviews</span>
          <strong>{totalReviews}</strong>
          <small>Across your listed products</small>
        </div>

        <div className="supplier-review-stat">
          <span>Awaiting Reply</span>
          <strong className="supplier-review-pending-number">{pendingReplyCount}</strong>
          <small>Customers waiting for response</small>
        </div>

        <div className="supplier-review-stat">
          <span>Replied Reviews</span>
          <strong className="supplier-review-replied-number">{repliedCount}</strong>
          <small>Responded by your store</small>
        </div>
      </section>

      <section className="supplier-rating-breakdown" aria-label="Rating breakdown">
        <div className="supplier-rating-breakdown-heading">
          <h2>Rating Distribution</h2>
          <span>{totalReviews} total ratings</span>
        </div>
        <div className="supplier-rating-breakdown-content">
          {ratingBreakdown.map((item) => (
            <div key={item.star} className="supplier-rating-row">
              <span className="supplier-rating-label">{item.star} Stars</span>
              <div className="supplier-rating-track" aria-hidden="true">
                <div
                  className="supplier-rating-fill"
                  style={{ width: `${item.percentage}%` }}
                />
              </div>
              <span className="supplier-rating-count">
                {item.count} ({item.percentage}%)
              </span>
            </div>
          ))}
        </div>
      </section>

      {statusMessage && (
        <div className="supplier-review-success" role="status">
          {statusMessage}
        </div>
      )}

      <section className="supplier-reviews-panel">
        <div className="supplier-reviews-panel-heading">
          <h2>All Product Reviews</h2>
          <span className="supplier-reviews-count">
            Showing {filteredReviews.length} of {totalReviews} reviews
          </span>
        </div>

        <div className="supplier-reviews-toolbar">
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search by product or review text..."
            aria-label="Search customer reviews"
          />

          <div className="supplier-reviews-filter-group">
            <select
              className="supplier-reviews-filter"
              value={ratingFilter}
              onChange={(event) => setRatingFilter(event.target.value)}
              aria-label="Filter by rating"
            >
              <option value="all">All Ratings</option>
              <option value="5">5 Stars</option>
              <option value="4">4 Stars</option>
              <option value="3">3 Stars</option>
              <option value="2">2 Stars</option>
              <option value="1">1 Star</option>
            </select>

            <select
              className="supplier-reviews-filter"
              value={replyFilter}
              onChange={(event) => setReplyFilter(event.target.value)}
              aria-label="Filter by reply status"
            >
              <option value="all">All Responses</option>
              <option value="pending">Awaiting Reply</option>
              <option value="replied">Replied</option>
            </select>
          </div>
        </div>

        {filteredReviews.length > 0 ? (
          <div className="supplier-review-list">
            {filteredReviews.map((review) => {
              const isReplying = replyingTo === review.id;
              const isHiddenOrRemoved =
                review.status === 'hidden' || review.status === 'removed';

              return (
                <article key={review.id} className="supplier-review-card">
                  <div className="supplier-review-card-top">
                    <div className="supplier-review-customer">
                      <span className="supplier-review-avatar" aria-hidden="true">
                        {review.customerName.charAt(0)}
                      </span>
                      <div>
                        <strong>{review.customerName}</strong>
                        <span className="supplier-review-date">
                          Reviewed on {formatReviewDate(review.reviewDate)}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`supplier-review-response-status ${
                        review.supplierReply ? 'replied' : 'pending'
                      }`}
                    >
                      {review.supplierReply ? 'Replied' : 'Awaiting Reply'}
                    </span>
                  </div>

                  <div className="supplier-review-product">
                    <img
                      src={review.productImage}
                      alt={review.productName}
                      onError={(event) => {
                        event.currentTarget.src = '/placeholder-product.svg';
                      }}
                    />
                    <div>
                      <h3>{review.productName}</h3>
                      <p>{review.category}</p>
                    </div>
                  </div>

                  <div className="supplier-review-rating-line">
                    <StarRating rating={review.rating} />
                    <span>{review.rating}.0 / 5</span>
                    {review.verifiedPurchase && (
                      <span className="supplier-review-verified">Verified Purchase</span>
                    )}
                    {isHiddenOrRemoved && (
                      <span className="supplier-review-date">
                        Status: {review.status}
                      </span>
                    )}
                  </div>

                  <p className="supplier-review-text">
                    {review.reviewText || 'Customer left a star rating without written feedback.'}
                  </p>

                  {review.supplierReply && !isReplying && (
                    <div className="supplier-review-existing-reply">
                      <div className="supplier-review-reply-heading">
                        <strong>Your Reply</strong>
                        <span>{formatReviewDate(review.replyDate)}</span>
                      </div>
                      <p>{review.supplierReply}</p>
                    </div>
                  )}

                  {!isReplying && (
                    <div className="supplier-review-card-actions">
                      <button
                        type="button"
                        className="supplier-review-reply-button"
                        onClick={() => startReply(review)}
                      >
                        {review.supplierReply ? 'Edit Reply' : 'Reply to Review'}
                      </button>
                    </div>
                  )}

                  {isReplying && (
                    <form className="supplier-review-reply-form" onSubmit={submitReply}>
                      <label htmlFor={`reply-${review.id}`}>
                        {editingReply ? 'Update Your Reply' : 'Write a Reply'}
                      </label>
                      <textarea
                        id={`reply-${review.id}`}
                        rows="3"
                        value={replyText}
                        onChange={(event) => setReplyText(event.target.value)}
                        placeholder="Thank the customer or address their feedback politely..."
                        maxLength={500}
                        disabled={savingReply}
                        required
                      />
                      {replyError && (
                        <p className="supplier-review-date" role="alert">
                          {replyError}
                        </p>
                      )}
                      <div className="supplier-review-reply-form-footer">
                        <span>{replyText.length}/500 characters</span>
                        <div>
                          <button
                            type="button"
                            className="supplier-review-cancel-button"
                            onClick={cancelReply}
                            disabled={savingReply}
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="supplier-review-submit-button"
                            disabled={savingReply}
                          >
                            {savingReply
                              ? 'Saving...'
                              : editingReply
                                ? 'Save Reply'
                                : 'Post Reply'}
                          </button>
                        </div>
                      </div>
                    </form>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="supplier-reviews-empty">
            <h3>
              {totalReviews === 0
                ? 'No customer reviews yet'
                : 'No customer reviews match your filters'}
            </h3>
            <p>
              {totalReviews === 0
                ? 'Verified buyer ratings and feedback for your products will appear here.'
                : 'Try adjusting the rating filter, reply filter, or search term.'}
            </p>
          </div>
        )}
      </section>
    </div>
  );
};

export default CustomerReviews;
