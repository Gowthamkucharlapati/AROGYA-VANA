-- =====================================================
-- AROGYA VANA
-- PHASE 2A: NON-DESTRUCTIVE SCHEMA EXTENSIONS & NEW TABLES
-- =====================================================

-- 1. SHARED TRIGGER & ROLE HELPER FUNCTIONS

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'admin'
      AND COALESCE(p.status, 'active') = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.current_supplier_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT s.id
  FROM public.suppliers s
  WHERE s.user_id = auth.uid()
  LIMIT 1;
$$;

-- Prevent non-admin users from escalating their own role, status, or admin_role
CREATE OR REPLACE FUNCTION public.protect_profile_privileged_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Only administrators can change profile role.';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Only administrators can change account status.';
  END IF;

  IF NEW.admin_role IS DISTINCT FROM OLD.admin_role THEN
    RAISE EXCEPTION 'Only administrators can change admin permissions.';
  END IF;

  RETURN NEW;
END;
$$;

-- Sync profile role when an admin approves/reactivates or suspends a supplier
CREATE OR REPLACE FUNCTION public.sync_supplier_approval_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'approved' THEN
    NEW.is_active := true;
    UPDATE public.profiles
    SET role = 'supplier', updated_at = NOW()
    WHERE id = NEW.user_id AND role = 'customer';
  ELSIF NEW.status IN ('suspended', 'rejected') THEN
    NEW.is_active := false;
  END IF;

  RETURN NEW;
END;
$$;

-- Prevent non-admin suppliers from self-approving or changing restricted fields
CREATE OR REPLACE FUNCTION public.protect_supplier_privileged_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.is_active IS DISTINCT FROM OLD.is_active
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason THEN
    RAISE EXCEPTION 'Only administrators can change supplier approval status or ownership.';
  END IF;

  RETURN NEW;
END;
$$;

-- Prevent non-admin users from overriding admin offer suspension or notes
CREATE OR REPLACE FUNCTION public.protect_offer_moderation_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'suspended' AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Suspended offers can only be reactivated by an administrator.';
  END IF;

  IF NEW.admin_note IS DISTINCT FROM OLD.admin_note THEN
    RAISE EXCEPTION 'Only administrators can edit admin notes.';
  END IF;

  RETURN NEW;
END;
$$;

-- Restrict review updates so customers and suppliers cannot alter moderation/immutable fields
CREATE OR REPLACE FUNCTION public.protect_review_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.customer_id IS DISTINCT FROM OLD.customer_id
     OR NEW.product_id IS DISTINCT FROM OLD.product_id
     OR NEW.order_item_id IS DISTINCT FROM OLD.order_item_id
     OR NEW.is_verified_purchase IS DISTINCT FROM OLD.is_verified_purchase
     OR NEW.moderation_history IS DISTINCT FROM OLD.moderation_history THEN
    RAISE EXCEPTION 'Protected review fields cannot be modified.';
  END IF;

  -- If caller is the supplier (not the customer author), allow only reply/report fields
  IF auth.uid() <> OLD.customer_id THEN
    IF NEW.rating IS DISTINCT FROM OLD.rating
       OR NEW.review_text IS DISTINCT FROM OLD.review_text THEN
      RAISE EXCEPTION 'Suppliers cannot edit customer ratings or review text.';
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status
       AND NOT (OLD.status = 'published' AND NEW.status = 'reported') THEN
      RAISE EXCEPTION 'Only administrators can change review moderation status.';
    END IF;
  ELSE
    -- Customer author cannot self-publish a hidden/removed review
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Only administrators can change review moderation status.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


-- 2. EXTEND EXISTING TABLES (NON-DESTRUCTIVE)

