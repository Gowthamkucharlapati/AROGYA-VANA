-- =====================================================
-- AROGYA VANA
-- PHASE 2B: GRANTS, RLS POLICIES, RPC FUNCTIONS & STORAGE
-- =====================================================

-- 1. EXPLICIT PRIVILEGE GRANTS
-- Needed because 20261210154919_remote_schema.sql revoked default privileges.

GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Public read-only catalogue & directory tables/views
GRANT SELECT ON TABLE public.categories TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.categories TO authenticated;

GRANT SELECT ON TABLE public.communities TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.communities TO authenticated;

GRANT SELECT ON TABLE public.products TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.products TO authenticated;

GRANT SELECT ON TABLE public.public_supplier_directory TO anon, authenticated;

GRANT SELECT ON TABLE public.reviews TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.reviews TO authenticated;

GRANT SELECT ON TABLE public.offers TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.offers TO authenticated;

GRANT SELECT ON TABLE public.supplier_delivery_areas TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.supplier_delivery_areas TO authenticated;

GRANT SELECT ON TABLE public.supplier_communities TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.supplier_communities TO authenticated;

GRANT SELECT ON TABLE public.platform_settings TO anon, authenticated;
GRANT INSERT, UPDATE ON TABLE public.platform_settings TO authenticated;

-- Authenticated user/business tables
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.suppliers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.customer_addresses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.orders TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.order_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.payments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.deliveries TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.wishlists TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cart_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.coverage_watchlist TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.support_tickets TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.notifications TO authenticated;


-- 2. ENABLE ROW LEVEL SECURITY ON NEW TABLES

ALTER TABLE public.wishlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_delivery_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coverage_watchlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;


-- 3. CLEAN UP & COMPLETE RLS POLICIES ON EXISTING TABLES

-- 3a. profiles (remove redundant/insecure update policy, add admin access)
DROP POLICY IF EXISTS "Customers can update their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Admins can update any profile" ON public.profiles;

CREATE POLICY "Users can view their own profile"
ON public.profiles
FOR SELECT
TO authenticated
USING (id = (SELECT auth.uid()));

CREATE POLICY "Users can update their own profile"
ON public.profiles
FOR UPDATE
TO authenticated
USING (id = (SELECT auth.uid()))
WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY "Admins can view all profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (public.is_admin());

CREATE POLICY "Admins can update any profile"
ON public.profiles
FOR UPDATE
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 3b. categories
DROP POLICY IF EXISTS "Admins can view all categories" ON public.categories;
DROP POLICY IF EXISTS "Admins can manage categories" ON public.categories;

CREATE POLICY "Admins can view all categories"
ON public.categories
FOR SELECT
TO authenticated
USING (public.is_admin());

CREATE POLICY "Admins can manage categories"
ON public.categories
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 3c. communities
DROP POLICY IF EXISTS "Admins can view all communities" ON public.communities;
DROP POLICY IF EXISTS "Admins can manage communities" ON public.communities;

CREATE POLICY "Admins can view all communities"
ON public.communities
FOR SELECT
TO authenticated
USING (public.is_admin());

CREATE POLICY "Admins can manage communities"
ON public.communities
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 3d. suppliers
DROP POLICY IF EXISTS "Suppliers can insert their own application" ON public.suppliers;
DROP POLICY IF EXISTS "Suppliers can update their own records" ON public.suppliers;
DROP POLICY IF EXISTS "Admins can view all suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Admins can update any supplier" ON public.suppliers;

CREATE POLICY "Suppliers can insert their own application"
ON public.suppliers
FOR INSERT
TO authenticated
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND status = 'pending'
  AND is_active = false
);

CREATE POLICY "Suppliers can update their own records"
ON public.suppliers
FOR UPDATE
TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "Admins can view all suppliers"
ON public.suppliers
FOR SELECT
TO authenticated
USING (public.is_admin());

CREATE POLICY "Admins can update any supplier"
ON public.suppliers
FOR UPDATE
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 3e. supplier_communities
DROP POLICY IF EXISTS "Suppliers can manage their own communities" ON public.supplier_communities;
DROP POLICY IF EXISTS "Admins can manage supplier communities" ON public.supplier_communities;

CREATE POLICY "Suppliers can manage their own communities"
ON public.supplier_communities
FOR ALL
TO authenticated
USING (supplier_id = public.current_supplier_id())
WITH CHECK (supplier_id = public.current_supplier_id());

