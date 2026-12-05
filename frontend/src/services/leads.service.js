import api from './api';

export function formatLeadDateTime(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

export function formatLeadPhoneDisplay(phone) {
  const raw = String(phone || '').trim();
  if (!raw) return '—';
  if (raw.startsWith('+91') && raw.length === 13) return raw.slice(3);
  return raw;
}

export function buildInboxUrlForLead(lead) {
  const params = new URLSearchParams();
  if (lead?.contact_id) params.set('contactId', String(lead.contact_id));
  if (lead?.phone) params.set('phone', String(lead.phone));
  if (lead?.name) params.set('name', String(lead.name));
  return `/inbox?${params.toString()}`;
}

export function buildWhatsAppWebUrl(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return 'https://web.whatsapp.com/';
  const fullDigits = digits.length === 10 ? `91${digits}` : digits;
  return `https://web.whatsapp.com/send?phone=${fullDigits}`;
}

export async function fetchTeamAgents() {
  try {
    const res = await api.get('/users');
    const raw = res.data?.data;
    if (Array.isArray(raw)) return raw;
    if (Array.isArray(raw?.users)) return raw.users;
    return [];
  } catch (_) {
    return [];
  }
}

export default {
  list: (params) => api.get('/leads', { params }),
  importBulk: (leads) => api.post('/leads/import', { leads }),
  exportCsv: (params) => api.get('/leads/export', { params, responseType: 'blob' }),
  get: (id) => api.get(`/leads/${id}`),
  lookup: (params) => api.get('/leads/lookup', { params }),
  upsertFromInbox: (data) => api.post('/leads/upsert-from-inbox', data),
  create: (data) => api.post('/leads', data),
  update: (id, data) => api.patch(`/leads/${id}`, data),
  addFollowUp: (id, data) => api.post(`/leads/${id}/follow-ups`, data),
  remove: (id) => api.delete(`/leads/${id}`),
  listCaptureKeywords: () => api.get('/leads/capture-keywords'),
  createCaptureKeyword: (data) => api.post('/leads/capture-keywords', data),
  updateCaptureKeyword: (kwId, data) => api.patch(`/leads/capture-keywords/${kwId}`, data),
  deleteCaptureKeyword: (kwId) => api.delete(`/leads/capture-keywords/${kwId}`),
  updateCaptureSettings: (data) => api.put('/leads/capture-keywords/settings', data),
  listMeta: () => api.get('/leads/meta'),
  createMeta: (data) => api.post('/leads/meta', data),
  deleteMeta: (metaId) => api.delete(`/leads/meta/${metaId}`)
};
