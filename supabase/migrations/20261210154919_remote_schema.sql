SET local check_function_bodies = off;

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON SEQUENCES FROM "anon";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON SEQUENCES FROM "authenticated";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON SEQUENCES FROM "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON FUNCTIONS FROM "anon";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON FUNCTIONS FROM "authenticated";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON FUNCTIONS FROM "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON TABLES FROM "anon";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON TABLES FROM "authenticated";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON TABLES FROM "service_role";

CREATE TABLE "public"."categories" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "name"        text                     NOT NULL,
  "description" text,
  "image_url"   text,
  "is_active"   boolean                  DEFAULT true,
  "created_at"  timestamp with time zone DEFAULT now(),
  CONSTRAINT "categories_name_key" UNIQUE (name),
  CONSTRAINT "categories_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."categories"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."communities" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "name"        text                     NOT NULL,
  "description" text,
  "city"        text,
  "state"       text,
  "pincode"     text,
  "latitude"    double precision,
  "longitude"   double precision,
  "is_active"   boolean                  DEFAULT true,
  "created_at"  timestamp with time zone DEFAULT now(),
  CONSTRAINT "communities_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."communities"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."customer_addresses" (
  "id"           uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "customer_id"  uuid                     NOT NULL,
  "community_id" uuid,
  "full_name"    text                     NOT NULL,
  "phone"        text                     NOT NULL,
  "address"      text                     NOT NULL,
  "area"         text                     NOT NULL,
  "pincode"      text                     NOT NULL,
  "landmark"     text,
  "is_default"   boolean                  DEFAULT false,
  "created_at"   timestamp with time zone DEFAULT now(),
  CONSTRAINT "customer_addresses_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."customer_addresses"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."products" (
  "id"                  uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "supplier_id"         uuid                     NOT NULL,
  "category_id"         uuid,
  "name"                text                     NOT NULL,
  "description"         text,
  "price"               numeric(12,2)            NOT NULL,
  "old_price"           numeric(12,2),
  "unit"                text                     NOT NULL,
  "stock_quantity"      integer                  NOT NULL DEFAULT 0,
  "low_stock_threshold" integer                  DEFAULT 5,
  "images"              text[]                   DEFAULT '{}'::text[],
  "status"              text                     NOT NULL DEFAULT 'draft'::text,
  "created_at"          timestamp with time zone DEFAULT now(),
  "updated_at"          timestamp with time zone DEFAULT now(),
  CONSTRAINT "products_low_stock_threshold_check" CHECK ((low_stock_threshold >= 0)),
  CONSTRAINT "products_pkey" PRIMARY KEY (id),
  CONSTRAINT "products_price_check" CHECK ((price >= (0)::numeric)),
  CONSTRAINT "products_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text, 'inactive'::text]))),
  CONSTRAINT "products_stock_quantity_check" CHECK ((stock_quantity >= 0))
);

ALTER TABLE "public"."products"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."profiles" (
  "id"         uuid                     NOT NULL,
  "full_name"  text,
  "phone"      text,
  "role"       text                     NOT NULL DEFAULT 'customer'::text,
  "avatar_url" text,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT "profiles_phone_key" UNIQUE (phone),
  CONSTRAINT "profiles_pkey" PRIMARY KEY (id),
  CONSTRAINT "profiles_role_check" CHECK ((role = ANY (ARRAY['customer'::text, 'supplier'::text, 'admin'::text])))
);

ALTER TABLE "public"."profiles"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."supplier_communities" (
  "id"           uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "supplier_id"  uuid                     NOT NULL,
  "community_id" uuid                     NOT NULL,
  "created_at"   timestamp with time zone DEFAULT now(),
  CONSTRAINT "supplier_communities_pkey" PRIMARY KEY (id),
  CONSTRAINT "supplier_communities_supplier_id_community_id_key" UNIQUE (supplier_id, community_id)
);

ALTER TABLE "public"."supplier_communities"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."suppliers" (
  "id"            uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "user_id"       uuid                     NOT NULL,
  "business_name" text                     NOT NULL,
  "description"   text,
  "contact_phone" text,
  "email"         text,
  "address"       text,
  "city"          text,
  "state"         text,
  "pincode"       text,
  "is_active"     boolean                  DEFAULT true,
  "created_at"    timestamp with time zone DEFAULT now(),
  CONSTRAINT "suppliers_pkey" PRIMARY KEY (id),
  CONSTRAINT "suppliers_user_id_key" UNIQUE (user_id)
);

