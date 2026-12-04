import { MessageCircle } from 'lucide-react';
import { useStorefront } from '../context/StorefrontContext';

export function FloatingWhatsApp() {
  const { getWhatsAppHref } = useStorefront();
  const href = getWhatsAppHref('Hello BIG NAME Restaurant, Bar & Event Centre, I would like to place an order or enquiry.');

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with us on WhatsApp"
      title="Chat with us on WhatsApp"
      className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2.5 px-4 py-3 rounded-full bg-[#25D366] text-[#080808] font-semibold text-sm shadow-lg shadow-black/50 hover:scale-105 active:scale-95 transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-[#FFD700]"
    >
      <MessageCircle className="w-5 h-5 fill-current" />
      <span className="hidden sm:inline whitespace-nowrap">Chat on WhatsApp</span>
    </a>
  );
}
