-- =====================================================
-- AROGYA VANA
-- P0: SECURITY & RPC HARDENING MIGRATION (REVISED)
-- Non-destructive patch for deployed Phase 2A / 2B schema
-- =====================================================

-- 1. PRODUCT MODERATION PROTECTION
-- New supplier-created products default to moderation_status = 'pending'
-- while preserving supplier draft/published workflow in products.status.
-- Only administrators can set moderation_status = 'approved' / 'rejected' / 'suspended'.

ALTER TABLE public.products
  ALTER COLUMN moderation_status SET DEFAULT 'pending';

CREATE OR REPLACE FUNCTION public.protect_product_moderation_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.moderation_status := 'pending';
    NEW.moderation_note := NULL;
    RETURN NEW;
  END IF;

  IF NEW.moderation_status IS DISTINCT FROM OLD.moderation_status
     OR NEW.moderation_note IS DISTINCT FROM OLD.moderation_note THEN
    RAISE EXCEPTION 'Only administrators can change product moderation status or notes.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_product_moderation_fields ON public.products;
CREATE TRIGGER trg_protect_product_moderation_fields
  BEFORE INSERT OR UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_product_moderation_fields();


-- 2. RESTRICT SUPPLIER WRITE PERMISSIONS TO APPROVED & ACTIVE SUPPLIERS
-- Preserves public.current_supplier_id() for legitimate supplier SELECT access
-- and introduces public.current_approved_supplier_id() for write policies.

CREATE OR REPLACE FUNCTION public.current_approved_supplier_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT s.id
  FROM public.suppliers s
  WHERE s.user_id = auth.uid()
    AND s.status = 'approved'
    AND s.is_active = true
  LIMIT 1;
$$;

-- 2a. products: keep supplier SELECT; restrict INSERT/UPDATE/DELETE to approved active suppliers
DROP POLICY IF EXISTS "Suppliers can insert their own products" ON public.products;
DROP POLICY IF EXISTS "Suppliers can update their own products" ON public.products;
DROP POLICY IF EXISTS "Suppliers can delete their own products" ON public.products;

CREATE POLICY "Suppliers can insert their own products"
ON public.products
FOR INSERT
TO authenticated
WITH CHECK (supplier_id = public.current_approved_supplier_id());

CREATE POLICY "Suppliers can update their own products"
ON public.products
FOR UPDATE
TO authenticated
USING (supplier_id = public.current_approved_supplier_id())
WITH CHECK (supplier_id = public.current_approved_supplier_id());

CREATE POLICY "Suppliers can delete their own products"
ON public.products
FOR DELETE
TO authenticated
USING (supplier_id = public.current_approved_supplier_id());

-- 2b. offers: split FOR ALL into supplier SELECT + approved-active-supplier writes
DROP POLICY IF EXISTS "Suppliers can manage their own offers" ON public.offers;
DROP POLICY IF EXISTS "Suppliers can view their own offers" ON public.offers;
DROP POLICY IF EXISTS "Suppliers can insert their own offers" ON public.offers;
DROP POLICY IF EXISTS "Suppliers can update their own offers" ON public.offers;
DROP POLICY IF EXISTS "Suppliers can delete their own offers" ON public.offers;

CREATE POLICY "Suppliers can view their own offers"
ON public.offers
FOR SELECT
TO authenticated
USING (supplier_id = public.current_supplier_id());

CREATE POLICY "Suppliers can insert their own offers"
ON public.offers
FOR INSERT
TO authenticated
WITH CHECK (supplier_id = public.current_approved_supplier_id());

CREATE POLICY "Suppliers can update their own offers"
ON public.offers
FOR UPDATE
TO authenticated
USING (supplier_id = public.current_approved_supplier_id())
WITH CHECK (supplier_id = public.current_approved_supplier_id());

CREATE POLICY "Suppliers can delete their own offers"
ON public.offers
FOR DELETE
TO authenticated
USING (supplier_id = public.current_approved_supplier_id());

