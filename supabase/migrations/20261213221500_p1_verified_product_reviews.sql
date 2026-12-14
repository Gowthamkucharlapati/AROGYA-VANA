-- ============================================================================
-- AROGYA VANA — P1 BATCH 6: VERIFIED PRODUCT REVIEWS & ELIGIBILITY
-- ============================================================================
-- Enforces server-side verified-purchase review submission, prevents duplicate
-- customer reviews per product, stores non-sensitive reviewer_name on reviews,
-- and keeps public.profiles private via SECURITY DEFINER RPCs.
-- ============================================================================

-- 1. ADD NON-SENSITIVE REVIEWER DISPLAY NAME & DUPLICATE PREVENTION
ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS reviewer_name TEXT;

UPDATE public.reviews r
SET reviewer_name = COALESCE(NULLIF(trim(p.full_name), ''), 'Verified Customer')
FROM public.profiles p
WHERE p.id = r.customer_id
  AND (r.reviewer_name IS NULL OR length(trim(r.reviewer_name)) = 0);

CREATE UNIQUE INDEX IF NOT EXISTS uq_reviews_customer_product
  ON public.reviews(customer_id, product_id);


-- 2. HARDEN UPDATE TRIGGER ON public.reviews (ROLE-BASED & NULL-SAFE)
CREATE OR REPLACE FUNCTION public.protect_review_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_supplier_id UUID;
BEGIN
  -- Administrators and service_role can perform moderation & unrestricted updates
  IF auth.role() = 'service_role' OR public.is_admin() IS TRUE THEN
    RETURN NEW;
  END IF;

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to update reviews.';
  END IF;

  -- Immutable identity & creation fields cannot be modified by customers or suppliers
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
     OR NEW.product_id IS DISTINCT FROM OLD.product_id
     OR NEW.order_item_id IS DISTINCT FROM OLD.order_item_id
     OR NEW.is_verified_purchase IS DISTINCT FROM OLD.is_verified_purchase
     OR NEW.moderation_history IS DISTINCT FROM OLD.moderation_history
     OR NEW.reviewer_name IS DISTINCT FROM OLD.reviewer_name
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Protected review fields cannot be modified.';
  END IF;

  -- Customer author: may edit ONLY their own rating and review_text
  IF v_uid IS NOT DISTINCT FROM OLD.customer_id THEN
    IF NEW.supplier_reply IS DISTINCT FROM OLD.supplier_reply
       OR NEW.replied_at IS DISTINCT FROM OLD.replied_at THEN
      RAISE EXCEPTION 'Customers cannot modify supplier replies.';
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.is_reported IS DISTINCT FROM OLD.is_reported
       OR NEW.report_reason IS DISTINCT FROM OLD.report_reason THEN
      RAISE EXCEPTION 'Only administrators can change review moderation or report status.';
    END IF;

    RETURN NEW;
  END IF;

  -- Supplier: must be approved & active AND own the reviewed product
  v_supplier_id := public.current_approved_supplier_id();

  IF v_supplier_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.products p
    WHERE p.id = OLD.product_id
      AND p.supplier_id = v_supplier_id
  ) THEN
    RAISE EXCEPTION 'Only an approved and active product supplier or administrator can update this review.';
  END IF;

  -- Suppliers cannot modify customer ratings or written review text
  IF NEW.rating IS DISTINCT FROM OLD.rating
     OR NEW.review_text IS DISTINCT FROM OLD.review_text THEN
    RAISE EXCEPTION 'Suppliers cannot edit customer ratings or review text.';
  END IF;

  -- Suppliers can only perform the permitted published -> reported status transition
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (OLD.status = 'published' AND NEW.status = 'reported') THEN
      RAISE EXCEPTION 'Only administrators can change review moderation status.';
    END IF;

    IF NEW.is_reported IS NOT TRUE THEN
      RAISE EXCEPTION 'Reporting a review requires setting is_reported = true.';
    END IF;

    IF length(trim(COALESCE(NEW.report_reason, ''))) = 0 THEN
      RAISE EXCEPTION 'A non-empty report reason is required when reporting a review.';
    END IF;

    NEW.report_reason := trim(NEW.report_reason);
  ELSIF NEW.is_reported IS DISTINCT FROM OLD.is_reported
     OR NEW.report_reason IS DISTINCT FROM OLD.report_reason THEN
    -- Report metadata cannot change independently of a published -> reported transition
    RAISE EXCEPTION 'Report metadata can only be set during a published-to-reported transition.';
  END IF;

  RETURN NEW;
