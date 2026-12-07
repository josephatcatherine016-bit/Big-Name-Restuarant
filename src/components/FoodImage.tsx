import { useEffect, useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';

interface FoodImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function FoodImage({ src, alt, className = 'w-full h-full object-cover', fallbackLabel }: FoodImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className="w-full h-full bg-gradient-to-br from-[#161616] via-[#111111] to-[#0a0a0a] flex flex-col items-center justify-center p-4 text-center border border-white/5"
        role="img"
        aria-label={alt}
      >
        <div className="w-12 h-12 rounded-full border border-[#FFD700]/30 bg-[#FFD700]/10 flex items-center justify-center mb-2 text-[#FFD700]">
          <UtensilsCrossed className="w-5 h-5" />
        </div>
        <span className="text-xs font-medium text-neutral-300 line-clamp-2 max-w-[180px]">
          {fallbackLabel || alt}
        </span>
        <span className="text-[11px] text-neutral-500 mt-1">BIG NAME Kitchen &amp; Bar</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