CREATE POLICY "Admins can manage supplier communities"
ON public.supplier_communities
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 3f. customer_addresses (admin read for order/delivery support)
DROP POLICY IF EXISTS "Admins can view customer addresses" ON public.customer_addresses;

CREATE POLICY "Admins can view customer addresses"
ON public.customer_addresses
FOR SELECT
TO authenticated
USING (public.is_admin());

-- 3g. products (respect moderation_status, add supplier delete + admin moderation)
DROP POLICY IF EXISTS "Anyone can view published products" ON public.products;
DROP POLICY IF EXISTS "Suppliers can delete their own products" ON public.products;
DROP POLICY IF EXISTS "Admins can view all products" ON public.products;
DROP POLICY IF EXISTS "Admins can update any product" ON public.products;

CREATE POLICY "Anyone can view published products"
ON public.products
FOR SELECT
TO anon, authenticated
USING (
  status = 'published'
  AND moderation_status = 'approved'
);

CREATE POLICY "Suppliers can delete their own products"
ON public.products
FOR DELETE
TO authenticated
USING (supplier_id = public.current_supplier_id());

CREATE POLICY "Admins can view all products"
ON public.products
FOR SELECT
TO authenticated
USING (public.is_admin());

CREATE POLICY "Admins can update any product"
ON public.products
FOR UPDATE
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 3h. orders (add supplier view/update & admin access)
DROP POLICY IF EXISTS "Suppliers can view orders containing their items" ON public.orders;
DROP POLICY IF EXISTS "Admins can view all orders" ON public.orders;
DROP POLICY IF EXISTS "Admins can update any order" ON public.orders;

CREATE POLICY "Suppliers can view orders containing their items"
ON public.orders
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.order_items oi
    WHERE oi.order_id = orders.id
      AND oi.supplier_id = public.current_supplier_id()
  )
);

CREATE POLICY "Admins can view all orders"
ON public.orders
FOR SELECT
TO authenticated
USING (public.is_admin());

CREATE POLICY "Admins can update any order"
ON public.orders
FOR UPDATE
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 3i. order_items (add supplier & admin read)
DROP POLICY IF EXISTS "Suppliers can view their order items" ON public.order_items;
DROP POLICY IF EXISTS "Admins can view all order items" ON public.order_items;

CREATE POLICY "Suppliers can view their order items"
ON public.order_items
FOR SELECT
TO authenticated
USING (supplier_id = public.current_supplier_id());

CREATE POLICY "Admins can view all order items"
ON public.order_items
FOR SELECT
TO authenticated
USING (public.is_admin());

-- 3j. payments (add supplier read & admin read/update)
DROP POLICY IF EXISTS "Suppliers can view payments for their orders" ON public.payments;
DROP POLICY IF EXISTS "Admins can view all payments" ON public.payments;
DROP POLICY IF EXISTS "Admins can update any payment" ON public.payments;

CREATE POLICY "Suppliers can view payments for their orders"
ON public.payments
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.order_items oi
    WHERE oi.order_id = payments.order_id
      AND oi.supplier_id = public.current_supplier_id()
  )
);

CREATE POLICY "Admins can view all payments"
ON public.payments
FOR SELECT
TO authenticated
USING (public.is_admin());

CREATE POLICY "Admins can update any payment"
ON public.payments
FOR UPDATE
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 3k. deliveries (add supplier read/update & admin access)
DROP POLICY IF EXISTS "Suppliers can view their deliveries" ON public.deliveries;
DROP POLICY IF EXISTS "Suppliers can update their deliveries" ON public.deliveries;
DROP POLICY IF EXISTS "Admins can view all deliveries" ON public.deliveries;
DROP POLICY IF EXISTS "Admins can update any delivery" ON public.deliveries;

CREATE POLICY "Suppliers can view their deliveries"
ON public.deliveries
FOR SELECT
TO authenticated
USING (supplier_id = public.current_supplier_id());

CREATE POLICY "Suppliers can update their deliveries"
ON public.deliveries
FOR UPDATE
TO authenticated
USING (supplier_id = public.current_supplier_id())
WITH CHECK (supplier_id = public.current_supplier_id());

CREATE POLICY "Admins can view all deliveries"
ON public.deliveries
FOR SELECT
TO authenticated
USING (public.is_admin());

CREATE POLICY "Admins can update any delivery"
ON public.deliveries
FOR UPDATE
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 3l. reviews (hide moderated reviews publicly, allow supplier replies & admin moderation)
DROP POLICY IF EXISTS "Anyone can view reviews" ON public.reviews;
DROP POLICY IF EXISTS "Suppliers can view reviews on their products" ON public.reviews;
DROP POLICY IF EXISTS "Suppliers can reply to reviews on their products" ON public.reviews;
DROP POLICY IF EXISTS "Admins can manage all reviews" ON public.reviews;

