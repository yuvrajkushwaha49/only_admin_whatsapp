import fs from 'fs';
import path from 'path';
import { executeQuery, isUsingFallback, getMemoryStore } from '../../database/db.js';
import { MetaCloudApiClient } from '../whatsapp/metaClient.js';
import { decryptToken } from '../../utils/crypto.js';
import logger from '../../utils/logger.js';

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/3gpp': '.3gp',
  'audio/ogg': '.ogg',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/amr': '.amr',
  'application/pdf': '.pdf'
};

function resolveExtension(mimeType = '', filename = '') {
  const cleanMime = String(mimeType || '').split(';')[0].trim().toLowerCase();
  if (MIME_TO_EXT[cleanMime]) return MIME_TO_EXT[cleanMime];
  const extFromName = path.extname(String(filename || '')).trim();
  if (extFromName && extFromName.length <= 6) return extFromName.toLowerCase();
  return '.bin';
}

function getInboxUploadsDir() {
  const dir = path.resolve(process.cwd(), 'uploads', 'inbox');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export async function resolveAndCacheInboundMediaUrl({
  businessId,
  accountId = null,
  mediaId,
  mimeType = '',
  filename = ''
}) {
  if (!mediaId) return null;
  const bId = Number(businessId) || 1;
  const safeMediaId = String(mediaId).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeMediaId) return null;

  const dir = getInboxUploadsDir();
  const prefix = `${bId}_${safeMediaId}`;
  try {
    const existing = fs.readdirSync(dir).find((f) => f.startsWith(`${prefix}.`));
    if (existing) {
      return `/api/uploads/inbox/${encodeURIComponent(existing)}`;
    }
  } catch (_) {}

  let account = null;
  if (isUsingFallback()) {
    const store = getMemoryStore();
    account = (store.whatsapp_accounts || []).find(
      (a) => Number(a.business_id) === bId && (!accountId || Number(a.id) === Number(accountId))
    );
  } else {
    const sql = accountId
      ? 'SELECT id, phone_number_id, waba_id, access_token_encrypted FROM whatsapp_accounts WHERE id = ? AND business_id = ? LIMIT 1'
      : 'SELECT id, phone_number_id, waba_id, access_token_encrypted FROM whatsapp_accounts WHERE business_id = ? ORDER BY is_primary DESC, id ASC LIMIT 1';
    const rows = await executeQuery(sql, accountId ? [accountId, bId] : [bId]);
    account = rows?.[0] || null;
  }

  let token = account ? decryptToken(account.access_token_encrypted) : null;
  if (!token || typeof token !== 'string') {
    token = process.env.META_ACCESS_TOKEN || process.env.WHATSAPP_TOKEN || null;
  }

  const client = new MetaCloudApiClient(
    token,
    account?.phone_number_id || null,
    account?.waba_id || null
  );

  const downloaded = await client.downloadMediaToBuffer(mediaId);
  if (!downloaded) return null;
  if (downloaded.mockUrl) return downloaded.mockUrl;
  if (!downloaded.buffer || downloaded.buffer.length === 0) return null;

  const ext = resolveExtension(downloaded.mimeType || mimeType, filename);
  const outName = `${prefix}${ext}`;
  const outPath = path.join(dir, outName);

  try {
    fs.writeFileSync(outPath, downloaded.buffer);
    return `/api/uploads/inbox/${encodeURIComponent(outName)}`;
  } catch (err) {
    logger.warn(`[InboundMedia] Failed to write media file ${outPath}: ${err.message}`);
    return null;
  }
}

export default { resolveAndCacheInboundMediaUrl };