-- 2c. supplier_delivery_areas: split FOR ALL into supplier SELECT + approved-active-supplier writes
DROP POLICY IF EXISTS "Suppliers can manage their own delivery areas" ON public.supplier_delivery_areas;
DROP POLICY IF EXISTS "Suppliers can view their own delivery areas" ON public.supplier_delivery_areas;
DROP POLICY IF EXISTS "Suppliers can insert their own delivery areas" ON public.supplier_delivery_areas;
DROP POLICY IF EXISTS "Suppliers can update their own delivery areas" ON public.supplier_delivery_areas;
DROP POLICY IF EXISTS "Suppliers can delete their own delivery areas" ON public.supplier_delivery_areas;

CREATE POLICY "Suppliers can view their own delivery areas"
ON public.supplier_delivery_areas
FOR SELECT
TO authenticated
USING (supplier_id = public.current_supplier_id());

CREATE POLICY "Suppliers can insert their own delivery areas"
ON public.supplier_delivery_areas
FOR INSERT
TO authenticated
WITH CHECK (supplier_id = public.current_approved_supplier_id());

CREATE POLICY "Suppliers can update their own delivery areas"
ON public.supplier_delivery_areas
FOR UPDATE
TO authenticated
USING (supplier_id = public.current_approved_supplier_id())
WITH CHECK (supplier_id = public.current_approved_supplier_id());

CREATE POLICY "Suppliers can delete their own delivery areas"
ON public.supplier_delivery_areas
FOR DELETE
TO authenticated
USING (supplier_id = public.current_approved_supplier_id());


-- 3. REGISTRATION TRIGGER: NORMALIZE EMPTY PHONES WITHOUT MERGING ACCOUNTS
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_phone TEXT := COALESCE(
    NULLIF(trim(COALESCE(NEW.phone, '')), ''),
    NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'phone', '')), '')
  );
BEGIN
  INSERT INTO public.profiles (
    id,
    full_name,
    phone,
    email
  )
  VALUES (
    NEW.id,
    NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')), ''),
    v_phone,
    NULLIF(trim(COALESCE(NEW.email, '')), '')
  )
  ON CONFLICT (id) DO UPDATE
  SET
    full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
    email = COALESCE(EXCLUDED.email, public.profiles.email),
    phone = COALESCE(EXCLUDED.phone, public.profiles.phone);

  RETURN NEW;
END;
$$;


-- 4. ORDER CANCELLATION: ADMIN/OWNER AUTH, PACKING GUARD, & EXACTLY-ONCE STOCK RESTORATION
ALTER TABLE public.deliveries
  DROP CONSTRAINT IF EXISTS deliveries_status_check;

ALTER TABLE public.deliveries
  ADD CONSTRAINT deliveries_status_check
  CHECK (status IN (
    'pending',
    'accepted',
    'packing',
    'ready_for_pickup',
    'picked_up',
    'out_for_delivery',
    'delivered',
    'failed',
    'issue_reported',
    'cancelled'
  ));