END;
$$;


-- 3. TABLE GRANTS & RLS CLEANUP (RPC-ONLY CREATION; NO HARD-DELETE BY CLIENTS)
REVOKE ALL ON TABLE public.reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.reviews TO anon, authenticated;
GRANT UPDATE ON TABLE public.reviews TO authenticated;

DROP POLICY IF EXISTS "Customers can create their own reviews" ON public.reviews;
DROP POLICY IF EXISTS "Customers can delete their own reviews" ON public.reviews;


-- 4. HELPER TRIGGER: AUTO-POPULATE SAFE REVIEWER NAME IF EVER INSERTED VIA ADMIN/SQL
CREATE OR REPLACE FUNCTION public.populate_review_display_name()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_name TEXT;
BEGIN
  IF NEW.reviewer_name IS NULL OR length(trim(NEW.reviewer_name)) = 0 THEN
    SELECT NULLIF(trim(p.full_name), '')
    INTO v_name
    FROM public.profiles p
    WHERE p.id = NEW.customer_id;

    NEW.reviewer_name := COALESCE(v_name, 'Verified Customer');
  ELSE
    NEW.reviewer_name := trim(NEW.reviewer_name);
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.populate_review_display_name()
FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_populate_review_display_name ON public.reviews;
CREATE TRIGGER trg_populate_review_display_name
  BEFORE INSERT ON public.reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.populate_review_display_name();


