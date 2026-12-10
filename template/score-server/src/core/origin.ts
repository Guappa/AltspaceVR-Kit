// Browsers compare a page's origin with Access-Control-Allow-Origin byte for byte, so the setting must already be one.
export function exactOrigin(value: string | undefined): string | null {
  if (!value) return null;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  const local = parsed.protocol === "http:" && parsed.hostname === "localhost";
  return (parsed.protocol === "https:" || local) && parsed.origin === value ? value : null;
}
