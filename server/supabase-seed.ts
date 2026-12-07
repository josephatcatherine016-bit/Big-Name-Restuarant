import { getSupabaseAdmin } from './supabase.ts';

export interface SupabaseSchemaCheckResult {
  ready: boolean;
  reason?: string;
}

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === 'PGRST205' || error.code === '42P01') return true;
  const msg = (error.message || '').toLowerCase();
  return msg.includes('could not find the table') || (msg.includes('relation') && msg.includes('does not exist'));
}

export async function checkSupabaseSchemaReady(): Promise<SupabaseSchemaCheckResult> {
  try {
    const supabase = getSupabaseAdmin();
    const requiredTables = [
      { table: 'staff_roles', col: 'id' },
      { table: 'profiles', col: 'id' },
      { table: 'homepage_slides', col: 'id' },
      { table: 'categories', col: 'id' },
      { table: 'menu_items', col: 'id' },
      { table: 'restaurant_settings', col: 'key' },
      { table: 'website_content', col: 'key' },
      { table: 'gallery_images', col: 'id' },
      { table: 'delivery_zones', col: 'id' },
    ];

    const results = await Promise.all(
      requiredTables.map(async ({ table, col }) => {
        const res = await supabase.from(table).select(col).limit(1);
        return { table, error: res.error };
      })
    );

    const missing = results.find((r) => isMissingTableError(r.error));
    if (missing) {
      return {
        ready: false,
        reason: missing.error?.message || `Missing table ${missing.table}`,
      };
    }

    const otherErr = results.find((r) => r.error);
    if (otherErr?.error) {
      return {
        ready: false,
        reason: otherErr.error.message,
      };
    }

    return { ready: true };
  } catch (err) {
    return {
      ready: false,
      reason: err instanceof Error ? err.message : 'Unable to connect to Supabase',
    };
  }
}