CREATE POLICY "Anyone can view reviews"
ON public.reviews
FOR SELECT
TO anon, authenticated
USING (status = 'published');

CREATE POLICY "Customers can view their own reviews"
ON public.reviews
FOR SELECT
TO authenticated
USING (customer_id = (SELECT auth.uid()));

CREATE POLICY "Suppliers can view reviews on their products"
ON public.reviews
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.products p
    WHERE p.id = reviews.product_id
      AND p.supplier_id = public.current_supplier_id()
  )
);

CREATE POLICY "Suppliers can reply to reviews on their products"
ON public.reviews
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.products p
    WHERE p.id = reviews.product_id
      AND p.supplier_id = public.current_supplier_id()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.products p
    WHERE p.id = reviews.product_id
      AND p.supplier_id = public.current_supplier_id()
  )
);

CREATE POLICY "Admins can manage all reviews"
ON public.reviews
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());


-- 4. RLS POLICIES FOR NEW TABLES

-- 4a. wishlists
CREATE POLICY "Customers can manage their own wishlist"
ON public.wishlists
FOR ALL
TO authenticated
USING (customer_id = (SELECT auth.uid()))
WITH CHECK (customer_id = (SELECT auth.uid()));

-- 4b. cart_items
CREATE POLICY "Customers can manage their own cart"
ON public.cart_items
FOR ALL
TO authenticated
USING (customer_id = (SELECT auth.uid()))
WITH CHECK (customer_id = (SELECT auth.uid()));

-- 4c. offers
CREATE POLICY "Anyone can view active published offers"
ON public.offers
FOR SELECT
TO anon, authenticated
USING (
  status = 'published'
  AND CURRENT_DATE BETWEEN start_date AND end_date
);

CREATE POLICY "Suppliers can manage their own offers"
ON public.offers
FOR ALL
TO authenticated
USING (supplier_id = public.current_supplier_id())
WITH CHECK (supplier_id = public.current_supplier_id());

CREATE POLICY "Admins can manage all offers"
ON public.offers
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 4d. supplier_delivery_areas
CREATE POLICY "Anyone can view active delivery areas"
ON public.supplier_delivery_areas
FOR SELECT
TO anon, authenticated
USING (is_active = true);

CREATE POLICY "Suppliers can manage their own delivery areas"
ON public.supplier_delivery_areas
FOR ALL
TO authenticated
USING (supplier_id = public.current_supplier_id())
WITH CHECK (supplier_id = public.current_supplier_id());

CREATE POLICY "Admins can manage all delivery areas"
ON public.supplier_delivery_areas
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 4e. coverage_watchlist
CREATE POLICY "Admins can manage coverage watchlist"
ON public.coverage_watchlist
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 4f. support_tickets
CREATE POLICY "Users can view their own support tickets"
ON public.support_tickets
FOR SELECT
TO authenticated
USING (user_id = (SELECT auth.uid()));

CREATE POLICY "Users can create their own support tickets"
ON public.support_tickets
FOR INSERT
TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "Admins can view and manage all support tickets"
ON public.support_tickets
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 4g. notifications
CREATE POLICY "Users can view their own notifications"
ON public.notifications
FOR SELECT
TO authenticated
USING (user_id = (SELECT auth.uid()));

CREATE POLICY "Users can mark their own notifications read"
ON public.notifications
FOR UPDATE
TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "Admins can manage all notifications"
ON public.notifications
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 4h. platform_settings
CREATE POLICY "Anyone can view platform settings"
ON public.platform_settings
FOR SELECT
TO anon, authenticated
USING (true);

CREATE POLICY "Admins can update platform settings"
ON public.platform_settings
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());


-- 5. ATOMIC ORDER MANAGEMENT RPCS

