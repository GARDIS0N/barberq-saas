/**
 * Kenyan phone number normalization into strict E.164 (+254XXXXXXXXX) format.
 * Supports Safaricom, Airtel, Telkom mobile ranges (07xx and 01xx):
 * - 0712 345 678  -> +254712345678
 * - 0110 123 456  -> +254110123456
 * - 712345678     -> +254712345678
 * - 254712345678  -> +254712345678
 * - +254712345678 -> +254712345678
 */
export function normalizeKenyanPhone(input: string): string {
  const cleaned = input.replace(/[\s\-().]/g, "").trim();

  if (!cleaned) {
    throw new Error("Phone number is required");
  }

  let digits = cleaned.startsWith("+") ? cleaned.slice(1) : cleaned;

  if (!/^\d+$/.test(digits)) {
    throw new Error("Phone number must contain only digits");
  }

  if (digits.startsWith("0") && digits.length === 10) {
    digits = `254${digits.slice(1)}`;
  } else if (digits.length === 9 && (digits.startsWith("7") || digits.startsWith("1"))) {
    digits = `254${digits}`;
  } else if (digits.startsWith("2540") && digits.length === 13) {
    digits = `254${digits.slice(4)}`;
  }

  if (!/^254(7|1)\d{8}$/.test(digits)) {
    throw new Error(
      "Enter a valid Kenyan mobile number (e.g. 0712 345 678 or +254712345678)"
    );
  }

  return `+${digits}`;
}

export function isValidKenyanPhone(input: string): boolean {
  try {
    normalizeKenyanPhone(input);
    return true;
  } catch {
    return false;
  }
}

export function formatMpesaPhone(input: string): string {
  // Daraja STK Push expects 2547XXXXXXXX without leading '+'
  return normalizeKenyanPhone(input).slice(1);
}

export function maskPhone(e164: string): string {
  if (e164.length < 8) return "***";
  return `${e164.slice(0, 6)}***${e164.slice(-3)}`;
}
