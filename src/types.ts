export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string;
  image_url: string;
  sort_order: number;
  is_active: number;
  is_alcoholic: number;
  item_count?: number;
}

export interface MenuItemVariant {
  id: number;
  menu_item_id: number;
  name: string;
  price: number | null;
  is_available: number;
  sort_order: number;
}

export interface MenuItemExtra {
  id: number;
  menu_item_id: number;
  name: string;
  price: number;
  is_available: number;
  sort_order: number;
}

export interface MenuItem {
  id: number;
  category_id: number;
  category_name: string;
  category_slug: string;
  name: string;
  slug: string;
  description: string;
  image_url: string;
  price: number | null;
  promo_price: number | null;
  is_available: number;
  is_featured: number;
  is_alcoholic: number;
  requires_swallow: number;
  sort_order: number;
  created_at: string;
  variants: MenuItemVariant[];
  extras: MenuItemExtra[];
}

export interface HeroSlide {
  id: number;
  slide_order: number;
  headline: string;
  description: string;
  button_label: string;
  button_link: string;
  image_url: string;
  is_enabled: number;
}

export interface ContentEntry {
  content_value: string;
  image_url: string;
  is_visible: number;
}

export interface Promotion {
  id: number;
  title: string;
  description: string;
  image_url: string;
  promo_type: string;
  badge_text: string;
  start_date: string | null;
  end_date: string | null;
  is_active: number;
  sort_order: number;
}

export interface DeliveryZone {
  id: number;
  name: string;
  fee: number | null;
  min_order_amount: number;
  estimated_time: string;
  is_active: number;
  sort_order: number;
}

export interface Review {
  id: number;
  customer_name: string;
  rating: number;
  title: string | null;
  comment: string;
  image_url: string | null;
  status: 'pending' | 'approved' | 'rejected';
  is_featured: number;
  created_at: string;
}

export interface GalleryImage {
  id: number;
  title: string;
  description: string;
  category: string;
  image_url: string;
  sort_order: number;
  is_active: number;
}

export interface StorefrontBootstrap {
  settings: Record<string, string>;
  content: Record<string, ContentEntry>;
  slides: HeroSlide[];
  categories: Category[];
  menuItems: MenuItem[];
  promotions: Promotion[];
  deliveryZones: DeliveryZone[];
  reviews: Review[];
  gallery: GalleryImage[];
}

export interface CartItem {
  cartKey: string;
  menuItemId: number;
  name: string;
  slug: string;
  image_url: string;
  basePrice: number;
  variantId: number | null;
  variantName: string | null;
  swallowChoice: string | null;
  requiresSwallow: boolean;
  extras: Array<{ id: number; name: string; price: number }>;
  quantity: number;
}

export interface AdminUser {
  id: number;
  username: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  role_id: number;
  role_name: string;
  permissions: string[];
}
