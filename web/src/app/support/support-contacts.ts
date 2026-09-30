/**
 * Single source of truth for the human support contacts shown in the support
 * footer and page. These values ship inside the frontend bundle and appear on
 * pre-login screens, so treat them as PUBLIC. Replace the placeholders below
 * with your real support channels.
 */

/** A single reachable support channel. */
export interface SupportChannel {
  /** Stable machine key, used for tracking and as the @for track expression. */
  readonly id: 'whatsapp' | 'email' | 'viber';
  /** Label for the channel. */
  readonly label: string;
  /** Human-readable value shown to the user (phone number or address). */
  readonly display: string;
  /** href that opens the channel (tel/mailto/app deep link). */
  readonly href: string;
}

/** Support phone line, in E.164 without the leading '+' (what wa.me expects). */
const SUPPORT_PHONE_E164_DIGITS = '15550100000';

/** Support phone line as displayed to the user. */
const SUPPORT_PHONE_DISPLAY = '+1 (555) 010-0000';

/** Support email address. */
const SUPPORT_EMAIL = 'support@example.com';

/** The support channels rendered in the footer, in display order. */
export const SUPPORT_CONTACTS: readonly SupportChannel[] = [
  { id: 'whatsapp', label: 'WhatsApp', display: SUPPORT_PHONE_DISPLAY, href: `https://wa.me/${SUPPORT_PHONE_E164_DIGITS}` },
  { id: 'viber', label: 'Viber', display: SUPPORT_PHONE_DISPLAY, href: `viber://chat?number=%2B${SUPPORT_PHONE_E164_DIGITS}` },
  { id: 'email', label: 'Email', display: SUPPORT_EMAIL, href: `mailto:${SUPPORT_EMAIL}` },
];

/** Name shown next to the support links ("Contact <name>:"). */
export const SUPPORT_CONTACT_NAME = 'the Support Team';