CREATE OR REPLACE FUNCTION public.cancel_customer_order(
  p_order_id UUID,
  p_reason TEXT DEFAULT 'Cancelled by customer'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_is_admin BOOLEAN := public.is_admin();
  v_order RECORD;
  v_item RECORD;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  -- Row lock serializes concurrent requests so stock cannot be restored twice
  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;

  IF NOT (v_is_admin OR v_order.customer_id = v_caller_id) THEN
    RAISE EXCEPTION 'Not authorized to cancel this order.';
  END IF;

  IF v_order.status IN ('delivered', 'cancelled', 'rejected') THEN
    RAISE EXCEPTION 'This order can no longer be cancelled.';
  END IF;

  IF NOT v_is_admin AND v_order.status NOT IN ('placed', 'confirmed') THEN
    RAISE EXCEPTION 'This order can no longer be cancelled.';
  END IF;

  -- Prevent cancelling multi-supplier orders if ANY supplier has started packing or later stages
  IF EXISTS (
    SELECT 1
    FROM public.deliveries d
    WHERE d.order_id = p_order_id
      AND d.status IN (
        'packing',
        'ready_for_pickup',
        'picked_up',
        'out_for_delivery',
        'delivered'
      )
  ) THEN
    RAISE EXCEPTION 'This order cannot be cancelled because a supplier has already started packing or fulfillment.';
  END IF;

  IF NOT v_is_admin AND EXISTS (
    SELECT 1
    FROM public.deliveries d
    WHERE d.order_id = p_order_id
      AND d.status IN ('failed', 'issue_reported')
  ) THEN
    RAISE EXCEPTION 'This order requires administrator assistance to cancel.';
  END IF;

  UPDATE public.orders
  SET status = 'cancelled',
      cancellation_reason = COALESCE(
        NULLIF(trim(COALESCE(p_reason, '')), ''),
        CASE WHEN v_is_admin THEN 'Cancelled by administrator' ELSE 'Cancelled by customer' END
      ),
      updated_at = NOW()
  WHERE id = p_order_id;

  -- Cancel all remaining non-terminal deliveries on this order
  UPDATE public.deliveries
  SET status = 'cancelled',
      issue_notes = COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), issue_notes),
      updated_at = NOW()
  WHERE order_id = p_order_id
    AND status NOT IN ('delivered', 'failed', 'cancelled');

  FOR v_item IN
    SELECT product_id, quantity
    FROM public.order_items
    WHERE order_id = p_order_id
      AND product_id IS NOT NULL
  LOOP
    UPDATE public.products
    SET stock_quantity = stock_quantity + v_item.quantity,
        updated_at = NOW()
    WHERE id = v_item.product_id;
  END LOOP;

  UPDATE public.payments
  SET refund_status = CASE
        WHEN status = 'success' THEN 'pending'
        ELSE refund_status
      END,
      updated_at = NOW()
  WHERE order_id = p_order_id;

  RETURN true;
END;
$$;


-- 5. SUPPLIER DELIVERY TRANSITIONS (STRICT STAGE-BY-STAGE) & MULTI-SUPPLIER AGGREGATION
-- Remove direct supplier UPDATE policy on deliveries so all transitions go through the RPC
DROP POLICY IF EXISTS "Suppliers can update their deliveries" ON public.deliveries;

