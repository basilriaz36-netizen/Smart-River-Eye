/**
 * Client-side Pakistani E.164 phone normalisation (mirrors backend/services/alert_dispatch.py).
 * Accepts 03XX..., +92 3XX..., 0092..., 923XX..., 3XX..., +9203XX..., and valid ITU-T E.164.
 */

const STRIP_RE = /[\s\-.()]+/g;
const PK_E164_RE = /^\+923\d{9}$/;
const GENERIC_E164_RE = /^\+[1-9]\d{7,14}$/;

export function normalizePkPhone(
  raw: string,
): { ok: true; e164: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "Enter a mobile number (e.g. 0300 1234567)" };
  }

  let cleaned = trimmed.replace(STRIP_RE, "");
  if (cleaned.startsWith("00")) {
    cleaned = "+" + cleaned.slice(2);
  }

  if (cleaned.startsWith("+920") && cleaned.length === 14) {
    cleaned = "+92" + cleaned.slice(4);
  } else if (cleaned.startsWith("03") && cleaned.length === 11 && /^\d+$/.test(cleaned)) {
    cleaned = "+92" + cleaned.slice(1);
  } else if (cleaned.startsWith("923") && cleaned.length === 12 && /^\d+$/.test(cleaned)) {
    cleaned = "+" + cleaned;
  } else if (cleaned.startsWith("3") && cleaned.length === 10 && /^\d+$/.test(cleaned)) {
    cleaned = "+92" + cleaned;
  }

  if (cleaned.startsWith("+92")) {
    if (!PK_E164_RE.test(cleaned)) {
      return {
        ok: false,
        error: "Pakistani mobile numbers must have 10 digits after +92 starting with 3 (e.g. 0300 1234567)",
      };
    }
    return { ok: true, e164: cleaned };
  }

  if (!GENERIC_E164_RE.test(cleaned)) {
    return {
      ok: false,
      error: "Enter a Pakistani mobile (03XX XXXXXXX) or international E.164 (+country...)",
    };
  }
  return { ok: true, e164: cleaned };
}
