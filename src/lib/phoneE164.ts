/** A phone sign-in number has to include the country code. */

export function phoneE164(raw: string): string | null {
  const compact = raw.trim().replace(/[\s().-]/g, "");
  if (!/^\+\d{8,15}$/.test(compact)) return null;
  return compact;
}
