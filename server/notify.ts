import { db } from './db.ts';

export function createAdminNotification(type: string, title: string, message: string, link?: string) {
  try {
    db.prepare('INSERT INTO admin_notifications (type, title, message, link) VALUES (?, ?, ?, ?)').run(
      type,
      title,
      message,
      link ?? null
    );
  } catch (err) {
    console.error('Failed to save admin notification:', err);
  }
}

export async function sendCustomerEmail(to: string | null | undefined, subject: string, html: string) {
  if (!to || !to.includes('@')) return { sent: false, reason: 'No valid email provided' };

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || 'orders@bignamerestaurant.ng';

  if (!apiKey) {
    return { sent: false, reason: 'RESEND_API_KEY not configured' };
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `BIG NAME Restaurant <${fromEmail}>`,
        to: [to],
        subject,
        html,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('Resend email error:', errText);
      return { sent: false, reason: 'Email delivery failed' };
    }
    return { sent: true };
  } catch (err) {
    console.error('Resend network error:', err);
    return { sent: false, reason: 'Network error' };
  }
}

export function formatNaira(amount: number | null | undefined): string {
  if (amount == null) return 'Price Unavailable';
  return `₦${Number(amount).toLocaleString('en-NG')}`;
}

export function normalizeNigerianPhoneForWhatsApp(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('234') && digits.length >= 13) return digits;
  if (digits.startsWith('0') && digits.length === 11) return `234${digits.slice(1)}`;
  if (digits.length === 10) return `234${digits}`;
  return digits;
}

export function normalizePhoneComparable(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('234') && digits.length >= 13) return `0${digits.slice(3)}`;
  if (digits.length === 10 && !digits.startsWith('0')) return `0${digits}`;
  return digits;
}