CREATE OR REPLACE FUNCTION public.place_customer_order(
  p_address_id UUID,
  p_payment_method TEXT,
  p_delivery_date DATE,
  p_delivery_slot TEXT,
  p_delivery_instructions TEXT DEFAULT '',
  p_items JSONB DEFAULT '[]'::JSONB
)
RETURNS TABLE (
  order_id UUID,
  order_number TEXT,
  total_amount NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_customer_id UUID := auth.uid();
  v_order_id UUID;
  v_order_number TEXT;
  v_subtotal NUMERIC(12,2) := 0;
  v_delivery_fee NUMERIC(12,2) := 0;
  v_free_above NUMERIC(12,2) := 500;
  v_total NUMERIC(12,2) := 0;
  v_item JSONB;
  v_product RECORD;
  v_qty INTEGER;
  v_discount INTEGER;
  v_unit_price NUMERIC(12,2);
  v_line_total NUMERIC(12,2);
  v_supplier_id UUID;
BEGIN
  IF v_customer_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to place an order.';
  END IF;

  IF p_payment_method NOT IN ('cod', 'online') THEN
    RAISE EXCEPTION 'Invalid payment method.';
  END IF;

  IF p_delivery_date IS NULL OR p_delivery_date < CURRENT_DATE THEN
    RAISE EXCEPTION 'Invalid delivery date.';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Order must contain at least one item.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.customer_addresses ca
    WHERE ca.id = p_address_id
      AND ca.customer_id = v_customer_id
  ) THEN
    RAISE EXCEPTION 'Invalid delivery address.';
  END IF;

  SELECT COALESCE(ps.free_delivery_above, 500)
  INTO v_free_above
  FROM public.platform_settings ps
  WHERE ps.id = 'default';

  v_order_number := 'AV-' || to_char(NOW(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.orders (
    customer_id,
    address_id,
    order_number,
    status,
    payment_method,
    payment_status,
    scheduled_delivery_date,
    scheduled_delivery_slot,
    delivery_instructions
  )
  VALUES (
    v_customer_id,
    p_address_id,
    v_order_number,
    'placed',
    p_payment_method,
    'pending',
    p_delivery_date,
    p_delivery_slot,
    NULLIF(trim(COALESCE(p_delivery_instructions, '')), '')
  )
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := COALESCE((v_item ->> 'quantity')::INTEGER, 0);
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Invalid item quantity.';
    END IF;

    SELECT p.*
    INTO v_product
    FROM public.products p
    JOIN public.suppliers s ON s.id = p.supplier_id
    WHERE p.id = (v_item ->> 'product_id')::UUID
      AND p.status = 'published'
      AND p.moderation_status = 'approved'
      AND s.status = 'approved'
      AND s.is_active = true
    FOR UPDATE OF p;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'One or more products are unavailable.';
    END IF;

    IF v_product.stock_quantity < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for product %.', v_product.name;
    END IF;

    -- Apply active published offer discount if present
    SELECT COALESCE(MAX(o.discount_percent), 0)
    INTO v_discount
    FROM public.offers o
    WHERE o.product_id = v_product.id
      AND o.status = 'published'
      AND CURRENT_DATE BETWEEN o.start_date AND o.end_date;

    v_unit_price := ROUND(v_product.price * (1 - (v_discount::NUMERIC / 100.0)), 2);
    v_line_total := v_unit_price * v_qty;
    v_subtotal := v_subtotal + v_line_total;

    INSERT INTO public.order_items (
      order_id,
      product_id,
      supplier_id,
      product_name,
      product_image,
      unit,
      quantity,
      unit_price,
      total_price
    )
    VALUES (
      v_order_id,
      v_product.id,
      v_product.supplier_id,
      v_product.name,
      COALESCE(v_product.images[1], NULL),
      v_product.unit,
      v_qty,
      v_unit_price,
      v_line_total
    );

    UPDATE public.products
    SET stock_quantity = stock_quantity - v_qty,
        updated_at = NOW()
    WHERE id = v_product.id;
  END LOOP;

  v_total := v_subtotal + v_delivery_fee;

  UPDATE public.orders
  SET subtotal = v_subtotal,
      delivery_fee = v_delivery_fee,
      total_amount = v_total,
      updated_at = NOW()
  WHERE id = v_order_id;

  INSERT INTO public.payments (
    order_id,
    amount,
    payment_method,
    status,
    refund_status
  )
  VALUES (
    v_order_id,
    v_total,
    p_payment_method,
    'pending',
    CASE WHEN p_payment_method = 'cod' THEN 'not_applicable' ELSE 'not_requested' END
  );

  -- Create one delivery record and notification per distinct supplier in the order
  FOR v_supplier_id IN
    SELECT DISTINCT oi.supplier_id
    FROM public.order_items oi
    WHERE oi.order_id = v_order_id
  LOOP
    INSERT INTO public.deliveries (
      order_id,
      supplier_id,
      status
    )
    VALUES (
      v_order_id,
      v_supplier_id,
      'pending'
    )
    ON CONFLICT (order_id, supplier_id) DO NOTHING;

    INSERT INTO public.notifications (
      user_id,
      type,
      title,
      message,
      metadata
    )
    SELECT
      s.user_id,
      'order',
      'New Order Received',
      format('Order %s has been placed.', v_order_number),
      jsonb_build_object('order_id', v_order_id, 'order_number', v_order_number)
    FROM public.suppliers s
    WHERE s.id = v_supplier_id;
  END LOOP;

  DELETE FROM public.cart_items
  WHERE customer_id = v_customer_id;

  RETURN QUERY SELECT v_order_id, v_order_number, v_total;
END;
$$;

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
  v_customer_id UUID := auth.uid();
  v_order RECORD;
  v_item RECORD;
BEGIN
  IF v_customer_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
    AND customer_id = v_customer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;

  IF v_order.status NOT IN ('placed', 'confirmed') THEN
    RAISE EXCEPTION 'This order can no longer be cancelled.';
  END IF;

  UPDATE public.orders
  SET status = 'cancelled',
      cancellation_reason = NULLIF(trim(COALESCE(p_reason, '')), ''),
      updated_at = NOW()
  WHERE id = p_order_id;

  -- Restore stock
  FOR v_item IN
    SELECT product_id, quantity
    FROM public.order_items
    WHERE order_id = p_order_id AND product_id IS NOT NULL
  LOOP
    UPDATE public.products
    SET stock_quantity = stock_quantity + v_item.quantity,
        updated_at = NOW()
    WHERE id = v_item.product_id;
  END LOOP;

  -- Update payment refund status if paid online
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
  v_supplier_id UUID := public.current_supplier_id();
  v_order_status TEXT;
BEGIN
  IF v_supplier_id IS NULL THEN
    RAISE EXCEPTION 'Supplier account required.';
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

  UPDATE public.deliveries
  SET status = p_status,
      tracking_notes = COALESCE(NULLIF(trim(COALESCE(p_tracking_notes, '')), ''), tracking_notes),
      delivered_at = CASE WHEN p_status = 'delivered' THEN NOW() ELSE delivered_at END,
      updated_at = NOW()
  WHERE order_id = p_order_id
    AND supplier_id = v_supplier_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Delivery record not found for this supplier.';
  END IF;

  v_order_status := CASE p_status
    WHEN 'accepted' THEN 'confirmed'
    WHEN 'packing' THEN 'packing'
    WHEN 'ready_for_pickup' THEN 'ready_for_delivery'
    WHEN 'picked_up' THEN 'out_for_delivery'
    WHEN 'out_for_delivery' THEN 'out_for_delivery'
    WHEN 'delivered' THEN 'delivered'
    ELSE NULL
  END;

  IF v_order_status IS NOT NULL THEN
    UPDATE public.orders
    SET status = v_order_status,
        payment_status = CASE
          WHEN v_order_status = 'delivered' AND payment_method = 'cod' THEN 'paid'
          ELSE payment_status
        END,
        updated_at = NOW()
    WHERE id = p_order_id
      AND status <> 'cancelled';

    IF v_order_status = 'delivered' THEN
      UPDATE public.payments
      SET status = 'success',
          paid_at = COALESCE(paid_at, NOW()),
          updated_at = NOW()
      WHERE order_id = p_order_id
        AND payment_method = 'cod'
        AND status = 'pending';
    END IF;
  END IF;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_supplier_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.place_customer_order(UUID, TEXT, DATE, TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_customer_order(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.supplier_update_delivery_status(UUID, TEXT, TEXT) TO authenticated;


-- 6. SUPABASE STORAGE BUCKET & OBJECT POLICIES

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public can view product images" ON storage.objects;
DROP POLICY IF EXISTS "Suppliers can upload their own product images" ON storage.objects;
DROP POLICY IF EXISTS "Suppliers can update their own product images" ON storage.objects;
DROP POLICY IF EXISTS "Suppliers can delete their own product images" ON storage.objects;

CREATE POLICY "Public can view product images"
ON storage.objects
FOR SELECT
TO anon, authenticated
USING (bucket_id = 'product-images');

CREATE POLICY "Suppliers can upload their own product images"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'product-images'
  AND (
    (storage.foldername(name))[1] = auth.uid()::text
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
    (storage.foldername(name))[1] = auth.uid()::text
    OR public.is_admin()
  )
)
WITH CHECK (
  bucket_id = 'product-images'
  AND (
    (storage.foldername(name))[1] = auth.uid()::text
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
    (storage.foldername(name))[1] = auth.uid()::text
    OR public.is_admin()
  )
);
