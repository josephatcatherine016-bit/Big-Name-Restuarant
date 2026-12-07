import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Minus, Plus, ShoppingBag } from 'lucide-react';
import type { MenuItem } from '../types';
import { formatNaira, useStorefront } from '../context/StorefrontContext';
import { useCart } from '../context/CartContext';
import { FoodImage } from '../components/FoodImage';

const SWALLOW_OPTIONS = ['Garri (Eba)', 'Semo', 'Fufu'];

export function FoodDetailsPage() {
  const { slugOrId } = useParams();
  const navigate = useNavigate();
  const { addToCart, openDrawer } = useCart();
  const { getSetting } = useStorefront();

  const [item, setItem] = useState<MenuItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(null);
  const [selectedExtraIds, setSelectedExtraIds] = useState<number[]>([]);
  const [swallowChoice, setSwallowChoice] = useState<string>('Garri (Eba)');
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    fetch(`/api/menu/${encodeURIComponent(slugOrId || '')}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error('Dish not found');
        return (await res.json()) as MenuItem;
      })
      .then((loaded) => {
        if (!active) return;
        setItem(loaded);
        if (loaded.variants && loaded.variants.length > 0) {
          const firstAvail = loaded.variants.find((v) => v.is_available === 1) ?? loaded.variants[0];
          setSelectedVariantId(firstAvail.id);
        } else {
          setSelectedVariantId(null);
        }
        setSelectedExtraIds([]);
        setQuantity(1);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load dish');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slugOrId]);

  if (loading) {
    return (
      <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="h-[460px] rounded-2xl bg-[#111111] border border-white/10 animate-pulse" />
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-20 text-center space-y-4">
        <h1 className="text-2xl font-bold text-white">Dish Not Found</h1>
        <p className="text-neutral-400">The requested meal could not be found.</p>
        <Link
          to="/menu"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#FFD700] text-[#080808] font-semibold text-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          Return to Menu
        </Link>
      </div>
    );
  }

  const selectedVariant = item.variants?.find((v) => v.id === selectedVariantId) ?? null;
  const baseUnitPrice =
    selectedVariant && selectedVariant.price != null
      ? selectedVariant.price
      : item.promo_price != null
      ? item.promo_price
      : item.price;

  const chosenExtras = (item.extras ?? []).filter((e) => selectedExtraIds.includes(e.id));
  const extrasTotal = chosenExtras.reduce((sum, e) => sum + e.price, 0);
  const unitPrice = baseUnitPrice != null ? baseUnitPrice + extrasTotal : null;
  const totalPrice = unitPrice != null ? unitPrice * quantity : null;

  const toggleExtra = (id: number) => {
    setSelectedExtraIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleAdd = () => {
    if (item.is_available !== 1 || baseUnitPrice == null) return;
    addToCart({
      menuItemId: item.id,
      name: item.name,
      slug: item.slug,
      image_url: item.image_url,
      basePrice: baseUnitPrice,
      variantId: selectedVariant ? selectedVariant.id : null,
      variantName: selectedVariant ? selectedVariant.name : null,
      swallowChoice: item.requires_swallow === 1 ? swallowChoice : null,
      requiresSwallow: item.requires_swallow === 1,
      extras: chosenExtras.map((e) => ({ id: e.id, name: e.name, price: e.price })),
      quantity,
    });
    openDrawer();
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="inline-flex items-center gap-2 text-sm text-neutral-400 hover:text-[#FFD700] transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Menu
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Left: Large Food Image */}
        <div className="lg:col-span-6 lg:sticky lg:top-28 rounded-2xl overflow-hidden border border-white/10 bg-[#111111] aspect-[4/3]">
          <FoodImage src={item.image_url} alt={item.name} fallbackLabel={item.name} />
        </div>

        {/* Right: Contiguous Purchase Module */}
        <div className="lg:col-span-6 p-6 sm:p-8 rounded-2xl bg-[#111111] border border-white/10 space-y-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs text-neutral-400">
              <span>{item.category_name}</span>
              <span aria-hidden="true">·</span>
              <span className={item.is_available === 1 ? 'text-emerald-400 font-medium' : 'text-red-400 font-medium'}>
                {item.is_available === 1 ? 'Available Today' : 'Currently Unavailable'}
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold text-white text-balance">{item.name}</h1>
            <p className="text-neutral-300 text-base leading-relaxed pt-1">{item.description}</p>
          </div>

          <div className="pt-4 border-t border-white/10">
            {unitPrice != null ? (
              <div className="flex items-baseline gap-3">
                <span className="text-3xl font-bold text-[#FFD700] font-sans tabular-nums">
                  {formatNaira(totalPrice)}
                </span>
                {quantity > 1 && (
                  <span className="text-xs text-neutral-400 font-sans tabular-nums">
                    ({formatNaira(unitPrice)} each)
                  </span>
                )}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-400/30 text-sm text-amber-200 flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  This item is awaiting pricing from the restaurant administrator and cannot be added to cart yet.
                </div>
              </div>
            )}
          </div>

          {/* Portions / Variants */}
          {item.variants && item.variants.length > 0 && (
            <div className="space-y-3">
              <div className="text-sm font-semibold text-white">Select Portion / Size</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {item.variants.map((variant) => {
                  const selected = variant.id === selectedVariantId;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      disabled={variant.is_available !== 1}
                      onClick={() => setSelectedVariantId(variant.id)}
                      className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#FFD700]/15 border-[#FFD700] text-white'
                          : 'bg-[#0b0b0b] border-white/15 text-neutral-300 hover:border-white/30'
                      } ${variant.is_available !== 1 ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      <div className="text-sm font-medium">{variant.name}</div>
                      <div className="text-xs text-[#FFD700] font-sans font-medium tabular-nums mt-0.5">
                        {variant.price != null ? formatNaira(variant.price) : 'Standard price'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Swallow Selection for Soups */}
          {item.requires_swallow === 1 && (
            <div className="space-y-3">
              <div className="text-sm font-semibold text-white">Choose Your Swallow</div>
              <div className="grid grid-cols-3 gap-2.5">
                {SWALLOW_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setSwallowChoice(opt)}
                    className={`py-2.5 px-3 rounded-lg border text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                      swallowChoice === opt
                        ? 'bg-[#FFD700] text-[#080808] border-[#FFD700]'
                        : 'bg-[#0b0b0b] text-neutral-300 border-white/15 hover:border-white/30'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Optional Extras */}
          {item.extras && item.extras.length > 0 && (
            <div className="space-y-3">
              <div className="text-sm font-semibold text-white">Add Extras (Optional)</div>
              <div className="space-y-2">
                {item.extras.map((extra) => {
                  const checked = selectedExtraIds.includes(extra.id);
                  return (
                    <label
                      key={extra.id}
                      className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[#FFD700]/10 border-[#FFD700]'
                          : 'bg-[#0b0b0b] border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleExtra(extra.id)}
                          className="accent-[#FFD700] w-4 h-4"
                        />
                        <span className="text-sm text-white">{extra.name}</span>
                      </div>
                      <span className="text-xs font-sans font-medium tabular-nums text-[#FFD700]">
                        +{formatNaira(extra.price)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {item.is_alcoholic === 1 && (
            <div className="p-3.5 rounded-lg bg-[#0b0b0b] border border-white/10 text-xs text-neutral-400">
              {getSetting(
                'age_restriction_notice',
                'Alcoholic beverages are strictly for guests aged 18 years and above.'
              )}
            </div>
          )}

          {/* Quantity & Add CTA */}
          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
            <div className="inline-flex items-center justify-between sm:justify-center border border-white/15 rounded-lg bg-[#0b0b0b] px-2">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="w-10 h-11 flex items-center justify-center text-neutral-300 hover:text-white cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="px-4 text-base font-semibold tabular-nums text-white">{quantity}</span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(50, q + 1))}
                aria-label="Increase quantity"
                className="w-10 h-11 flex items-center justify-center text-neutral-300 hover:text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              disabled={item.is_available !== 1 || baseUnitPrice == null}
              onClick={handleAdd}
              className={`flex-1 inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-lg font-semibold text-sm sm:text-base transition-colors ${
                item.is_available === 1 && baseUnitPrice != null
                  ? 'bg-[#FFD700] text-[#080808] hover:bg-[#E6B800] cursor-pointer'
                  : 'bg-white/10 text-neutral-500 cursor-not-allowed'
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
              {item.is_available !== 1
                ? 'Currently Unavailable'
                : baseUnitPrice == null
                ? 'Price Pending'
                : `Add to Cart · ${formatNaira(totalPrice)}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