CREATE OR REPLACE FUNCTION public.supplier_update_delivery_status(
  p_order_id UUID,
  p_status TEXT,
  p_tracking_notes TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_supplier_id UUID := public.current_approved_supplier_id();
  v_order_current TEXT;
  v_delivery_current TEXT;
  v_old_rank INTEGER;
  v_new_rank INTEGER;
  v_total_required INTEGER;
  v_delivered_count INTEGER;
  v_failed_count INTEGER;
  v_issue_count INTEGER;
  v_active_count INTEGER;
  v_min_active_rank INTEGER;
  v_order_status TEXT;
BEGIN
  IF v_supplier_id IS NULL THEN
    RAISE EXCEPTION 'Approved and active supplier account required.';
  END IF;

  IF p_status NOT IN (
    'pending',
    'accepted',
    'packing',
    'ready_for_pickup',
    'picked_up',
    'out_for_delivery',
    'delivered',
    'failed',
    'issue_reported'
  ) THEN
    RAISE EXCEPTION 'Invalid delivery status.';
  END IF;

  -- Lock parent order and block updates on cancelled/rejected orders
  SELECT o.status
  INTO v_order_current
  FROM public.orders o
  WHERE o.id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;

  IF v_order_current IN ('cancelled', 'rejected') THEN
    RAISE EXCEPTION 'Cannot update delivery for a cancelled or rejected order.';
  END IF;

  -- Lock only this supplier's delivery row
  SELECT d.status
  INTO v_delivery_current
  FROM public.deliveries d
  WHERE d.order_id = p_order_id
    AND d.supplier_id = v_supplier_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Delivery record not found for this supplier.';
  END IF;

  -- Terminal delivery states cannot be changed by suppliers
  IF v_delivery_current IN ('delivered', 'failed', 'cancelled') THEN
    RAISE EXCEPTION 'Delivery is already in a terminal state (%).', v_delivery_current;
  END IF;

  -- Enforce strict stage-by-stage forward transitions without skipping stages,
  -- while allowing issue_reported / failed from active states.
  IF v_delivery_current = 'issue_reported' THEN
    IF p_status <> 'failed' THEN
      RAISE EXCEPTION 'An issue-reported delivery can only transition to failed by the supplier.';
    END IF;
  ELSIF p_status NOT IN ('failed', 'issue_reported') THEN
    v_old_rank := CASE v_delivery_current
      WHEN 'pending' THEN 1
      WHEN 'accepted' THEN 2
      WHEN 'packing' THEN 3
      WHEN 'ready_for_pickup' THEN 4
      WHEN 'picked_up' THEN 5
      WHEN 'out_for_delivery' THEN 6
      WHEN 'delivered' THEN 7
      ELSE 0
    END;

    v_new_rank := CASE p_status
      WHEN 'pending' THEN 1
      WHEN 'accepted' THEN 2
      WHEN 'packing' THEN 3
      WHEN 'ready_for_pickup' THEN 4
      WHEN 'picked_up' THEN 5
      WHEN 'out_for_delivery' THEN 6
      WHEN 'delivered' THEN 7
      ELSE 0
    END;

    IF v_new_rank <> v_old_rank + 1 THEN
      RAISE EXCEPTION 'Invalid delivery transition from % to %: stages cannot be skipped or reversed.', v_delivery_current, p_status;
    END IF;
  END IF;

  UPDATE public.deliveries
  SET status = p_status,
      tracking_notes = COALESCE(NULLIF(trim(COALESCE(p_tracking_notes, '')), ''), tracking_notes),
      issue_notes = CASE
        WHEN p_status IN ('failed', 'issue_reported')
          THEN COALESCE(NULLIF(trim(COALESCE(p_tracking_notes, '')), ''), issue_notes)
        ELSE issue_notes
      END,
      delivered_at = CASE WHEN p_status = 'delivered' THEN NOW() ELSE delivered_at END,
      updated_at = NOW()
  WHERE order_id = p_order_id
    AND supplier_id = v_supplier_id;

  -- Multi-supplier order aggregation across all non-cancelled deliveries
  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE d.status = 'delivered'),
    COUNT(*) FILTER (WHERE d.status = 'failed'),
    COUNT(*) FILTER (WHERE d.status = 'issue_reported'),
    COUNT(*) FILTER (
      WHERE d.status IN (
        'pending',
        'accepted',
        'packing',
        'ready_for_pickup',
        'picked_up',
        'out_for_delivery'
      )
    ),
    MIN(
      CASE d.status
        WHEN 'pending' THEN 1
        WHEN 'accepted' THEN 2
        WHEN 'packing' THEN 3
        WHEN 'ready_for_pickup' THEN 4
        WHEN 'picked_up' THEN 5
        WHEN 'out_for_delivery' THEN 6
        ELSE NULL
      END
    )
  INTO
    v_total_required,
    v_delivered_count,
    v_failed_count,
    v_issue_count,
    v_active_count,
    v_min_active_rank
  FROM public.deliveries d
  WHERE d.order_id = p_order_id
    AND d.status <> 'cancelled';

  IF v_total_required = 0 THEN
    v_order_status := 'cancelled';
  ELSIF v_delivered_count = v_total_required THEN
    -- Delivered ONLY when all required supplier deliveries are delivered
    v_order_status := 'delivered';
  ELSIF v_active_count > 0 AND v_min_active_rank IS NOT NULL THEN
    -- Keep parent order aligned with active suppliers even if another split failed/has an issue
    v_order_status := CASE v_min_active_rank
      WHEN 1 THEN 'placed'
      WHEN 2 THEN 'confirmed'
      WHEN 3 THEN 'packing'
      WHEN 4 THEN 'ready_for_delivery'
      WHEN 5 THEN 'out_for_delivery'
      WHEN 6 THEN 'out_for_delivery'
      ELSE NULL
    END;
  ELSIF v_issue_count = 0 AND v_delivered_count = 0 AND v_failed_count > 0 THEN
    -- All non-cancelled deliveries failed: close parent order as rejected instead of leaving it stuck
    v_order_status := 'rejected';
  ELSIF v_issue_count = 0 AND v_delivered_count > 0 AND v_failed_count > 0 THEN
    -- Partial multi-supplier completion + failure with no active splits remaining: hold at out_for_delivery for admin resolution
    v_order_status := 'out_for_delivery';
  ELSE
    -- Remaining non-delivered splits are awaiting issue_reported resolution
    v_order_status := NULL;
  END IF;

  IF v_order_status IS NOT NULL AND v_order_status IS DISTINCT FROM v_order_current THEN
    -- COD payment_status stays 'pending' until explicit cash collection confirmation
    UPDATE public.orders
    SET status = v_order_status,
        updated_at = NOW()
    WHERE id = p_order_id;
  END IF;

  RETURN true;
