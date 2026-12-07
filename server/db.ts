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
    ['opening_hours', ''],
    ['bank_name', ''],
    ['bank_account_name', ''],
    ['bank_account_number', ''],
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
      '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg'
    );
    insertSlide.run(
      2,
      'Delicious Meals. Unforgettable Moments.',
      'From traditional soups to delicious local delicacies, discover the taste of home at BIG NAME.',
      'Order Your Favourite',
      '/menu',
      '/src/assets/images/hero_soups_swallow_1796386437646.jpg'
    );
    insertSlide.run(
      3,
      'Good Food, Great Drinks, Beautiful Experiences.',
      'Enjoy delicious native meals, refreshing drinks and a welcoming atmosphere.',
      'Visit Us Today',
      '/contact',
      '/src/assets/images/hero_bar_lounge_1796386438553.jpg'
    );
  }

  // Seed Website Content (editable in Admin)
  const contentDefaults: Array<[string, string, string, string, string]> = [
    ['home_intro_heading', 'homepage', 'Welcome Heading', 'Welcome to BIG NAME Restaurant', '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg'],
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
    ['event_promo_heading', 'event_centre', 'Event Centre Heading', 'Make Your Special Moments Memorable.', '/src/assets/images/event_centre_hall_1796386440261.jpg'],
    ['event_promo_text', 'event_centre', 'Event Centre Description', 'Looking for a welcoming venue for your special occasion? BIG NAME Restaurant, Bar & Event Centre is ready to make your celebrations memorable.', ''],
    ['event_promo_cta', 'event_centre', 'Event Centre Button Label', 'Make an Event Enquiry', ''],
    ['about_intro', 'about', 'About Us Introduction', 'BIG NAME Restaurant, Bar & Event Centre is a premier Nigerian dining, bar, and celebration destination located at ESUT Back Gate, Amuri Road, Agbani, Enugu State.', '/src/assets/images/hero_soups_swallow_1796386437646.jpg'],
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
        image_url: '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg',
        sort_order: 1,
        is_alcoholic: 0,
      },
      {
        name: 'Soups and Swallow',
        slug: 'soups-and-swallow',
        description: 'Rich native soups served with your choice of Garri, Semo, or Fufu.',
        image_url: '/src/assets/images/hero_soups_swallow_1796386437646.jpg',
        sort_order: 2,
        is_alcoholic: 0,
      },
      {
        name: 'Pepper Soup',
        slug: 'pepper-soup',
        description: 'Hot, aromatic Nigerian pepper soup simmered with local spices and herbs.',
        image_url: '/src/assets/images/food_catfish_peppersoup_1796386439044.jpg',
        sort_order: 3,
        is_alcoholic: 0,
      },
      {
        name: 'Rice and Nigerian Meals',
        slug: 'rice-and-nigerian-meals',
        description: 'Smoky party Jollof rice, fried rice, white rice, and flavourful native rice.',
        image_url: '/src/assets/images/food_jollof_chicken_1796386439894.jpg',
        sort_order: 4,
        is_alcoholic: 0,
      },
      {
        name: 'Proteins and Grills',
        slug: 'proteins-and-grills',
        description: 'Tender goat meat, spiced chicken, beef, assorted meat, and grilled catfish.',
        image_url: '/src/assets/images/hero_bar_lounge_1796386438553.jpg',
        sort_order: 5,
        is_alcoholic: 0,
      },
      {
        name: 'Drinks and Beverages',
        slug: 'drinks-and-beverages',
        description: 'Chilled Hollandia, Exotic, V-Smart, soft drinks, and bottled water.',
        image_url: '',
        sort_order: 6,
        is_alcoholic: 0,
      },
      {
        name: 'Beer and Bar',
        slug: 'beer-and-bar',
        description: 'Chilled alcoholic beers and bar selections for guests aged 18+.',
        image_url: '/src/assets/images/hero_bar_lounge_1796386438553.jpg',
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
      ) VALUES (?, ?, ?, ?, ?, NULL, 1, ?, ?, ?, ?)
    `);

    const items: Array<{
      cat: string;
      name: string;
      slug: string;
      desc: string;
      img: string;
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
        img: '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg',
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
        img: '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg',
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
        img: '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg',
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
        img: '/src/assets/images/hero_bar_lounge_1796386438553.jpg',
        featured: 0,
        alcoholic: 1,
        swallow: 0,
        sort: 4,
      },
      {
        cat: 'native-igbo-delicacies',
        name: 'Native Rice (Igbo Style)',
        slug: 'native-rice-igbo',
        desc: 'Fragrant local rice cooked with palm oil, dry fish, crayfish, scent leaf, and assorted native spices.',
        img: '/src/assets/images/food_jollof_chicken_1796386439894.jpg',
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 5,
      },
      // Category B: Soups and Swallow
      {
        cat: 'soups-and-swallow',
        name: 'Oha Soup',
        slug: 'oha-soup',
        desc: 'Beloved Igbo soup thickened with cocoyam and cooked with tender oha leaves, stockfish, and assorted meats.',
        img: '/src/assets/images/hero_soups_swallow_1796386437646.jpg',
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
        img: '/src/assets/images/hero_soups_swallow_1796386437646.jpg',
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
        img: '/src/assets/images/hero_soups_swallow_1796386437646.jpg',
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
        img: '/src/assets/images/hero_soups_swallow_1796386437646.jpg',
        featured: 0,
        alcoholic: 0,
        swallow: 1,
        sort: 4,
      },
      {
        cat: 'soups-and-swallow',
        name: 'Ofe Aku (Banga Soup)',
        slug: 'ofe-aku',
        desc: 'Traditional palm fruit soup infused with aromatic spices, scent leaves, and fresh proteins.',
        img: '/src/assets/images/hero_soups_swallow_1796386437646.jpg',
        featured: 0,
        alcoholic: 0,
        swallow: 1,
        sort: 5,
      },
      // Category C: Pepper Soup
      {
        cat: 'pepper-soup',
        name: 'Catfish Pepper Soup',
        slug: 'catfish-pepper-soup',
        desc: 'Fresh point-and-kill catfish simmered in steaming aromatic pepper soup spices and scent leaf.',
        img: '/src/assets/images/food_catfish_peppersoup_1796386439044.jpg',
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
        img: '/src/assets/images/food_catfish_peppersoup_1796386439044.jpg',
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 2,
      },
      {
        cat: 'pepper-soup',
        name: 'Assorted Meat Pepper Soup',
        slug: 'assorted-meat-pepper-soup',
        desc: 'Hearty combination of shaki, kpomo, beef, and liver in spiced Nigerian pepper soup.',
        img: '/src/assets/images/food_catfish_peppersoup_1796386439044.jpg',
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 3,
      },
      // Category D: Rice and Nigerian Meals
      {
        cat: 'rice-and-nigerian-meals',
        name: 'Jollof Rice',
        slug: 'jollof-rice',
        desc: 'Rich, smoky Nigerian Jollof rice cooked in spiced tomato and pepper reduction.',
        img: '/src/assets/images/food_jollof_chicken_1796386439894.jpg',
        featured: 1,
        alcoholic: 0,
        swallow: 0,
        sort: 1,
      },
      {
        cat: 'rice-and-nigerian-meals',
        name: 'Fried Rice',
        slug: 'fried-rice',
        desc: 'Golden seasoned basmati or long-grain rice stir-fried with fresh vegetables and liver.',
        img: '/src/assets/images/food_jollof_chicken_1796386439894.jpg',
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 2,
      },
      {
        cat: 'rice-and-nigerian-meals',
        name: 'White Rice & Stew',
        slug: 'white-rice',
        desc: 'Fluffy steamed white rice served with rich Nigerian tomato pepper stew.',
        img: '/src/assets/images/food_jollof_chicken_1796386439894.jpg',
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 3,
      },
      {
        cat: 'rice-and-nigerian-meals',
        name: 'Native Rice',
        slug: 'native-rice',
        desc: 'Traditional palm-oil seasoned rice prepared with dried fish, crayfish, and native herbs.',
        img: '/src/assets/images/food_jollof_chicken_1796386439894.jpg',
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 4,
      },
      // Category E: Proteins and Grills
      {
        cat: 'proteins-and-grills',
        name: 'Goat Meat',
        slug: 'goat-meat',
        desc: 'Well-seasoned, tender fried or peppered goat meat portion.',
        img: '/src/assets/images/hero_bar_lounge_1796386438553.jpg',
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 1,
      },
      {
        cat: 'proteins-and-grills',
        name: 'Chicken',
        slug: 'chicken',
        desc: 'Spiced, golden-roasted or peppered chicken cut.',
        img: '/src/assets/images/food_jollof_chicken_1796386439894.jpg',
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 2,
      },
      {
        cat: 'proteins-and-grills',
        name: 'Fish',
        slug: 'fish',
        desc: 'Freshly fried or stewed croaker or Titus fish.',
        img: '/src/assets/images/hero_bar_lounge_1796386438553.jpg',
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 3,
      },
      {
        cat: 'proteins-and-grills',
        name: 'Beef',
        slug: 'beef',
        desc: 'Tender Nigerian spiced beef portion.',
        img: '/src/assets/images/hero_soups_swallow_1796386437646.jpg',
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 4,
      },
      {
        cat: 'proteins-and-grills',
        name: 'Assorted Meat',
        slug: 'assorted-meat',
        desc: 'Generous mix of shaki, kpomo, and tender beef cuts.',
        img: '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg',
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 5,
      },
      {
        cat: 'proteins-and-grills',
        name: 'Grilled Catfish',
        slug: 'grilled-catfish',
        desc: 'Whole fresh catfish marinated in native spices and charcoal-grilled, served with pepper sauce and sides.',
        img: '/src/assets/images/hero_bar_lounge_1796386438553.jpg',
        featured: 1,
        alcoholic: 0,
        swallow: 0,
        sort: 6,
      },
      // Category F: Drinks and Beverages
      {
        cat: 'drinks-and-beverages',
        name: 'Hollandia',
        slug: 'hollandia',
        desc: 'Chilled Hollandia Yoghurt / Evaporated Milk pack.',
        img: '',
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
        img: '',
        featured: 0,
        alcoholic: 0,
        swallow: 0,
        sort: 2,
      },
      {
        cat: 'drinks-and-beverages',
        name: 'V-Smart',
        slug: 'v-smart',
        desc: 'Refreshing V-Smart beverage served cold.',
        img: '',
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
        img: '',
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
        img: '',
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
        img: '/src/assets/images/hero_bar_lounge_1796386438553.jpg',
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
        img: '/src/assets/images/hero_bar_lounge_1796386438553.jpg',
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
        img: '/src/assets/images/hero_bar_lounge_1796386438553.jpg',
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
      'Nkwobi & Abacha Platter',
      'Traditional Igbo delicacies garnished fresh in our kitchen. Replaceable from Admin Dashboard.',
      'Native Dishes',
      '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg',
      1
    );
    insertGallery.run(
      'Oha & Egusi Soup with Swallow',
      'Authentic native soups served piping hot with fufu and garri. Replaceable from Admin Dashboard.',
      'Native Dishes',
      '/src/assets/images/hero_soups_swallow_1796386437646.jpg',
      2
    );
    insertGallery.run(
      'Catfish Pepper Soup',
      'Fresh catfish simmered in aromatic Nigerian herbs and spices. Replaceable from Admin Dashboard.',
      'Food Photography',
      '/src/assets/images/food_catfish_peppersoup_1796386439044.jpg',
      3
    );
    insertGallery.run(
      'Smoky Party Jollof & Roasted Chicken',
      'Nigerian Jollof rice plated with grilled chicken and sweet plantain. Replaceable from Admin Dashboard.',
      'Food Photography',
      '/src/assets/images/food_jollof_chicken_1796386439894.jpg',
      4
    );
    insertGallery.run(
      'Bar Lounge & Grilled Catfish',
      'Fresh palm wine, chilled drinks, and evening lounge dining. Replaceable from Admin Dashboard.',
      'Drinks & Bar',
      '/src/assets/images/hero_bar_lounge_1796386438553.jpg',
      5
    );
    insertGallery.run(
      'BIG NAME Event Centre Hall',
      'Banquet and celebration setup for birthdays, gatherings, and special events. Replaceable from Admin Dashboard.',
      'Events',
      '/src/assets/images/event_centre_hall_1796386440261.jpg',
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
