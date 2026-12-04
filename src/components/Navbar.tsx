import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Menu, ShoppingBag, X } from 'lucide-react';
import { useStorefront } from '../context/StorefrontContext';
import { useCart } from '../context/CartContext';

const NAV_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/menu', label: 'Menu' },
  { to: '/about', label: 'About Us' },
  { to: '/gallery', label: 'Gallery' },
  { to: '/reviews', label: 'Reviews' },
  { to: '/contact', label: 'Contact Us' },
];

export function Navbar() {
  const { getSetting } = useStorefront();
  const { totalCount, openDrawer } = useCart();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  const logoUrl = getSetting(
    'logo_url',
    '/assets/aistudio/WhatsApp_Image_2026-12-04_at_11.15.11_AM_cfd1c1e5.jpeg'
  );

  return (
    <header className="sticky top-0 z-40 bg-[#080808]/95 backdrop-blur-md border-b border-white/10">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-4 lg:gap-8">
        {/* Zone 1: Prominent Official Logo Image Only (no extra text beside/underneath) */}
        <Link
          to="/"
          className="shrink-0 flex items-center focus-visible:outline-2 focus-visible:outline-[#FFD700] rounded"
          aria-label="BIG NAME Restaurant, Bar & Event Centre Home"
        >
          <img
            src={logoUrl}
            alt="BIG NAME Restaurant, Bar & Event Centre"
            className="h-14 sm:h-16 lg:h-[72px] w-auto object-contain block rounded"
            referrerPolicy="no-referrer"
          />
        </Link>

        {/* Zone 2: Clean Single-Line Navigation Links */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-neutral-300" aria-label="Primary Navigation">
          {NAV_LINKS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors duration-150 ${
                  isActive
                    ? 'text-[#FFD700] border-[#FFD700]'
                    : 'border-transparent hover:text-white hover:border-white/30'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Zone 3: Cart Icon + Order Now CTA + Mobile Menu Toggle */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={openDrawer}
            aria-label={`Shopping cart with ${totalCount} items`}
            className="relative inline-flex items-center justify-center w-11 h-11 rounded-lg bg-[#141414] border border-white/15 text-white hover:border-[#FFD700]/60 hover:text-[#FFD700] transition-colors cursor-pointer"
          >
            <ShoppingBag className="w-5 h-5" />
            <span
              className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-[#FFD700] text-[#080808] text-xs font-bold tabular-nums flex items-center justify-center"
              aria-live="polite"
            >
              {totalCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/menu')}
            className="hidden sm:inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-[#FFD700] text-[#080808] text-sm font-semibold hover:bg-[#E6B800] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Order Now
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg bg-[#141414] border border-white/15 text-white hover:border-[#FFD700]/60 cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-white/10 bg-[#0d0d0d] px-4 py-4 space-y-1">
          {NAV_LINKS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `block px-3 py-3 rounded-lg text-base font-medium transition-colors ${
                  isActive ? 'bg-[#FFD700]/15 text-[#FFD700]' : 'text-neutral-200 hover:bg-white/5'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
          <NavLink
            to="/track-order"
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `block px-3 py-3 rounded-lg text-base font-medium transition-colors ${
                isActive ? 'bg-[#FFD700]/15 text-[#FFD700]' : 'text-neutral-200 hover:bg-white/5'
              }`
            }
          >
            Track Order
          </NavLink>
          <NavLink
            to="/events"
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `block px-3 py-3 rounded-lg text-base font-medium transition-colors ${
                isActive ? 'bg-[#FFD700]/15 text-[#FFD700]' : 'text-neutral-200 hover:bg-white/5'
              }`
            }
          >
            Event Centre
          </NavLink>
          <div className="pt-3">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                navigate('/menu');
              }}
              className="w-full py-3 px-4 rounded-lg bg-[#FFD700] text-[#080808] font-semibold text-base hover:bg-[#E6B800] transition-colors cursor-pointer"
            >
              Order Now
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
