import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  CalendarHeart,
  CreditCard,
  DollarSign,
  ExternalLink,
  FolderTree,
  Globe,
  Image as ImageIcon,
  Info,
  Landmark,
  LayoutDashboard,
  LogOut,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  MessageSquareQuote,
  Percent,
  Sliders,
  ShoppingBag,
  Truck,
  UserCog,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useStorefront } from '../../context/StorefrontContext';

export const ADMIN_NAV_ITEMS = [
  { path: 'dashboard', label: 'Dashboard Overview', icon: LayoutDashboard },
  { path: 'orders', label: 'Orders Management', icon: ShoppingBag },
  { path: 'menu', label: 'Food / Menu Management', icon: UtensilsCrossed },
  { path: 'categories', label: 'Food Categories', icon: FolderTree },
  { path: 'pricing', label: 'Pricing Management', icon: DollarSign },
  { path: 'payments', label: 'Payments & Receipts', icon: CreditCard },
  { path: 'customers', label: 'Customers', icon: Users },
  { path: 'reviews', label: 'Customer Reviews', icon: MessageSquareQuote },
  { path: 'promotions', label: 'Promotions & Discounts', icon: Percent },
  { path: 'homepage', label: 'Homepage Management', icon: Globe },
  { path: 'slides', label: 'Slider Management', icon: Sliders },
  { path: 'gallery', label: 'Gallery Management', icon: ImageIcon },
  { path: 'about', label: 'About Us Management', icon: Info },
  { path: 'contact-info', label: 'Contact Information', icon: MapPin },
  { path: 'delivery', label: 'Delivery Settings', icon: Truck },
  { path: 'bank', label: 'Bank Account Settings', icon: Landmark },
  { path: 'whatsapp', label: 'WhatsApp Settings', icon: MessageCircle },
  { path: 'events', label: 'Event Enquiries', icon: CalendarHeart },
  { path: 'messages', label: 'Contact Messages', icon: Mail },
  { path: 'site-settings', label: 'Website Settings', icon: Globe },
  { path: 'staff', label: 'Staff Management', icon: Users },
  { path: 'logs', label: 'Activity Logs', icon: Activity },
  { path: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
  { path: 'account', label: 'Account Settings', icon: UserCog },
];

interface AdminNotification {
  id: number;
  type: string;
  title: string;
  message: string;
  link: string | null;
  is_read: number;
  created_at: string;
}

export function AdminLayout() {
  const { user, checkingSession, logout, adminFetch } = useAdminAuth();
  const { getSetting } = useStorefront();
  const navigate = useNavigate();
  const location = useLocation();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await adminFetch('/api/admin/notifications');
      if (res.ok) {
        const json = await res.json();
        setNotifications(json.notifications ?? []);
        setUnreadCount(json.unreadCount ?? 0);
      }
    } catch {
      // Ignore polling error
    }
  }, [user, adminFetch]);

  useEffect(() => {
    void loadNotifications();
    const timer = window.setInterval(() => void loadNotifications(), 25000);
    return () => window.clearInterval(timer);
  }, [loadNotifications]);

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#080808] text-neutral-300 flex items-center justify-center p-6 text-sm">
        Verifying administrator session...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  }

  const currentSlug = location.pathname.split('/').pop() || 'dashboard';
  const currentTitle =
    currentSlug === 'overview' || currentSlug === 'dashboard'
      ? 'Dashboard Overview'
      : ADMIN_NAV_ITEMS.find((i) => i.path === currentSlug)?.label || 'Dashboard';

  const markAllRead = async () => {
    await adminFetch('/api/admin/notifications/read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    void loadNotifications();
  };

  const logoUrl = getSetting(
    'logo_url',
    '/assets/aistudio/WhatsApp_Image_2026-12-04_at_11.15.11_AM_cfd1c1e5.jpeg'
  );

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#0b0b0b] border-r border-white/10">
      <div className="p-4 border-b border-white/10 flex items-center justify-between">
        <Link to="/admin/dashboard" onClick={() => setSidebarOpen(false)}>
          <img
            src={logoUrl}
            alt="BIG NAME Admin"
            className="h-12 w-auto object-contain rounded"
            referrerPolicy="no-referrer"
          />
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-2 text-neutral-400 hover:text-white cursor-pointer"
          aria-label="Close sidebar"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto p-3 space-y-0.5" aria-label="Admin Navigation">
        {ADMIN_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={`/admin/${item.path}`}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-[#FFD700] text-[#080808] font-semibold'
                    : 'text-neutral-300 hover:bg-white/5 hover:text-white'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10 space-y-2 text-xs">
        <div className="px-2 py-1">
          <div className="font-semibold text-white truncate">{user.full_name}</div>
          <div className="text-neutral-400 truncate">
            @{user.username} · {user.role_name}
          </div>
        </div>
        <button
          type="button"
          onClick={async () => {
            await logout();
            navigate('/admin/login', { replace: true });
          }}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-white/15 text-neutral-300 hover:border-red-500/50 hover:text-red-300 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#080808] text-white flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">{SidebarContent}</aside>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/75" onClick={() => setSidebarOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">{SidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-[#0b0b0b]/95 backdrop-blur border-b border-white/10 px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-[#141414] border border-white/10 text-white cursor-pointer"
              aria-label="Open admin menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-semibold text-white truncate">
              <span className="text-neutral-400 font-normal">Admin / </span>
              {currentTitle}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 relative">
            <button
              type="button"
              onClick={() => {
                setNotifOpen((p) => !p);
                void loadNotifications();
              }}
              aria-label="Admin notifications"
              className="relative p-2 rounded-lg bg-[#141414] border border-white/15 text-neutral-200 hover:border-[#FFD700] cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FFD700] text-[#080808] text-[10px] font-bold tabular-nums flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            <Link
              to="/"
              target="_blank"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 text-xs font-medium text-neutral-200 hover:border-[#FFD700] hover:text-[#FFD700] whitespace-nowrap"
            >
              Live Website
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 sm:w-96 bg-[#111111] border border-white/15 rounded-xl shadow-2xl p-4 z-50 space-y-3">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <span className="text-sm font-semibold text-white">Notification Centre</span>
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="text-xs text-[#FFD700] hover:underline cursor-pointer"
                  >
                    Mark all read
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto space-y-2">
                  {notifications.length === 0 ? (
                    <p className="text-xs text-neutral-400 py-4 text-center">No notifications yet.</p>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          if (n.link) navigate(n.link);
                        }}
                        className={`w-full text-left p-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                          n.is_read === 0
                            ? 'bg-[#FFD700]/10 border-[#FFD700]/30 text-white'
                            : 'bg-[#0b0b0b] border-white/10 text-neutral-400'
                        }`}
                      >
                        <div className="font-semibold text-white">{n.title}</div>
                        <div className="mt-0.5">{n.message}</div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
