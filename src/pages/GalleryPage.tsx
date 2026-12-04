import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { useStorefront } from '../context/StorefrontContext';
import type { GalleryImage } from '../types';
import { FoodImage } from '../components/FoodImage';

export function GalleryPage() {
  const { data } = useStorefront();
  const images = data?.gallery ?? [];
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [lightboxItem, setLightboxItem] = useState<GalleryImage | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    for (const img of images) {
      if (img.category) set.add(img.category);
    }
    return Array.from(set);
  }, [images]);

  const filtered = useMemo(
    () => (selectedCategory === 'All' ? images : images.filter((i) => i.category === selectedCategory)),
    [images, selectedCategory]
  );

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <header className="space-y-2 border-b border-white/10 pb-6">
        <p className="text-xs uppercase tracking-wider font-semibold text-[#FFD700]">Visual Showcase</p>
        <h1 className="text-3xl sm:text-5xl font-bold text-white">Restaurant &amp; Event Gallery</h1>
        <p className="text-sm sm:text-base text-neutral-400 max-w-2xl">
          Explore our native Igbo dishes, freshly grilled catfish, bar lounge atmosphere, and event centre celebrations.
        </p>
      </header>

      <div className="flex flex-wrap gap-2">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
              selectedCategory === cat
                ? 'bg-[#FFD700] text-[#080808]'
                : 'bg-[#111111] border border-white/10 text-neutral-300 hover:border-[#FFD700]/40'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="p-12 rounded-xl bg-[#111111] border border-white/10 text-center text-neutral-400">
          No gallery photographs available in this category yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((img) => (
            <button
              key={img.id}
              type="button"
              onClick={() => setLightboxItem(img)}
              className="group text-left bg-[#111111] border border-white/10 rounded-xl overflow-hidden hover:border-[#FFD700]/60 transition-colors cursor-pointer"
            >
              <div className="aspect-[4/3] overflow-hidden bg-[#181818]">
                <FoodImage
                  src={img.image_url}
                  alt={img.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
              </div>
              <div className="p-4 space-y-1">
                <div className="text-xs text-[#FFD700]">{img.category}</div>
                <h2 className="text-base font-semibold text-white">{img.title}</h2>
                {img.description && <p className="text-xs text-neutral-400 line-clamp-2">{img.description}</p>}
              </div>
            </button>
          ))}
        </div>
      )}

      {lightboxItem && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="relative max-w-4xl w-full bg-[#111111] border border-white/15 rounded-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxItem(null)}
              aria-label="Close image preview"
              className="absolute top-3 right-3 z-10 w-10 h-10 rounded-full bg-black/75 text-white hover:text-[#FFD700] flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="max-h-[75vh] bg-black flex items-center justify-center">
              <img
                src={lightboxItem.image_url}
                alt={lightboxItem.title}
                className="max-h-[75vh] w-auto object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="p-5 border-t border-white/10">
              <div className="text-xs text-[#FFD700]">{lightboxItem.category}</div>
              <h3 className="text-lg font-bold text-white mt-0.5">{lightboxItem.title}</h3>
              {lightboxItem.description && (
                <p className="text-sm text-neutral-300 mt-1">{lightboxItem.description}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
