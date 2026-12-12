import crypto from 'crypto'

const ENCRYPTION_VERSION = 'v1'
const IV_LENGTH = 12 // 96-bit nonce recommended for AES-GCM
const ALGORITHM = 'aes-256-gcm'
const DEV_FALLBACK_SECRET = 'triples-erp-dev-only-google-token-secret-do-not-use-in-prod'

function getEncryptionKey(): Buffer {
  const configured = process.env.GOOGLE_TOKEN_ENCRYPTION_SECRET?.trim()
  if (configured && configured.length > 0) {
    return crypto.createHash('sha256').update(configured).digest()
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'GOOGLE_TOKEN_ENCRYPTION_SECRET must be set in production to encrypt/decrypt Google OAuth tokens.'
    )
  }

  return crypto.createHash('sha256').update(DEV_FALLBACK_SECRET).digest()
}

/**
 * Encrypts a sensitive string (e.g., OAuth access/refresh token) using AES-256-GCM.
 * Returns a versioned envelope: `v1:<iv>:<authTag>:<ciphertext>` (base64url encoded).
 */
export function encryptToken(plaintext: string): string {
  if (!plaintext) {
    throw new Error('Cannot encrypt an empty token')
  }
  const key = getEncryptionKey()
  const iv = crypto.randomBytes(IV_LENGTH)
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv)

  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()

  return [
    ENCRYPTION_VERSION,
    iv.toString('base64url'),
    authTag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join(':')
}

/**
 * Decrypts a versioned AES-256-GCM token envelope back into plaintext.
 * Throws if the payload is malformed or tampered with.
 */
export function decryptToken(payload: string): string {
  if (!payload || typeof payload !== 'string') {
    throw new Error('Invalid encrypted token payload')
  }

  const parts = payload.split(':')
  if (parts.length !== 4 || parts[0] !== ENCRYPTION_VERSION) {
    throw new Error('Unsupported or malformed encrypted token format')
  }

  const [, ivB64, authTagB64, ciphertextB64] = parts
  const iv = Buffer.from(ivB64, 'base64url')
  const authTag = Buffer.from(authTagB64, 'base64url')
  const ciphertext = Buffer.from(ciphertextB64, 'base64url')

  if (iv.length !== IV_LENGTH) {
    throw new Error('Invalid IV length in encrypted token')
  }

  const key = getEncryptionKey()
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv)
  decipher.setAuthTag(authTag)

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()])
  return decrypted.toString('utf8')
}

/**
 * Creates an HMAC-SHA256 signed OAuth CSRF state parameter bound to the user ID and nonce.
 */
export function signOAuthState(userId: string): { state: string; nonce: string } {
  const nonce = crypto.randomBytes(24).toString('base64url')
  const timestamp = Date.now().toString()
  const payload = `${userId}.${nonce}.${timestamp}`
  const sig = crypto
    .createHmac('sha256', getEncryptionKey())
    .update(payload)
    .digest('base64url')

  return {
    state: `${payload}.${sig}`,
    nonce,
  }
}

/**
 * Verifies an HMAC-SHA256 signed OAuth CSRF state parameter.
 * Enforces user binding, nonce match, and 15-minute max age.
 */
export function verifyOAuthState(
  state: string | null | undefined,
  expectedUserId: string,
  expectedNonce: string | null | undefined,
  maxAgeMs: number = 15 * 60 * 1000
): boolean {
  if (!state || !expectedNonce) return false
  const parts = state.split('.')
  if (parts.length !== 4) return false

  const [userId, nonce, timestampStr, providedSig] = parts
  if (userId !== expectedUserId || nonce !== expectedNonce) return false

  const timestamp = Number(timestampStr)
  if (!Number.isFinite(timestamp) || Date.now() - timestamp > maxAgeMs || timestamp > Date.now() + 60_000) {
    return false
  }

  const payload = `${userId}.${nonce}.${timestampStr}`
  const expectedSig = crypto
    .createHmac('sha256', getEncryptionKey())
    .update(payload)
    .digest('base64url')

  const a = Buffer.from(providedSig)
  const b = Buffer.from(expectedSig)
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}