END;
$$;


-- 6. SUPPLIER-SCOPED & ADMIN-SAFE COD PAYMENT COLLECTION CONFIRMATION
ALTER TABLE public.deliveries
  ADD COLUMN IF NOT EXISTS cod_collected BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cod_collected_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.confirm_cod_payment_collected(
  p_order_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_is_admin BOOLEAN := public.is_admin();
  v_supplier_id UUID;
  v_order RECORD;
  v_delivery RECORD;
  v_all_collected BOOLEAN;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders o
  WHERE o.id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;

  IF v_order.payment_method <> 'cod' THEN
    RAISE EXCEPTION 'Only Cash on Delivery orders can be confirmed with this action.';
  END IF;

  IF v_order.status IN ('cancelled', 'rejected') THEN
    RAISE EXCEPTION 'Cannot confirm COD payment for a cancelled or rejected order.';
  END IF;

  IF v_is_admin THEN
    -- Admin can confirm full-order COD collection once all required deliveries are delivered
    IF v_order.status <> 'delivered' THEN
      RAISE EXCEPTION 'Admin COD confirmation requires the entire order to be delivered.';
    END IF;

    UPDATE public.deliveries
    SET cod_collected = true,
        cod_collected_at = COALESCE(cod_collected_at, NOW()),
        updated_at = NOW()
    WHERE order_id = p_order_id
      AND status = 'delivered'
      AND cod_collected = false;
  ELSE
    -- Approved supplier can confirm COD collection ONLY for their own delivered portion
    v_supplier_id := public.current_approved_supplier_id();

    IF v_supplier_id IS NULL THEN
      RAISE EXCEPTION 'Only an administrator or approved supplier can confirm COD payment.';
    END IF;

    SELECT *
    INTO v_delivery
    FROM public.deliveries d
    WHERE d.order_id = p_order_id
      AND d.supplier_id = v_supplier_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Delivery record not found for this supplier.';
    END IF;

    IF v_delivery.status <> 'delivered' THEN
      RAISE EXCEPTION 'Your delivery must be marked delivered before confirming COD collection.';
    END IF;

    UPDATE public.deliveries
    SET cod_collected = true,
        cod_collected_at = COALESCE(cod_collected_at, NOW()),
        updated_at = NOW()
    WHERE id = v_delivery.id;
  END IF;

  -- Mark order & payment paid ONLY when ALL required non-cancelled deliveries are delivered AND COD-collected
  SELECT bool_and(d.status = 'delivered' AND d.cod_collected = true)
  INTO v_all_collected
  FROM public.deliveries d
  WHERE d.order_id = p_order_id
    AND d.status <> 'cancelled';

  IF COALESCE(v_all_collected, false) THEN
    UPDATE public.orders
    SET payment_status = 'paid',
        updated_at = NOW()
    WHERE id = p_order_id
      AND payment_status = 'pending';

    UPDATE public.payments
    SET status = 'success',
        paid_at = COALESCE(paid_at, NOW()),
        updated_at = NOW()
    WHERE order_id = p_order_id
      AND payment_method = 'cod'
      AND status = 'pending';
  END IF;

  RETURN true;
END;
$$;


-- 7. REPRODUCE REMOTE place_customer_order_unscheduled FOR FRESH ENVIRONMENTS
-- Preserves any already-deployed remote place_customer_order_unscheduled function untouched.
DO $mig$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'place_customer_order_unscheduled'
  ) THEN
    EXECUTE $fn$
      CREATE FUNCTION public.place_customer_order_unscheduled(
        p_address_id UUID,
        p_payment_method TEXT,
        p_delivery_instructions TEXT DEFAULT '',
        p_items JSONB DEFAULT '[]'::JSONB
      )
      RETURNS TABLE (
        order_id UUID,
        order_number TEXT,
        total_amount NUMERIC
      )
      LANGUAGE sql
      SECURITY INVOKER
      SET search_path = ''
      AS $body$
        SELECT
          o.order_id,
          o.order_number,
          o.total_amount
        FROM public.place_customer_order(
          p_address_id,
          p_payment_method,
          CURRENT_DATE,
          NULL::TEXT,
          p_delivery_instructions,
          p_items
        ) AS o;
      $body$;
    $fn$;
  END IF;
