import React, { useState } from 'react';
import { Clock, ExternalLink, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { useStorefront } from '../context/StorefrontContext';

export function ContactPage() {
  const { getSetting, getWhatsAppHref } = useStorefront();

  const address = getSetting('address', 'ESUT Back Gate, Amuri Road, Agbani, Enugu State, Nigeria');
  const whatsappNumber = getSetting('whatsapp_number', '08053569549');
  const callingNumber = getSetting('calling_number', '09016368147');
  const email = getSetting('email', '');
  const openingHours = getSetting('opening_hours', '');
  const directionsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

  const [name, setName] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email: senderEmail, phone, subject, message, website: honeypot }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: json.error || 'Could not send message.' });
        return;
      }
      setFeedback({ type: 'success', text: json.message });
      setName('');
      setSenderEmail('');
      setPhone('');
      setSubject('');
      setMessage('');
    } catch {
      setFeedback({ type: 'error', text: 'Network error sending message.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <header className="space-y-2 border-b border-white/10 pb-6">
        <p className="text-xs uppercase tracking-wider font-semibold text-[#FFD700]">Get in Touch</p>
        <h1 className="text-3xl sm:text-5xl font-bold text-white">Contact BIG NAME Restaurant</h1>
        <p className="text-neutral-400 text-sm sm:text-base max-w-2xl">
          Reach us for table visits, meal enquiries, takeaway orders, or directions to our Agbani location.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-6">
          <div className="p-6 rounded-xl bg-[#111111] border border-white/10 space-y-5 text-sm">
            <h2 className="text-xl font-bold text-white">BIG NAME Restaurant, Bar &amp; Event Centre</h2>

            <div className="flex items-start gap-3">
              <MapPin className="w-5 h-5 text-[#FFD700] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">Location</div>
                <div className="text-neutral-400">{address}</div>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <MessageCircle className="w-5 h-5 text-[#FFD700] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">WhatsApp</div>
                <a
                  href={getWhatsAppHref('Hello BIG NAME Restaurant, I would like to make an enquiry.')}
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
                <div className="font-semibold text-white">Calling Number</div>
                <a href={`tel:${callingNumber}`} className="text-[#FFD700] hover:underline font-sans tabular-nums font-medium">
                  {callingNumber}
                </a>
              </div>
            </div>

            {email && (
              <div className="flex items-start gap-3">
                <Mail className="w-5 h-5 text-[#FFD700] shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-white">Email</div>
                  <a href={`mailto:${email}`} className="text-neutral-300 hover:text-[#FFD700]">
                    {email}
                  </a>
                </div>
              </div>
            )}

            <div className="flex items-start gap-3">
              <Clock className="w-5 h-5 text-[#FFD700] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">Opening Hours</div>
                <div className="text-neutral-400">
                  {openingHours || 'Hours not yet published — call or message on WhatsApp to confirm.'}
                </div>
              </div>
            </div>

            <div className="pt-3 flex flex-wrap gap-3">
              <a
                href={`tel:${callingNumber}`}
                className="px-4 py-2.5 rounded-lg bg-[#FFD700] text-[#080808] font-semibold text-xs hover:bg-[#E6B800]"
              >
                Call Restaurant
              </a>
              <a
                href={getWhatsAppHref()}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-lg border border-white/20 text-white font-semibold text-xs hover:border-[#FFD700]"
              >
                Chat on WhatsApp
              </a>
              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-white/20 text-white font-semibold text-xs hover:border-[#FFD700]"
              >
                Get Directions
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 p-6 sm:p-8 rounded-xl bg-[#111111] border border-white/10 space-y-5">
          <h2 className="text-xl font-bold text-white">Send Us a Message</h2>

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
                <label className="text-xs font-medium text-neutral-300">Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-300">Email *</label>
                <input
                  type="email"
                  required
                  value={senderEmail}
                  onChange={(e) => setSenderEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-300">Phone Number (Optional)</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-300">Subject *</label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Message *</label>
              <textarea
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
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
              {submitting ? 'Sending...' : 'Send Message'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
