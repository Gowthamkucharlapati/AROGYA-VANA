-- =====================================================
-- AROGYA VANA
-- ORDER MANAGEMENT - PHASE 2
-- =====================================================

-- 1. ORDERS
CREATE TABLE IF NOT EXISTS public.orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID NOT NULL REFERENCES public.profiles(id),
    address_id UUID REFERENCES public.customer_addresses(id)
        ON DELETE SET NULL,

    order_number TEXT NOT NULL UNIQUE,

    status TEXT NOT NULL DEFAULT 'placed'
        CHECK (status IN (
            'placed',
            'confirmed',
            'packing',
            'ready_for_delivery',
            'out_for_delivery',
            'delivered',
            'cancelled'
        )),

    subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
    delivery_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
    discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,

    payment_method TEXT NOT NULL
        CHECK (payment_method IN ('cod', 'online')),

    payment_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (payment_status IN (
            'pending',
            'paid',
            'failed',
            'refunded'
        )),

    scheduled_delivery_date DATE,
    scheduled_delivery_slot TEXT,
    delivery_instructions TEXT,

    cancellation_reason TEXT,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);


-- 2. ORDER ITEMS
CREATE TABLE IF NOT EXISTS public.order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id UUID NOT NULL REFERENCES public.orders(id)
        ON DELETE CASCADE,

    product_id UUID REFERENCES public.products(id)
        ON DELETE SET NULL,

    supplier_id UUID NOT NULL REFERENCES public.suppliers(id),

    product_name TEXT NOT NULL,
    product_image TEXT,
    unit TEXT NOT NULL,

    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
    total_price NUMERIC(12,2) NOT NULL CHECK (total_price >= 0),

    created_at TIMESTAMPTZ DEFAULT NOW()
);


-- 3. PAYMENTS
CREATE TABLE IF NOT EXISTS public.payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id UUID NOT NULL REFERENCES public.orders(id)
        ON DELETE CASCADE,

    amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),

    payment_method TEXT NOT NULL
        CHECK (payment_method IN ('cod', 'online')),

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN (
            'pending',
            'success',
            'failed',
            'refunded'
        )),

    gateway_name TEXT,
    gateway_transaction_id TEXT,
    gateway_order_id TEXT,

    paid_at TIMESTAMPTZ,
    refunded_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);


-- 4. DELIVERIES
CREATE TABLE IF NOT EXISTS public.deliveries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id UUID NOT NULL REFERENCES public.orders(id)
        ON DELETE CASCADE,

    supplier_id UUID NOT NULL REFERENCES public.suppliers(id),

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN (
            'pending',
            'accepted',
            'packing',
            'ready_for_pickup',
            'picked_up',
            'out_for_delivery',
            'delivered',
            'failed'
        )),

    delivery_partner_name TEXT,
    delivery_partner_phone TEXT,

    tracking_notes TEXT,

    estimated_delivery_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE (order_id, supplier_id)
);


-- 5. REVIEWS
CREATE TABLE IF NOT EXISTS public.reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    customer_id UUID NOT NULL REFERENCES public.profiles(id),

    product_id UUID NOT NULL REFERENCES public.products(id)
        ON DELETE CASCADE,

    order_item_id UUID NOT NULL UNIQUE
        REFERENCES public.order_items(id)
        ON DELETE CASCADE,

    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),

    review_text TEXT,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);


-- =====================================================
-- INDEXES
-- =====================================================

CREATE INDEX IF NOT EXISTS idx_orders_customer
ON public.orders(customer_id);

CREATE INDEX IF NOT EXISTS idx_orders_status
ON public.orders(status);

CREATE INDEX IF NOT EXISTS idx_orders_created
ON public.orders(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_order_items_order
ON public.order_items(order_id);

CREATE INDEX IF NOT EXISTS idx_order_items_supplier
ON public.order_items(supplier_id);

CREATE INDEX IF NOT EXISTS idx_payments_order
ON public.payments(order_id);

CREATE INDEX IF NOT EXISTS idx_deliveries_order
ON public.deliveries(order_id);

CREATE INDEX IF NOT EXISTS idx_deliveries_supplier
ON public.deliveries(supplier_id);

CREATE INDEX IF NOT EXISTS idx_reviews_product
ON public.reviews(product_id);


-- =====================================================
-- ENABLE ROW LEVEL SECURITY
-- =====================================================

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;


-- =====================================================
-- ORDERS POLICIES
-- =====================================================

CREATE POLICY "Customers can view their own orders"
ON public.orders
FOR SELECT
TO authenticated
USING (customer_id = (SELECT auth.uid()));

CREATE POLICY "Customers can create their own orders"
ON public.orders
FOR INSERT
TO authenticated
WITH CHECK (customer_id = (SELECT auth.uid()));

CREATE POLICY "Customers can cancel their own eligible orders"
ON public.orders
FOR UPDATE
TO authenticated
USING (
    customer_id = (SELECT auth.uid())
    AND status IN ('placed', 'confirmed')
)
WITH CHECK (
    customer_id = (SELECT auth.uid())
    AND status = 'cancelled'
);


-- =====================================================
-- ORDER ITEMS POLICIES
-- =====================================================

CREATE POLICY "Customers can view their order items"
ON public.order_items
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.orders o
        WHERE o.id = order_items.order_id
        AND o.customer_id = (SELECT auth.uid())
    )
);

CREATE POLICY "Customers can add items to their orders"
ON public.order_items
FOR INSERT
TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.orders o
        WHERE o.id = order_items.order_id
        AND o.customer_id = (SELECT auth.uid())
    )
);


-- =====================================================
-- PAYMENTS POLICIES
-- =====================================================

CREATE POLICY "Customers can view their payments"
ON public.payments
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.orders o
        WHERE o.id = payments.order_id
        AND o.customer_id = (SELECT auth.uid())
    )
);


-- =====================================================
-- DELIVERIES POLICIES
-- =====================================================

CREATE POLICY "Customers can view their deliveries"
ON public.deliveries
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.orders o
        WHERE o.id = deliveries.order_id
        AND o.customer_id = (SELECT auth.uid())
    )
);


-- =====================================================
-- REVIEWS POLICIES
-- =====================================================

CREATE POLICY "Anyone can view reviews"
ON public.reviews
FOR SELECT
TO anon, authenticated
USING (true);

CREATE POLICY "Customers can create their own reviews"
ON public.reviews
FOR INSERT
TO authenticated
WITH CHECK (
    customer_id = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1
        FROM public.order_items oi
        JOIN public.orders o ON o.id = oi.order_id
        WHERE oi.id = reviews.order_item_id
        AND oi.product_id = reviews.product_id
        AND o.customer_id = (SELECT auth.uid())
        AND o.status = 'delivered'
    )
);

CREATE POLICY "Customers can update their own reviews"
ON public.reviews
FOR UPDATE
TO authenticated
USING (customer_id = (SELECT auth.uid()))
WITH CHECK (customer_id = (SELECT auth.uid()));

CREATE POLICY "Customers can delete their own reviews"
ON public.reviews
FOR DELETE
TO authenticated
USING (customer_id = (SELECT auth.uid()));


-- =====================================================
-- END OF ORDER MANAGEMENT MIGRATION
-- =====================================================