-- 2a. profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS admin_role TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_status_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_status_check
      CHECK (status IN ('active', 'suspended'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_admin_role_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_admin_role_check
      CHECK (admin_role IS NULL OR admin_role IN ('Super Admin', 'Support Admin', 'Operations Admin'));
  END IF;
END $$;

-- Update handle_new_user to also capture email from auth.users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    full_name,
    phone,
    email
  )
  VALUES (
    NEW.id,
    NEW.raw_user_meta_data ->> 'full_name',
    NEW.phone,
    NEW.email
  )
  ON CONFLICT (id) DO UPDATE
  SET
    email = COALESCE(EXCLUDED.email, public.profiles.email),
    phone = COALESCE(EXCLUDED.phone, public.profiles.phone);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_privileged_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_privileged_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_privileged_fields();

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2b. communities
ALTER TABLE public.communities
  ADD COLUMN IF NOT EXISTS locality TEXT,
  ADD COLUMN IF NOT EXISTS pincodes TEXT[] DEFAULT '{}'::TEXT[];

-- 2c. suppliers
ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS contact_person TEXT,
  ADD COLUMN IF NOT EXISTS supplier_type TEXT NOT NULL DEFAULT 'Farm',
  ADD COLUMN IF NOT EXISTS business_categories TEXT[] DEFAULT '{}'::TEXT[],
  ADD COLUMN IF NOT EXISTS delivery_areas_note TEXT,
  ADD COLUMN IF NOT EXISTS delivery_available BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS opening_time TIME DEFAULT '08:00',
  ADD COLUMN IF NOT EXISTS closing_time TIME DEFAULT '20:00',
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'approved',
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- New supplier registrations default to 'pending' while preserving existing approved rows
ALTER TABLE public.suppliers
  ALTER COLUMN status SET DEFAULT 'pending';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.suppliers'::regclass
      AND conname = 'suppliers_status_check'
  ) THEN
    ALTER TABLE public.suppliers
      ADD CONSTRAINT suppliers_status_check
      CHECK (status IN ('pending', 'approved', 'rejected', 'suspended'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.suppliers'::regclass
      AND conname = 'suppliers_type_check'
  ) THEN
    ALTER TABLE public.suppliers
      ADD CONSTRAINT suppliers_type_check
      CHECK (supplier_type IN ('Farm', 'Business'));
  END IF;
END $$;

DROP TRIGGER IF EXISTS trg_protect_supplier_privileged_fields ON public.suppliers;
CREATE TRIGGER trg_protect_supplier_privileged_fields
  BEFORE UPDATE ON public.suppliers
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_supplier_privileged_fields();

DROP TRIGGER IF EXISTS trg_sync_supplier_approval_role ON public.suppliers;
CREATE TRIGGER trg_sync_supplier_approval_role
  BEFORE INSERT OR UPDATE OF status ON public.suppliers
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_supplier_approval_role();

DROP TRIGGER IF EXISTS trg_suppliers_updated_at ON public.suppliers;
CREATE TRIGGER trg_suppliers_updated_at
  BEFORE UPDATE ON public.suppliers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Ensure public_supplier_directory view is tracked in migrations
CREATE OR REPLACE VIEW public.public_supplier_directory AS
SELECT
  s.id,
  s.business_name,
  s.description,
  s.city,
  s.state,
  s.delivery_available,
  s.opening_time,
  s.closing_time
FROM public.suppliers s
WHERE s.is_active = true
  AND s.status = 'approved';

-- 2d. customer_addresses
ALTER TABLE public.customer_addresses
  ADD COLUMN IF NOT EXISTS house TEXT,
  ADD COLUMN IF NOT EXISTS street TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS state TEXT,
  ADD COLUMN IF NOT EXISTS address_type TEXT NOT NULL DEFAULT 'Home',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.customer_addresses'::regclass
      AND conname = 'customer_addresses_type_check'
  ) THEN
    ALTER TABLE public.customer_addresses
      ADD CONSTRAINT customer_addresses_type_check
      CHECK (address_type IN ('Home', 'Work', 'Other'));
  END IF;
END $$;

DROP TRIGGER IF EXISTS trg_customer_addresses_updated_at ON public.customer_addresses;
CREATE TRIGGER trg_customer_addresses_updated_at
  BEFORE UPDATE ON public.customer_addresses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2e. products
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'approved',
  ADD COLUMN IF NOT EXISTS moderation_note TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.products'::regclass
      AND conname = 'products_moderation_status_check'
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_moderation_status_check
      CHECK (moderation_status IN ('pending', 'approved', 'rejected', 'suspended'));
  END IF;
END $$;

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2f. orders (add 'rejected' status safely)
DO $$
DECLARE
  v_constraint TEXT;
