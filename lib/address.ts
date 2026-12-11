const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** Byte length of a base58 string once decoded, or null if it has a non-base58 character. */
function decodedByteLength(value: string): number | null {
  const bytes: number[] = [];
  for (const char of value) {
    let carry = BASE58_ALPHABET.indexOf(char);
    if (carry < 0) return null;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  // Each leading "1" is a leading zero byte.
  let leadingZeros = 0;
  while (leadingZeros < value.length && value[leadingZeros] === "1") leadingZeros++;
  return leadingZeros + bytes.length;
}

/**
 * True only for a base58 string that decodes to exactly 32 bytes, the size of a
 * Solana public key. A matching character count alone is not enough: for example
 * 33 ones pass the pattern but decode to 33 bytes, and `new PublicKey` rejects them.
 */
export function isSolanaAddress(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!BASE58.test(trimmed)) return false;
  return decodedByteLength(trimmed) === 32;
}

export function readAddress(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return isSolanaAddress(trimmed) ? trimmed : null;
}
