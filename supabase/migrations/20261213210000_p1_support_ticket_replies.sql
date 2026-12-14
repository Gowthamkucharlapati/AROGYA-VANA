-- ============================================================================
-- AROGYA VANA — P1 BATCH 3: SUPPLIER & ADMIN SUPPORT TICKET REPLIES
-- ============================================================================
-- Adds threaded conversation messages for public.support_tickets with strict
-- RPC-only insertion (no direct INSERT/UPDATE/DELETE table grants for clients),
-- ticket-owner/admin SELECT RLS, immutable message audit trail, and automatic
-- ticket updated_at synchronization.
-- ============================================================================

-- 1. CONVERSATION MESSAGES TABLE
CREATE TABLE IF NOT EXISTS public.support_ticket_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('supplier', 'customer', 'admin')),
  sender_name TEXT NOT NULL CHECK (length(trim(sender_name)) > 0),
  message TEXT NOT NULL CHECK (length(trim(message)) BETWEEN 1 AND 4000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_ticket_created
  ON public.support_ticket_messages(ticket_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_sender
  ON public.support_ticket_messages(sender_id);


-- 2. BACKFILL EXISTING ADMIN RESPONSES INTO THREAD (IDEMPOTENT)
INSERT INTO public.support_ticket_messages (
  ticket_id,
  sender_id,
  sender_role,
  sender_name,
  message,
  created_at
)
SELECT
  t.id,
  t.responded_by,
  'admin',
  COALESCE(NULLIF(trim(p.full_name), ''), 'Admin Support'),
  trim(t.admin_response),
  COALESCE(t.responded_at, t.updated_at, t.created_at, NOW())
FROM public.support_tickets t
LEFT JOIN public.profiles p ON p.id = t.responded_by
WHERE t.responded_by IS NOT NULL
  AND length(trim(COALESCE(t.admin_response, ''))) > 0
  AND NOT EXISTS (
    SELECT 1
    FROM public.support_ticket_messages m
    WHERE m.ticket_id = t.id
      AND m.sender_role = 'admin'
  );


-- 3. KEEP support_tickets.updated_at SYNCHRONIZED ON NEW MESSAGES
CREATE OR REPLACE FUNCTION public.touch_support_ticket_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.support_tickets
  SET updated_at = GREATEST(COALESCE(updated_at, NEW.created_at), NEW.created_at)
  WHERE id = NEW.ticket_id;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.touch_support_ticket_updated_at()
FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_touch_support_ticket_on_message ON public.support_ticket_messages;
CREATE TRIGGER trg_touch_support_ticket_on_message
  AFTER INSERT ON public.support_ticket_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_support_ticket_updated_at();


-- 4. ROW LEVEL SECURITY & GRANTS (READ-ONLY TABLE ACCESS; RPC-ONLY INSERTION)
ALTER TABLE public.support_ticket_messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.support_ticket_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.support_ticket_messages TO authenticated;

-- Ensure any legacy direct INSERT policies are removed; all writes must go
-- exclusively through public.add_support_ticket_reply(UUID, TEXT).
DROP POLICY IF EXISTS "Ticket owners can reply to their own active tickets"
  ON public.support_ticket_messages;
DROP POLICY IF EXISTS "Admins can reply to any support ticket"
  ON public.support_ticket_messages;

DROP POLICY IF EXISTS "Ticket owners can view messages on their own tickets"
  ON public.support_ticket_messages;
CREATE POLICY "Ticket owners can view messages on their own tickets"
  ON public.support_ticket_messages
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.support_tickets t
      WHERE t.id = support_ticket_messages.ticket_id
        AND t.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Admins can view all support ticket messages"
  ON public.support_ticket_messages;
CREATE POLICY "Admins can view all support ticket messages"
  ON public.support_ticket_messages
  FOR SELECT
  TO authenticated
  USING (public.is_admin());


-- 5. SECURE SERVER-SIDE REPLY RPC
CREATE OR REPLACE FUNCTION public.add_support_ticket_reply(
  p_ticket_id UUID,
  p_message TEXT
)
RETURNS public.support_ticket_messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_admin BOOLEAN := public.is_admin();
  v_clean_message TEXT := trim(COALESCE(p_message, ''));
  v_ticket public.support_tickets%ROWTYPE;
  v_profile RECORD;
  v_supplier RECORD;
  v_sender_role TEXT;
  v_sender_name TEXT;
  v_created public.support_ticket_messages%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_ticket_id IS NULL THEN
    RAISE EXCEPTION 'Support ticket ID is required.';
  END IF;

  IF length(v_clean_message) = 0 THEN
    RAISE EXCEPTION 'Reply message cannot be empty.';
  END IF;

  IF length(v_clean_message) > 4000 THEN
    RAISE EXCEPTION 'Reply message cannot exceed 4000 characters.';
  END IF;

  SELECT *
  INTO v_ticket
  FROM public.support_tickets t
  WHERE t.id = p_ticket_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Support ticket not found.';
  END IF;

  SELECT id, full_name, role, status
  INTO v_profile
  FROM public.profiles p
  WHERE p.id = v_uid;

  IF NOT FOUND OR v_profile.status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Active user profile required to reply to support tickets.';
  END IF;

  IF v_is_admin IS TRUE THEN
    v_sender_role := 'admin';
    v_sender_name := COALESCE(NULLIF(trim(v_profile.full_name), ''), 'Admin Support');
  ELSE
    IF v_ticket.user_id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'Access denied: you can only reply to your own support tickets.';
    END IF;

    IF v_profile.role IS DISTINCT FROM v_ticket.user_role THEN
      RAISE EXCEPTION 'Access denied: account role does not match ticket requester role.';
    END IF;

    IF v_ticket.status = 'closed' THEN
      RAISE EXCEPTION 'This support ticket is closed and cannot receive new replies.';
    END IF;

    v_sender_role := v_ticket.user_role;

    IF v_sender_role = 'supplier' THEN
      SELECT business_name, contact_person, status, is_active
      INTO v_supplier
      FROM public.suppliers s
      WHERE s.user_id = v_uid;

      IF NOT FOUND OR v_supplier.status IS DISTINCT FROM 'approved' OR v_supplier.is_active IS NOT TRUE THEN
        RAISE EXCEPTION 'Approved and active supplier account required to reply to support tickets.';
      END IF;

      v_sender_name := COALESCE(
        NULLIF(trim(v_supplier.business_name), ''),
        NULLIF(trim(v_supplier.contact_person), ''),
        NULLIF(trim(v_profile.full_name), ''),
        NULLIF(trim(v_ticket.contact_name), ''),
        'Supplier'
      );
    ELSE
      v_sender_name := COALESCE(
        NULLIF(trim(v_profile.full_name), ''),
        NULLIF(trim(v_ticket.contact_name), ''),
        'Customer'
      );
    END IF;
  END IF;

  INSERT INTO public.support_ticket_messages (
    ticket_id,
    sender_id,
    sender_role,
    sender_name,
    message
  )
  VALUES (
    p_ticket_id,
    v_uid,
    v_sender_role,
    v_sender_name,
    v_clean_message
  )
  RETURNING *
  INTO v_created;

  IF v_is_admin THEN
    UPDATE public.support_tickets
    SET admin_response = v_clean_message,
        responded_by = v_uid,
        responded_at = v_created.created_at,
        updated_at = v_created.created_at
    WHERE id = p_ticket_id;
  ELSE
    UPDATE public.support_tickets
    SET updated_at = v_created.created_at
    WHERE id = p_ticket_id;
  END IF;

  RETURN v_created;
END;
$$;

REVOKE ALL ON FUNCTION public.add_support_ticket_reply(UUID, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.add_support_ticket_reply(UUID, TEXT)
TO authenticated;
