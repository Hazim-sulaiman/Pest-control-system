// =============================================================================
// Hash Utilities — apps/api/src/lib/hash.ts
//
// Two distinct hashing concerns live here:
//
// 1. PASSWORD HASHING — bcrypt (slow, adaptive, designed for passwords)
//    bcrypt's cost factor (rounds) makes brute-forcing impractical.
//    NEVER use SHA-256 or MD5 for passwords.
//
// 2. TOKEN HASHING — SHA-256 (fast, for opaque refresh tokens)
//    The raw 64-char token is sent to the browser in an httpOnly cookie.
//    Only the SHA-256 hash is stored in the database.
//    Even if the DB is compromised, attackers get hashes they cannot reverse.
//    SHA-256 is fine here because the raw token has 256 bits of entropy —
//    there is nothing to brute-force.
// =============================================================================

import bcrypt from 'bcryptjs'
import crypto  from 'node:crypto'

// ── Constants ─────────────────────────────────────────────────────────────────

// 12 rounds ≈ 250ms per hash on a modern CPU.
// OWASP recommends ≥ 10 rounds; 12 balances security and login latency.
const BCRYPT_ROUNDS = 12

// ── Lazy dummy hash for timing-safe comparisons ───────────────────────────────
// When a login attempt uses an email that does not exist, we still run
// bcrypt.compare against this dummy hash. This ensures the response time
// is the same whether the email exists or not, preventing attackers from
// discovering valid email addresses by measuring response timing.
//
// Lazy-initialised on first use: generated once asynchronously so it does
// not block the event loop at startup.
let _dummyHash: string | undefined

async function getDummyHash(): Promise<string> {
  if (!_dummyHash) {
    _dummyHash = await bcrypt.hash('__cts_timing_safety_dummy__', BCRYPT_ROUNDS)
  }
  return _dummyHash
}


// =============================================================================
// Password hashing (bcrypt)
// =============================================================================

/**
 * Hash a plain-text password using bcrypt.
 * Store the result in users.password_hash — never store the plain password.
 */
export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS)
}

/**
 * Compare a plain-text password against a stored bcrypt hash.
 * Returns true if they match.
 *
 * Always provide storedHash — even when the user was not found, pass null
 * and the function will still run bcrypt against a dummy hash to prevent
 * timing-based email enumeration.
 */
export async function verifyPassword(
  plain:      string,
  storedHash: string | null,
): Promise<boolean> {
  const hashToCompare = storedHash ?? (await getDummyHash())
  const matches = await bcrypt.compare(plain, hashToCompare)
  // Even if the hash matched the dummy, we must return false when the user
  // was not found (storedHash is null).
  return storedHash !== null && matches
}


// =============================================================================
// Token hashing (SHA-256) — for refresh tokens
// =============================================================================

/**
 * Generate a cryptographically random 64-character hex token.
 * This is the raw value sent to the browser in an httpOnly cookie.
 * It is NEVER stored in the database.
 */
export function generateRawToken(): string {
  return crypto.randomBytes(32).toString('hex')  // 32 bytes = 64 hex chars
}

/**
 * Hash a raw token with SHA-256.
 * This is what is stored in refresh_tokens.token_hash.
 * To look up a token: hash the cookie value and query by hash.
 */
export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex')
}
