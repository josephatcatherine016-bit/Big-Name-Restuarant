import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const isVercel = Boolean(process.env.VERCEL);
const repoStorageDir = path.resolve(process.cwd(), 'storage');
const storageDir = isVercel ? path.join('/tmp', 'bigname-storage') : repoStorageDir;
export const receiptsDir = path.join(storageDir, 'receipts');
export const publicUploadsDir = path.join(storageDir, 'public-uploads');

for (const dir of [storageDir, receiptsDir, publicUploadsDir]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const dbPath = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(storageDir, 'bigname.db');

if (isVercel && !process.env.DB_PATH && !fs.existsSync(dbPath)) {
  const bundledDb = path.join(repoStorageDir, 'bigname.db');
  if (fs.existsSync(bundledDb)) {
    fs.copyFileSync(bundledDb, dbPath);
  }
}

export const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA synchronous = NORMAL;');
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA foreign_keys = ON;');

export function checkpointDb(): void {
  try {
    db.exec('PRAGMA wal_checkpoint(PASSIVE);');
  } catch {
    // Non-fatal if another reader holds a lock momentarily
  }
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS staff_roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      permissions_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      password_hash TEXT NOT NULL,
      role_id INTEGER NOT NULL REFERENCES staff_roles(id),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      token TEXT PRIMARY KEY,
      profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS revoked_sessions (
      token_hash TEXT PRIMARY KEY,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      token TEXT PRIMARY KEY,
      profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      is_alcoholic INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL REFERENCES categories(id),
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
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS menu_item_variants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      price INTEGER,
      is_available INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS menu_item_extras (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      price INTEGER NOT NULL DEFAULT 0,
      is_available INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      email TEXT,
      total_orders INTEGER NOT NULL DEFAULT 0,
      total_spent INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS delivery_zones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      fee INTEGER,
      min_order_amount INTEGER NOT NULL DEFAULT 0,
      estimated_time TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_ref TEXT NOT NULL UNIQUE,
      customer_id INTEGER REFERENCES customers(id),
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      customer_email TEXT,
      fulfillment_type TEXT NOT NULL CHECK(fulfillment_type IN ('delivery', 'pickup')),
      delivery_zone_id INTEGER REFERENCES delivery_zones(id),
      delivery_zone_name TEXT,
      delivery_address TEXT,
      directions TEXT,
      order_notes TEXT,
      payment_method TEXT NOT NULL CHECK(payment_method IN ('bank_transfer', 'whatsapp')),
      payment_status TEXT NOT NULL DEFAULT 'awaiting_payment' CHECK(payment_status IN ('awaiting_payment', 'pending_verification', 'verified', 'rejected')),
      order_status TEXT NOT NULL DEFAULT 'Order Received',
      subtotal INTEGER NOT NULL,
      delivery_fee INTEGER NOT NULL DEFAULT 0,
      discount_code TEXT,
      discount_amount INTEGER NOT NULL DEFAULT 0,
      total_amount INTEGER NOT NULL,
      whatsapp_url TEXT,
      internal_notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      menu_item_id INTEGER REFERENCES menu_items(id) ON DELETE SET NULL,
      item_name TEXT NOT NULL,
      variant_name TEXT,
      swallow_choice TEXT,
      extras_json TEXT NOT NULL DEFAULT '[]',
      unit_price INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      line_total INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
      payment_method TEXT NOT NULL,
      amount INTEGER NOT NULL,
      bank_name TEXT,
      account_name TEXT,
      account_number TEXT,
      receipt_path TEXT,
      receipt_mime TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'pending_verification', 'verified', 'rejected')),
      verified_by TEXT,
      admin_note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      note TEXT,
      changed_by TEXT NOT NULL DEFAULT 'System',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_name TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
      title TEXT,
      comment TEXT NOT NULL,
      image_url TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
      is_featured INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS promotions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      image_url TEXT NOT NULL DEFAULT '',
      promo_type TEXT NOT NULL DEFAULT 'Special Offer',
      badge_text TEXT NOT NULL DEFAULT '',
      start_date TEXT,
      end_date TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS discount_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      discount_type TEXT NOT NULL CHECK(discount_type IN ('percentage', 'fixed')),
      discount_value INTEGER NOT NULL,
      min_order_amount INTEGER NOT NULL DEFAULT 0,
      start_date TEXT,
      expires_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      usage_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS homepage_slides (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slide_order INTEGER NOT NULL UNIQUE,
      headline TEXT NOT NULL,
      description TEXT NOT NULL,
      button_label TEXT NOT NULL,
      button_link TEXT NOT NULL,
      image_url TEXT NOT NULL,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS website_content (
      key TEXT PRIMARY KEY,
      section TEXT NOT NULL,
      label TEXT NOT NULL,
      content_value TEXT NOT NULL,
      image_url TEXT NOT NULL DEFAULT '',
      is_visible INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS gallery_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Food Photography',
      image_url TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS restaurant_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'unread' CHECK(status IN ('unread', 'read', 'replied')),
      admin_reply_note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS event_enquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      event_type TEXT NOT NULL,
      preferred_date TEXT NOT NULL,
      guest_count INTEGER NOT NULL,
      requirements TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'reviewed', 'confirmed', 'declined')),
      admin_notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_username TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      link TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_orders_ref ON orders(order_ref);
    CREATE INDEX IF NOT EXISTS idx_orders_phone ON orders(customer_phone);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(order_status);
    CREATE INDEX IF NOT EXISTS idx_menu_category ON menu_items(category_id);
  `);

  seedInitialData();
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // Ignore if checkpoint cannot truncate immediately
  }
}

function seedInitialData() {
  // Seed staff roles
  const roleCount = (db.prepare('SELECT COUNT(*) as cnt FROM staff_roles').get() as { cnt: number }).cnt;
  if (roleCount === 0) {
    const insertRole = db.prepare('INSERT INTO staff_roles (name, permissions_json) VALUES (?, ?)');
    insertRole.run('Super Admin', JSON.stringify(['*']));
    insertRole.run('Manager', JSON.stringify(['orders', 'menu', 'pricing', 'payments', 'customers', 'reviews', 'promotions', 'content', 'events', 'messages']));
    insertRole.run('Kitchen & Bar Staff', JSON.stringify(['orders', 'menu']));
  }

  // Seed restaurant settings (NO invented bank info or opening hours!)
  const settingsDefaults: Array<[string, string]> = [
    ['business_name', 'BIG NAME Restaurant, Bar & Event Centre'],
    ['tagline', 'Home For All Native Vibe'],
    ['logo_url', '/assets/aistudio/WhatsApp_Image_2026-12-04_at_11.15.11_AM_cfd1c1e5.jpeg'],
    ['address', 'ESUT Back Gate, Amuri Road, Agbani, Enugu State, Nigeria'],
    ['whatsapp_number', '08053569549'],
    ['calling_number', '09016368147'],
    ['email', ''],
    ['opening_hours', 'Sunday – Saturday: 8:00 AM – 10:00 PM'],
    ['bank_name', 'OPay'],
    ['bank_account_name', 'Josephat Catherine'],
    ['bank_account_number', '8072203241'],
    ['delivery_enabled', 'true'],
    ['pickup_enabled', 'true'],
    ['min_order_amount', '0'],
    ['age_restriction_notice', 'Alcoholic beverages are strictly for guests aged 18 years and above.'],
    ['facebook_url', ''],
    ['instagram_url', ''],
    ['twitter_url', ''],
    ['tiktok_url', ''],
    ['seo_title', 'BIG NAME Restaurant, Bar & Event Centre | Agbani, Enugu'],
    ['seo_description', 'Authentic Nigerian and traditional Igbo delicacies, soups, pepper soup, bar drinks, and event centre at ESUT Back Gate, Amuri Road, Agbani, Enugu State.'],
  ];

  const insertSetting = db.prepare('INSERT OR IGNORE INTO restaurant_settings (key, value) VALUES (?, ?)');
  for (const [k, v] of settingsDefaults) {
    insertSetting.run(k, v);
  }

  // Seed 3 Hero Slides
  const slideCount = (db.prepare('SELECT COUNT(*) as cnt FROM homepage_slides').get() as { cnt: number }).cnt;
  if (slideCount === 0) {
    const insertSlide = db.prepare(`
      INSERT INTO homepage_slides (slide_order, headline, description, button_label, button_link, image_url, is_enabled)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `);
    insertSlide.run(
      1,
      'A Taste of Authentic Igbo Delicacies.',
      'Experience the rich taste of traditional Nigerian meals prepared with love and served fresh.',
      'Explore Our Menu',
      '/menu',
      '/assets/aistudio/691232242843093138_05bfb66b.jpeg'
    );
    insertSlide.run(
      2,
      'Delicious Meals. Unforgettable Moments.',
      'From traditional soups to delicious local delicacies, discover the taste of home at BIG NAME.',
      'Order Your Favourite',
      '/menu',
      '/assets/aistudio/Nigerian_Soups_0c9cba36.jpeg'
    );
    insertSlide.run(
      3,
      'Good Food, Great Drinks, Beautiful Experiences.',
      'Enjoy delicious native meals, refreshing drinks and a welcoming atmosphere.',
      'Visit Us Today',
      '/contact',
      '/assets/aistudio/626774473201746266_0cb2f1e1.jpeg'
    );
  }

  // Seed Website Content (editable in Admin)
  const contentDefaults: Array<[string, string, string, string, string]> = [
    ['home_intro_heading', 'homepage', 'Welcome Heading', 'Welcome to BIG NAME Restaurant', '/assets/aistudio/666884657368233828__1__5888a0b9.jpeg'],
    ['home_intro_text', 'homepage', 'Welcome Description', 'At BIG NAME Restaurant, we bring you the rich taste of Nigerian and traditional Igbo delicacies. From delicious native soups and fresh local meals to refreshing drinks, every experience is a celebration of great food, culture and hospitality.', ''],
    ['home_intro_cta', 'homepage', 'Welcome Button Label', 'Explore Our Menu', ''],
    ['home_popular_heading', 'homepage', 'Popular Meals Heading', 'Signature Delicacies & House Favourites', ''],
    ['home_popular_subtitle', 'homepage', 'Popular Meals Subtitle', 'Freshly prepared Nigerian meals and traditional Igbo dishes crafted daily in our Agbani kitchen.', ''],
    ['home_categories_heading', 'homepage', 'Categories Heading', 'Explore Our Kitchen & Bar', ''],
    ['why_1_title', 'why_choose_us', 'Feature 1 Title', 'Authentic Nigerian and Igbo Cuisine', ''],
    ['why_1_desc', 'why_choose_us', 'Feature 1 Description', 'Traditional Igbo delicacies and beloved Nigerian classics prepared using time-honoured regional recipes.', ''],
    ['why_2_title', 'why_choose_us', 'Feature 2 Title', 'Freshly Prepared Meals', ''],
    ['why_2_desc', 'why_choose_us', 'Feature 2 Description', 'Every pot of soup, pepper soup, and plate of rice is cooked fresh to preserve vibrant aroma and flavour.', ''],
    ['why_3_title', 'why_choose_us', 'Feature 3 Title', 'Quality Ingredients', ''],
    ['why_3_desc', 'why_choose_us', 'Feature 3 Description', 'Carefully sourced meats, fresh catfish, local spices, and natural palm produce for unmistakable richness.', ''],
    ['why_4_title', 'why_choose_us', 'Feature 4 Title', 'Excellent Customer Experience', ''],
    ['why_4_desc', 'why_choose_us', 'Feature 4 Description', 'Warm Igbo hospitality whether you dine in our restaurant, unwind at the bar, or order straight to your doorstep.', ''],
    ['event_promo_heading', 'event_centre', 'Event Centre Heading', 'Make Your Special Moments Memorable.', '/assets/aistudio/Afole__l_adresse_parfaite_pour_allier_saveurs__bf5fc426.jpeg'],
    ['event_promo_text', 'event_centre', 'Event Centre Description', 'Looking for a welcoming venue for your special occasion? BIG NAME Restaurant, Bar & Event Centre is ready to make your celebrations memorable.', ''],
    ['event_promo_cta', 'event_centre', 'Event Centre Button Label', 'Make an Event Enquiry', ''],
    ['about_intro', 'about', 'About Us Introduction', 'BIG NAME Restaurant, Bar & Event Centre is a premier Nigerian dining, bar, and celebration destination located at ESUT Back Gate, Amuri Road, Agbani, Enugu State.', '/assets/aistudio/666884657368233828__1__5888a0b9.jpeg'],
    ['about_story', 'about', 'Our Story & Commitment', 'Rooted in the vibrant culinary heritage of Igboland, BIG NAME brings together traditional native cooking, a lively bar experience, and an accommodating event venue under one roof. Our kitchen focuses on honest preparation, generous portions, and warm hospitality for students, families, professionals, and celebration guests across Agbani and Enugu State.', ''],
    ['about_mission', 'about', 'Our Mission', 'To serve freshly prepared, authentic Nigerian and Igbo dishes alongside refreshing drinks in a clean, welcoming environment where every guest feels at home.', ''],
    ['about_vision', 'about', 'Our Vision', 'To be the foremost destination in Agbani and Enugu State for traditional Igbo cuisine, vibrant bar hospitality, and memorable social gatherings.', ''],
    ['about_values', 'about', 'Our Values', 'Authenticity in flavour · Freshness in every ingredient · Respectful Igbo hospitality · Cleanliness & consistency · Dependable service.', ''],
    ['footer_summary', 'footer', 'Footer Brand Summary', 'Authentic Nigerian and traditional Igbo delicacies, chilled drinks, and a welcoming event venue at ESUT Back Gate, Amuri Road, Agbani, Enugu State.', ''],
  ];

  const insertContent = db.prepare(`
    INSERT OR IGNORE INTO website_content (key, section, label, content_value, image_url)
    VALUES (?, ?, ?, ?, ?)
  `);
  for (const [k, s, l, v, img] of contentDefaults) {
    insertContent.run(k, s, l, v, img);
  }

  // Seed initial Categories & Menu Items (PRICES ARE NULL UNTIL ADMIN CONFIGURES THEM!)
  const catCount = (db.prepare('SELECT COUNT(*) as cnt FROM categories').get() as { cnt: number }).cnt;
  if (catCount === 0) {
    const insertCat = db.prepare(`
      INSERT INTO categories (name, slug, description, image_url, sort_order, is_active, is_alcoholic)
      VALUES (?, ?, ?, ?, ?, 1, ?)
    `);

    const categoriesData = [
      {
        name: 'Native Igbo Delicacies',
        slug: 'native-igbo-delicacies',
        description: 'Traditional Igbo specialities including Nkwobi, Isi Ewu, Abacha, and fresh Palm Wine.',
        image_url: '/assets/aistudio/691232242843093138_05bfb66b.jpeg',
        sort_order: 1,
        is_alcoholic: 0,
      },
      {
        name: 'Soups and Swallow',
        slug: 'soups-and-swallow',
        description: 'Rich native soups served with your choice of Garri, Semo, or Fufu.',
        image_url: '/assets/aistudio/Nigerian_Soups_0c9cba36.jpeg',
        sort_order: 2,
        is_alcoholic: 0,
      },
      {
        name: 'Pepper Soup',
        slug: 'pepper-soup',
        description: 'Hot, aromatic Nigerian pepper soup simmered with local spices and herbs.',
        image_url: '/assets/aistudio/Food_Blogger_CravingsMistress_on_Instagram__484c6d2d.jpeg',
        sort_order: 3,
        is_alcoholic: 0,
      },
      {
        name: 'Nigeria Native Rice',
        slug: 'rice-and-nigerian-meals',
        description: 'Flavourful native rice and traditional Ofe Aku (Banga Stew).',
        image_url: '/assets/aistudio/native_rice_from_our_kitchen_d699d2e2.jpeg',
        sort_order: 4,
        is_alcoholic: 0,
      },
      {
        name: 'Peppered Meat',
        slug: 'proteins-and-grills',
        description: 'Tender Nigerian spiced peppered beef portion.',
        image_url: '/assets/aistudio/Eat_or_pass_8af5594d.jpeg',
        sort_order: 5,
        is_alcoholic: 0,
      },
      {
        name: 'Drinks and Beverages',
        slug: 'drinks-and-beverages',
        description: 'Chilled Hollandia, Exotic, V-Smartic, soft drinks, and bottled water.',
        image_url: '/assets/aistudio/909234612287840532_f6a92f8b.jpeg',
        sort_order: 6,
        is_alcoholic: 0,
      },
      {
        name: 'Beer and Bar',
        slug: 'beer-and-bar',
        description: 'Chilled alcoholic beers and bar selections for guests aged 18+.',
        image_url: '/assets/aistudio/Nigerian_Breweries_Company_Increases_Prices_Of_Beer_7b9d936f.jpeg',
        sort_order: 7,
        is_alcoholic: 1,
      },
    ];

    const categoryIds: Record<string, number> = {};
    for (const c of categoriesData) {
      const info = insertCat.run(c.name, c.slug, c.description, c.image_url, c.sort_order, c.is_alcoholic);
      categoryIds[c.slug] = Number(info.lastInsertRowid);
    }

    const insertItem = db.prepare(`
      INSERT INTO menu_items (
        category_id, name, slug, description, image_url, price, is_available, is_featured, is_alcoholic, requires_swallow, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
    `);

    const items: Array<{
      cat: string;
      name: string;
      slug: string;
      desc: string;
      img: string;
      price?: number | null;
      featured: number;
      alcoholic: number;
      swallow: number;
      sort: number;
    }> = [
      // Category A: Native Igbo Delicacies
      {
        cat: 'native-igbo-delicacies',
        name: 'Nkwobi',
        slug: 'nkwobi',
        desc: 'Spiced cow foot cooked in rich palm oil paste, ehuru, potash, and garnished with fresh utazi leaves and onion rings.',
        img: '/assets/aistudio/Nkwobi__a_popular_delicacy_of_the_Igbo_people_in__1d1c354d.jpeg',
        price: 2500,
        featured: 1,
        alcoholic: 0,
        swallow: 0,
        sort: 1,
      },
      {
        cat: 'native-igbo-delicacies',
        name: 'Isi Ewu',
        slug: 'isi-ewu',
        desc: 'Traditional Igbo spiced goat head delicacy simmered in native herbs, palm oil emulsion, and fresh utazi.',
        img: '/assets/aistudio/Isiewu_f3c7aaba.jpeg',
        price: 2500,
        featured: 1,
        alcoholic: 0,
        swallow: 0,
        sort: 2,
      },
      {
        cat: 'native-igbo-delicacies',
        name: 'Abacha (African Salad)',
        slug: 'abacha',
        desc: 'Classic Enugu-style shredded cassava salad tossed with palm oil, ugba, kpomo, stockfish, and garden egg leaves.',
        img: '/assets/aistudio/Abacha_ndi_Enugu_0510a9e8.jpeg',
        price: 2000,
        featured: 1,
        alcoholic: 0,
        swallow: 0,
        sort: 3,
      },
      {
        cat: 'native-igbo-delicacies',
        name: 'Palm Wine (Ukwuocha)',
        slug: 'palm-wine-ukwuocha',
        desc: 'Fresh, naturally sweet traditional palm sap served chilled in a clean calabash or glass.',
        img: '/assets/aistudio/tree_tapped_palmwine_a303ab6a.jpeg',
        price: 1000,
        featured: 0,
        alcoholic: 1,
        swallow: 0,
        sort: 4,
      },
      // Category B: Soups and Swallow
      {
        cat: 'soups-and-swallow',
        name: 'Oha Soup',
        slug: 'oha-soup',
        desc: 'Beloved Igbo soup thickened with cocoyam and cooked with tender oha leaves, stockfish, and assorted meats.',
        img: '/assets/aistudio/How_to_Cook_Ora_Soup__Oha_Soup____Authentic_Nigerian_Soup_Recipe_1e160439.jpeg',
        price: 2000,
        featured: 1,
        alcoholic: 0,
        swallow: 1,
        sort: 1,
      },
      {
        cat: 'soups-and-swallow',
        name: 'Egusi Soup',
        slug: 'egusi-soup',
        desc: 'Rich toasted melon seed soup simmered with leafy greens, stockfish, dry fish, and choice meat.',
        img: '/assets/aistudio/Egusi_Soup_1179f76e.jpeg',
        price: 2000,
        featured: 1,
        alcoholic: 0,
        swallow: 1,
        sort: 2,
      },
      {
        cat: 'soups-and-swallow',
        name: 'Vegetable Soup',
        slug: 'vegetable-soup',
        desc: 'Freshly prepared Nigerian vegetable soup bursting with green leaves, palm oil, crayfish, and tender meats.',
        img: '/assets/aistudio/vegetable_soup_with_assorted_meat_b7ba538d.jpeg',
        price: 2000,
        featured: 0,
        alcoholic: 0,
        swallow: 1,
        sort: 3,
      },
      {
        cat: 'soups-and-swallow',
        name: 'Bitterleaf Soup (Ofe Onugbu)',
        slug: 'bitterleaf-soup',
        desc: 'Authentic Igbo Ofe Onugbu prepared with washed bitterleaf, cocoyam, ogiri, stockfish, and goat meat.',
        img: '/assets/aistudio/994310423972676474_28440469.jpeg',
        price: 2000,
        featured: 0,
        alcoholic: 0,
        swallow: 1,
        sort: 4,
      },
      // Category C: Pepper Soup
      {
        cat: 'pepper-soup',
        name: 'Catfish Pepper Soup',
        slug: 'catfish-pepper-soup',
        desc: 'Fresh point-and-kill catfish simmered in steaming aromatic pepper soup spices and scent leaf.',
        img: '/assets/aistudio/Food_Blogger_CravingsMistress_on_Instagram__484c6d2d.jpeg',
        price: 3500,
        featured: 1,
        alcoholic: 0,
        swallow: 0,
        sort: 1,
      },
      {
        cat: 'pepper-soup',
        name: 'Goat Meat Pepper Soup',
        slug: 'goat-meat-pepper-soup',
        desc: 'Succulent cuts of goat meat slow-cooked in fiery, soothing traditional Nigerian pepper soup broth.',
        img: '/assets/aistudio/417145984236875163_d7da9fe1.jpeg',
        price: 3500,
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 2,
      },
      // Category D: Nigeria Native Rice
      {
        cat: 'rice-and-nigerian-meals',
        name: 'Native Rice',
        slug: 'native-rice',
        desc: 'Traditional palm-oil seasoned rice prepared with dried fish, crayfish, and native herbs.',
        img: '/assets/aistudio/Tasty_palm_oil_rice_with_peppered_ponmo__shaki___snails__etc_cd3c607d.jpeg',
        price: 2500,
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 1,
      },
      {
        cat: 'rice-and-nigerian-meals',
        name: 'Ofe Aku (Banga Stew)',
        slug: 'ofe-aku',
        desc: 'Traditional palm fruit stew.',
        img: '/assets/aistudio/How_to_Cook_Ofe_Akwu__Easy_Nigerian_Banga_Stew_Recipe__-_Eat_with_Ifeoma_97c2b9e1.jpeg',
        price: 2500,
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 2,
      },
      // Category E: Peppered Meat
      {
        cat: 'proteins-and-grills',
        name: 'Peppered Beef',
        slug: 'beef',
        desc: 'Tender Nigerian spiced peppered beef portion.',
        img: '/assets/aistudio/Eat_or_pass_8af5594d.jpeg',
        price: 300,
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 1,
      },
      // Category F: Drinks and Beverages
      {
        cat: 'drinks-and-beverages',
        name: 'Hollandia',
        slug: 'hollandia',
        desc: 'Chilled Hollandia Yoghurt / Evaporated Milk pack.',
        img: '/assets/aistudio/1145251380251251567_2d7f6a47.jpeg',
        price: 2000,
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 1,
      },
      {
        cat: 'drinks-and-beverages',
        name: 'Exotic',
        slug: 'exotic',
        desc: 'Chilled Chivita Exotic fruit nectar.',
        img: '/assets/aistudio/968062882398349042_bb70cdb2.jpeg',
        price: 2000,
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 2,
      },
      {
        cat: 'drinks-and-beverages',
        name: 'V-Smartic',
        slug: 'v-smart',
        desc: 'Refreshing V-Smartic beverage served cold.',
        img: '/assets/aistudio/863283822370025984_abbdc921.jpeg',
        price: 2000,
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 3,
      },
      {
        cat: 'drinks-and-beverages',
        name: 'Bottled Water',
        slug: 'bottled-water',
        desc: 'Chilled or room-temperature purified bottled table water.',
        img: '/assets/aistudio/Hydration_026c41d2.jpeg',
        price: 300,
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 4,
      },
      {
        cat: 'drinks-and-beverages',
        name: 'Soft Drinks',
        slug: 'soft-drinks',
        desc: 'Assorted chilled carbonated soft drinks and malt beverages.',
        img: '/assets/aistudio/909234612287840532_f6a92f8b.jpeg',
        price: 500,
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 5,
      },
      // Category G: Beer and Bar (18+ Alcoholic)
      {
        cat: 'beer-and-bar',
        name: 'Heineken',
        slug: 'heineken',
        desc: 'Ice-cold Heineken lager bottle (18+ only).',
        img: '/assets/aistudio/HEINEKEN_BEM_GELADA_4228c205.jpeg',
        price: 1700,
        featured: 0,
        alcoholic: 1,
        swallow: 0,
        sort: 1,
      },
      {
        cat: 'beer-and-bar',
        name: 'Life Beer',
        slug: 'life-beer',
        desc: 'Chilled Life Continental Lager Beer — pride of the East (18+ only).',
        img: '/assets/aistudio/Nigerian_Breweries_Company_Increases_Prices_Of_Beer_7b9d936f.jpeg',
        price: 1700,
        featured: 0,
        alcoholic: 1,
        swallow: 0,
        sort: 2,
      },
      {
        cat: 'beer-and-bar',
        name: 'Goldberg',
        slug: 'goldberg',
        desc: 'Chilled Goldberg lager beer bottle (18+ only).',
        img: '/assets/aistudio/616922848979800663_5ab7b6f1.jpeg',
        price: 1700,
        featured: 0,
        alcoholic: 1,
        swallow: 0,
        sort: 3,
      },
    ];

    for (const item of items) {
      insertItem.run(
        categoryIds[item.cat],
        item.name,
        item.slug,
        item.desc,
        item.img,
        item.price ?? null,
        item.featured,
        item.alcoholic,
        item.swallow,
        item.sort
      );
    }
  }

  // Seed Gallery Images (editable & replaceable from Admin Dashboard)
  const galleryCount = (db.prepare('SELECT COUNT(*) as cnt FROM gallery_images').get() as { cnt: number }).cnt;
  if (galleryCount === 0) {
    const insertGallery = db.prepare(`
      INSERT INTO gallery_images (title, description, category, image_url, sort_order, is_active)
      VALUES (?, ?, ?, ?, ?, 1)
    `);
    insertGallery.run(
      'Nkwobi Platter',
      'Traditional Igbo Nkwobi delicacy garnished fresh with utazi leaves and onion rings in our kitchen.',
      'Native Dishes',
      '/assets/aistudio/1071716042588660125_5d2d09f0.jpeg',
      1
    );
    insertGallery.run(
      'Egusi Soup with Swallow',
      'Authentic rich melon seed soup served piping hot with swallow.',
      'Native Dishes',
      '/assets/aistudio/download__2__e6ef17b6.jpeg',
      2
    );
    insertGallery.run(
      'Catfish Pepper Soup',
      'Fresh catfish simmered in aromatic Nigerian herbs and spices.',
      'Food Photography',
      '/assets/aistudio/Food_Blogger_CravingsMistress_on_Instagram__484c6d2d.jpeg',
      3
    );
    insertGallery.run(
      'Native Rice',
      'Traditional palm-oil native rice prepared with dried fish, crayfish, ponmo, and native spices.',
      'Food Photography',
      '/assets/aistudio/native_rice_from_our_kitchen_d699d2e2.jpeg',
      4
    );
    insertGallery.run(
      'Bar Lounge',
      'Fresh palm wine, chilled drinks, and evening lounge dining.',
      'Drinks & Bar',
      '/assets/aistudio/666884657368233828_5888a0b9.jpeg',
      5
    );
    insertGallery.run(
      'BIG NAME Event Centre',
      'Banquet and celebration setup for birthdays, gatherings, and special events.',
      'Events',
      '/assets/aistudio/Afrikana__Leicester_f4688b61.jpeg',
      6
    );
  }

  // Seed Delivery Zones (NO invented delivery charges — fee starts NULL until admin sets it!)
  const zoneCount = (db.prepare('SELECT COUNT(*) as cnt FROM delivery_zones').get() as { cnt: number }).cnt;
  if (zoneCount === 0) {
    const insertZone = db.prepare(`
      INSERT INTO delivery_zones (name, fee, min_order_amount, estimated_time, is_active, sort_order)
      VALUES (?, NULL, 0, ?, 1, ?)
    `);
    insertZone.run('ESUT Back Gate & Campus Environs', '20–35 mins', 1);
    insertZone.run('Amuri Road & Agbani Town', '25–45 mins', 2);
  }
}
