-- Additive migration for Supplier Self-Registration & Admin Approval Notifications
-- Idempotent and safe against existing production schema and policies.

CREATE OR REPLACE FUNCTION public.notify_supplier_application_events()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_business_name TEXT := COALESCE(NULLIF(trim(COALESCE(NEW.business_name, '')), ''), 'A supplier');
  v_reason TEXT := NULLIF(trim(COALESCE(NEW.rejection_reason, '')), '');
  v_title TEXT;
  v_message TEXT;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status = 'pending' THEN
    INSERT INTO public.notifications (
      user_id,
      type,
      title,
      message,
      metadata
    )
    SELECT
      p.id,
      'supplier_application',
      'New Supplier Application',
      v_business_name || ' submitted a supplier application for review.',
      pg_catalog.jsonb_build_object(
        'supplier_id', NEW.id,
        'business_name', v_business_name,
        'status', NEW.status
      )
    FROM public.profiles p
    WHERE p.role = 'admin'
      AND p.status = 'active';

  ELSIF TG_OP = 'UPDATE'
    AND NEW.status IS DISTINCT FROM OLD.status
    AND NEW.status IN ('approved', 'rejected', 'suspended') THEN

    IF NEW.status = 'approved' THEN
      v_title := 'Supplier Application Approved';
      v_message := 'Congratulations! Your store "' || v_business_name || '" has been approved. You can now sign in to access your Supplier Dashboard.';
    ELSIF NEW.status = 'rejected' THEN
      v_title := 'Supplier Application Not Approved';
      v_message := CASE
        WHEN v_reason IS NOT NULL THEN
          'Your supplier application for "' || v_business_name || '" was not approved: ' || v_reason
        ELSE
          'Your supplier application for "' || v_business_name || '" was not approved. Please contact AROGYA VANA support for details.'
      END;
    ELSE
      v_title := 'Supplier Account Suspended';
      v_message := 'Your supplier store "' || v_business_name || '" has been suspended. Please contact AROGYA VANA support.';
    END IF;

    INSERT INTO public.notifications (
      user_id,
      type,
      title,
      message,
      metadata
    )
    VALUES (
      NEW.user_id,
      'supplier_application',
      v_title,
      v_message,
      pg_catalog.jsonb_build_object(
        'supplier_id', NEW.id,
        'business_name', v_business_name,
        'status', NEW.status,
        'rejection_reason', v_reason
      )
    );
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_supplier_application_events()
FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_notify_supplier_application_events ON public.suppliers;
CREATE TRIGGER trg_notify_supplier_application_events
  AFTER INSERT OR UPDATE OF status ON public.suppliers
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_supplier_application_events();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'suppliers'
      AND policyname = 'Suppliers can view their own records'
  ) THEN
    CREATE POLICY "Suppliers can view their own records"
      ON public.suppliers
      FOR SELECT
      TO authenticated
      USING (user_id = (SELECT auth.uid()));
  END IF;
END $$;