ALTER TABLE "public"."suppliers"
  ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.handle_new_user()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
BEGIN
    INSERT INTO public.profiles (
        id,
        full_name,
        phone
    )
    VALUES (
        NEW.id,
        NEW.raw_user_meta_data ->> 'full_name',
        NEW.phone
    )
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION "public"."handle_new_user"() FROM "anon", "authenticated", "service_role";

ALTER TABLE "public"."customer_addresses"
  ADD CONSTRAINT "customer_addresses_community_id_fkey" FOREIGN KEY (community_id) REFERENCES public.communities(id) ON DELETE SET NULL;

ALTER TABLE "public"."products"
  ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE SET NULL;

ALTER TABLE "public"."profiles"
  ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE "public"."customer_addresses"
  ADD CONSTRAINT "customer_addresses_customer_id_fkey" FOREIGN KEY (customer_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."supplier_communities"
  ADD CONSTRAINT "supplier_communities_community_id_fkey" FOREIGN KEY (community_id) REFERENCES public.communities(id) ON DELETE CASCADE;

ALTER TABLE "public"."products"
  ADD CONSTRAINT "products_supplier_id_fkey" FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE CASCADE;

ALTER TABLE "public"."supplier_communities"
  ADD CONSTRAINT "supplier_communities_supplier_id_fkey" FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE CASCADE;

ALTER TABLE "public"."suppliers"
  ADD CONSTRAINT "suppliers_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

CREATE INDEX idx_addresses_community ON public.customer_addresses USING btree (community_id);

CREATE INDEX idx_addresses_customer ON public.customer_addresses USING btree (customer_id);

CREATE INDEX idx_products_category ON public.products USING btree (category_id);

CREATE INDEX idx_products_status ON public.products USING btree (status);

CREATE INDEX idx_products_supplier ON public.products USING btree (supplier_id);

CREATE INDEX idx_supplier_communities_community ON public.supplier_communities USING btree (community_id);

CREATE INDEX idx_supplier_communities_supplier ON public.supplier_communities USING btree (supplier_id);

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

CREATE POLICY "Anyone can view active categories" ON "public"."categories"
  FOR SELECT
  TO "anon", "authenticated"
  USING ((is_active = true));

CREATE POLICY "Anyone can view active communities" ON "public"."communities"
  FOR SELECT
  TO "anon", "authenticated"
  USING ((is_active = true));

CREATE POLICY "Customers can add their own addresses" ON "public"."customer_addresses"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((customer_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY "Customers can delete their own addresses" ON "public"."customer_addresses"
  FOR DELETE
  TO "authenticated"
  USING ((customer_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY "Customers can update their own addresses" ON "public"."customer_addresses"
  FOR UPDATE
  TO "authenticated"
  USING ((customer_id = ( SELECT auth.uid() AS uid)))
  WITH CHECK ((customer_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY "Customers can view their own addresses" ON "public"."customer_addresses"
  FOR SELECT
  TO "authenticated"
  USING ((customer_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY "Anyone can view published products" ON "public"."products"
  FOR SELECT
  TO "anon", "authenticated"
  USING ((status = 'published'::text));

CREATE POLICY "Suppliers can insert their own products" ON "public"."products"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((supplier_id IN ( SELECT suppliers.id
   FROM public.suppliers
  WHERE (suppliers.user_id = ( SELECT auth.uid() AS uid)))));

CREATE POLICY "Suppliers can update their own products" ON "public"."products"
  FOR UPDATE
  TO "authenticated"
  USING ((supplier_id IN ( SELECT suppliers.id
   FROM public.suppliers
  WHERE (suppliers.user_id = ( SELECT auth.uid() AS uid)))))
  WITH CHECK ((supplier_id IN ( SELECT suppliers.id
   FROM public.suppliers
  WHERE (suppliers.user_id = ( SELECT auth.uid() AS uid)))));

CREATE POLICY "Suppliers can view their own products" ON "public"."products"
  FOR SELECT
  TO "authenticated"
  USING ((supplier_id IN ( SELECT suppliers.id
   FROM public.suppliers
  WHERE (suppliers.user_id = ( SELECT auth.uid() AS uid)))));

CREATE POLICY "Customers can update their own profile" ON "public"."profiles"
  FOR UPDATE
  TO "authenticated"
  USING (((id = ( SELECT auth.uid() AS uid)) AND (ROLE = 'customer'::text)))
  WITH CHECK (((id = ( SELECT auth.uid() AS uid)) AND (role = 'customer'::text)));

CREATE POLICY "Users can update their own profile" ON "public"."profiles"
  FOR UPDATE
  TO "authenticated"
  USING ((id = ( SELECT auth.uid() AS uid)))
  WITH CHECK ((id = ( SELECT auth.uid() AS uid)));

CREATE POLICY "Users can view their own profile" ON "public"."profiles"
  FOR SELECT
  TO "authenticated"
  USING ((id = ( SELECT auth.uid() AS uid)));

CREATE POLICY "Anyone can view supplier delivery communities" ON "public"."supplier_communities"
  FOR SELECT
  TO "anon", "authenticated"
  USING (true);

CREATE POLICY "Suppliers can view their own records" ON "public"."suppliers"
  FOR SELECT
  TO "authenticated"
  USING ((user_id = ( SELECT auth.uid() AS uid)));

GRANT EXECUTE ON FUNCTION "public"."handle_new_user"() TO PUBLIC;

REVOKE ALL ON FUNCTION "public"."handle_new_user"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."handle_new_user"() TO "postgres";

REVOKE ALL ON TABLE "public"."categories" FROM "anon";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."categories" TO "anon";

REVOKE ALL ON TABLE "public"."categories" FROM "authenticated";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."categories" TO "authenticated";

REVOKE ALL ON TABLE "public"."categories" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."categories" TO "postgres";

REVOKE ALL ON TABLE "public"."categories" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."categories" TO "service_role";

REVOKE ALL ON TABLE "public"."communities" FROM "anon";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."communities" TO "anon";

REVOKE ALL ON TABLE "public"."communities" FROM "authenticated";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."communities" TO "authenticated";

REVOKE ALL ON TABLE "public"."communities" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."communities" TO "postgres";

REVOKE ALL ON TABLE "public"."communities" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."communities" TO "service_role";

REVOKE ALL ON TABLE "public"."customer_addresses" FROM "anon";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."customer_addresses" TO "anon";

REVOKE ALL ON TABLE "public"."customer_addresses" FROM "authenticated";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."customer_addresses" TO "authenticated";

REVOKE ALL ON TABLE "public"."customer_addresses" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."customer_addresses" TO "postgres";

REVOKE ALL ON TABLE "public"."customer_addresses" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."customer_addresses" TO "service_role";

REVOKE ALL ON TABLE "public"."products" FROM "anon";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."products" TO "anon";

REVOKE ALL ON TABLE "public"."products" FROM "authenticated";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."products" TO "authenticated";

REVOKE ALL ON TABLE "public"."products" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."products" TO "postgres";

REVOKE ALL ON TABLE "public"."products" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."products" TO "service_role";

REVOKE ALL ON TABLE "public"."profiles" FROM "anon";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."profiles" TO "anon";

REVOKE ALL ON TABLE "public"."profiles" FROM "authenticated";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."profiles" TO "authenticated";

REVOKE ALL ON TABLE "public"."profiles" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."profiles" TO "postgres";

REVOKE ALL ON TABLE "public"."profiles" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."profiles" TO "service_role";

REVOKE ALL ON TABLE "public"."supplier_communities" FROM "anon";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."supplier_communities" TO "anon";

REVOKE ALL ON TABLE "public"."supplier_communities" FROM "authenticated";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."supplier_communities" TO "authenticated";

REVOKE ALL ON TABLE "public"."supplier_communities" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."supplier_communities" TO "postgres";

REVOKE ALL ON TABLE "public"."supplier_communities" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."supplier_communities" TO "service_role";

REVOKE ALL ON TABLE "public"."suppliers" FROM "anon";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."suppliers" TO "anon";

REVOKE ALL ON TABLE "public"."suppliers" FROM "authenticated";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."suppliers" TO "authenticated";

REVOKE ALL ON TABLE "public"."suppliers" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."suppliers" TO "postgres";

REVOKE ALL ON TABLE "public"."suppliers" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."suppliers" TO "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLES TO "anon";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLES TO "authenticated";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLES TO "service_role";

