import { Link, useNavigate } from 'react-router-dom';
import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { formatNaira } from '../context/StorefrontContext';
import { FoodImage } from './FoodImage';

export function CartDrawer() {
  const { items, subtotal, isDrawerOpen, closeDrawer, updateQuantity, removeItem } = useCart();
  const navigate = useNavigate();

  if (!isDrawerOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Shopping Cart">
      <div className="fixed inset-0 bg-black/75 backdrop-blur-xs" onClick={closeDrawer} />

      <aside className="relative w-full max-w-md bg-[#0e0e0e] border-l border-white/10 h-full flex flex-col z-10">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#FFD700]" />
            <h2 className="text-lg font-semibold text-white">Your Order Cart</h2>
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Close cart"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {items.length === 0 ? (
            <div className="py-16 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-full bg-[#161616] border border-white/10 flex items-center justify-center text-[#FFD700]">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <p className="text-neutral-300 font-medium">Your cart is empty</p>
              <p className="text-sm text-neutral-500">
                Explore authentic Igbo delicacies, native soups, pepper soup, and chilled bar drinks.
              </p>
              <button
                type="button"
                onClick={() => {
                  closeDrawer();
                  navigate('/menu');
                }}
                className="px-5 py-2.5 rounded-lg bg-[#FFD700] text-[#080808] font-semibold text-sm hover:bg-[#E6B800] cursor-pointer"
              >
                Browse Menu
              </button>
            </div>
          ) : (
            items.map((item) => {
              const extrasCost = item.extras.reduce((s, e) => s + e.price, 0);
              const unitTotal = item.basePrice + extrasCost;
              const lineTotal = unitTotal * item.quantity;

              return (
                <div
                  key={item.cartKey}
                  className="p-3.5 rounded-xl bg-[#141414] border border-white/10 flex gap-3.5"
                >
                  <div className="w-20 h-20 rounded-lg overflow-hidden shrink-0 bg-[#1a1a1a]">
                    <FoodImage src={item.image_url} alt={item.name} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-white truncate">{item.name}</h3>
                      <button
                        type="button"
                        onClick={() => removeItem(item.cartKey)}
                        aria-label={`Remove ${item.name}`}
                        className="text-neutral-500 hover:text-red-400 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="mt-1 space-y-0.5 text-xs text-neutral-400">
                      {item.variantName && <div>Portion: {item.variantName}</div>}
                      {item.swallowChoice && <div>Swallow: {item.swallowChoice}</div>}
                      {item.extras.length > 0 && (
                        <div>Extras: {item.extras.map((e) => e.name).join(', ')}</div>
                      )}
                    </div>

                    <div className="mt-3 flex items-center justify-between">
                      <div className="inline-flex items-center border border-white/15 rounded-lg bg-[#0b0b0b]">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.cartKey, -1)}
                          aria-label="Decrease quantity"
                          className="w-8 h-8 flex items-center justify-center text-neutral-300 hover:text-white cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2.5 text-xs font-semibold tabular-nums text-white">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.cartKey, 1)}
                          aria-label="Increase quantity"
                          className="w-8 h-8 flex items-center justify-center text-neutral-300 hover:text-white cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="text-sm font-semibold text-[#FFD700] tabular-nums">
                        {formatNaira(lineTotal)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {items.length > 0 && (
          <div className="p-5 border-t border-white/10 bg-[#0b0b0b] space-y-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-neutral-400">Subtotal</span>
              <span className="text-lg font-bold text-[#FFD700] tabular-nums">{formatNaira(subtotal)}</span>
            </div>
            <p className="text-xs text-neutral-500">
              Delivery fees and discount codes are calculated at checkout.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Link
                to="/cart"
                onClick={closeDrawer}
                className="py-2.5 px-4 rounded-lg border border-white/20 text-center text-sm font-semibold text-white hover:border-[#FFD700] hover:text-[#FFD700] transition-colors"
              >
                View Cart
              </Link>
              <Link
                to="/checkout"
                onClick={closeDrawer}
                className="py-2.5 px-4 rounded-lg bg-[#FFD700] text-[#080808] text-center text-sm font-semibold hover:bg-[#E6B800] transition-colors"
              >
                Checkout
              </Link>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
