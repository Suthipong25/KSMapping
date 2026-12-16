/** True when `email` is in the comma-separated ALLOWED_EMAILS list. An empty or missing list allows nobody. */
export function isAllowed(email: string | undefined, list = process.env.ALLOWED_EMAILS): boolean {
  if (!email || !list) return false;
  const want = email.trim().toLowerCase();
  return list.split(',').some((e) => e.trim().toLowerCase() === want);
}
