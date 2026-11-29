import fs from 'fs';
import path from 'path';
import logger from '../../utils/logger.js';

const META_API_VERSION = process.env.WHATSAPP_API_VERSION || 'v21.0';
const META_BASE_URL = `https://graph.facebook.com/${META_API_VERSION}`;

const EXT_META = {
  '.jpg': { mimeType: 'image/jpeg', format: 'IMAGE' },
  '.jpeg': { mimeType: 'image/jpeg', format: 'IMAGE' },
  '.png': { mimeType: 'image/png', format: 'IMAGE' },
  '.mp4': { mimeType: 'video/mp4', format: 'VIDEO' },
  '.pdf': { mimeType: 'application/pdf', format: 'DOCUMENT' }
};

/**
 * Candidate server directories where uploaded template media files are stored.
 */
export function getTemplatesUploadDirs() {
  const candidates = [
    path.resolve(process.cwd(), 'uploads', 'templates'),
    path.resolve(process.cwd(), 'backend', 'uploads', 'templates'),
    path.resolve(process.cwd(), '..', 'uploads', 'templates'),
    path.resolve('/var/www/campaignflow/backend/uploads/templates'),
    path.resolve('/var/www/campaignflow/uploads/templates')
  ];
  return Array.from(new Set(candidates));
}

/**
 * Resolve a server-stored media URL/path (e.g. /api/uploads/templates/foo.jpg) to an existing local disk file.
 */
export function resolveLocalTemplateMediaPath(mediaRef) {
  if (!mediaRef || typeof mediaRef !== 'string') return null;

  const cleanRef = mediaRef.split('?')[0].split('#')[0].trim();
  const match = cleanRef.match(/(?:\/api)?\/uploads\/templates\/([^/\\]+)$/i);
  if (!match || !match[1]) return null;

  const filename = path.basename(decodeURIComponent(match[1]));
  if (!filename || filename === '.' || filename === '..') return null;

  const ext = path.extname(filename).toLowerCase();
  const meta = EXT_META[ext] || { mimeType: 'application/octet-stream', format: 'DOCUMENT' };

  for (const dir of getTemplatesUploadDirs()) {
    const candidate = path.join(dir, filename);
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return {
        filePath: candidate,
        filename,
        mimeType: meta.mimeType,
        format: meta.format
      };
    }
  }

  return null;
}

/**
 * List media files already stored on the server in uploads/templates, sorted newest first.
 */
export function listStoredTemplateMedia(formatFilter = null) {
  const normalizedFilter = formatFilter ? String(formatFilter).trim().toUpperCase() : null;
  const byName = new Map();

  for (const dir of getTemplatesUploadDirs()) {
    if (!fs.existsSync(dir)) continue;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (_) {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      const meta = EXT_META[ext];
      if (!meta) continue;
      if (normalizedFilter && meta.format !== normalizedFilter) continue;
      if (byName.has(entry.name)) continue;

      try {
        const stats = fs.statSync(path.join(dir, entry.name));
        byName.set(entry.name, {
          filename: entry.name,
          url: `/api/uploads/templates/${encodeURIComponent(entry.name)}`,
          format: meta.format,
          mimeType: meta.mimeType,
          size: stats.size,
          uploadedAt: stats.mtime.toISOString(),
          mtimeMs: stats.mtimeMs
        });
      } catch (_) {}
    }
  }

  return Array.from(byName.values())
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .map(({ mtimeMs, ...item }) => item);
}

/**
 * Upload a server-stored file directly to Meta WhatsApp Media API (`/{phoneNumberId}/media`)
 * so sending works even from raw IP or localhost without Meta fetching our server URL.
 */
export async function uploadLocalFileToMetaMedia(client, filePath, mimeType, filename) {
  if (!client || client.isMock) {
    return `mock_media_${Date.now()}`;
  }
  if (!client.accessToken || !client.phoneNumberId) {
    throw new Error('Missing Meta client credentials for media upload');
  }

  const buffer = fs.readFileSync(filePath);
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', mimeType);
  form.append('file', new Blob([buffer], { type: mimeType }), filename || path.basename(filePath));

  const res = await fetch(`${META_BASE_URL}/${client.phoneNumberId}/media`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${client.accessToken}`
    },
    body: form,
    signal: AbortSignal.timeout(60000)
  });

  const data = await res.json();
  if (!res.ok || !data?.id) {
    const errMsg = data?.error?.error_user_msg || data?.error?.message || 'Failed to upload media file to Meta';
    throw new Error(errMsg);
  }

  logger.info(`[TemplateMediaHelper] Uploaded "${filename || path.basename(filePath)}" to Meta Media API -> id: ${data.id}`);
  return data.id;
}

/**
 * Build a Meta media parameter object (`{ id }` for server-stored files uploaded to Meta,
 * or `{ link }` for public HTTP/HTTPS URLs) with optional in-memory caching per campaign batch.
 */
export async function resolveSendMediaObject({
  client,
  format,
  mediaRef,
  cache = null,
  cacheKey = null,
  fallbackUrl = null
}) {
  const normalizedFormat = String(format || 'IMAGE').toLowerCase();
  const key = cacheKey || `${client?.phoneNumberId || 'default'}:${normalizedFormat}:${mediaRef || ''}`;

  if (cache && cache.has(key)) {
    return cache.get(key);
  }

  const cleanRef = typeof mediaRef === 'string' ? mediaRef.trim() : '';
  const localFile = resolveLocalTemplateMediaPath(cleanRef);

  if (localFile) {
    try {
      const mediaId = await uploadLocalFileToMetaMedia(client, localFile.filePath, localFile.mimeType, localFile.filename);
      const param = { id: mediaId };
      if (cache) cache.set(key, param);
      return param;
    } catch (uploadErr) {
      logger.warn(`[TemplateMediaHelper] Meta /media upload failed for "${localFile.filename}", checking public URL fallback: ${uploadErr.message}`);
      const publicBase = (process.env.PUBLIC_URL || process.env.FRONTEND_URL || '').replace(/\/+$/, '');
      if (/^https?:\/\//i.test(cleanRef)) {
        const param = { link: cleanRef };
        if (cache) cache.set(key, param);
        return param;
      }
      if (publicBase && !publicBase.includes('localhost') && !publicBase.includes('127.0.0.1')) {
        const param = { link: `${publicBase}/api/uploads/templates/${encodeURIComponent(localFile.filename)}` };
        if (cache) cache.set(key, param);
        return param;
      }
      throw uploadErr;
    }
  }

  let linkUrl = cleanRef;
  if (linkUrl && linkUrl.includes('aiveexa.com/uploads/')) {
    linkUrl = linkUrl.replace('aiveexa.com/uploads/', 'aiveexa.com/api/uploads/');
  }

  if (/^https?:\/\//i.test(linkUrl) && !linkUrl.includes('ForBiggerBlazes')) {
    const param = { link: linkUrl };
    if (cache) cache.set(key, param);
    return param;
  }

  if (fallbackUrl) {
    const param = { link: fallbackUrl };
    if (cache) cache.set(key, param);
    return param;
  }

  return null;
}

export function getDefaultFallbackMediaUrl(format) {
  const f = String(format || '').toLowerCase();
  if (f === 'video') return 'https://aiveexa.com/api/uploads/templates/arlak_pharma_15mb.mp4';
  if (f === 'image') return 'https://images.unsplash.com/photo-1579208575657-c595a05383b7?w=800';
  if (f === 'document') return 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf';
  return null;
}