export async function ensureSupabaseInitialDataSeeded(): Promise<void> {
  const supabase = getSupabaseAdmin();

  // 1. Staff Roles
  const { count: roleCount } = await supabase.from('staff_roles').select('id', { count: 'exact', head: true });
  if ((roleCount ?? 0) === 0) {
    await supabase.from('staff_roles').upsert(
      [
        { name: 'Super Admin', permissions_json: '["*"]' },
        {
          name: 'Manager',
          permissions_json:
            '["orders","menu","pricing","payments","customers","reviews","promotions","content","events","messages"]',
        },
        { name: 'Kitchen & Bar Staff', permissions_json: '["orders","menu"]' },
      ],
      { onConflict: 'name', ignoreDuplicates: true }
    );
  }

  // 2. Restaurant Settings
  const { count: settingsCount } = await supabase
    .from('restaurant_settings')
    .select('key', { count: 'exact', head: true });
  if ((settingsCount ?? 0) === 0) {
    await supabase.from('restaurant_settings').upsert(
      [
        { key: 'business_name', value: 'BIG NAME Restaurant, Bar & Event Centre' },
        { key: 'tagline', value: 'Home For All Native Vibe' },
        { key: 'logo_url', value: '/assets/aistudio/WhatsApp_Image_2026-12-04_at_11.15.11_AM_cfd1c1e5.jpeg' },
        { key: 'address', value: 'ESUT Back Gate, Amuri Road, Agbani, Enugu State, Nigeria' },
        { key: 'whatsapp_number', value: '08053569549' },
        { key: 'calling_number', value: '09016368147' },
        { key: 'email', value: '' },
        { key: 'opening_hours', value: '' },
        { key: 'bank_name', value: '' },
        { key: 'bank_account_name', value: '' },
        { key: 'bank_account_number', value: '' },
        { key: 'delivery_enabled', value: 'true' },
        { key: 'pickup_enabled', value: 'true' },
        { key: 'min_order_amount', value: '0' },
        { key: 'age_restriction_notice', value: 'Alcoholic beverages are strictly for guests aged 18 years and above.' },
        { key: 'facebook_url', value: '' },
        { key: 'instagram_url', value: '' },
        { key: 'twitter_url', value: '' },
        { key: 'tiktok_url', value: '' },
        { key: 'seo_title', value: 'BIG NAME Restaurant, Bar & Event Centre | Agbani, Enugu' },
        {
          key: 'seo_description',
          value:
            'Authentic Nigerian and traditional Igbo delicacies, soups, pepper soup, bar drinks, and event centre at ESUT Back Gate, Amuri Road, Agbani, Enugu State.',
        },
      ],
      { onConflict: 'key', ignoreDuplicates: true }
    );
  }

  // 3. Homepage 3 Hero Slides
  const { count: slideCount } = await supabase.from('homepage_slides').select('id', { count: 'exact', head: true });
  if ((slideCount ?? 0) === 0) {
    await supabase.from('homepage_slides').upsert(
      [
        {
          slide_order: 1,
          headline: 'A Taste of Authentic Igbo Delicacies.',
          description: 'Experience the rich taste of traditional Nigerian meals prepared with love and served fresh.',
          button_label: 'Explore Our Menu',
          button_link: '/menu',
          image_url: '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg',
          is_enabled: 1,
        },
        {
          slide_order: 2,
          headline: 'Delicious Meals. Unforgettable Moments.',
          description: 'From traditional soups to delicious local delicacies, discover the taste of home at BIG NAME.',
          button_label: 'Order Your Favourite',
          button_link: '/menu',
          image_url: '/src/assets/images/hero_soups_swallow_1796386437646.jpg',
          is_enabled: 1,
        },
        {
          slide_order: 3,
          headline: 'Good Food, Great Drinks, Beautiful Experiences.',
          description: 'Enjoy delicious native meals, refreshing drinks and a welcoming atmosphere.',
          button_label: 'Visit Us Today',
          button_link: '/contact',
          image_url: '/src/assets/images/hero_bar_lounge_1796386438553.jpg',
          is_enabled: 1,
        },
      ],
      { onConflict: 'slide_order', ignoreDuplicates: true }
    );
  }

  // 4. Website Content
  const { count: contentCount } = await supabase.from('website_content').select('key', { count: 'exact', head: true });
  if ((contentCount ?? 0) === 0) {
    await supabase.from('website_content').upsert(
      [
        {
          key: 'home_intro_heading',
          section: 'homepage',
          label: 'Welcome Heading',
          content_value: 'Welcome to BIG NAME Restaurant',
          image_url: '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg',
        },
        {
          key: 'home_intro_text',
          section: 'homepage',
          label: 'Welcome Description',
          content_value:
            'At BIG NAME Restaurant, we bring you the rich taste of Nigerian and traditional Igbo delicacies. From delicious native soups and fresh local meals to refreshing drinks, every experience is a celebration of great food, culture and hospitality.',
          image_url: '',
        },
        {
          key: 'home_intro_cta',
          section: 'homepage',
          label: 'Welcome Button Label',
          content_value: 'Explore Our Menu',
          image_url: '',
        },
        {
          key: 'home_popular_heading',
          section: 'homepage',
          label: 'Popular Meals Heading',
          content_value: 'Signature Delicacies & House Favourites',
          image_url: '',
        },
        {
          key: 'home_popular_subtitle',
          section: 'homepage',
          label: 'Popular Meals Subtitle',
          content_value:
            'Freshly prepared Nigerian meals and traditional Igbo dishes crafted daily in our Agbani kitchen.',
          image_url: '',
        },
        {
          key: 'home_categories_heading',
          section: 'homepage',
          label: 'Categories Heading',
          content_value: 'Explore Our Kitchen & Bar',
          image_url: '',
        },
        {
          key: 'why_1_title',
          section: 'why_choose_us',
          label: 'Feature 1 Title',
          content_value: 'Authentic Nigerian and Igbo Cuisine',
          image_url: '',
        },
        {
          key: 'why_1_desc',
          section: 'why_choose_us',
          label: 'Feature 1 Description',
          content_value:
            'Traditional Igbo delicacies and beloved Nigerian classics prepared using time-honoured regional recipes.',
          image_url: '',
        },
        {
          key: 'why_2_title',
          section: 'why_choose_us',
          label: 'Feature 2 Title',
          content_value: 'Freshly Prepared Meals',
          image_url: '',
        },
        {
          key: 'why_2_desc',
          section: 'why_choose_us',
          label: 'Feature 2 Description',
          content_value:
            'Every pot of soup, pepper soup, and plate of rice is cooked fresh to preserve vibrant aroma and flavour.',
          image_url: '',
        },
        {
          key: 'why_3_title',
          section: 'why_choose_us',
          label: 'Feature 3 Title',
          content_value: 'Quality Ingredients',
          image_url: '',
        },
        {
          key: 'why_3_desc',
          section: 'why_choose_us',
          label: 'Feature 3 Description',
          content_value:
            'Carefully sourced meats, fresh catfish, local spices, and natural palm produce for unmistakable richness.',
          image_url: '',
        },
        {
          key: 'why_4_title',
          section: 'why_choose_us',
          label: 'Feature 4 Title',
          content_value: 'Excellent Customer Experience',
          image_url: '',
        },
        {
          key: 'why_4_desc',
          section: 'why_choose_us',
          label: 'Feature 4 Description',
          content_value:
            'Warm Igbo hospitality whether you dine in our restaurant, unwind at the bar, or order straight to your doorstep.',
          image_url: '',
        },
        {
          key: 'event_promo_heading',
          section: 'event_centre',
          label: 'Event Centre Heading',
          content_value: 'Make Your Special Moments Memorable.',
          image_url: '/src/assets/images/event_centre_hall_1796386440261.jpg',
        },
        {
          key: 'event_promo_text',
          section: 'event_centre',
          label: 'Event Centre Description',
          content_value:
            'Looking for a welcoming venue for your special occasion? BIG NAME Restaurant, Bar & Event Centre is ready to make your celebrations memorable.',
          image_url: '',
        },
        {
          key: 'event_promo_cta',
          section: 'event_centre',
          label: 'Event Centre Button Label',
          content_value: 'Make an Event Enquiry',
          image_url: '',
        },
        {
          key: 'about_intro',
          section: 'about',
          label: 'About Us Introduction',
          content_value:
            'BIG NAME Restaurant, Bar & Event Centre is a premier Nigerian dining, bar, and celebration destination located at ESUT Back Gate, Amuri Road, Agbani, Enugu State.',
          image_url: '/src/assets/images/hero_soups_swallow_1796386437646.jpg',
        },
        {
          key: 'about_story',
          section: 'about',
          label: 'Our Story & Commitment',
          content_value:
            'Rooted in the vibrant culinary heritage of Igboland, BIG NAME brings together traditional native cooking, a lively bar experience, and an accommodating event venue under one roof. Our kitchen focuses on honest preparation, generous portions, and warm hospitality for students, families, professionals, and celebration guests across Agbani and Enugu State.',
          image_url: '',
        },
        {
          key: 'about_mission',
          section: 'about',
          label: 'Our Mission',
          content_value:
            'To serve freshly prepared, authentic Nigerian and Igbo dishes alongside refreshing drinks in a clean, welcoming environment where every guest feels at home.',
          image_url: '',
        },
        {
          key: 'about_vision',
          section: 'about',
          label: 'Our Vision',
          content_value:
            'To be the foremost destination in Agbani and Enugu State for traditional Igbo cuisine, vibrant bar hospitality, and memorable social gatherings.',
          image_url: '',
        },
        {
          key: 'about_values',
          section: 'about',
          label: 'Our Values',
          content_value:
            'Authenticity in flavour · Freshness in every ingredient · Respectful Igbo hospitality · Cleanliness & consistency · Dependable service.',
          image_url: '',
        },
        {
          key: 'footer_summary',
          section: 'footer',
          label: 'Footer Brand Summary',
          content_value:
            'Authentic Nigerian and traditional Igbo delicacies, chilled drinks, and a welcoming event venue at ESUT Back Gate, Amuri Road, Agbani, Enugu State.',
          image_url: '',
        },
      ],
      { onConflict: 'key', ignoreDuplicates: true }
    );
  }

  // 5. Categories & Menu Items
  const { count: catCount } = await supabase.from('categories').select('id', { count: 'exact', head: true });
  if ((catCount ?? 0) === 0) {
    await supabase.from('categories').upsert(
      [
        {
          name: 'Native Igbo Delicacies',
          slug: 'native-igbo-delicacies',
          description: 'Traditional Igbo specialities including Nkwobi, Isi Ewu, Abacha, and fresh Palm Wine.',
          image_url: '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg',
          sort_order: 1,
          is_active: 1,
          is_alcoholic: 0,
        },
        {
          name: 'Soups and Swallow',
          slug: 'soups-and-swallow',
          description: 'Rich native soups served with your choice of Garri, Semo, or Fufu.',
          image_url: '/src/assets/images/hero_soups_swallow_1796386437646.jpg',
          sort_order: 2,
          is_active: 1,
          is_alcoholic: 0,
        },
        {
          name: 'Pepper Soup',
          slug: 'pepper-soup',
          description: 'Hot, aromatic Nigerian pepper soup simmered with local spices and herbs.',
          image_url: '/src/assets/images/food_catfish_peppersoup_1796386439044.jpg',
          sort_order: 3,
          is_active: 1,
          is_alcoholic: 0,
        },
        {
          name: 'Rice and Nigerian Meals',
          slug: 'rice-and-nigerian-meals',
          description: 'Smoky party Jollof rice, fried rice, white rice, and flavourful native rice.',
          image_url: '/src/assets/images/food_jollof_chicken_1796386439894.jpg',
          sort_order: 4,
          is_active: 1,
          is_alcoholic: 0,
        },
        {
          name: 'Proteins and Grills',
          slug: 'proteins-and-grills',
          description: 'Tender goat meat, spiced chicken, beef, assorted meat, and grilled catfish.',
          image_url: '/src/assets/images/hero_bar_lounge_1796386438553.jpg',
          sort_order: 5,
          is_active: 1,
          is_alcoholic: 0,
        },
        {
          name: 'Drinks and Beverages',
          slug: 'drinks-and-beverages',
          description: 'Chilled Hollandia, Exotic, V-Smart, soft drinks, and bottled water.',
          image_url: '',
          sort_order: 6,
          is_active: 1,
          is_alcoholic: 0,
        },
        {
          name: 'Beer and Bar',
          slug: 'beer-and-bar',
          description: 'Chilled alcoholic beers and bar selections for guests aged 18+.',
          image_url: '/src/assets/images/hero_bar_lounge_1796386438553.jpg',
          sort_order: 7,
          is_active: 1,
          is_alcoholic: 1,
        },
      ],
      { onConflict: 'slug', ignoreDuplicates: true }
    );
  }

  const { count: itemCount } = await supabase.from('menu_items').select('id', { count: 'exact', head: true });
  if ((itemCount ?? 0) === 0) {
    const { data: cats } = await supabase.from('categories').select('id, slug');
    const catBySlug = new Map<string, number>();
    for (const c of cats ?? []) catBySlug.set(String(c.slug), Number(c.id));

    const seedItems = [
      { cat: 'native-igbo-delicacies', name: 'Nkwobi', slug: 'nkwobi', desc: 'Spiced cow foot cooked in rich palm oil paste, ehuru, potash, and garnished with fresh utazi leaves and onion rings.', img: '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg', featured: 1, alcoholic: 0, swallow: 0, sort: 1 },
      { cat: 'native-igbo-delicacies', name: 'Isi Ewu', slug: 'isi-ewu', desc: 'Traditional Igbo spiced goat head delicacy simmered in native herbs, palm oil emulsion, and fresh utazi.', img: '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg', featured: 1, alcoholic: 0, swallow: 0, sort: 2 },
      { cat: 'native-igbo-delicacies', name: 'Abacha (African Salad)', slug: 'abacha', desc: 'Classic Enugu-style shredded cassava salad tossed with palm oil, ugba, kpomo, stockfish, and garden egg leaves.', img: '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg', featured: 1, alcoholic: 0, swallow: 0, sort: 3 },
      { cat: 'native-igbo-delicacies', name: 'Palm Wine (Ukwuocha)', slug: 'palm-wine-ukwuocha', desc: 'Fresh, naturally sweet traditional palm sap served chilled in a clean calabash or glass.', img: '/src/assets/images/hero_bar_lounge_1796386438553.jpg', featured: 0, alcoholic: 1, swallow: 0, sort: 4 },
      { cat: 'native-igbo-delicacies', name: 'Native Rice (Igbo Style)', slug: 'native-rice-igbo', desc: 'Fragrant local rice cooked with palm oil, dry fish, crayfish, scent leaf, and assorted native spices.', img: '/src/assets/images/food_jollof_chicken_1796386439894.jpg', featured: 0, alcoholic: 0, swallow: 0, sort: 5 },
      { cat: 'soups-and-swallow', name: 'Oha Soup', slug: 'oha-soup', desc: 'Beloved Igbo soup thickened with cocoyam and cooked with tender oha leaves, stockfish, and assorted meats.', img: '/src/assets/images/hero_soups_swallow_1796386437646.jpg', featured: 1, alcoholic: 0, swallow: 1, sort: 1 },
      { cat: 'soups-and-swallow', name: 'Egusi Soup', slug: 'egusi-soup', desc: 'Rich toasted melon seed soup simmered with leafy greens, stockfish, dry fish, and choice meat.', img: '/src/assets/images/hero_soups_swallow_1796386437646.jpg', featured: 1, alcoholic: 0, swallow: 1, sort: 2 },
      { cat: 'soups-and-swallow', name: 'Vegetable Soup', slug: 'vegetable-soup', desc: 'Freshly prepared Nigerian vegetable soup bursting with green leaves, palm oil, crayfish, and tender meats.', img: '/src/assets/images/hero_soups_swallow_1796386437646.jpg', featured: 0, alcoholic: 0, swallow: 1, sort: 3 },
      { cat: 'soups-and-swallow', name: 'Bitterleaf Soup (Ofe Onugbu)', slug: 'bitterleaf-soup', desc: 'Authentic Igbo Ofe Onugbu prepared with washed bitterleaf, cocoyam, ogiri, stockfish, and goat meat.', img: '/src/assets/images/hero_soups_swallow_1796386437646.jpg', featured: 0, alcoholic: 0, swallow: 1, sort: 4 },
      { cat: 'soups-and-swallow', name: 'Ofe Aku (Banga Soup)', slug: 'ofe-aku', desc: 'Traditional palm fruit soup infused with aromatic spices, scent leaves, and fresh proteins.', img: '/src/assets/images/hero_soups_swallow_1796386437646.jpg', featured: 0, alcoholic: 0, swallow: 1, sort: 5 },
      { cat: 'pepper-soup', name: 'Catfish Pepper Soup', slug: 'catfish-pepper-soup', desc: 'Fresh point-and-kill catfish simmered in steaming aromatic pepper soup spices and scent leaf.', img: '/src/assets/images/food_catfish_peppersoup_1796386439044.jpg', featured: 1, alcoholic: 0, swallow: 0, sort: 1 },
      { cat: 'pepper-soup', name: 'Goat Meat Pepper Soup', slug: 'goat-meat-pepper-soup', desc: 'Succulent cuts of goat meat slow-cooked in fiery, soothing traditional Nigerian pepper soup broth.', img: '/src/assets/images/food_catfish_peppersoup_1796386439044.jpg', featured: 0, alcoholic: 0, swallow: 0, sort: 2 },
      { cat: 'pepper-soup', name: 'Assorted Meat Pepper Soup', slug: 'assorted-meat-pepper-soup', desc: 'Hearty combination of shaki, kpomo, beef, and liver in spiced Nigerian pepper soup.', img: '/src/assets/images/food_catfish_peppersoup_1796386439044.jpg', featured: 0, alcoholic: 0, swallow: 0, sort: 3 },
      { cat: 'rice-and-nigerian-meals', name: 'Jollof Rice', slug: 'jollof-rice', desc: 'Rich, smoky Nigerian Jollof rice cooked in spiced tomato and pepper reduction.', img: '/src/assets/images/food_jollof_chicken_1796386439894.jpg', featured: 1, alcoholic: 0, swallow: 0, sort: 1 },
      { cat: 'rice-and-nigerian-meals', name: 'Fried Rice', slug: 'fried-rice', desc: 'Golden seasoned basmati or long-grain rice stir-fried with fresh vegetables and liver.', img: '/src/assets/images/food_jollof_chicken_1796386439894.jpg', featured: 0, alcoholic: 0, swallow: 0, sort: 2 },
      { cat: 'rice-and-nigerian-meals', name: 'White Rice & Stew', slug: 'white-rice', desc: 'Fluffy steamed white rice served with rich Nigerian tomato pepper stew.', img: '/src/assets/images/food_jollof_chicken_1796386439894.jpg', featured: 0, alcoholic: 0, swallow: 0, sort: 3 },
      { cat: 'rice-and-nigerian-meals', name: 'Native Rice', slug: 'native-rice', desc: 'Traditional palm-oil seasoned rice prepared with dried fish, crayfish, and native herbs.', img: '/src/assets/images/food_jollof_chicken_1796386439894.jpg', featured: 0, alcoholic: 0, swallow: 0, sort: 4 },
      { cat: 'proteins-and-grills', name: 'Goat Meat', slug: 'goat-meat', desc: 'Well-seasoned, tender fried or peppered goat meat portion.', img: '/src/assets/images/hero_bar_lounge_1796386438553.jpg', featured: 0, alcoholic: 0, swallow: 0, sort: 1 },
      { cat: 'proteins-and-grills', name: 'Chicken', slug: 'chicken', desc: 'Spiced, golden-roasted or peppered chicken cut.', img: '/src/assets/images/food_jollof_chicken_1796386439894.jpg', featured: 0, alcoholic: 0, swallow: 0, sort: 2 },
      { cat: 'proteins-and-grills', name: 'Fish', slug: 'fish', desc: 'Freshly fried or stewed croaker or Titus fish.', img: '/src/assets/images/hero_bar_lounge_1796386438553.jpg', featured: 0, alcoholic: 0, swallow: 0, sort: 3 },
      { cat: 'proteins-and-grills', name: 'Beef', slug: 'beef', desc: 'Tender Nigerian spiced beef portion.', img: '/src/assets/images/hero_soups_swallow_1796386437646.jpg', featured: 0, alcoholic: 0, swallow: 0, sort: 4 },
      { cat: 'proteins-and-grills', name: 'Assorted Meat', slug: 'assorted-meat', desc: 'Generous mix of shaki, kpomo, and tender beef cuts.', img: '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg', featured: 0, alcoholic: 0, swallow: 0, sort: 5 },
      { cat: 'proteins-and-grills', name: 'Grilled Catfish', slug: 'grilled-catfish', desc: 'Whole fresh catfish marinated in native spices and charcoal-grilled, served with pepper sauce and sides.', img: '/src/assets/images/hero_bar_lounge_1796386438553.jpg', featured: 1, alcoholic: 0, swallow: 0, sort: 6 },
      { cat: 'drinks-and-beverages', name: 'Hollandia', slug: 'hollandia', desc: 'Chilled Hollandia Yoghurt / Evaporated Milk pack.', img: '', featured: 0, alcoholic: 0, swallow: 0, sort: 1 },
      { cat: 'drinks-and-beverages', name: 'Exotic', slug: 'exotic', desc: 'Chilled Chivita Exotic fruit nectar.', img: '', featured: 0, alcoholic: 0, swallow: 0, sort: 2 },
      { cat: 'drinks-and-beverages', name: 'V-Smart', slug: 'v-smart', desc: 'Refreshing V-Smart beverage served cold.', img: '', featured: 0, alcoholic: 0, swallow: 0, sort: 3 },
      { cat: 'drinks-and-beverages', name: 'Bottled Water', slug: 'bottled-water', desc: 'Chilled or room-temperature purified bottled table water.', img: '', featured: 0, alcoholic: 0, swallow: 0, sort: 4 },
      { cat: 'drinks-and-beverages', name: 'Soft Drinks', slug: 'soft-drinks', desc: 'Assorted chilled carbonated soft drinks and malt beverages.', img: '', featured: 0, alcoholic: 0, swallow: 0, sort: 5 },
      { cat: 'beer-and-bar', name: 'Heineken', slug: 'heineken', desc: 'Ice-cold Heineken lager bottle (18+ only).', img: '/src/assets/images/hero_bar_lounge_1796386438553.jpg', featured: 0, alcoholic: 1, swallow: 0, sort: 1 },
      { cat: 'beer-and-bar', name: 'Life Beer', slug: 'life-beer', desc: 'Chilled Life Continental Lager Beer — pride of the East (18+ only).', img: '/src/assets/images/hero_bar_lounge_1796386438553.jpg', featured: 0, alcoholic: 1, swallow: 0, sort: 2 },
      { cat: 'beer-and-bar', name: 'Goldberg', slug: 'goldberg', desc: 'Chilled Goldberg lager beer bottle (18+ only).', img: '/src/assets/images/hero_bar_lounge_1796386438553.jpg', featured: 0, alcoholic: 1, swallow: 0, sort: 3 },
    ];

    const rowsToInsert = seedItems
      .filter((item) => catBySlug.has(item.cat))
      .map((item) => ({
        category_id: catBySlug.get(item.cat)!,
        name: item.name,
        slug: item.slug,
        description: item.desc,
        image_url: item.img,
        price: null,
        is_available: 1,
        is_featured: item.featured,
        is_alcoholic: item.alcoholic,
        requires_swallow: item.swallow,
        sort_order: item.sort,
      }));

    if (rowsToInsert.length > 0) {
      await supabase.from('menu_items').upsert(rowsToInsert, { onConflict: 'slug', ignoreDuplicates: true });
    }
  }

  // 6. Gallery Images
  const { count: galleryCount } = await supabase.from('gallery_images').select('id', { count: 'exact', head: true });
  if ((galleryCount ?? 0) === 0) {
    await supabase.from('gallery_images').insert([
      {
        title: 'Nkwobi & Abacha Platter',
        description: 'Traditional Igbo delicacies garnished fresh in our kitchen.',
        category: 'Native Dishes',
        image_url: '/src/assets/images/hero_igbo_delicacies_1796386436561.jpg',
        sort_order: 1,
        is_active: 1,
      },
      {
        title: 'Oha & Egusi Soup with Swallow',
        description: 'Authentic native soups served piping hot with fufu and garri.',
        category: 'Native Dishes',
        image_url: '/src/assets/images/hero_soups_swallow_1796386437646.jpg',
        sort_order: 2,
        is_active: 1,
      },
      {
        title: 'Catfish Pepper Soup',
        description: 'Fresh catfish simmered in aromatic Nigerian herbs and spices.',
        category: 'Food Photography',
        image_url: '/src/assets/images/food_catfish_peppersoup_1796386439044.jpg',
        sort_order: 3,
        is_active: 1,
      },
      {
        title: 'Smoky Party Jollof & Roasted Chicken',
        description: 'Nigerian Jollof rice plated with grilled chicken and sweet plantain.',
        category: 'Food Photography',
        image_url: '/src/assets/images/food_jollof_chicken_1796386439894.jpg',
        sort_order: 4,
        is_active: 1,
      },
      {
        title: 'Bar Lounge & Grilled Catfish',
        description: 'Fresh palm wine, chilled drinks, and evening lounge dining.',
        category: 'Drinks & Bar',
        image_url: '/src/assets/images/hero_bar_lounge_1796386438553.jpg',
        sort_order: 5,
        is_active: 1,
      },
      {
        title: 'BIG NAME Event Centre Hall',
        description: 'Banquet and celebration setup for birthdays, gatherings, and special events.',
        category: 'Events',
        image_url: '/src/assets/images/event_centre_hall_1796386440261.jpg',
        sort_order: 6,
        is_active: 1,
      },
    ]);
  }

  // 7. Delivery Zones
  const { count: zoneCount } = await supabase.from('delivery_zones').select('id', { count: 'exact', head: true });
  if ((zoneCount ?? 0) === 0) {
    await supabase.from('delivery_zones').upsert(
      [
        { name: 'ESUT Back Gate & Campus Environs', fee: null, min_order_amount: 0, estimated_time: '20–35 mins', is_active: 1, sort_order: 1 },
        { name: 'Amuri Road & Agbani Town', fee: null, min_order_amount: 0, estimated_time: '25–45 mins', is_active: 1, sort_order: 2 },
      ],
      { onConflict: 'name', ignoreDuplicates: true }
    );
  }
}
