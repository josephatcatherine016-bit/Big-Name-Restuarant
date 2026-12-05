import { Link, useNavigate } from 'react-router-dom';
import { Eye, ShoppingBag } from 'lucide-react';
import type { MenuItem } from '../types';
import { formatNaira } from '../context/StorefrontContext';
import { useCart } from '../context/CartContext';
import { FoodImage } from './FoodImage';

interface MenuCardProps {
  item: MenuItem;
}

export function MenuCard({ item }: MenuCardProps) {
  const { addToCart } = useCart();
  const navigate = useNavigate();

  const activePrice = item.promo_price != null ? item.promo_price : item.price;
  const hasVariants = item.variants && item.variants.length > 0;
  const hasExtras = item.extras && item.extras.length > 0;
  const needsSelection = Boolean(item.requires_swallow || hasVariants || hasExtras);
  const canQuickAdd = item.is_available === 1 && activePrice != null && !needsSelection;

  const handlePrimaryAction = () => {
    if (item.is_available !== 1) return;
    if (needsSelection || activePrice == null) {
      navigate(`/menu/${item.slug}`);
      return;
    }
    addToCart({
      menuItemId: item.id,
      name: item.name,
      slug: item.slug,
      image_url: item.image_url,
      basePrice: activePrice,
      variantId: null,
      variantName: null,
      swallowChoice: null,
      requiresSwallow: false,
      extras: [],
      quantity: 1,
    });
  };

  return (
    <article className="group bg-[#111111] border border-white/10 rounded-xl overflow-hidden flex flex-col hover:border-[#FFD700]/45 transition-colors duration-200">
      <Link to={`/menu/${item.slug}`} className="relative aspect-[4/3] overflow-hidden bg-[#181818] block">
        <FoodImage
          src={item.image_url}
          alt={item.name}
          fallbackLabel={item.name}
          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent pointer-events-none" />
      </Link>

      <div className="p-5 flex-1 flex flex-col">
        <div className="flex items-center gap-2 text-xs text-neutral-400 mb-1.5">
          <span className="truncate">{item.category_name}</span>
          {item.is_alcoholic === 1 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#FFD700] font-medium">18+ Only</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className={item.is_available === 1 ? 'text-emerald-400' : 'text-red-400'}>
            {item.is_available === 1 ? 'Available' : 'Unavailable'}
          </span>
        </div>

        <Link to={`/menu/${item.slug}`} className="block">
          <h3 className="font-sans text-lg font-semibold text-white group-hover:text-[#FFD700] transition-colors line-clamp-1 leading-snug">
            {item.name}
          </h3>
        </Link>

        <p className="mt-2 text-sm text-neutral-400 line-clamp-2 leading-relaxed flex-1">
          {item.description || 'Prepared fresh at BIG NAME Restaurant, Bar & Event Centre.'}
        </p>

        <div className="mt-4 pt-4 border-t border-white/10 flex items-baseline justify-between gap-2">
          <div>
            {activePrice != null ? (
              <div className="flex items-baseline gap-2">
                <span className="text-lg font-bold text-[#FFD700] font-sans tabular-nums">
                  {formatNaira(activePrice)}
                </span>
                {item.promo_price != null && item.price != null && item.promo_price < item.price && (
                  <span className="text-xs text-neutral-500 line-through font-sans tabular-nums">
                    {formatNaira(item.price)}
                  </span>
                )}
              </div>
            ) : (
              <span className="text-xs font-medium text-amber-300/90">
                Price unavailable — awaiting admin pricing
              </span>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Link
            to={`/menu/${item.slug}`}
            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg border border-white/15 text-xs font-semibold text-neutral-200 hover:border-[#FFD700] hover:text-[#FFD700] transition-colors whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            View Details
          </Link>

          <button
            type="button"
            disabled={item.is_available !== 1 || activePrice == null}
            onClick={handlePrimaryAction}
            className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              item.is_available === 1 && activePrice != null
                ? 'bg-[#FFD700] text-[#080808] hover:bg-[#E6B800] cursor-pointer'
                : 'bg-white/10 text-neutral-500 cursor-not-allowed'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            {canQuickAdd ? 'Add to Cart' : item.is_available !== 1 ? 'Unavailable' : activePrice == null ? 'Not Priced' : 'Select Options'}
          </button>
        </div>
      </div>
    </article>
  );
}