END $mig$;


-- 8. REVOKE PUBLIC/ANON EXECUTE ON ROLE HELPERS & ORDER/DELIVERY/PAYMENT RPCS
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_supplier_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_approved_supplier_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_customer_order(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.supplier_update_delivery_status(UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.confirm_cod_payment_collected(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.place_customer_order_unscheduled(UUID, TEXT, TEXT, JSONB) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_supplier_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_approved_supplier_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_customer_order(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.supplier_update_delivery_status(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_cod_payment_collected(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.place_customer_order_unscheduled(UUID, TEXT, TEXT, JSONB) TO authenticated;


-- 9. RESTRICT product-images STORAGE WRITES TO APPROVED, ACTIVE SUPPLIERS OR ADMINS
DROP POLICY IF EXISTS "Suppliers can upload their own product images" ON storage.objects;
DROP POLICY IF EXISTS "Suppliers can update their own product images" ON storage.objects;
DROP POLICY IF EXISTS "Suppliers can delete their own product images" ON storage.objects;

CREATE POLICY "Suppliers can upload their own product images"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'product-images'
  AND (
    (
      (storage.foldername(name))[1] = (SELECT auth.uid()::text)
      AND EXISTS (
        SELECT 1
        FROM public.suppliers s
        WHERE s.user_id = (SELECT auth.uid())
          AND s.status = 'approved'
          AND s.is_active = true
      )
    )
    OR public.is_admin()
  )
);

CREATE POLICY "Suppliers can update their own product images"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'product-images'
  AND (
    (
      (storage.foldername(name))[1] = (SELECT auth.uid()::text)
      AND EXISTS (
        SELECT 1
        FROM public.suppliers s
        WHERE s.user_id = (SELECT auth.uid())
          AND s.status = 'approved'
          AND s.is_active = true
      )
    )
    OR public.is_admin()
  )
)
WITH CHECK (
  bucket_id = 'product-images'
  AND (
    (
      (storage.foldername(name))[1] = (SELECT auth.uid()::text)
      AND EXISTS (
        SELECT 1
        FROM public.suppliers s
        WHERE s.user_id = (SELECT auth.uid())
          AND s.status = 'approved'
          AND s.is_active = true
      )
    )
    OR public.is_admin()
  )
);

CREATE POLICY "Suppliers can delete their own product images"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'product-images'
  AND (
    (
      (storage.foldername(name))[1] = (SELECT auth.uid()::text)
      AND EXISTS (
        SELECT 1
        FROM public.suppliers s
        WHERE s.user_id = (SELECT auth.uid())
          AND s.status = 'approved'
          AND s.is_active = true
      )
    )
    OR public.is_admin()
  )
);
