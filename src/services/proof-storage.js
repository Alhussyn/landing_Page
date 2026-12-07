const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ALLOWED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const SAFE_KEY_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/i;

/**
 * Detects real image file format solely from binary magic bytes (never trusts client headers).
 */
function detectImageSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 16) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }

  return null;
}

/**
 * Validates and persists a payment proof image inside private non-static storage using a random UUID filename.
 */
function storeProofBuffer(paymentConfig, file) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    const err = new Error('Please attach a valid screenshot file before submitting.');
    err.status = 400;
    throw err;
  }

  if (file.buffer.length > paymentConfig.maxProofBytes) {
    const maxMb = Math.round((paymentConfig.maxProofBytes / (1024 * 1024)) * 10) / 10;
    const err = new Error(`Screenshot file exceeds the ${maxMb} MB maximum size limit.`);
    err.status = 400;
    throw err;
  }

  const ext = path.extname(String(file.originalname || '')).toLowerCase();
  if (ext && !ALLOWED_EXTENSIONS.has(ext)) {
    const err = new Error('Unsupported file extension. Only PNG, JPG, JPEG, and WebP screenshots are accepted.');
    err.status = 400;
    throw err;
  }

  const detected = detectImageSignature(file.buffer);
  if (!detected) {
    const err = new Error('Invalid or corrupted image file. Please upload an actual PNG, JPG, or WebP screenshot.');
    err.status = 400;
    throw err;
  }

  const storageDir = path.resolve(paymentConfig.proofStorageDir);
  fs.mkdirSync(storageDir, { recursive: true });

  const fileKey = `${crypto.randomUUID()}.${detected.ext}`;
  const targetPath = path.resolve(storageDir, fileKey);
  if (!targetPath.startsWith(storageDir + path.sep)) {
    throw new Error('Unsafe storage path blocked.');
  }

  fs.writeFileSync(targetPath, file.buffer, { flag: 'wx' });

  return {
    fileKey,
    mime: detected.mime,
    size: file.buffer.length
  };
}

/**
 * Reads a stored payment proof securely by its opaque server-generated key.
 */
function readProofBuffer(paymentConfig, fileKey) {
  if (!fileKey || !SAFE_KEY_RE.test(String(fileKey))) {
    return null;
  }
  const storageDir = path.resolve(paymentConfig.proofStorageDir);
  const targetPath = path.resolve(storageDir, String(fileKey));
  if (!targetPath.startsWith(storageDir + path.sep)) {
    return null;
  }
  if (!fs.existsSync(targetPath)) {
    return null;
  }
  return fs.readFileSync(targetPath);
}

/**
 * Deletes a stored proof file safely (used for cleanup/rollback when DB updates fail).
 */
function deleteProofFile(paymentConfig, fileKey) {
  if (!fileKey || !SAFE_KEY_RE.test(String(fileKey))) return;
  const storageDir = path.resolve(paymentConfig.proofStorageDir);
  const targetPath = path.resolve(storageDir, String(fileKey));
  if (targetPath.startsWith(storageDir + path.sep) && fs.existsSync(targetPath)) {
    fs.unlinkSync(targetPath);
  }
}

module.exports = {
  detectImageSignature,
  storeProofBuffer,
  readProofBuffer,
  deleteProofFile
};
