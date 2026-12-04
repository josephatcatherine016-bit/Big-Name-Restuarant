import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Minus, Plus, ShoppingBag, Tag, Trash2 } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { formatNaira } from '../context/StorefrontContext';
import { FoodImage } from '../components/FoodImage';

const SWALLOW_OPTIONS = ['Garri (Eba)', 'Semo', 'Fufu'];

export function CartPage() {
  const { items, subtotal, updateQuantity, updateSwallow, removeItem, clearCart } = useCart();
  const [couponInput, setCouponInput] = useState('');
  const [couponResult, setCouponResult] = useState<{ code: string; discount_amount: number } | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);

  const applyCoupon = async () => {
    setCouponError(null);
    try {
      const res = await fetch('/api/discount/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: couponInput, subtotal }),
      });
      const json = await res.json();
      if (!res.ok) {
        setCouponResult(null);
        setCouponError(json.error || 'Invalid discount code');
        return;
      }
      setCouponResult({ code: json.code, discount_amount: json.discount_amount });
    } catch {
      setCouponError('Unable to validate discount code.');
    }
  };

  const estimatedTotal = Math.max(0, subtotal - (couponResult?.discount_amount ?? 0));

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="flex items-center justify-between border-b border-white/10 pb-6">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold text-white">Shopping Cart</h1>
          <p className="text-sm text-neutral-400 mt-1">Review your selected meals and options before checkout.</p>
        </div>
        {items.length > 0 && (
          <button
            type="button"
            onClick={clearCart}
            className="text-xs font-medium text-neutral-400 hover:text-red-400 transition-colors cursor-pointer"
          >
            Clear Cart
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="p-14 rounded-2xl bg-[#111111] border border-white/10 text-center space-y-4">
          <ShoppingBag className="w-10 h-10 text-[#FFD700] mx-auto" />
          <h2 className="text-xl font-semibold text-white">Your cart is currently empty</h2>
          <p className="text-sm text-neutral-400 max-w-md mx-auto">
            Add traditional Igbo delicacies, soups, pepper soup, rice dishes, or chilled drinks from our menu.
          </p>
          <Link
            to="/menu"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#FFD700] text-[#080808] font-semibold text-sm"
          >
            Explore Our Menu
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 space-y-4">
            {items.map((item) => {
              const extrasCost = item.extras.reduce((s, e) => s + e.price, 0);
              const unitTotal = item.basePrice + extrasCost;
              const lineTotal = unitTotal * item.quantity;

              return (
                <div
                  key={item.cartKey}
                  className="p-4 sm:p-5 rounded-xl bg-[#111111] border border-white/10 flex flex-col sm:flex-row gap-4"
                >
                  <div className="w-full sm:w-28 h-28 rounded-lg overflow-hidden shrink-0 bg-[#181818]">
                    <FoodImage src={item.image_url} alt={item.name} />
                  </div>

                  <div className="flex-1 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <Link to={`/menu/${item.slug}`} className="text-lg font-semibold text-white hover:text-[#FFD700]">
                          {item.name}
                        </Link>
                        <div className="text-xs text-neutral-400 mt-0.5 font-mono tabular-nums">
                          Unit: {formatNaira(unitTotal)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(item.cartKey)}
                        aria-label={`Remove ${item.name}`}
                        className="text-neutral-400 hover:text-red-400 p-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {item.variantName && <div className="text-xs text-neutral-300">Portion: {item.variantName}</div>}

                    {item.requiresSwallow && (
                      <div className="flex items-center gap-2 pt-1">
                        <label className="text-xs text-neutral-400">Swallow:</label>
                        <select
                          value={item.swallowChoice || 'Garri (Eba)'}
                          onChange={(e) => updateSwallow(item.cartKey, e.target.value)}
                          className="px-2.5 py-1 rounded bg-[#080808] border border-white/15 text-xs text-white"
                        >
                          {SWALLOW_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {item.extras.length > 0 && (
                      <div className="text-xs text-neutral-400">
                        Extras: {item.extras.map((e) => `${e.name} (+${formatNaira(e.price)})`).join(', ')}
                      </div>
                    )}

                    <div className="pt-2 flex items-center justify-between">
                      <div className="inline-flex items-center border border-white/15 rounded-lg bg-[#080808]">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.cartKey, -1)}
                          aria-label="Decrease quantity"
                          className="w-9 h-9 flex items-center justify-center text-neutral-300 hover:text-white cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-3 text-sm font-semibold tabular-nums">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.cartKey, 1)}
                          aria-label="Increase quantity"
                          className="w-9 h-9 flex items-center justify-center text-neutral-300 hover:text-white cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <span className="text-lg font-bold text-[#FFD700] font-mono tabular-nums">
                        {formatNaira(lineTotal)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <aside className="lg:col-span-4 p-6 rounded-xl bg-[#111111] border border-white/10 space-y-5">
            <h2 className="text-xl font-bold text-white">Order Summary</h2>

            <div className="space-y-2">
              <label className="text-xs font-medium text-neutral-400 flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-[#FFD700]" />
                Discount Code
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  placeholder="Enter promo code"
                  className="flex-1 px-3 py-2 rounded-lg bg-[#080808] border border-white/15 text-sm text-white uppercase"
                />
                <button
                  type="button"
                  onClick={applyCoupon}
                  className="px-4 py-2 rounded-lg border border-[#FFD700]/60 text-[#FFD700] text-xs font-semibold hover:bg-[#FFD700] hover:text-[#080808] transition-colors cursor-pointer"
                >
                  Apply
                </button>
              </div>
              {couponError && <p className="text-xs text-red-400">{couponError}</p>}
              {couponResult && (
                <p className="text-xs text-emerald-400">
                  Code {couponResult.code} applied: -{formatNaira(couponResult.discount_amount)}
                </p>
              )}
            </div>

            <div className="space-y-2.5 pt-3 border-t border-white/10 text-sm">
              <div className="flex justify-between text-neutral-300">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatNaira(subtotal)}</span>
              </div>
              {couponResult && (
                <div className="flex justify-between text-emerald-400">
                  <span>Discount ({couponResult.code})</span>
                  <span className="font-mono tabular-nums">-{formatNaira(couponResult.discount_amount)}</span>
                </div>
              )}
              <div className="flex justify-between text-neutral-400">
                <span>Delivery Fee</span>
                <span>Calculated at checkout</span>
              </div>
              <div className="flex justify-between text-base font-bold text-white pt-3 border-t border-white/10">
                <span>Estimated Total</span>
                <span className="text-[#FFD700] font-mono tabular-nums">{formatNaira(estimatedTotal)}</span>
              </div>
            </div>

            <Link
              to={`/checkout${couponResult ? `?code=${encodeURIComponent(couponResult.code)}` : ''}`}
              className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-lg bg-[#FFD700] text-[#080808] font-semibold text-sm hover:bg-[#E6B800] transition-colors"
            >
              Proceed to Checkout
              <ArrowRight className="w-4 h-4" />
            </Link>
          </aside>
        </div>
      )}
    </div>
  );
}
