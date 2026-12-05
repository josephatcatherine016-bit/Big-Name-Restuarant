import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useStorefront } from '../context/StorefrontContext';
import { FoodImage } from '../components/FoodImage';

export function AboutPage() {
  const { getContent, getContentImage } = useStorefront();

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-16">
      <header className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
          <p className="text-xs uppercase tracking-wider font-semibold text-[#FFD700]">
            Home For All Native Vibe
          </p>
          <h1 className="text-3xl sm:text-5xl font-bold text-white text-balance">
            About BIG NAME Restaurant, Bar &amp; Event Centre
          </h1>
          <p className="text-neutral-300 text-base sm:text-lg leading-relaxed">
            {getContent('about_intro')}
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <Link
              to="/menu"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#FFD700] text-[#080808] font-semibold text-sm hover:bg-[#E6B800]"
            >
              Explore Our Menu
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/events"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-white/20 text-white text-sm font-medium hover:border-[#FFD700] hover:text-[#FFD700]"
            >
              Event Centre
            </Link>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl overflow-hidden border border-white/10 bg-[#111111] min-h-[320px]">
          <FoodImage
            src={getContentImage('about_intro', '/src/assets/images/hero_soups_swallow_1796386437646.jpg')}
            alt="Traditional Igbo soups and meals at BIG NAME Restaurant"
            className="w-full h-full lg:h-full object-cover"
          />
        </div>
      </header>

      <section className="p-8 sm:p-10 rounded-2xl bg-[#111111] border border-white/10 space-y-4">
        <h2 className="text-2xl sm:text-3xl font-bold text-white">Our Commitment to Authentic Nigerian &amp; Igbo Cuisine</h2>
        <p className="text-neutral-300 text-base leading-relaxed max-w-4xl">{getContent('about_story')}</p>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="p-7 rounded-xl bg-[#111111] border border-white/10 space-y-3">
          <p className="text-xs font-sans font-semibold tracking-wider uppercase text-[#FFD700]">01 · Mission</p>
          <h3 className="font-display text-xl font-bold text-white">Our Mission</h3>
          <p className="text-sm text-neutral-300 leading-relaxed">{getContent('about_mission')}</p>
        </div>

        <div className="p-7 rounded-xl bg-[#111111] border border-white/10 space-y-3">
          <p className="text-xs font-sans font-semibold tracking-wider uppercase text-[#FFD700]">02 · Vision</p>
          <h3 className="font-display text-xl font-bold text-white">Our Vision</h3>
          <p className="text-sm text-neutral-300 leading-relaxed">{getContent('about_vision')}</p>
        </div>

        <div className="p-7 rounded-xl bg-[#111111] border border-white/10 space-y-3">
          <p className="text-xs font-sans font-semibold tracking-wider uppercase text-[#FFD700]">03 · Values</p>
          <h3 className="font-display text-xl font-bold text-white">Our Values</h3>
          <p className="text-sm text-neutral-300 leading-relaxed">{getContent('about_values')}</p>
        </div>
      </section>
    </div>
  );
}
