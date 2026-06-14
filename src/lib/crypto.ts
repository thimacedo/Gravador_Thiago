import { createCipheriv, createDecipheriv, randomBytes } from 'crypto'

/**
 * 32-byte hex key. In production, set ENCRYPTION_KEY env var:
 *   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
 */
function getKey(): Buffer {
  const hex = process.env.ENCRYPTION_KEY
  if (hex && hex.length === 64) {
    return Buffer.from(hex, 'hex')
  }
  // Deterministic fallback for dev only — never use in production
  return Buffer.from('dev_fallback_key_32bytes_padded!!', 'utf8')
}

export function encryptPassword(plain: string): string {
  const key = getKey()
  const iv = randomBytes(16)
  const cipher = createCipheriv('aes-256-cbc', key, iv)
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return iv.toString('hex') + ':' + encrypted.toString('hex')
}

export function decryptPassword(encrypted: string): string {
  const key = getKey()
  const [ivHex, dataHex] = encrypted.split(':')
  if (!ivHex || !dataHex) throw new Error('Invalid encrypted password format')
  const decipher = createDecipheriv('aes-256-cbc', key, Buffer.from(ivHex, 'hex'))
  return Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]).toString('utf8')
}