BEGIN
  SELECT conname INTO v_constraint
  FROM pg_constraint
  WHERE conrelid = 'public.orders'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%placed%confirmed%';

  IF v_constraint IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT %I', v_constraint);
  END IF;

  ALTER TABLE public.orders
    ADD CONSTRAINT orders_status_check
    CHECK (status IN (
      'placed',
      'confirmed',
      'packing',
      'ready_for_delivery',
      'out_for_delivery',
      'delivered',
      'cancelled',
      'rejected'
    ));
END $$;

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2g. payments (refund tracking fields)
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS refund_status TEXT NOT NULL DEFAULT 'not_requested',
  ADD COLUMN IF NOT EXISTS refund_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refund_reason TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.payments'::regclass
      AND conname = 'payments_refund_status_check'
  ) THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT payments_refund_status_check
      CHECK (refund_status IN (
        'not_requested',
        'not_applicable',
        'pending',
        'processing',
        'completed',
        'failed'
      ));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.payments'::regclass
      AND conname = 'payments_refund_amount_check'
  ) THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT payments_refund_amount_check
      CHECK (refund_amount >= 0);
  END IF;
END $$;

DROP TRIGGER IF EXISTS trg_payments_updated_at ON public.payments;
CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2h. deliveries (issue tracking + status extension)
ALTER TABLE public.deliveries
  ADD COLUMN IF NOT EXISTS community_id UUID REFERENCES public.communities(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS issue_notes TEXT;

DO $$
DECLARE
  v_constraint TEXT;
BEGIN
  SELECT conname INTO v_constraint
  FROM pg_constraint
  WHERE conrelid = 'public.deliveries'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%ready_for_pickup%';

  IF v_constraint IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.deliveries DROP CONSTRAINT %I', v_constraint);
  END IF;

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
      'issue_reported'
    ));
END $$;

DROP TRIGGER IF EXISTS trg_deliveries_updated_at ON public.deliveries;
CREATE TRIGGER trg_deliveries_updated_at
  BEFORE UPDATE ON public.deliveries
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2i. reviews (supplier reply + admin moderation)
ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'published',
  ADD COLUMN IF NOT EXISTS is_verified_purchase BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS is_reported BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS report_reason TEXT,
  ADD COLUMN IF NOT EXISTS supplier_reply TEXT,
  ADD COLUMN IF NOT EXISTS replied_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS moderation_history JSONB NOT NULL DEFAULT '[]'::JSONB;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.reviews'::regclass
      AND conname = 'reviews_status_check'
  ) THEN
    ALTER TABLE public.reviews
      ADD CONSTRAINT reviews_status_check
      CHECK (status IN ('published', 'reported', 'under_review', 'hidden', 'removed', 'dismissed'));
  END IF;
END $$;

DROP TRIGGER IF EXISTS trg_protect_review_fields ON public.reviews;
CREATE TRIGGER trg_protect_review_fields
  BEFORE UPDATE ON public.reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_review_fields();

DROP TRIGGER IF EXISTS trg_reviews_updated_at ON public.reviews;
CREATE TRIGGER trg_reviews_updated_at
  BEFORE UPDATE ON public.reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();


-- 3. NEW TABLES FOR MISSING WORKFLOWS

-- 3a. wishlists
CREATE TABLE IF NOT EXISTS public.wishlists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (customer_id, product_id)
);

-- 3b. cart_items
CREATE TABLE IF NOT EXISTS public.cart_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (customer_id, product_id)
);

DROP TRIGGER IF EXISTS trg_cart_items_updated_at ON public.cart_items;
CREATE TRIGGER trg_cart_items_updated_at
  BEFORE UPDATE ON public.cart_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3c. offers
CREATE TABLE IF NOT EXISTS public.offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  discount_percent INTEGER NOT NULL CHECK (discount_percent BETWEEN 1 AND 100),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'published'
    CHECK (status IN ('published', 'under_review', 'suspended')),
  admin_note TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CHECK (end_date >= start_date)
);

DROP TRIGGER IF EXISTS trg_protect_offer_moderation_fields ON public.offers;
CREATE TRIGGER trg_protect_offer_moderation_fields
  BEFORE UPDATE ON public.offers
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_offer_moderation_fields();

