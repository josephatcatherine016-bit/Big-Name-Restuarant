import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Star } from 'lucide-react';
import { dedupeReviewsList, useStorefront } from '../context/StorefrontContext';
import { FoodImage } from '../components/FoodImage';
import type { Review } from '../types';

export function ReviewsPage() {
  const { data, reload } = useStorefront();
  const [freshReviews, setFreshReviews] = useState<Review[] | null>(null);

  const loadApprovedReviews = useCallback(async () => {
    try {
      const res = await fetch('/api/reviews', { cache: 'no-store' });
      if (res.ok) {
        const json = (await res.json()) as { reviews?: Review[] };
        if (Array.isArray(json.reviews)) {
          setFreshReviews(dedupeReviewsList(json.reviews));
        }
      }
    } catch {
      // Keep storefront context reviews as fallback
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    void loadApprovedReviews();
  }, [loadApprovedReviews, data?.reviews]);

  const reviews = useMemo(
    () => dedupeReviewsList(freshReviews ?? data?.reviews ?? []),
    [freshReviews, data?.reviews]
  );

  const [ratingFilter, setRatingFilter] = useState<number>(0);
  const [customerName, setCustomerName] = useState('');
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [honeypot, setHoneypot] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const filtered = useMemo(
    () => (ratingFilter === 0 ? reviews : reviews.filter((r) => r.rating === ratingFilter)),
    [reviews, ratingFilter]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    try {
      const fd = new FormData();
      fd.append('customerName', customerName);
      fd.append('rating', String(rating));
      fd.append('title', title);
      fd.append('comment', comment);
      fd.append('website', honeypot);
      if (imageFile) fd.append('image', imageFile);

      const res = await fetch('/api/reviews', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: json.error || 'Could not submit review.' });
        return;
      }

      setFeedback({ type: 'success', text: json.message });
      setCustomerName('');
      setRating(5);
      setTitle('');
      setComment('');
      setImageFile(null);
    } catch {
      setFeedback({ type: 'error', text: 'Network error submitting review.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
      <header className="space-y-2 border-b border-white/10 pb-6">
        <p className="text-xs uppercase tracking-wider font-semibold text-[#FFD700]">Guest Feedback</p>
        <h1 className="text-3xl sm:text-5xl font-bold text-white">Customer Reviews</h1>
        <p className="text-neutral-400 text-sm sm:text-base max-w-2xl">
          Read approved experiences from our guests and share your own review. All new submissions are reviewed by our team before publishing.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Reviews List */}
        <div className="lg:col-span-7 space-y-6">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setRatingFilter(0)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                ratingFilter === 0 ? 'bg-[#FFD700] text-[#080808]' : 'bg-[#111111] border border-white/10 text-neutral-300'
              }`}
            >
              All Ratings ({reviews.length})
            </button>
            {[5, 4, 3, 2, 1].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRatingFilter(r)}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                  ratingFilter === r ? 'bg-[#FFD700] text-[#080808]' : 'bg-[#111111] border border-white/10 text-neutral-300'
                }`}
              >
                {r} Stars
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="p-10 rounded-xl bg-[#111111] border border-white/10 text-center text-neutral-400 text-sm">
              No approved reviews match this filter yet. Be the first to leave a review using the form.
            </div>
          ) : (
            <div className="space-y-4">
              {filtered.map((rev) => (
                <article
                  key={rev.id}
                  className="p-6 rounded-xl bg-[#111111] border border-white/10 space-y-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1 text-[#FFD700]">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`w-4 h-4 ${i < rev.rating ? 'fill-[#FFD700]' : 'text-neutral-700'}`}
                        />
                      ))}
                    </div>
                    <span className="text-xs text-neutral-500">
                      {new Date(rev.created_at).toLocaleDateString('en-NG')}
                    </span>
                  </div>
                  {rev.title && <h3 className="text-lg font-semibold text-white">{rev.title}</h3>}
                  <p className="text-sm text-neutral-300 leading-relaxed">{rev.comment}</p>
                  {rev.image_url && (
                    <div className="max-w-xs aspect-[16/10] rounded-lg overflow-hidden bg-[#181818]">
                      <FoodImage src={rev.image_url} alt={`Photo from ${rev.customer_name}`} />
                    </div>
                  )}
                  <div className="pt-2 text-xs font-semibold text-[#FFD700]">— {rev.customer_name}</div>
                </article>
              ))}
            </div>
          )}
        </div>

        {/* Review Submission Form */}
        <aside className="lg:col-span-5 p-6 rounded-xl bg-[#111111] border border-white/10 space-y-5">
          <h2 className="text-xl font-bold text-white">Share Your Experience</h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              className="hidden"
              aria-hidden="true"
            />

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Your Name *</label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Adaeze Nwosu"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Rating *</label>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((starVal) => (
                  <button
                    key={starVal}
                    type="button"
                    onClick={() => setRating(starVal)}
                    aria-label={`${starVal} stars`}
                    className="p-1.5 rounded hover:bg-white/5 cursor-pointer"
                  >
                    <Star
                      className={`w-6 h-6 ${
                        starVal <= rating ? 'fill-[#FFD700] text-[#FFD700]' : 'text-neutral-600'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Review Title (Optional)</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Great Oha soup & hospitality"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Your Review *</label>
              <textarea
                rows={4}
                required
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Tell us about your meal, drinks, or event experience..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Upload Photo (Optional)</label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
                className="block w-full text-xs text-neutral-300 file:mr-3 file:py-2 file:px-3 file:rounded file:border-0 file:bg-white/10 file:text-white"
              />
            </div>

            {feedback && (
              <div
                className={`p-3.5 rounded-lg text-xs border ${
                  feedback.type === 'success'
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                    : 'bg-red-500/15 border-red-400/40 text-red-200'
                }`}
              >
                {feedback.text}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-5 rounded-lg bg-[#FFD700] text-[#080808] font-semibold text-sm hover:bg-[#E6B800] cursor-pointer"
            >
              {submitting ? 'Submitting...' : 'Submit Review'}
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
