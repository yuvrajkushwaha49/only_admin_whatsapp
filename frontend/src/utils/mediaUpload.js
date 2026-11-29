import api from '../services/api';

export const MEDIA_EXT_FORMAT = {
  jpg: 'IMAGE',
  jpeg: 'IMAGE',
  png: 'IMAGE',
  mp4: 'VIDEO',
  pdf: 'DOCUMENT'
};

export function formatMediaSize(bytes) {
  if (!bytes || isNaN(bytes)) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function resolveMediaPreviewUrl(url) {
  if (!url || typeof url !== 'string') return '';
  if (url.startsWith('/uploads/')) return `/api${url}`;
  return url;
}

export function validateMediaFile(file, expectedFormat = null) {
  const ext = (file?.name?.split('.').pop() || '').toLowerCase();
  const detectedFormat = MEDIA_EXT_FORMAT[ext];
  const sizeMB = (file?.size || 0) / (1024 * 1024);

  if (!detectedFormat) {
    return { valid: false, error: 'Unsupported format. Allowed: .jpg, .jpeg, .png, .mp4, .pdf' };
  }
  if (expectedFormat && detectedFormat !== expectedFormat) {
    return { valid: false, error: `Please select a valid ${expectedFormat.toLowerCase()} file.` };
  }

  const maxMB = detectedFormat === 'IMAGE' ? 5 : detectedFormat === 'VIDEO' ? 16 : 100;
  if (sizeMB > maxMB) {
    return {
      valid: false,
      error: `${detectedFormat} size (${sizeMB.toFixed(1)} MB) exceeds ${maxMB} MB limit.`
    };
  }

  return { valid: true, format: detectedFormat, ext };
}

/**
 * Upload a media file to the backend in 800KB chunks (avoids Nginx 413 limits)
 * and store permanently under server uploads/templates.
 */
export async function uploadMediaInChunks(file, { onProgress } = {}) {
  const CHUNK_SIZE = 800 * 1024;
  const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE));
  const uploadId = `up_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  let resultData = null;

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
    const start = chunkIndex * CHUNK_SIZE;
    const end = Math.min(start + CHUNK_SIZE, file.size);
    const formData = new FormData();
    formData.append('uploadId', uploadId);
    formData.append('chunkIndex', String(chunkIndex));
    formData.append('totalChunks', String(totalChunks));
    formData.append('originalName', file.name);
    formData.append('file', file.slice(start, end), `chunk_${chunkIndex}`);

    const res = await api.post('/whatsapp/templates/upload-chunk', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });

    if (onProgress) {
      onProgress(Math.round(((chunkIndex + 1) / totalChunks) * 100));
    }
    if (res.data?.completed && res.data.data?.url) {
      resultData = res.data.data;
    }
  }

  if (!resultData?.url) {
    throw new Error('Upload finished without receiving stored server URL.');
  }

  return resultData;
}
