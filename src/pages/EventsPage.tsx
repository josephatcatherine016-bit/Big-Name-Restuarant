import React, { useState } from 'react';
import { Calendar, Users } from 'lucide-react';
import { useStorefront } from '../context/StorefrontContext';
import { FoodImage } from '../components/FoodImage';

export function EventsPage() {
  const { getContent, getContentImage } = useStorefront();

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [eventType, setEventType] = useState('Birthday Celebration');
  const [preferredDate, setPreferredDate] = useState('');
  const [guestCount, setGuestCount] = useState('30');
  const [requirements, setRequirements] = useState('');
  const [honeypot, setHoneypot] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName,
          phone,
          email,
          eventType,
          preferredDate,
          guestCount: Number(guestCount),
          requirements,
          website: honeypot,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: json.error || 'Could not submit event enquiry.' });
        return;
      }
      setFeedback({ type: 'success', text: json.message });
      setCustomerName('');
      setPhone('');
      setEmail('');
      setPreferredDate('');
      setRequirements('');
    } catch {
      setFeedback({ type: 'error', text: 'Network error submitting enquiry.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center space-y-4">
          <p className="text-xs uppercase tracking-wider font-semibold text-[#FFD700]">
            BIG NAME Event Centre
          </p>
          <h1 className="text-3xl sm:text-5xl font-bold text-white text-balance">
            {getContent('event_promo_heading', 'Make Your Special Moments Memorable.')}
          </h1>
          <p className="text-neutral-300 text-base leading-relaxed">
            {getContent(
              'event_promo_text',
              'Looking for a welcoming venue for your special occasion? BIG NAME Restaurant, Bar & Event Centre is ready to make your celebrations memorable.'
            )}
          </p>
          <div className="flex flex-wrap gap-4 pt-2 text-xs text-neutral-300">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#FFD700]" />
              Birthdays · Family Gatherings · Meetings
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#FFD700]" />
              Catering &amp; Bar Service Available
            </span>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl overflow-hidden border border-white/10 bg-[#111111] min-h-[280px]">
          <FoodImage
            src={getContentImage('event_promo_heading', '/assets/aistudio/Afole__l_adresse_parfaite_pour_allier_saveurs__bf5fc426.jpeg')}
            alt="BIG NAME Event Centre"
            className="w-full h-full lg:h-full object-cover"
          />
        </div>
      </div>

      <section className="p-6 sm:p-8 rounded-2xl bg-[#111111] border border-white/10 max-w-3xl">
        <h2 className="text-2xl font-bold text-white mb-2">Submit an Event Enquiry</h2>
        <p className="text-sm text-neutral-400 mb-6">
          All event enquiries are reviewed personally by BIG NAME Event Centre management before confirmation.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="text"
            tabIndex={-1}
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            className="hidden"
            aria-hidden="true"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Customer Name *</label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Phone Number *</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Email Address *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Event Type *</label>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
              >
                <option value="Birthday Celebration">Birthday Celebration</option>
                <option value="Private Gathering">Private Gathering</option>
                <option value="Family Event">Family Event</option>
                <option value="Meeting / Corporate">Meeting / Corporate</option>
                <option value="Other Social Occasion">Other Social Occasion</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Preferred Date *</label>
              <input
                type="date"
                required
                value={preferredDate}
                onChange={(e) => setPreferredDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Estimated Number of Guests *</label>
              <input
                type="number"
                min={1}
                required
                value={guestCount}
                onChange={(e) => setGuestCount(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Additional Requirements</label>
            <textarea
              rows={4}
              value={requirements}
              onChange={(e) => setRequirements(e.target.value)}
              placeholder="Catering preferences, seating setup, drinks package, audio/lighting requests..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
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
            className="px-6 py-3 rounded-lg bg-[#FFD700] text-[#080808] font-semibold text-sm hover:bg-[#E6B800] cursor-pointer"
          >
            {submitting ? 'Submitting...' : 'Submit Event Enquiry'}
          </button>
        </form>
      </section>
    </div>
  );
}
