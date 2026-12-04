import { Link } from 'react-router-dom';
import { Clock, Mail, MapPin, Phone } from 'lucide-react';
import { useStorefront } from '../context/StorefrontContext';

export function Footer() {
  const { getSetting, getContent, getWhatsAppHref } = useStorefront();

  const logoUrl = getSetting(
    'logo_url',
    '/assets/aistudio/WhatsApp_Image_2026-12-04_at_11.15.11_AM_cfd1c1e5.jpeg'
  );
  const address = getSetting('address', 'ESUT Back Gate, Amuri Road, Agbani, Enugu State, Nigeria');
  const whatsappNumber = getSetting('whatsapp_number', '08053569549');
  const callingNumber = getSetting('calling_number', '09016368147');
  const email = getSetting('email', '');
  const openingHours = getSetting('opening_hours', '');
  const footerSummary = getContent(
    'footer_summary',
    'Authentic Nigerian and traditional Igbo delicacies, chilled drinks, and a welcoming event venue at ESUT Back Gate, Amuri Road, Agbani, Enugu State.'
  );

  const facebook = getSetting('facebook_url', '');
  const instagram = getSetting('instagram_url', '');
  const twitter = getSetting('twitter_url', '');
  const tiktok = getSetting('tiktok_url', '');

  return (
    <footer className="bg-[#080808] border-t border-white/10 text-neutral-300">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
          {/* Brand Column */}
          <div className="space-y-4">
            <Link to="/" className="inline-block">
              <img
                src={logoUrl}
                alt="BIG NAME Restaurant, Bar & Event Centre"
                className="h-20 w-auto object-contain rounded"
                referrerPolicy="no-referrer"
              />
            </Link>
            <p className="text-sm leading-relaxed text-neutral-400">{footerSummary}</p>
            {(facebook || instagram || twitter || tiktok) && (
              <div className="flex flex-wrap gap-3 pt-1 text-xs">
                {facebook && (
                  <a href={facebook} target="_blank" rel="noopener noreferrer" className="text-[#FFD700] hover:underline">
                    Facebook
                  </a>
                )}
                {instagram && (
                  <a href={instagram} target="_blank" rel="noopener noreferrer" className="text-[#FFD700] hover:underline">
                    Instagram
                  </a>
                )}
                {twitter && (
                  <a href={twitter} target="_blank" rel="noopener noreferrer" className="text-[#FFD700] hover:underline">
                    X (Twitter)
                  </a>
                )}
                {tiktok && (
                  <a href={tiktok} target="_blank" rel="noopener noreferrer" className="text-[#FFD700] hover:underline">
                    TikTok
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Explore Links */}
          <div>
            <h3 className="text-base font-semibold text-white mb-4">Explore</h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link to="/menu" className="hover:text-[#FFD700] transition-colors">
                  Food &amp; Drinks Menu
                </Link>
              </li>
              <li>
                <Link to="/track-order" className="hover:text-[#FFD700] transition-colors">
                  Track Your Order
                </Link>
              </li>
              <li>
                <Link to="/events" className="hover:text-[#FFD700] transition-colors">
                  Event Centre Enquiries
                </Link>
              </li>
              <li>
                <Link to="/gallery" className="hover:text-[#FFD700] transition-colors">
                  Photo Gallery
                </Link>
              </li>
              <li>
                <Link to="/reviews" className="hover:text-[#FFD700] transition-colors">
                  Customer Reviews
                </Link>
              </li>
              <li>
                <Link to="/about" className="hover:text-[#FFD700] transition-colors">
                  About Us
                </Link>
              </li>
            </ul>
          </div>

          {/* Visit & Hours */}
          <div>
            <h3 className="text-base font-semibold text-white mb-4">Location &amp; Hours</h3>
            <div className="space-y-3 text-sm text-neutral-400">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#FFD700] shrink-0 mt-0.5" />
                <span>{address}</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-[#FFD700] shrink-0 mt-0.5" />
                <span>
                  {openingHours
                    ? openingHours
                    : 'Opening hours available via WhatsApp or call. (Admins can configure hours in Dashboard.)'}
                </span>
              </div>
            </div>
          </div>

          {/* Direct Contact */}
          <div>
            <h3 className="text-base font-semibold text-white mb-4">Contact &amp; Orders</h3>
            <div className="space-y-3 text-sm">
              <a
                href={`tel:${callingNumber}`}
                className="flex items-center gap-2.5 text-neutral-300 hover:text-[#FFD700] transition-colors"
              >
                <Phone className="w-4 h-4 text-[#FFD700] shrink-0" />
                <span className="tabular-nums">Call: {callingNumber}</span>
              </a>
              <a
                href={getWhatsAppHref('Hello BIG NAME Restaurant, I would like to make an enquiry.')}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2.5 text-neutral-300 hover:text-[#FFD700] transition-colors"
              >
                <Phone className="w-4 h-4 text-[#FFD700] shrink-0" />
                <span className="tabular-nums">WhatsApp: {whatsappNumber}</span>
              </a>
              {email && (
                <a
                  href={`mailto:${email}`}
                  className="flex items-center gap-2.5 text-neutral-300 hover:text-[#FFD700] transition-colors"
                >
                  <Mail className="w-4 h-4 text-[#FFD700] shrink-0" />
                  <span>{email}</span>
                </a>
              )}
              <div className="pt-2">
                <Link
                  to="/contact"
                  className="inline-flex items-center justify-center px-4 py-2 rounded-lg border border-[#FFD700]/50 text-[#FFD700] text-xs font-semibold hover:bg-[#FFD700] hover:text-[#080808] transition-colors"
                >
                  Get Directions &amp; Contact
                </Link>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-neutral-500">
          <p>
            © {new Date().getFullYear()} BIG NAME Restaurant, Bar &amp; Event Centre. All rights reserved.
          </p>
          <div className="flex items-center gap-4">
            <span>Agbani, Enugu State</span>
            <span aria-hidden="true">·</span>
            <Link to="/admin/login" className="hover:text-[#FFD700] transition-colors">
              Staff &amp; Admin Portal
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
