import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';

const COST = 10;

export const hashPin = (pin: string) => bcrypt.hash(pin, COST);
export const verifyPin = (pin: string, hash: string) => bcrypt.compare(pin, hash);

/**
 * Used when a Staff ID doesn't exist, so a wrong ID takes as long to answer as a wrong PIN
 * (otherwise someone could tell which Staff IDs are real by timing the replies).
 */
const dummyHash = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), COST);
export const burnTime = (pin: string) => bcrypt.compare(pin, dummyHash);

const SEQUENCES = '0123456789012345678909876543210987654321';

/** Returns a reason the PIN is not allowed, or null if it is fine. */
export function pinProblem(pin: string): string | null {
  if (!/^\d{6}$/.test(pin)) return 'The PIN must be exactly 6 digits.';
  if (/^(\d)\1{5}$/.test(pin)) return 'The PIN cannot be the same digit six times.';
  if (SEQUENCES.includes(pin)) return 'The PIN cannot be a simple sequence like 123456.';
  return null;
}

/** A random 6-digit temporary PIN for the admin to hand out. */
export function generateTempPin(): string {
  for (;;) {
    const pin = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    if (!pinProblem(pin)) return pin;
  }
}
