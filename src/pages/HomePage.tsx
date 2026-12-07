import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  MapPin,
  MessageCircle,
  Phone,
  Star,
  Utensils,
} from 'lucide-react';
import { dedupeReviewsList, useStorefront } from '../context/StorefrontContext';
import { MenuCard } from '../components/MenuCard';
import { FoodImage } from '../components/FoodImage';

export function HomePage() {
  const { data, loading, reload, getSetting, getContent, getContentImage, getWhatsAppHref } = useStorefront();
  const [activeSlide, setActiveSlide] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    void reload();
  }, [reload]);

  const slides = data?.slides ?? [];
  const slideCount = slides.length;

  useEffect(() => {
    if (slideCount <= 1 || paused) return;
    const interval = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % slideCount);
    }, 6000);
    return () => window.clearInterval(interval);
  }, [slideCount, paused]);

  useEffect(() => {
    if (activeSlide >= slideCount && slideCount > 0) {
      setActiveSlide(0);
    }
  }, [activeSlide, slideCount]);

  const popularMeals = (data?.menuItems ?? []).filter((m) => m.is_featured === 1).slice(0, 6);
  const displayMeals = popularMeals.length > 0 ? popularMeals : (data?.menuItems ?? []).slice(0, 6);
  const categories = data?.categories ?? [];
  const promotions = data?.promotions ?? [];
  const approvedReviews = dedupeReviewsList(data?.reviews ?? []);

  const address = getSetting('address', 'ESUT Back Gate, Amuri Road, Agbani, Enugu State, Nigeria');
  const whatsappNumber = getSetting('whatsapp_number', '08053569549');
  const callingNumber = getSetting('calling_number', '09016368147');
  const openingHours = getSetting('opening_hours', '');
  const mapsDirectionsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

  const whyFeatures = [
    {
      num: '01',
      title: getContent('why_1_title', 'Authentic Nigerian and Igbo Cuisine'),
      desc: getContent('why_1_desc', 'Traditional Igbo delicacies and beloved Nigerian classics prepared using time-honoured recipes.'),
    },
    {
      num: '02',
      title: getContent('why_2_title', 'Freshly Prepared Meals'),
      desc: getContent('why_2_desc', 'Every pot of soup, pepper soup, and plate of rice is cooked fresh to preserve vibrant aroma and flavour.'),
    },
    {
      num: '03',
      title: getContent('why_3_title', 'Quality Ingredients'),
      desc: getContent('why_3_desc', 'Carefully sourced meats, fresh catfish, local spices, and natural palm produce for unmistakable richness.'),
    },
    {
      num: '04',
      title: getContent('why_4_title', 'Excellent Customer Experience'),
      desc: getContent('why_4_desc', 'Warm Igbo hospitality whether you dine in our restaurant, unwind at the bar, or order straight to your doorstep.'),
    },
  ];

  return (
    <div>
      {/* HERO THREE-SLIDE CAROUSEL */}
      <section
        className="relative w-full h-[72vh] min-h-[480px] max-h-[760px] overflow-hidden bg-[#080808]"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        aria-label="Featured Highlights Carousel"
      >
        {loading && slides.length === 0 ? (
          <div className="w-full h-full bg-[#111111] flex items-center justify-center">
            <div className="text-neutral-400 text-sm">Loading BIG NAME Restaurant...</div>
          </div>
        ) : slides.length === 0 ? (
          <div className="w-full h-full bg-[#111111] flex items-center justify-center px-6 text-center">
            <div className="max-w-2xl space-y-4">
              <h1 className="text-4xl sm:text-5xl font-bold text-white text-balance">
                A Taste of Authentic Igbo Delicacies.
              </h1>
              <p className="text-neutral-300 text-lg">
                Experience traditional Nigerian meals, refreshing drinks, and warm hospitality in Agbani.
              </p>
              <Link
                to="/menu"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#FFD700] text-[#080808] font-semibold"
              >
                Explore Our Menu
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        ) : (
          <>
            {slides.map((slide, idx) => {
              const isCurrent = idx === activeSlide;
              return (
                <div
                  key={slide.id}
                  className={`absolute inset-0 transition-opacity duration-700 ${
                    isCurrent ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
                  }`}
                  aria-hidden={!isCurrent}
                >
                  <FoodImage
                    src={slide.image_url}
                    alt={slide.headline}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#080808]/90 via-[#080808]/65 to-[#080808]/35" />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#080808] via-transparent to-black/30" />

                  <div className="relative z-10 max-w-[1280px] mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center">
                    <div className="max-w-2xl space-y-5">
                      <p className="text-xs sm:text-sm font-medium tracking-wider uppercase text-[#FFD700]">
                        ESUT Back Gate · Agbani, Enugu State
                      </p>
                      <h1 className="font-display text-3xl sm:text-5xl lg:text-6xl font-bold text-white leading-[1.1] tracking-tight text-balance">
                        {slide.headline}
                      </h1>
                      <p className="text-base sm:text-lg text-neutral-200 leading-relaxed max-w-xl">
                        {slide.description}
                      </p>
                      <div className="pt-2 flex flex-wrap items-center gap-4">
                        <Link
                          to={slide.button_link || '/menu'}
                          className="inline-flex items-center gap-2 px-6 py-3.5 rounded-lg bg-[#FFD700] text-[#080808] font-semibold text-sm sm:text-base hover:bg-[#E6B800] transition-colors"
                        >
                          {slide.button_label || 'Explore Our Menu'}
                          <ArrowRight className="w-4 h-4" />
                        </Link>
                        <Link
                          to="/track-order"
                          className="inline-flex items-center gap-2 px-5 py-3.5 rounded-lg border border-white/25 text-white text-sm sm:text-base font-medium hover:border-[#FFD700] hover:text-[#FFD700] transition-colors"
                        >
                          Track Order
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

            {slideCount > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveSlide((prev) => (prev - 1 + slideCount) % slideCount)}
                  aria-label="Previous slide"
                  className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-black/60 border border-white/20 text-white hover:border-[#FFD700] hover:text-[#FFD700] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSlide((prev) => (prev + 1) % slideCount)}
                  aria-label="Next slide"
                  className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-black/60 border border-white/20 text-white hover:border-[#FFD700] hover:text-[#FFD700] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>

                <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5">
                  {slides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setActiveSlide(idx)}
                      aria-label={`Go to slide ${idx + 1}`}
                      className={`h-2.5 rounded-full transition-all cursor-pointer ${
                        idx === activeSlide ? 'w-8 bg-[#FFD700]' : 'w-2.5 bg-white/40 hover:bg-white/70'
                      }`}
                    />
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </section>

      {/* HOMEPAGE FOOD INTRODUCTION */}
      <section className="py-16 sm:py-20 bg-[#080808] border-b border-white/10">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 rounded-xl overflow-hidden border border-white/10 bg-[#111111] min-h-[300px]">
              <FoodImage
                src={getContentImage('home_intro_heading', '/assets/aistudio/666884657368233828__1__5888a0b9.jpeg')}
                alt="Authentic Nigerian Igbo delicacies at BIG NAME Restaurant"
                className="w-full h-full lg:h-full object-cover"
              />
            </div>

            <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
              <p className="text-xs uppercase tracking-wider font-semibold text-[#FFD700]">
                Home For All Native Vibe
              </p>
              <h2 className="text-3xl sm:text-4xl font-bold text-white text-balance">
                {getContent('home_intro_heading', 'Welcome to BIG NAME Restaurant')}
              </h2>
              <p className="text-neutral-300 text-base sm:text-lg leading-relaxed">
                {getContent(
                  'home_intro_text',
                  'At BIG NAME Restaurant, we bring you the rich taste of Nigerian and traditional Igbo delicacies. From delicious native soups and fresh local meals to refreshing drinks, every experience is a celebration of great food, culture and hospitality.'
                )}
              </p>
              <div className="pt-2 flex flex-wrap gap-4">
                <Link
                  to="/menu"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#FFD700] text-[#080808] font-semibold text-sm hover:bg-[#E6B800] transition-colors"
                >
                  {getContent('home_intro_cta', 'Explore Our Menu')}
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/about"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-white/20 text-white text-sm font-medium hover:border-[#FFD700] hover:text-[#FFD700] transition-colors"
                >
                  Our Story
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* POPULAR MEALS SECTION */}
      <section className="py-16 sm:py-20 bg-[#0c0c0c] border-b border-white/10">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div className="space-y-2 max-w-2xl">
              <h2 className="text-3xl sm:text-4xl font-bold text-white text-balance">
                {getContent('home_popular_heading', 'Signature Delicacies & House Favourites')}
              </h2>
              <p className="text-neutral-400 text-base">
                {getContent(
                  'home_popular_subtitle',
                  'Freshly prepared Nigerian meals and traditional Igbo dishes crafted daily in our Agbani kitchen.'
                )}
              </p>
            </div>
            <Link
              to="/menu"
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#FFD700] hover:underline whitespace-nowrap shrink-0"
            >
              View Full Menu
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {displayMeals.map((item) => (
              <MenuCard key={item.id} item={item} />
            ))}
          </div>
        </div>
      </section>

      {/* FOOD CATEGORIES SECTION */}
      <section className="py-16 sm:py-20 bg-[#080808] border-b border-white/10">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-10 max-w-2xl space-y-2">
            <h2 className="text-3xl sm:text-4xl font-bold text-white text-balance">
              {getContent('home_categories_heading', 'Explore Our Kitchen & Bar')}
            </h2>
            <p className="text-neutral-400 text-base">
              Select a category to browse dishes, traditional swallows, pepper soups, and bar drinks.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {categories.map((cat) => (
              <Link
                key={cat.id}
                to={`/menu?category=${encodeURIComponent(cat.slug)}`}
                className="group relative rounded-xl overflow-hidden border border-white/10 bg-[#111111] hover:border-[#FFD700]/60 transition-colors flex flex-col"
              >
                <div className="aspect-[16/10] overflow-hidden bg-[#161616]">
                  <FoodImage
                    src={cat.image_url}
                    alt={cat.name}
                    fallbackLabel={cat.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-white group-hover:text-[#FFD700] transition-colors">
                      {cat.name}
                    </h3>
                    <p className="mt-1 text-xs text-neutral-400 line-clamp-2">{cat.description}</p>
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs font-medium text-[#FFD700]">
                    <span>Browse Category</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ACTIVE SPECIAL OFFERS SECTION (ONLY WHEN ADMIN HAS ACTIVE PROMOTIONS) */}
      {promotions.length > 0 && (
        <section className="py-16 sm:py-20 bg-[#0c0c0c] border-b border-white/10">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
            <div className="mb-10 max-w-2xl space-y-2">
              <h2 className="text-3xl sm:text-4xl font-bold text-white">Special Offers &amp; Combos</h2>
              <p className="text-neutral-400 text-base">
                Current promotions and meal packages available at BIG NAME Restaurant.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {promotions.map((promo) => (
                <div
                  key={promo.id}
                  className="bg-[#111111] border border-[#FFD700]/30 rounded-xl overflow-hidden flex flex-col"
                >
                  {promo.image_url && (
                    <div className="aspect-[16/9] bg-[#161616]">
                      <FoodImage src={promo.image_url} alt={promo.title} />
                    </div>
                  )}
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                    <div>
                      <p className="text-xs font-medium text-[#FFD700] mb-1">
                        {promo.promo_type}
                        {promo.badge_text ? ` · ${promo.badge_text}` : ''}
                      </p>
                      <h3 className="font-display text-xl sm:text-2xl font-bold text-white leading-snug">{promo.title}</h3>
                      <p className="mt-2 text-sm text-neutral-300 leading-relaxed">{promo.description}</p>
                    </div>
                    <Link
                      to="/menu"
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#FFD700] hover:underline pt-2"
                    >
                      Order from Menu
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* WHY CHOOSE US SECTION */}
      <section className="py-16 sm:py-20 bg-[#080808] border-b border-white/10">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-10 max-w-2xl space-y-2">
            <h2 className="text-3xl sm:text-4xl font-bold text-white">Why Guests Choose BIG NAME</h2>
            <p className="text-neutral-400 text-base">
              Rooted in Igbo culinary heritage and served with care for every guest.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {whyFeatures.map((feat) => (
              <div
                key={feat.num}
                className="p-6 rounded-xl bg-[#111111] border border-white/10 space-y-3"
              >
                <span className="text-xs font-sans font-semibold tracking-wider text-[#FFD700]">{feat.num}.</span>
                <h3 className="font-display text-lg font-semibold text-white leading-snug">{feat.title}</h3>
                <p className="text-sm text-neutral-400 leading-relaxed">{feat.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* EVENT CENTRE PROMOTION */}
      <section className="py-16 sm:py-20 bg-[#0c0c0c] border-b border-white/10">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch bg-[#111111] border border-white/10 rounded-2xl overflow-hidden">
            <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center space-y-5">
              <p className="text-xs uppercase tracking-wider font-semibold text-[#FFD700]">
                BIG NAME Event Centre
              </p>
              <h2 className="text-3xl sm:text-4xl font-bold text-white text-balance">
                {getContent('event_promo_heading', 'Make Your Special Moments Memorable.')}
              </h2>
              <p className="text-neutral-300 text-base leading-relaxed">
                {getContent(
                  'event_promo_text',
                  'Looking for a welcoming venue for your special occasion? BIG NAME Restaurant, Bar & Event Centre is ready to make your celebrations memorable.'
                )}
              </p>
              <div className="pt-2">
                <Link
                  to="/events"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-lg bg-[#FFD700] text-[#080808] font-semibold text-sm hover:bg-[#E6B800] transition-colors"
                >
                  {getContent('event_promo_cta', 'Make an Event Enquiry')}
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
            <div className="lg:col-span-6 min-h-[280px] bg-[#161616]">
              <FoodImage
                src={getContentImage('event_promo_heading', '/assets/aistudio/Afole__l_adresse_parfaite_pour_allier_saveurs__bf5fc426.jpeg')}
                alt="BIG NAME Event Centre venue"
                className="w-full h-full lg:h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* CUSTOMER REVIEWS PREVIEW */}
      <section className="py-16 sm:py-20 bg-[#080808] border-b border-white/10">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div className="space-y-2 max-w-2xl">
              <h2 className="text-3xl sm:text-4xl font-bold text-white">Guest Experiences &amp; Reviews</h2>
              <p className="text-neutral-400 text-base">
                Verified feedback shared by guests who dined or ordered from BIG NAME Restaurant.
              </p>
            </div>
            <Link
              to="/reviews"
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#FFD700] hover:underline whitespace-nowrap shrink-0"
            >
              View All &amp; Submit Review
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {approvedReviews.length === 0 ? (
            <div className="p-8 rounded-xl bg-[#111111] border border-white/10 text-center space-y-4">
              <Utensils className="w-8 h-8 text-[#FFD700] mx-auto" />
              <h3 className="font-display text-2xl font-semibold text-white">Share Your Experience With Us</h3>
              <p className="text-sm text-neutral-400 max-w-lg mx-auto">
                No public guest reviews have been approved yet. Dined with us recently or ordered a meal? Be the first to share your honest review.
              </p>
              <Link
                to="/reviews"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#FFD700] text-[#080808] text-sm font-semibold hover:bg-[#E6B800] transition-colors"
              >
                Write a Review
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {approvedReviews.slice(0, 3).map((rev) => (
                <article
                  key={rev.id}
                  className="p-6 rounded-xl bg-[#111111] border border-white/10 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center gap-1 text-[#FFD700]" aria-label={`${rev.rating} out of 5 stars`}>
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`w-4 h-4 ${i < rev.rating ? 'fill-[#FFD700]' : 'text-neutral-700'}`}
                        />
                      ))}
                    </div>
                    {rev.title && <h3 className="text-base font-semibold text-white">{rev.title}</h3>}
                    <p className="text-sm text-neutral-300 leading-relaxed">{rev.comment}</p>
                    {rev.image_url && (
                      <div className="aspect-[16/10] rounded-lg overflow-hidden bg-[#181818]">
                        <FoodImage src={rev.image_url} alt={`Photo by ${rev.customer_name}`} />
                      </div>
                    )}
                  </div>
                  <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs text-neutral-400">
                    <span className="font-semibold text-white">{rev.customer_name}</span>
                    <span>{new Date(rev.created_at).toLocaleDateString('en-NG')}</span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* LOCATION AND CONTACT SECTION */}
      <section className="py-16 sm:py-20 bg-[#0c0c0c]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-6 p-8 rounded-xl bg-[#111111] border border-white/10 space-y-6">
              <div className="space-y-2">
                <p className="text-xs uppercase tracking-wider font-semibold text-[#FFD700]">Visit Us in Agbani</p>
                <h2 className="text-3xl font-bold text-white">Location &amp; Direct Contact</h2>
              </div>

              <div className="space-y-4 text-sm text-neutral-300">
                <div className="flex items-start gap-3">
                  <MapPin className="w-5 h-5 text-[#FFD700] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-white">Address</div>
                    <div className="text-neutral-400">{address}</div>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <MessageCircle className="w-5 h-5 text-[#FFD700] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-white">WhatsApp Ordering &amp; Enquiries</div>
                    <a
                      href={getWhatsAppHref('Hello BIG NAME Restaurant, I would like to enquire about your menu.')}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#FFD700] hover:underline font-sans tabular-nums font-medium"
                    >
                      {whatsappNumber}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Phone className="w-5 h-5 text-[#FFD700] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-white">Direct Call Line</div>
                    <a href={`tel:${callingNumber}`} className="text-[#FFD700] hover:underline font-sans tabular-nums font-medium">
                      {callingNumber}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Clock className="w-5 h-5 text-[#FFD700] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-white">Opening Hours</div>
                    <div className="text-neutral-400">
                      {openingHours || 'Hours not yet published — call or message us on WhatsApp for today’s schedule.'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-2 flex flex-wrap gap-3">
                <a
                  href={mapsDirectionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#FFD700] text-[#080808] font-semibold text-sm hover:bg-[#E6B800] transition-colors"
                >
                  Get Directions
                  <ExternalLink className="w-4 h-4" />
                </a>
                <Link
                  to="/contact"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-white/20 text-white text-sm font-medium hover:border-[#FFD700] hover:text-[#FFD700] transition-colors"
                >
                  Send a Message
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6 p-8 rounded-xl bg-[#111111] border border-white/10 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#FFD700]">
                  Directions Landmark
                </div>
                <h3 className="font-display text-2xl font-bold text-white">ESUT Back Gate, Amuri Road</h3>
                <p className="text-sm text-neutral-400 leading-relaxed">
                  Conveniently situated right along Amuri Road by the ESUT Back Gate in Agbani, Enugu State — easily accessible for dine-in guests, campus visitors, pickup orders, and event celebrations.
                </p>
              </div>

              <div className="rounded-xl bg-[#0a0a0a] border border-white/10 p-6 space-y-4">
                <div className="flex items-center justify-between text-xs text-neutral-400">
                  <span>Agbani · Enugu State · Nigeria</span>
                  <span className="text-[#FFD700] font-medium">Dine-in · Bar · Takeaway · Events</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <a
                    href={mapsDirectionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-3 px-4 rounded-lg bg-[#161616] border border-white/15 text-center text-sm font-semibold text-white hover:border-[#FFD700] hover:text-[#FFD700] transition-colors"
                  >
                    Open in Google Maps
                  </a>
                  <a
                    href={`tel:${callingNumber}`}
                    className="py-3 px-4 rounded-lg bg-[#161616] border border-white/15 text-center text-sm font-semibold text-white hover:border-[#FFD700] hover:text-[#FFD700] transition-colors"
                  >
                    Call {callingNumber}
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
