// D116: no links in a chat that involves a minor. A link is anything a reader could open: a URL with a scheme, a
// `www.` address, or a bare domain with a common top-level domain (example.com, shop.fr/offer). An email address counts,
// because it moves the conversation elsewhere. Decimal numbers ("7.5 km", "1.2") never match.

const SCHEME = /\b(?:https?|ftp):\/\//i;
const WWW = /\bwww\./i;
const EMAIL = /[\w.+-]+@[\w-]+\.[a-z]{2,}/i;
const BARE_DOMAIN =
  /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|fr|io|co|me|info|biz|app|xyz|be|ch|ca|uk|de|es|it|eu|ly|gg|tv|link|shop|store|site|online)\b/i;

/** True when the text holds a link or an email address (D116). */
export function containsLink(text: string): boolean {
  return SCHEME.test(text) || WWW.test(text) || EMAIL.test(text) || BARE_DOMAIN.test(text);
}