-- 5. PUBLIC PUBLISHED REVIEWS READER RPC (EXPOSES DISPLAY NAME WITHOUT OPENING profiles RLS)
CREATE OR REPLACE FUNCTION public.get_product_reviews(
  p_product_id UUID
)
RETURNS TABLE (
  id UUID,
  product_id UUID,
  reviewer_name TEXT,
  rating INTEGER,
  review_text TEXT,
  is_verified_purchase BOOLEAN,
  supplier_reply TEXT,
  replied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    r.id,
    r.product_id,
    COALESCE(
      NULLIF(trim(r.reviewer_name), ''),
      NULLIF(trim(p.full_name), ''),
      'Verified Customer'
    ) AS reviewer_name,
    r.rating,
    r.review_text,
    r.is_verified_purchase,
    r.supplier_reply,
    r.replied_at,
    r.created_at
  FROM public.reviews r
  LEFT JOIN public.profiles p ON p.id = r.customer_id
  WHERE r.product_id = p_product_id
    AND r.status = 'published'
  ORDER BY r.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_product_reviews(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_product_reviews(UUID) TO anon, authenticated;


-- 6. VERIFIED PURCHASE ELIGIBILITY CHECK RPC (USES auth.uid() ONLY)
CREATE OR REPLACE FUNCTION public.check_product_review_eligibility(
  p_product_id UUID
)
RETURNS TABLE (
  can_review BOOLEAN,
  has_reviewed BOOLEAN,
  reason TEXT,
  existing_review_id UUID
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_profile RECORD;
  v_existing_id UUID;
  v_eligible_item_id UUID;
BEGIN
  IF v_uid IS NULL OR p_product_id IS NULL THEN
    RETURN QUERY SELECT false, false, 'Please sign in as a customer with a delivered purchase to review this product.', NULL::UUID;
    RETURN;
  END IF;

  SELECT role, status
  INTO v_profile
  FROM public.profiles p
  WHERE p.id = v_uid;

  IF NOT FOUND OR v_profile.status IS DISTINCT FROM 'active' OR v_profile.role IS DISTINCT FROM 'customer' THEN
    RETURN QUERY SELECT false, false, 'Only active customer accounts can submit product reviews.', NULL::UUID;
    RETURN;
  END IF;

  SELECT r.id
  INTO v_existing_id
  FROM public.reviews r
  WHERE r.customer_id = v_uid
    AND r.product_id = p_product_id
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    RETURN QUERY SELECT false, true, 'You have already reviewed this product.', v_existing_id;
    RETURN;
  END IF;

  SELECT oi.id
  INTO v_eligible_item_id
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE o.customer_id = v_uid
    AND oi.product_id = p_product_id
    AND o.status NOT IN ('cancelled', 'rejected')
    AND (
      o.status = 'delivered'
      OR EXISTS (
        SELECT 1
        FROM public.deliveries d
        WHERE d.order_id = o.id
          AND d.supplier_id = oi.supplier_id
          AND d.status = 'delivered'
      )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.reviews r2
      WHERE r2.order_item_id = oi.id
    )
  ORDER BY o.created_at DESC
  LIMIT 1;

  IF v_eligible_item_id IS NOT NULL THEN
    RETURN QUERY SELECT true, false, 'Verified delivered purchase eligible for review.', NULL::UUID;
  ELSE
    RETURN QUERY SELECT false, false, 'Only customers with a delivered purchase of this product can submit a review.', NULL::UUID;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.check_product_review_eligibility(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.check_product_review_eligibility(UUID)
TO authenticated;


-- 7. SERVER-SIDE VERIFIED REVIEW SUBMISSION RPC
CREATE OR REPLACE FUNCTION public.submit_verified_product_review(
  p_product_id UUID,
  p_rating INTEGER,
  p_review_text TEXT
)
RETURNS public.reviews
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_profile RECORD;
  v_clean_text TEXT := trim(COALESCE(p_review_text, ''));
  v_eligible_item_id UUID;
  v_reviewer_name TEXT;
  v_created public.reviews%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to submit a review.';
  END IF;

  IF p_product_id IS NULL THEN
    RAISE EXCEPTION 'Product ID is required.';
  END IF;

  IF p_rating IS NULL OR p_rating < 1 OR p_rating > 5 THEN
    RAISE EXCEPTION 'Rating must be between 1 and 5 stars.';
  END IF;

  IF length(v_clean_text) = 0 THEN
    RAISE EXCEPTION 'Please write a review before submitting.';
  END IF;

  IF length(v_clean_text) > 2000 THEN
    RAISE EXCEPTION 'Review text cannot exceed 2000 characters.';
  END IF;

  SELECT id, full_name, role, status
  INTO v_profile
  FROM public.profiles p
  WHERE p.id = v_uid
  FOR UPDATE;

  IF NOT FOUND OR v_profile.status IS DISTINCT FROM 'active' OR v_profile.role IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'Active customer account required to submit a review.';
  END IF;

  PERFORM 1
  FROM public.products pr
  WHERE pr.id = p_product_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.reviews r
    WHERE r.customer_id = v_uid
      AND r.product_id = p_product_id
  ) THEN
    RAISE EXCEPTION 'You have already reviewed this product.';
  END IF;

  SELECT oi.id
  INTO v_eligible_item_id
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE o.customer_id = v_uid
    AND oi.product_id = p_product_id
    AND o.status NOT IN ('cancelled', 'rejected')
    AND (
      o.status = 'delivered'
      OR EXISTS (
        SELECT 1
        FROM public.deliveries d
        WHERE d.order_id = o.id
          AND d.supplier_id = oi.supplier_id
          AND d.status = 'delivered'
      )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.reviews r2
      WHERE r2.order_item_id = oi.id
    )
  ORDER BY o.created_at DESC
  LIMIT 1
  FOR UPDATE OF oi;

  IF v_eligible_item_id IS NULL THEN
    RAISE EXCEPTION 'Only customers who have received a delivered purchase of this product can submit a review.';
  END IF;

  v_reviewer_name := COALESCE(NULLIF(trim(v_profile.full_name), ''), 'Verified Customer');

  INSERT INTO public.reviews (
    customer_id,
    product_id,
    order_item_id,
    rating,
    review_text,
    reviewer_name,
    status,
    is_verified_purchase
  )
  VALUES (
    v_uid,
    p_product_id,
    v_eligible_item_id,
    p_rating,
    v_clean_text,
    v_reviewer_name,
    'published',
    true
  )
  RETURNING *
  INTO v_created;

  RETURN v_created;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_verified_product_review(UUID, INTEGER, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.submit_verified_product_review(UUID, INTEGER, TEXT)
TO authenticated;
