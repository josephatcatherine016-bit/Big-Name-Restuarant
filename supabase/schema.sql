BEGIN;

-- ==========================================
-- BIG NAME Restaurant, Bar & Event Centre
-- Complete Supabase (PostgreSQL) Schema & Seed
-- ==========================================

CREATE TABLE IF NOT EXISTS public.staff_roles (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  permissions_json TEXT NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id SERIAL PRIMARY KEY,
  auth_user_id UUID UNIQUE,
  username TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  password_hash TEXT NOT NULL DEFAULT '',
  role_id INTEGER NOT NULL REFERENCES public.staff_roles(id),
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Upgrade safely if profiles was created before auth_user_id was added
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS auth_user_id UUID UNIQUE;
ALTER TABLE public.profiles ALTER COLUMN password_hash SET DEFAULT '';

CREATE TABLE IF NOT EXISTS public.admin_sessions (
  token TEXT PRIMARY KEY,
  profile_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.password_resets (
  token TEXT PRIMARY KEY,
  profile_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.categories (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  is_alcoholic INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.menu_items (
  id SERIAL PRIMARY KEY,
  category_id INTEGER NOT NULL REFERENCES public.categories(id),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  price INTEGER,
  promo_price INTEGER,
  is_available INTEGER NOT NULL DEFAULT 1,
  is_featured INTEGER NOT NULL DEFAULT 0,
  is_alcoholic INTEGER NOT NULL DEFAULT 0,
  requires_swallow INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.menu_item_variants (
  id SERIAL PRIMARY KEY,
  menu_item_id INTEGER NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price INTEGER,
  is_available INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.menu_item_extras (
  id SERIAL PRIMARY KEY,
  menu_item_id INTEGER NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price INTEGER NOT NULL DEFAULT 0,
  is_available INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.customers (
  id SERIAL PRIMARY KEY,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  email TEXT,
  total_orders INTEGER NOT NULL DEFAULT 0,
  total_spent INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.delivery_zones (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  fee INTEGER,
  min_order_amount INTEGER NOT NULL DEFAULT 0,
  estimated_time TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.orders (
  id SERIAL PRIMARY KEY,
  order_ref TEXT NOT NULL UNIQUE,
  customer_id INTEGER REFERENCES public.customers(id),
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_email TEXT,
  fulfillment_type TEXT NOT NULL CHECK (fulfillment_type IN ('delivery', 'pickup')),
  delivery_zone_id INTEGER REFERENCES public.delivery_zones(id),
  delivery_zone_name TEXT,
  delivery_address TEXT,
  directions TEXT,
  order_notes TEXT,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('bank_transfer', 'whatsapp')),
  payment_status TEXT NOT NULL DEFAULT 'awaiting_payment' CHECK (payment_status IN ('awaiting_payment', 'pending_verification', 'verified', 'rejected')),
  order_status TEXT NOT NULL DEFAULT 'Order Received',
  subtotal INTEGER NOT NULL,
  delivery_fee INTEGER NOT NULL DEFAULT 0,
  discount_code TEXT,
  discount_amount INTEGER NOT NULL DEFAULT 0,
  total_amount INTEGER NOT NULL,
  whatsapp_url TEXT,
  internal_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.order_items (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  menu_item_id INTEGER REFERENCES public.menu_items(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL,
  variant_name TEXT,
  swallow_choice TEXT,
  extras_json TEXT NOT NULL DEFAULT '[]',
  unit_price INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  line_total INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS public.payments (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  payment_method TEXT NOT NULL,
  amount INTEGER NOT NULL,
  bank_name TEXT,
  account_name TEXT,
  account_number TEXT,
  receipt_path TEXT,
  receipt_mime TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'pending_verification', 'verified', 'rejected')),
  verified_by TEXT,
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.order_status_history (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  note TEXT,
  changed_by TEXT NOT NULL DEFAULT 'System',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reviews (
  id SERIAL PRIMARY KEY,
  customer_name TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  title TEXT,
  comment TEXT NOT NULL,
  image_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  is_featured INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.promotions (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  image_url TEXT NOT NULL DEFAULT '',
  promo_type TEXT NOT NULL DEFAULT 'Special Offer',
  badge_text TEXT NOT NULL DEFAULT '',
  start_date TEXT,
  end_date TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.discount_codes (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percentage', 'fixed')),
  discount_value INTEGER NOT NULL,
  min_order_amount INTEGER NOT NULL DEFAULT 0,
  start_date TEXT,
  expires_at TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  usage_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.homepage_slides (
  id SERIAL PRIMARY KEY,
  slide_order INTEGER NOT NULL UNIQUE,
  headline TEXT NOT NULL,
  description TEXT NOT NULL,
  button_label TEXT NOT NULL,
  button_link TEXT NOT NULL,
  image_url TEXT NOT NULL,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.website_content (
  key TEXT PRIMARY KEY,
  section TEXT NOT NULL,
  label TEXT NOT NULL,
  content_value TEXT NOT NULL,
  image_url TEXT NOT NULL DEFAULT '',
  is_visible INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.gallery_images (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Food Photography',
  image_url TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.restaurant_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.contact_messages (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unread' CHECK (status IN ('unread', 'read', 'replied')),
  admin_reply_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.event_enquiries (
  id SERIAL PRIMARY KEY,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  event_type TEXT NOT NULL,
  preferred_date TEXT NOT NULL,
  guest_count INTEGER NOT NULL,
  requirements TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'confirmed', 'declined')),
  admin_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id SERIAL PRIMARY KEY,
  actor_username TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_notifications (
  id SERIAL PRIMARY KEY,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_ref ON public.orders(order_ref);
CREATE INDEX IF NOT EXISTS idx_orders_phone ON public.orders(customer_phone);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(order_status);
CREATE INDEX IF NOT EXISTS idx_menu_category ON public.menu_items(category_id);

-- ==========================================
-- SUPABASE STORAGE BUCKETS (Public Media & Private Receipts)
-- ==========================================

INSERT INTO storage.buckets (id, name, public)
VALUES ('public-media', 'public-media', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('receipts', 'receipts', false)
ON CONFLICT (id) DO NOTHING;

-- Enable Row Level Security & Explicit Policies
ALTER TABLE public.staff_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_resets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_item_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_item_extras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discount_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homepage_slides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gallery_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_notifications ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.staff_roles r ON r.id = p.role_id
    WHERE p.auth_user_id = auth.uid()
      AND p.is_active = 1
  );
$$;

-- Public storefront read policies (active/approved public content only)
DROP POLICY IF EXISTS "Public read active categories" ON public.categories;
CREATE POLICY "Public read active categories" ON public.categories
  FOR SELECT TO anon, authenticated USING (is_active = 1);

DROP POLICY IF EXISTS "Public read available menu_items" ON public.menu_items;
CREATE POLICY "Public read available menu_items" ON public.menu_items
  FOR SELECT TO anon, authenticated USING (is_available = 1);

DROP POLICY IF EXISTS "Public read available menu_item_variants" ON public.menu_item_variants;
CREATE POLICY "Public read available menu_item_variants" ON public.menu_item_variants
  FOR SELECT TO anon, authenticated USING (is_available = 1);

DROP POLICY IF EXISTS "Public read available menu_item_extras" ON public.menu_item_extras;
CREATE POLICY "Public read available menu_item_extras" ON public.menu_item_extras
  FOR SELECT TO anon, authenticated USING (is_available = 1);

DROP POLICY IF EXISTS "Public read active delivery_zones" ON public.delivery_zones;
CREATE POLICY "Public read active delivery_zones" ON public.delivery_zones
  FOR SELECT TO anon, authenticated USING (is_active = 1);

DROP POLICY IF EXISTS "Public read approved reviews" ON public.reviews;
CREATE POLICY "Public read approved reviews" ON public.reviews
  FOR SELECT TO anon, authenticated USING (status = 'approved');

DROP POLICY IF EXISTS "Public read active promotions" ON public.promotions;
CREATE POLICY "Public read active promotions" ON public.promotions
  FOR SELECT TO anon, authenticated USING (is_active = 1);

DROP POLICY IF EXISTS "Public read enabled homepage_slides" ON public.homepage_slides;
CREATE POLICY "Public read enabled homepage_slides" ON public.homepage_slides
  FOR SELECT TO anon, authenticated USING (is_enabled = 1);

DROP POLICY IF EXISTS "Public read visible website_content" ON public.website_content;
CREATE POLICY "Public read visible website_content" ON public.website_content
  FOR SELECT TO anon, authenticated USING (is_visible = 1);

DROP POLICY IF EXISTS "Public read active gallery_images" ON public.gallery_images;
CREATE POLICY "Public read active gallery_images" ON public.gallery_images
  FOR SELECT TO anon, authenticated USING (is_active = 1);

-- Authenticated admin self-profile read + full administrator management policies
DROP POLICY IF EXISTS "Users read own profile" ON public.profiles;
CREATE POLICY "Users read own profile" ON public.profiles
  FOR SELECT TO authenticated USING (auth_user_id = auth.uid());

DROP POLICY IF EXISTS "Admin full access staff_roles" ON public.staff_roles;
CREATE POLICY "Admin full access staff_roles" ON public.staff_roles
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access profiles" ON public.profiles;
CREATE POLICY "Admin full access profiles" ON public.profiles
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access admin_sessions" ON public.admin_sessions;
CREATE POLICY "Admin full access admin_sessions" ON public.admin_sessions
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access password_resets" ON public.password_resets;
CREATE POLICY "Admin full access password_resets" ON public.password_resets
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access categories" ON public.categories;
CREATE POLICY "Admin full access categories" ON public.categories
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access menu_items" ON public.menu_items;
CREATE POLICY "Admin full access menu_items" ON public.menu_items
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access menu_item_variants" ON public.menu_item_variants;
CREATE POLICY "Admin full access menu_item_variants" ON public.menu_item_variants
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access menu_item_extras" ON public.menu_item_extras;
CREATE POLICY "Admin full access menu_item_extras" ON public.menu_item_extras
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access customers" ON public.customers;
CREATE POLICY "Admin full access customers" ON public.customers
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access delivery_zones" ON public.delivery_zones;
CREATE POLICY "Admin full access delivery_zones" ON public.delivery_zones
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access orders" ON public.orders;
CREATE POLICY "Admin full access orders" ON public.orders
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access order_items" ON public.order_items;
CREATE POLICY "Admin full access order_items" ON public.order_items
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access payments" ON public.payments;
CREATE POLICY "Admin full access payments" ON public.payments
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access order_status_history" ON public.order_status_history;
CREATE POLICY "Admin full access order_status_history" ON public.order_status_history
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access reviews" ON public.reviews;
CREATE POLICY "Admin full access reviews" ON public.reviews
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access promotions" ON public.promotions;
CREATE POLICY "Admin full access promotions" ON public.promotions
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access discount_codes" ON public.discount_codes;
CREATE POLICY "Admin full access discount_codes" ON public.discount_codes
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access homepage_slides" ON public.homepage_slides;
CREATE POLICY "Admin full access homepage_slides" ON public.homepage_slides
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access website_content" ON public.website_content;
CREATE POLICY "Admin full access website_content" ON public.website_content
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access gallery_images" ON public.gallery_images;
CREATE POLICY "Admin full access gallery_images" ON public.gallery_images
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access restaurant_settings" ON public.restaurant_settings;
CREATE POLICY "Admin full access restaurant_settings" ON public.restaurant_settings
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access contact_messages" ON public.contact_messages;
CREATE POLICY "Admin full access contact_messages" ON public.contact_messages
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access event_enquiries" ON public.event_enquiries;
CREATE POLICY "Admin full access event_enquiries" ON public.event_enquiries
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access activity_logs" ON public.activity_logs;
CREATE POLICY "Admin full access activity_logs" ON public.activity_logs
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Admin full access admin_notifications" ON public.admin_notifications;
CREATE POLICY "Admin full access admin_notifications" ON public.admin_notifications
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

-- ==========================================
-- INITIAL SEED DATA
-- ==========================================

INSERT INTO public.staff_roles (name, permissions_json) VALUES
  ('Super Admin', '["*"]'),
  ('Manager', '["orders","menu","pricing","payments","customers","reviews","promotions","content","events","messages"]'),
  ('Kitchen & Bar Staff', '["orders","menu"]')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.restaurant_settings (key, value) VALUES
  ('business_name', 'BIG NAME Restaurant, Bar & Event Centre'),
  ('tagline', 'Home For All Native Vibe'),
  ('logo_url', '/assets/aistudio/WhatsApp_Image_2026-12-04_at_11.15.11_AM_cfd1c1e5.jpeg'),
  ('address', 'ESUT Back Gate, Amuri Road, Agbani, Enugu State, Nigeria'),
  ('whatsapp_number', '08053569549'),
  ('calling_number', '09016368147'),
  ('email', ''),
  ('opening_hours', ''),
  ('bank_name', ''),
  ('bank_account_name', ''),
  ('bank_account_number', ''),
  ('delivery_enabled', 'true'),
  ('pickup_enabled', 'true'),
  ('min_order_amount', '0'),
  ('age_restriction_notice', 'Alcoholic beverages are strictly for guests aged 18 years and above.'),
  ('facebook_url', ''),
  ('instagram_url', ''),
  ('twitter_url', ''),
  ('tiktok_url', ''),
  ('seo_title', 'BIG NAME Restaurant, Bar & Event Centre | Agbani, Enugu'),
  ('seo_description', 'Authentic Nigerian and traditional Igbo delicacies, soups, pepper soup, bar drinks, and event centre at ESUT Back Gate, Amuri Road, Agbani, Enugu State.')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.homepage_slides (slide_order, headline, description, button_label, button_link, image_url, is_enabled) VALUES
  (1, 'A Taste of Authentic Igbo Delicacies.', 'Experience the rich taste of traditional Nigerian meals prepared with love and served fresh.', 'Explore Our Menu', '/menu', '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg', 1),
  (2, 'Delicious Meals. Unforgettable Moments.', 'From traditional soups to delicious local delicacies, discover the taste of home at BIG NAME.', 'Order Your Favourite', '/menu', '/src/assets/images/hero_soups_swallow_1796386437646.jpg', 1),
  (3, 'Good Food, Great Drinks, Beautiful Experiences.', 'Enjoy delicious native meals, refreshing drinks and a welcoming atmosphere.', 'Visit Us Today', '/contact', '/src/assets/images/hero_bar_lounge_1796386438553.jpg', 1)
ON CONFLICT (slide_order) DO NOTHING;

INSERT INTO public.website_content (key, section, label, content_value, image_url) VALUES
  ('home_intro_heading', 'homepage', 'Welcome Heading', 'Welcome to BIG NAME Restaurant', '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg'),
  ('home_intro_text', 'homepage', 'Welcome Description', 'At BIG NAME Restaurant, we bring you the rich taste of Nigerian and traditional Igbo delicacies. From delicious native soups and fresh local meals to refreshing drinks, every experience is a celebration of great food, culture and hospitality.', ''),
  ('home_intro_cta', 'homepage', 'Welcome Button Label', 'Explore Our Menu', ''),
  ('home_popular_heading', 'homepage', 'Popular Meals Heading', 'Signature Delicacies & House Favourites', ''),
  ('home_popular_subtitle', 'homepage', 'Popular Meals Subtitle', 'Freshly prepared Nigerian meals and traditional Igbo dishes crafted daily in our Agbani kitchen.', ''),
  ('home_categories_heading', 'homepage', 'Categories Heading', 'Explore Our Kitchen & Bar', ''),
  ('why_1_title', 'why_choose_us', 'Feature 1 Title', 'Authentic Nigerian and Igbo Cuisine', ''),
  ('why_1_desc', 'why_choose_us', 'Feature 1 Description', 'Traditional Igbo delicacies and beloved Nigerian classics prepared using time-honoured regional recipes.', ''),
  ('why_2_title', 'why_choose_us', 'Feature 2 Title', 'Freshly Prepared Meals', ''),
  ('why_2_desc', 'why_choose_us', 'Feature 2 Description', 'Every pot of soup, pepper soup, and plate of rice is cooked fresh to preserve vibrant aroma and flavour.', ''),
  ('why_3_title', 'why_choose_us', 'Feature 3 Title', 'Quality Ingredients', ''),
  ('why_3_desc', 'why_choose_us', 'Feature 3 Description', 'Carefully sourced meats, fresh catfish, local spices, and natural palm produce for unmistakable richness.', ''),
  ('why_4_title', 'why_choose_us', 'Feature 4 Title', 'Excellent Customer Experience', ''),
  ('why_4_desc', 'why_choose_us', 'Feature 4 Description', 'Warm Igbo hospitality whether you dine in our restaurant, unwind at the bar, or order straight to your doorstep.', ''),
  ('event_promo_heading', 'event_centre', 'Event Centre Heading', 'Make Your Special Moments Memorable.', '/src/assets/images/event_centre_hall_1796386440261.jpg'),
  ('event_promo_text', 'event_centre', 'Event Centre Description', 'Looking for a welcoming venue for your special occasion? BIG NAME Restaurant, Bar & Event Centre is ready to make your celebrations memorable.', ''),
  ('event_promo_cta', 'event_centre', 'Event Centre Button Label', 'Make an Event Enquiry', ''),
  ('about_intro', 'about', 'About Us Introduction', 'BIG NAME Restaurant, Bar & Event Centre is a premier Nigerian dining, bar, and celebration destination located at ESUT Back Gate, Amuri Road, Agbani, Enugu State.', '/src/assets/images/hero_soups_swallow_1796386437646.jpg'),
  ('about_story', 'about', 'Our Story & Commitment', 'Rooted in the vibrant culinary heritage of Igboland, BIG NAME brings together traditional native cooking, a lively bar experience, and an accommodating event venue under one roof. Our kitchen focuses on honest preparation, generous portions, and warm hospitality for students, families, professionals, and celebration guests across Agbani and Enugu State.', ''),
  ('about_mission', 'about', 'Our Mission', 'To serve freshly prepared, authentic Nigerian and Igbo dishes alongside refreshing drinks in a clean, welcoming environment where every guest feels at home.', ''),
  ('about_vision', 'about', 'Our Vision', 'To be the foremost destination in Agbani and Enugu State for traditional Igbo cuisine, vibrant bar hospitality, and memorable social gatherings.', ''),
  ('about_values', 'about', 'Our Values', 'Authenticity in flavour · Freshness in every ingredient · Respectful Igbo hospitality · Cleanliness & consistency · Dependable service.', ''),
  ('footer_summary', 'footer', 'Footer Brand Summary', 'Authentic Nigerian and traditional Igbo delicacies, chilled drinks, and a welcoming event venue at ESUT Back Gate, Amuri Road, Agbani, Enugu State.', '')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.categories (name, slug, description, image_url, sort_order, is_active, is_alcoholic) VALUES
  ('Native Igbo Delicacies', 'native-igbo-delicacies', 'Traditional Igbo specialities including Nkwobi, Isi Ewu, Abacha, and fresh Palm Wine.', '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg', 1, 1, 0),
  ('Soups and Swallow', 'soups-and-swallow', 'Rich native soups served with your choice of Garri, Semo, or Fufu.', '/src/assets/images/hero_soups_swallow_1796386437646.jpg', 2, 1, 0),
  ('Pepper Soup', 'pepper-soup', 'Hot, aromatic Nigerian pepper soup simmered with local spices and herbs.', '/src/assets/images/food_catfish_peppersoup_1796386439044.jpg', 3, 1, 0),
  ('Rice and Nigerian Meals', 'rice-and-nigerian-meals', 'Smoky party Jollof rice, fried rice, white rice, and flavourful native rice.', '/src/assets/images/food_jollof_chicken_1796386439894.jpg', 4, 1, 0),
  ('Proteins and Grills', 'proteins-and-grills', 'Tender goat meat, spiced chicken, beef, assorted meat, and grilled catfish.', '/src/assets/images/hero_bar_lounge_1796386438553.jpg', 5, 1, 0),
  ('Drinks and Beverages', 'drinks-and-beverages', 'Chilled Hollandia, Exotic, V-Smart, soft drinks, and bottled water.', '', 6, 1, 0),
  ('Beer and Bar', 'beer-and-bar', 'Chilled alcoholic beers and bar selections for guests aged 18+.', '/src/assets/images/hero_bar_lounge_1796386438553.jpg', 7, 1, 1)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.menu_items (category_id, name, slug, description, image_url, price, is_available, is_featured, is_alcoholic, requires_swallow, sort_order) VALUES
  ((SELECT id FROM public.categories WHERE slug = 'native-igbo-delicacies'), 'Nkwobi', 'nkwobi', 'Spiced cow foot cooked in rich palm oil paste, ehuru, potash, and garnished with fresh utazi leaves and onion rings.', '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg', NULL, 1, 1, 0, 0, 1),
  ((SELECT id FROM public.categories WHERE slug = 'native-igbo-delicacies'), 'Isi Ewu', 'isi-ewu', 'Traditional Igbo spiced goat head delicacy simmered in native herbs, palm oil emulsion, and fresh utazi.', '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg', NULL, 1, 1, 0, 0, 2),
  ((SELECT id FROM public.categories WHERE slug = 'native-igbo-delicacies'), 'Abacha (African Salad)', 'abacha', 'Classic Enugu-style shredded cassava salad tossed with palm oil, ugba, kpomo, stockfish, and garden egg leaves.', '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg', NULL, 1, 1, 0, 0, 3),
  ((SELECT id FROM public.categories WHERE slug = 'native-igbo-delicacies'), 'Palm Wine (Ukwuocha)', 'palm-wine-ukwuocha', 'Fresh, naturally sweet traditional palm sap served chilled in a clean calabash or glass.', '/src/assets/images/hero_bar_lounge_1796386438553.jpg', NULL, 1, 0, 1, 0, 4),
  ((SELECT id FROM public.categories WHERE slug = 'native-igbo-delicacies'), 'Native Rice (Igbo Style)', 'native-rice-igbo', 'Fragrant local rice cooked with palm oil, dry fish, crayfish, scent leaf, and assorted native spices.', '/src/assets/images/food_jollof_chicken_1796386439894.jpg', NULL, 1, 0, 0, 0, 5),

  ((SELECT id FROM public.categories WHERE slug = 'soups-and-swallow'), 'Oha Soup', 'oha-soup', 'Beloved Igbo soup thickened with cocoyam and cooked with tender oha leaves, stockfish, and assorted meats.', '/src/assets/images/hero_soups_swallow_1796386437646.jpg', NULL, 1, 1, 0, 1, 1),
  ((SELECT id FROM public.categories WHERE slug = 'soups-and-swallow'), 'Egusi Soup', 'egusi-soup', 'Rich toasted melon seed soup simmered with leafy greens, stockfish, dry fish, and choice meat.', '/src/assets/images/hero_soups_swallow_1796386437646.jpg', NULL, 1, 1, 0, 1, 2),
  ((SELECT id FROM public.categories WHERE slug = 'soups-and-swallow'), 'Vegetable Soup', 'vegetable-soup', 'Freshly prepared Nigerian vegetable soup bursting with green leaves, palm oil, crayfish, and tender meats.', '/src/assets/images/hero_soups_swallow_1796386437646.jpg', NULL, 1, 0, 0, 1, 3),
  ((SELECT id FROM public.categories WHERE slug = 'soups-and-swallow'), 'Bitterleaf Soup (Ofe Onugbu)', 'bitterleaf-soup', 'Authentic Igbo Ofe Onugbu prepared with washed bitterleaf, cocoyam, ogiri, stockfish, and goat meat.', '/src/assets/images/hero_soups_swallow_1796386437646.jpg', NULL, 1, 0, 0, 1, 4),
  ((SELECT id FROM public.categories WHERE slug = 'soups-and-swallow'), 'Ofe Aku (Banga Soup)', 'ofe-aku', 'Traditional palm fruit soup infused with aromatic spices, scent leaves, and fresh proteins.', '/src/assets/images/hero_soups_swallow_1796386437646.jpg', NULL, 1, 0, 0, 1, 5),

  ((SELECT id FROM public.categories WHERE slug = 'pepper-soup'), 'Catfish Pepper Soup', 'catfish-pepper-soup', 'Fresh point-and-kill catfish simmered in steaming aromatic pepper soup spices and scent leaf.', '/src/assets/images/food_catfish_peppersoup_1796386439044.jpg', NULL, 1, 1, 0, 0, 1),
  ((SELECT id FROM public.categories WHERE slug = 'pepper-soup'), 'Goat Meat Pepper Soup', 'goat-meat-pepper-soup', 'Succulent cuts of goat meat slow-cooked in fiery, soothing traditional Nigerian pepper soup broth.', '/src/assets/images/food_catfish_peppersoup_1796386439044.jpg', NULL, 1, 0, 0, 0, 2),
  ((SELECT id FROM public.categories WHERE slug = 'pepper-soup'), 'Assorted Meat Pepper Soup', 'assorted-meat-pepper-soup', 'Hearty combination of shaki, kpomo, beef, and liver in spiced Nigerian pepper soup.', '/src/assets/images/food_catfish_peppersoup_1796386439044.jpg', NULL, 1, 0, 0, 0, 3),

  ((SELECT id FROM public.categories WHERE slug = 'rice-and-nigerian-meals'), 'Jollof Rice', 'jollof-rice', 'Rich, smoky Nigerian Jollof rice cooked in spiced tomato and pepper reduction.', '/src/assets/images/food_jollof_chicken_1796386439894.jpg', NULL, 1, 1, 0, 0, 1),
  ((SELECT id FROM public.categories WHERE slug = 'rice-and-nigerian-meals'), 'Fried Rice', 'fried-rice', 'Golden seasoned basmati or long-grain rice stir-fried with fresh vegetables and liver.', '/src/assets/images/food_jollof_chicken_1796386439894.jpg', NULL, 1, 0, 0, 0, 2),
  ((SELECT id FROM public.categories WHERE slug = 'rice-and-nigerian-meals'), 'White Rice & Stew', 'white-rice', 'Fluffy steamed white rice served with rich Nigerian tomato pepper stew.', '/src/assets/images/food_jollof_chicken_1796386439894.jpg', NULL, 1, 0, 0, 0, 3),
  ((SELECT id FROM public.categories WHERE slug = 'rice-and-nigerian-meals'), 'Native Rice', 'native-rice', 'Traditional palm-oil seasoned rice prepared with dried fish, crayfish, and native herbs.', '/src/assets/images/food_jollof_chicken_1796386439894.jpg', NULL, 1, 0, 0, 0, 4),

  ((SELECT id FROM public.categories WHERE slug = 'proteins-and-grills'), 'Goat Meat', 'goat-meat', 'Well-seasoned, tender fried or peppered goat meat portion.', '/src/assets/images/hero_bar_lounge_1796386438553.jpg', NULL, 1, 0, 0, 0, 1),
  ((SELECT id FROM public.categories WHERE slug = 'proteins-and-grills'), 'Chicken', 'chicken', 'Spiced, golden-roasted or peppered chicken cut.', '/src/assets/images/food_jollof_chicken_1796386439894.jpg', NULL, 1, 0, 0, 0, 2),
  ((SELECT id FROM public.categories WHERE slug = 'proteins-and-grills'), 'Fish', 'fish', 'Freshly fried or stewed croaker or Titus fish.', '/src/assets/images/hero_bar_lounge_1796386438553.jpg', NULL, 1, 0, 0, 0, 3),
  ((SELECT id FROM public.categories WHERE slug = 'proteins-and-grills'), 'Beef', 'beef', 'Tender Nigerian spiced beef portion.', '/src/assets/images/hero_soups_swallow_1796386437646.jpg', NULL, 1, 0, 0, 0, 4),
  ((SELECT id FROM public.categories WHERE slug = 'proteins-and-grills'), 'Assorted Meat', 'assorted-meat', 'Generous mix of shaki, kpomo, and tender beef cuts.', '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg', NULL, 1, 0, 0, 0, 5),
  ((SELECT id FROM public.categories WHERE slug = 'proteins-and-grills'), 'Grilled Catfish', 'grilled-catfish', 'Whole fresh catfish marinated in native spices and charcoal-grilled, served with pepper sauce and sides.', '/src/assets/images/hero_bar_lounge_1796386438553.jpg', NULL, 1, 1, 0, 0, 6),

  ((SELECT id FROM public.categories WHERE slug = 'drinks-and-beverages'), 'Hollandia', 'hollandia', 'Chilled Hollandia Yoghurt / Evaporated Milk pack.', '', NULL, 1, 0, 0, 0, 1),
  ((SELECT id FROM public.categories WHERE slug = 'drinks-and-beverages'), 'Exotic', 'exotic', 'Chilled Chivita Exotic fruit nectar.', '', NULL, 1, 0, 0, 0, 2),
  ((SELECT id FROM public.categories WHERE slug = 'drinks-and-beverages'), 'V-Smart', 'v-smart', 'Refreshing V-Smart beverage served cold.', '', NULL, 1, 0, 0, 0, 3),
  ((SELECT id FROM public.categories WHERE slug = 'drinks-and-beverages'), 'Bottled Water', 'bottled-water', 'Chilled or room-temperature purified bottled table water.', '', NULL, 1, 0, 0, 0, 4),
  ((SELECT id FROM public.categories WHERE slug = 'drinks-and-beverages'), 'Soft Drinks', 'soft-drinks', 'Assorted chilled carbonated soft drinks and malt beverages.', '', NULL, 1, 0, 0, 0, 5),

  ((SELECT id FROM public.categories WHERE slug = 'beer-and-bar'), 'Heineken', 'heineken', 'Ice-cold Heineken lager bottle (18+ only).', '/src/assets/images/hero_bar_lounge_1796386438553.jpg', NULL, 1, 0, 1, 0, 1),
  ((SELECT id FROM public.categories WHERE slug = 'beer-and-bar'), 'Life Beer', 'life-beer', 'Chilled Life Continental Lager Beer — pride of the East (18+ only).', '/src/assets/images/hero_bar_lounge_1796386438553.jpg', NULL, 1, 0, 1, 0, 2),
  ((SELECT id FROM public.categories WHERE slug = 'beer-and-bar'), 'Goldberg', 'goldberg', 'Chilled Goldberg lager beer bottle (18+ only).', '/src/assets/images/hero_bar_lounge_1796386438553.jpg', NULL, 1, 0, 1, 0, 3)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.gallery_images (title, description, category, image_url, sort_order, is_active)
SELECT v.title, v.description, v.category, v.image_url, v.sort_order, 1
FROM (
  VALUES
    ('Nkwobi & Abacha Platter', 'Traditional Igbo delicacies garnished fresh in our kitchen.', 'Native Dishes', '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg', 1),
    ('Oha & Egusi Soup with Swallow', 'Authentic native soups served piping hot with fufu and garri.', 'Native Dishes', '/src/assets/images/hero_soups_swallow_1796386437646.jpg', 2),
    ('Catfish Pepper Soup', 'Fresh catfish simmered in aromatic Nigerian herbs and spices.', 'Food Photography', '/src/assets/images/food_catfish_peppersoup_1796386439044.jpg', 3),
    ('Smoky Party Jollof & Roasted Chicken', 'Nigerian Jollof rice plated with grilled chicken and sweet plantain.', 'Food Photography', '/src/assets/images/food_jollof_chicken_1796386439894.jpg', 4),
    ('Bar Lounge & Grilled Catfish', 'Fresh palm wine, chilled drinks, and evening lounge dining.', 'Drinks & Bar', '/src/assets/images/hero_bar_lounge_1796386438553.jpg', 5),
    ('BIG NAME Event Centre Hall', 'Banquet and celebration setup for birthdays, gatherings, and special events.', 'Events', '/src/assets/images/event_centre_hall_1796386440261.jpg', 6)
) AS v(title, description, category, image_url, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.gallery_images);

INSERT INTO public.delivery_zones (name, fee, min_order_amount, estimated_time, is_active, sort_order) VALUES
  ('ESUT Back Gate & Campus Environs', NULL, 0, '20–35 mins', 1, 1),
  ('Amuri Road & Agbani Town', NULL, 0, '25–45 mins', 1, 2)
ON CONFLICT (name) DO NOTHING;

COMMIT;
