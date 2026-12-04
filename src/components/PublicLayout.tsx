import { Outlet } from 'react-router-dom';
import { Navbar } from './Navbar';
import { Footer } from './Footer';
import { FloatingWhatsApp } from './FloatingWhatsApp';
import { CartDrawer } from './CartDrawer';
import { useCart } from '../context/CartContext';

export function PublicLayout() {
  const { toastMessage, openDrawer } = useCart();

  return (
    <div className="min-h-screen flex flex-col bg-[#080808] text-white">
      <Navbar />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
      <CartDrawer />
      <FloatingWhatsApp />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 right-5 z-40 bg-[#141414] border border-[#FFD700]/50 text-white px-4 py-3 rounded-lg shadow-xl flex items-center gap-3 text-sm"
        >
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={openDrawer}
            className="text-[#FFD700] font-semibold hover:underline cursor-pointer"
          >
            View Cart
          </button>
        </div>
      )}
    </div>
  );
}
