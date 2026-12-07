import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, Search, SlidersHorizontal } from 'lucide-react';
import { useStorefront } from '../context/StorefrontContext';
import { MenuCard } from '../components/MenuCard';

export function MenuPage() {
  const { data, loading, getSetting } = useStorefront();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlCategory = searchParams.get('category') || 'all';

  const [selectedCategory, setSelectedCategory] = useState(urlCategory);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'default' | 'price_asc' | 'price_desc'>('default');

  useEffect(() => {
    setSelectedCategory(urlCategory);
  }, [urlCategory]);

  const categories = data?.categories ?? [];
  const menuItems = data?.menuItems ?? [];
  const ageNotice = getSetting(
    'age_restriction_notice',
    'Alcoholic beverages are strictly for guests aged 18 years and above.'
  );

  const handleCategoryChange = (slug: string) => {
    setSelectedCategory(slug);
    if (slug === 'all') {
      searchParams.delete('category');
    } else {
      searchParams.set('category', slug);
    }
    setSearchParams(searchParams, { replace: true });
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = menuItems.filter((item) => {
      const catMatch = selectedCategory === 'all' || item.category_slug === selectedCategory;
      const textMatch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category_name.toLowerCase().includes(q);
      return catMatch && textMatch;
    });

    if (sortBy === 'price_asc') {
      return [...list].sort((a, b) => {
        const pa = a.promo_price ?? a.price ?? Number.MAX_SAFE_INTEGER;
        const pb = b.promo_price ?? b.price ?? Number.MAX_SAFE_INTEGER;
        return pa - pb;
      });
    }
    if (sortBy === 'price_desc') {
      return [...list].sort((a, b) => {
        const pa = a.promo_price ?? a.price ?? -1;
        const pb = b.promo_price ?? b.price ?? -1;
        return pb - pa;
      });
    }
    return list;
  }, [menuItems, selectedCategory, searchQuery, sortBy]);

  const showingAlcoholic = useMemo(
    () =>
      selectedCategory === 'beer-and-bar' ||
      filteredItems.some((item) => item.is_alcoholic === 1),
    [selectedCategory, filteredItems]
  );

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <header className="space-y-3 border-b border-white/10 pb-8">
        <p className="text-xs uppercase tracking-wider font-semibold text-[#FFD700]">
          BIG NAME Kitchen &amp; Bar
        </p>
        <h1 className="text-3xl sm:text-5xl font-bold text-white text-balance">
          Nigerian &amp; Igbo Food Menu
        </h1>
        <p className="text-neutral-400 max-w-2xl text-base">
          Browse authentic native Igbo delicacies, traditional soups &amp; swallow, spicy pepper soup, Nigerian rice meals, proteins, beverages, and bar selections.
        </p>
      </header>

      {/* Search & Sort Toolbar */}
      <div className="flex flex-col md:flex-row gap-4 items-stretch md:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Nkwobi, Oha Soup, Catfish, Jollof..."
            aria-label="Search menu items"
            className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#111111] border border-white/15 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#FFD700]"
          />
        </div>

        <div className="flex items-center gap-3">
          <SlidersHorizontal className="w-4 h-4 text-neutral-400 shrink-0" />
          <label htmlFor="sort-select" className="text-xs text-neutral-400 whitespace-nowrap">
            Sort by
          </label>
          <select
            id="sort-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'default' | 'price_asc' | 'price_desc')}
            className="px-3.5 py-2.5 rounded-lg bg-[#111111] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
          >
            <option value="default">Menu Order</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2" role="tablist" aria-label="Menu Categories">
        <button
          type="button"
          onClick={() => handleCategoryChange('all')}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            selectedCategory === 'all'
              ? 'bg-[#FFD700] text-[#080808]'
              : 'bg-[#111111] text-neutral-300 border border-white/10 hover:border-[#FFD700]/40'
          }`}
        >
          All Dishes ({menuItems.length})
        </button>

        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => handleCategoryChange(cat.slug)}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              selectedCategory === cat.slug
                ? 'bg-[#FFD700] text-[#080808]'
                : 'bg-[#111111] text-neutral-300 border border-white/10 hover:border-[#FFD700]/40'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {showingAlcoholic && (
        <div className="p-4 rounded-xl bg-[#141414] border border-[#FFD700]/30 flex items-start gap-3 text-sm text-neutral-300">
          <AlertCircle className="w-5 h-5 text-[#FFD700] shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-white">Responsible Bar Service (18+): </span>
            {ageNotice}
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-96 rounded-xl bg-[#111111] border border-white/10 animate-pulse" />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="p-12 rounded-xl bg-[#111111] border border-white/10 text-center space-y-3">
          <p className="text-lg font-semibold text-white">No dishes matched your search</p>
          <p className="text-sm text-neutral-400">Try clearing your search filter or choosing another category.</p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              handleCategoryChange('all');
            }}
            className="px-5 py-2.5 rounded-lg bg-[#FFD700] text-[#080808] text-sm font-semibold cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredItems.map((item) => (
            <MenuCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