DROP TRIGGER IF EXISTS trg_offers_updated_at ON public.offers;
CREATE TRIGGER trg_offers_updated_at
  BEFORE UPDATE ON public.offers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3d. supplier_delivery_areas (PIN-code level delivery coverage)
CREATE TABLE IF NOT EXISTS public.supplier_delivery_areas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  pincode TEXT NOT NULL CHECK (pincode ~ '^[1-9][0-9]{5}$'),
  post_office TEXT,
  district TEXT,
  state TEXT,
  office_count INTEGER DEFAULT 1 CHECK (office_count >= 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (supplier_id, pincode)
);

DROP TRIGGER IF EXISTS trg_supplier_delivery_areas_updated_at ON public.supplier_delivery_areas;
CREATE TRIGGER trg_supplier_delivery_areas_updated_at
  BEFORE UPDATE ON public.supplier_delivery_areas
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3e. coverage_watchlist (Admin uncovered PIN watchlist)
CREATE TABLE IF NOT EXISTS public.coverage_watchlist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pincode TEXT NOT NULL UNIQUE CHECK (pincode ~ '^[1-9][0-9]{5}$'),
  post_office TEXT,
  district TEXT,
  state TEXT,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3f. support_tickets (Customer & Supplier support)
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_role TEXT NOT NULL CHECK (user_role IN ('customer', 'supplier')),
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  contact_name TEXT NOT NULL,
  contact_phone TEXT,
  category TEXT NOT NULL,
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'medium', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  admin_response TEXT,
  responded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  responded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_support_tickets_updated_at ON public.support_tickets;
CREATE TRIGGER trg_support_tickets_updated_at
  BEFORE UPDATE ON public.support_tickets
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3g. notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT false,
  metadata JSONB DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3h. platform_settings (singleton configuration)
CREATE TABLE IF NOT EXISTS public.platform_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  marketplace_name TEXT NOT NULL DEFAULT 'AROGYA VANA',
  support_phone TEXT DEFAULT '9876543210',
  support_email TEXT DEFAULT 'support@arogyavana.com',
  platform_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (platform_fee_percent BETWEEN 0 AND 100),
  standard_delivery_estimate TEXT NOT NULL DEFAULT '1-2 days',
  free_delivery_above NUMERIC(12,2) NOT NULL DEFAULT 500 CHECK (free_delivery_above >= 0),
  allow_scheduled_delivery BOOLEAN NOT NULL DEFAULT true,
  allow_delivery_instructions BOOLEAN NOT NULL DEFAULT true,
  max_offer_discount_percent INTEGER NOT NULL DEFAULT 50 CHECK (max_offer_discount_percent BETWEEN 1 AND 100),
  notification_preferences JSONB NOT NULL DEFAULT '{
    "orderUpdates": true,
    "supplierUpdates": true,
    "customerComplaints": true,
    "smsNotifications": true,
    "inAppNotifications": true
  }'::JSONB,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO public.platform_settings (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS trg_platform_settings_updated_at ON public.platform_settings;
CREATE TRIGGER trg_platform_settings_updated_at
  BEFORE UPDATE ON public.platform_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();


-- 4. INDEXES FOR NEW COLUMNS & TABLES

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_suppliers_status ON public.suppliers(status);
CREATE INDEX IF NOT EXISTS idx_products_moderation_status ON public.products(moderation_status);
CREATE INDEX IF NOT EXISTS idx_reviews_status ON public.reviews(status);
CREATE INDEX IF NOT EXISTS idx_wishlists_customer ON public.wishlists(customer_id);
CREATE INDEX IF NOT EXISTS idx_cart_items_customer ON public.cart_items(customer_id);
CREATE INDEX IF NOT EXISTS idx_offers_product_dates ON public.offers(product_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_offers_supplier ON public.offers(supplier_id);
CREATE INDEX IF NOT EXISTS idx_delivery_areas_pincode ON public.supplier_delivery_areas(pincode) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_delivery_areas_supplier ON public.supplier_delivery_areas(supplier_id);
CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON public.support_tickets(user_id);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON public.support_tickets(status);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);
