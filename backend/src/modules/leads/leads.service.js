import { executeQuery, isUsingFallback, getMemoryStore, saveMemoryStore } from '../../database/db.js';
import { encodeHashId, decodeHashId } from '../../utils/hashId.js';
import { normalizePhone } from '../../utils/phone.js';

export const LEAD_STATUS_OPTIONS_LABELS = {
  new_lead: 'New Lead',
  followup: 'Followup',
  converted: 'Converted',
  not_interested: 'Not Interested',
  dead_lead: 'Dead Lead',
  callback_requested: 'Callback Requested',
  grey_lead: 'Grey Lead',
  contacted: 'Contacted',
  qualified: 'Qualified',
  lost: 'Lost'
};

export const LEAD_STATUS_LABELS = LEAD_STATUS_OPTIONS_LABELS;

let tablesEnsured = false;
let ensurePromise = null;

async function ensureLeadsTables() {
  if (isUsingFallback() || tablesEnsured) return;
  if (ensurePromise) return ensurePromise;

  ensurePromise = (async () => {
    await executeQuery(`
      CREATE TABLE IF NOT EXISTS leads (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        business_id BIGINT UNSIGNED NOT NULL,
        contact_id BIGINT UNSIGNED NULL,
        name VARCHAR(255) NOT NULL,
        phone VARCHAR(30) NOT NULL,
        email VARCHAR(255) NULL,
        state VARCHAR(120) NULL,
        district VARCHAR(120) NULL,
        source VARCHAR(100) NOT NULL DEFAULT 'Manual',
        status VARCHAR(60) NOT NULL DEFAULT 'new_lead',
        campaign_name VARCHAR(255) NULL,
        company_name VARCHAR(255) NULL,
        dl_number VARCHAR(120) NULL,
        gst_number VARCHAR(30) NULL,
        assigned_to BIGINT UNSIGNED NULL,
        added_by VARCHAR(150) NULL,
        next_follow_up_at DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_leads_business_status (business_id, status),
        INDEX idx_leads_business_source (business_id, source),
        INDEX idx_leads_business_assigned (business_id, assigned_to),
        INDEX idx_leads_business_phone (business_id, phone),
        INDEX idx_leads_created (business_id, created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await executeQuery(`
      CREATE TABLE IF NOT EXISTS lead_activities (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        lead_id BIGINT UNSIGNED NOT NULL,
        business_id BIGINT UNSIGNED NOT NULL,
        activity_type VARCHAR(60) NOT NULL DEFAULT 'note',
        title VARCHAR(255) NOT NULL,
        description TEXT NULL,
        actor_name VARCHAR(150) NULL,
        next_follow_up_at DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_lead_activities_lead (lead_id, created_at),
        INDEX idx_lead_activities_business (business_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    tablesEnsured = true;
  })().finally(() => {
    ensurePromise = null;
  });

  return ensurePromise;
}

function resolveLeadId(rawId) {
  if (!rawId) return null;
  const str = String(rawId).trim();
  if (/^\d+$/.test(str)) return Number(str);
  return decodeHashId(str);
}

function parseSqlDateTime(val) {
  if (!val) return null;
  const d = new Date(val);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

function formatLeadRecord(row, usersMap = {}) {
  if (!row) return null;
  const assignedId = row.assigned_to ? Number(row.assigned_to) : null;
  return {
    ...row,
    id: Number(row.id),
    business_id: Number(row.business_id),
    contact_id: row.contact_id ? Number(row.contact_id) : null,
    assigned_to: assignedId,
    assigned_to_name: row.assigned_to_name || (assignedId ? usersMap[assignedId] || null : null),
    hash_id: encodeHashId(row.id)
  };
}

async function findOrCreateLinkedContact(businessId, { name, phone, email, companyName, state, district }) {
  const numBusinessId = Number(businessId);
  const fullName = String(name || '').trim();
  const parts = fullName.split(/\s+/);
  const firstName = parts[0] || fullName;
  const lastName = parts.slice(1).join(' ') || null;
  const notesText = [
    companyName ? `Company: ${companyName}` : null,
    district || state ? `Location: ${[district, state].filter(Boolean).join(', ')}` : null
  ].filter(Boolean).join(' | ') || null;

  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.contacts) store.contacts = [];
    let existing = store.contacts.find(
      (c) => Number(c.business_id) === numBusinessId && c.phone === phone
    );
    if (!existing) {
      const nextId = Math.max(0, ...store.contacts.map((c) => Number(c.id) || 0)) + 1;
      existing = {
        id: nextId,
        business_id: numBusinessId,
        name: fullName,
        first_name: firstName,
        last_name: lastName,
        phone,
        email: email || null,
        source: 'lead_manager',
        status: 'active',
        is_opted_in: 1,
        notes: notesText,
        created_at: new Date(),
        updated_at: new Date()
      };
      store.contacts.push(existing);
      saveMemoryStore();
    }
    return existing.id;
  }

  const rows = await executeQuery(
    'SELECT id FROM contacts WHERE business_id = ? AND phone = ? LIMIT 1',
    [numBusinessId, phone]
  );
  if (rows?.[0]?.id) {
    return Number(rows[0].id);
  }

  const insertRes = await executeQuery(
    `INSERT INTO contacts (business_id, name, first_name, last_name, phone, email, source, status, is_opted_in, notes)
     VALUES (?, ?, ?, ?, ?, ?, 'lead_manager', 'active', 1, ?)`,
    [numBusinessId, fullName, firstName, lastName, phone, email || null, notesText]
  );
  return Number(insertRes.insertId);
}

async function recordLeadActivity({ leadId, businessId, activityType, title, description = null, actorName = 'System', nextFollowUpAt = null }) {
  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.lead_activities) store.lead_activities = [];
    const nextId = Math.max(0, ...store.lead_activities.map((a) => Number(a.id) || 0)) + 1;
    const item = {
      id: nextId,
      lead_id: Number(leadId),
      business_id: Number(businessId),
      activity_type: activityType,
      title,
      description,
      actor_name: actorName,
      next_follow_up_at: nextFollowUpAt ? new Date(nextFollowUpAt) : null,
      created_at: new Date()
    };
    store.lead_activities.push(item);
    saveMemoryStore();
    return item;
  }

  const sqlNextFollowUp = parseSqlDateTime(nextFollowUpAt);
  const res = await executeQuery(
    `INSERT INTO lead_activities (lead_id, business_id, activity_type, title, description, actor_name, next_follow_up_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [leadId, businessId, activityType, title, description, actorName, sqlNextFollowUp]
  );
  const rows = await executeQuery('SELECT * FROM lead_activities WHERE id = ? LIMIT 1', [res.insertId]);
  return rows?.[0] || null;
}

export async function listLeads(businessId, filters = {}) {
  const numBusinessId = Number(businessId);
  const {
    search = '',
    status = 'all',
    source = 'all',
    campaign = 'all',
    assignedTo = 'all',
    state = 'all',
    district = 'all',
    dateFrom = '',
    dateTo = ''
  } = filters;

  const limit = Math.min(100, Math.max(1, parseInt(filters.limit, 10) || 20));
  const requestedPage = Math.max(1, parseInt(filters.page, 10) || 1);

  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.leads) store.leads = [];
    const usersMap = {};
    (store.users || []).forEach((u) => {
      usersMap[Number(u.id)] = u.name || u.email;
    });

    const allBusinessLeads = store.leads
      .filter((l) => Number(l.business_id) === numBusinessId)
      .map((l) => formatLeadRecord(l, usersMap));

    const stats = computeLeadStats(allBusinessLeads);
    const filtered = applyInMemoryFilters(allBusinessLeads, filters)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(requestedPage, totalPages);
    const offset = (page - 1) * limit;
    const paged = filtered.slice(offset, offset + limit);

    return {
      leads: paged,
      total,
      stats,
      pagination: { total, page, limit, totalPages },
      filtersMeta: extractFiltersMeta(allBusinessLeads)
    };
  }

  await ensureLeadsTables();

  const where = ['l.business_id = ?'];
  const params = [numBusinessId];

  if (search && search.trim()) {
    const q = `%${search.trim()}%`;
    where.push('(l.name LIKE ? OR l.phone LIKE ? OR l.email LIKE ? OR l.company_name LIKE ? OR l.dl_number LIKE ? OR l.gst_number LIKE ?)');
    params.push(q, q, q, q, q, q);
  }
  if (status && status !== 'all') {
    where.push('l.status = ?');
    params.push(status);
  }
  if (source && source !== 'all') {
    where.push('l.source = ?');
    params.push(source);
  }
  if (campaign && campaign !== 'all') {
    where.push('l.campaign_name = ?');
    params.push(campaign);
  }
  if (assignedTo && assignedTo !== 'all') {
    if (assignedTo === 'unassigned') {
      where.push('l.assigned_to IS NULL');
    } else {
      where.push('l.assigned_to = ?');
      params.push(Number(assignedTo));
    }
  }
  if (state && state !== 'all') {
    where.push('l.state = ?');
    params.push(state);
  }
  if (district && district !== 'all') {
    where.push('l.district = ?');
    params.push(district);
  }
  if (dateFrom) {
    where.push('DATE(l.created_at) >= ?');
    params.push(dateFrom);
  }
  if (dateTo) {
    where.push('DATE(l.created_at) <= ?');
    params.push(dateTo);
  }

  const countRows = await executeQuery(
    `SELECT COUNT(*) AS cnt FROM leads l WHERE ${where.join(' AND ')}`,
    params
  );
  const total = Number(countRows?.[0]?.cnt || 0);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(requestedPage, totalPages);
  const offset = (page - 1) * limit;

  const rows = await executeQuery(
    `SELECT l.*, COALESCE(u.name, u.email) AS assigned_to_name
     FROM leads l
     LEFT JOIN users u ON l.assigned_to = u.id
     WHERE ${where.join(' AND ')}
     ORDER BY l.created_at DESC, l.id DESC
     LIMIT ${limit} OFFSET ${offset}`,
    params
  );

  const statsRows = await executeQuery(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN status IN ('new_lead', 'callback_requested', 'followup') THEN 1 ELSE 0 END) AS newOrCallback,
       SUM(CASE WHEN status IN ('qualified', 'converted') THEN 1 ELSE 0 END) AS qualifiedOrConverted,
       SUM(CASE WHEN assigned_to IS NOT NULL THEN 1 ELSE 0 END) AS assigned
     FROM leads WHERE business_id = ?`,
    [numBusinessId]
  );

  const metaRows = await executeQuery(
    `SELECT DISTINCT source, campaign_name, state, district FROM leads WHERE business_id = ?`,
    [numBusinessId]
  );

  const rawStats = statsRows?.[0] || {};
  return {
    leads: rows.map((r) => formatLeadRecord(r)),
    total,
    stats: {
      total: Number(rawStats.total || 0),
      newOrCallback: Number(rawStats.newOrCallback || 0),
      qualifiedOrConverted: Number(rawStats.qualifiedOrConverted || 0),
      assigned: Number(rawStats.assigned || 0)
    },
    pagination: { total, page, limit, totalPages },
    filtersMeta: extractFiltersMeta(metaRows)
  };
}

function computeLeadStats(list) {
  return {
    total: list.length,
    newOrCallback: list.filter((l) => ['new_lead', 'callback_requested', 'followup'].includes(l.status)).length,
    qualifiedOrConverted: list.filter((l) => ['qualified', 'converted'].includes(l.status)).length,
    assigned: list.filter((l) => Boolean(l.assigned_to)).length
  };
}

function applyInMemoryFilters(list, filters) {
  const { search, status, source, campaign, assignedTo, state, district, dateFrom, dateTo } = filters;
  const q = String(search || '').trim().toLowerCase();

  return list.filter((l) => {
    if (q) {
      const hay = [l.name, l.phone, l.email, l.company_name, l.dl_number, l.gst_number]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (status && status !== 'all' && l.status !== status) return false;
    if (source && source !== 'all' && l.source !== source) return false;
    if (campaign && campaign !== 'all' && l.campaign_name !== campaign) return false;
    if (assignedTo && assignedTo !== 'all') {
      if (assignedTo === 'unassigned' && l.assigned_to) return false;
      if (assignedTo !== 'unassigned' && Number(l.assigned_to) !== Number(assignedTo)) return false;
    }
    if (state && state !== 'all' && l.state !== state) return false;
    if (district && district !== 'all' && l.district !== district) return false;
    if (dateFrom) {
      const createdDay = new Date(l.created_at).toISOString().slice(0, 10);
      if (createdDay < dateFrom) return false;
    }
    if (dateTo) {
      const createdDay = new Date(l.created_at).toISOString().slice(0, 10);
      if (createdDay > dateTo) return false;
    }
    return true;
  });
}

function extractFiltersMeta(rows) {
  const campaigns = new Set();
  const states = new Set();
  const districts = new Set();
  const sources = new Set();

  (rows || []).forEach((r) => {
    if (r.campaign_name) campaigns.add(r.campaign_name);
    if (r.state) states.add(r.state);
    if (r.district) districts.add(r.district);
    if (r.source) sources.add(r.source);
  });

  return {
    campaigns: Array.from(campaigns).sort(),
    states: Array.from(states).sort(),
    districts: Array.from(districts).sort(),
    sources: Array.from(sources).sort()
  };
}

export async function getLeadById(businessId, rawId) {
  const numBusinessId = Number(businessId);
  const leadId = resolveLeadId(rawId);
  if (!leadId) {
    const err = new Error('Lead not found');
    err.statusCode = 404;
    throw err;
  }

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const usersMap = {};
    (store.users || []).forEach((u) => {
      usersMap[Number(u.id)] = u.name || u.email;
    });
    const lead = (store.leads || []).find(
      (l) => Number(l.id) === leadId && Number(l.business_id) === numBusinessId
    );
    if (!lead) {
      const err = new Error('Lead not found');
      err.statusCode = 404;
      throw err;
    }
    const activities = (store.lead_activities || [])
      .filter((a) => Number(a.lead_id) === leadId && Number(a.business_id) === numBusinessId)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at) || b.id - a.id);

    return {
      ...formatLeadRecord(lead, usersMap),
      activities
    };
  }

  await ensureLeadsTables();

  const rows = await executeQuery(
    `SELECT l.*, COALESCE(u.name, u.email) AS assigned_to_name
     FROM leads l
     LEFT JOIN users u ON l.assigned_to = u.id
     WHERE l.id = ? AND l.business_id = ?
     LIMIT 1`,
    [leadId, numBusinessId]
  );
  if (!rows?.[0]) {
    const err = new Error('Lead not found');
    err.statusCode = 404;
    throw err;
  }

  const activities = await executeQuery(
    `SELECT * FROM lead_activities WHERE lead_id = ? AND business_id = ? ORDER BY created_at DESC, id DESC`,
    [leadId, numBusinessId]
  );

  return {
    ...formatLeadRecord(rows[0]),
    activities: activities || []
  };
}

export async function createLead(businessId, payload = {}, user = null) {
  const numBusinessId = Number(businessId);
  const name = String(payload.name || '').trim();
  const rawPhone = String(payload.phone || '').trim();

  if (!name) {
    const err = new Error('Lead name is required.');
    err.statusCode = 400;
    throw err;
  }
  const phoneResult = normalizePhone(rawPhone, '91');
  if (!phoneResult.isValid) {
    const err = new Error(phoneResult.error || 'Please enter a valid 10-digit mobile number.');
    err.statusCode = 400;
    throw err;
  }

  const state = String(payload.state || '').trim() || null;
  const district = String(payload.district || '').trim() || null;
  const source = String(payload.source || 'Manual').trim() || 'Manual';
  const status = String(payload.status || 'new_lead').trim() || 'new_lead';
  const email = String(payload.email || '').trim() || null;
  const companyName = String(payload.company_name || payload.companyName || '').trim() || null;
  const dlNumber = String(payload.dl_number || payload.dlNumber || '').trim() || null;
  const gstNumber = String(payload.gst_number || payload.gstNumber || '').trim().toUpperCase() || null;
  const campaignName = String(payload.campaign_name || payload.campaignName || '').trim() || null;
  const assignedTo = payload.assigned_to || payload.assignedTo ? Number(payload.assigned_to || payload.assignedTo) : null;
  const addedBy = user?.name || user?.email || 'Team Member';

  await ensureLeadsTables();

  const contactId = await findOrCreateLinkedContact(numBusinessId, {
    name,
    phone: phoneResult.phone,
    email,
    companyName,
    state,
    district
  });

  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.leads) store.leads = [];
    const nextId = Math.max(0, ...store.leads.map((l) => Number(l.id) || 0)) + 1;
    const newLead = {
      id: nextId,
      business_id: numBusinessId,
      contact_id: contactId,
      name,
      phone: phoneResult.phone,
      email,
      state,
      district,
      source,
      status,
      campaign_name: campaignName,
      company_name: companyName,
      dl_number: dlNumber,
      gst_number: gstNumber,
      assigned_to: assignedTo,
      added_by: addedBy,
      next_follow_up_at: null,
      created_at: new Date(),
      updated_at: new Date()
    };
    store.leads.unshift(newLead);
    saveMemoryStore();

    await recordLeadActivity({
      leadId: nextId,
      businessId: numBusinessId,
      activityType: 'created',
      title: `Lead created as ${LEAD_STATUS_LABELS[status] || status}`,
      description: `Added from ${source}${district || state ? ` • Location: ${[district, state].filter(Boolean).join(', ')}` : ''}`,
      actorName: addedBy
    });

    return getLeadById(numBusinessId, nextId);
  }

  const insertRes = await executeQuery(
    `INSERT INTO leads (
      business_id, contact_id, name, phone, email, state, district,
      source, status, campaign_name, company_name, dl_number, gst_number,
      assigned_to, added_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      numBusinessId,
      contactId,
      name,
      phoneResult.phone,
      email,
      state,
      district,
      source,
      status,
      campaignName,
      companyName,
      dlNumber,
      gstNumber,
      assignedTo,
      addedBy
    ]
  );

  const newLeadId = Number(insertRes.insertId);
  await recordLeadActivity({
    leadId: newLeadId,
    businessId: numBusinessId,
    activityType: 'created',
    title: `Lead created as ${LEAD_STATUS_LABELS[status] || status}`,
    description: `Added from ${source}${district || state ? ` • Location: ${[district, state].filter(Boolean).join(', ')}` : ''}`,
    actorName: addedBy
  });

  return getLeadById(numBusinessId, newLeadId);
}

export async function updateLead(businessId, rawId, payload = {}, user = null) {
  const numBusinessId = Number(businessId);
  const existing = await getLeadById(numBusinessId, rawId);
  const actorName = user?.name || user?.email || 'Team Member';

  const updates = {};
  if (payload.name !== undefined) {
    const cleanName = String(payload.name || '').trim();
    if (!cleanName) {
      const err = new Error('Lead name cannot be empty.');
      err.statusCode = 400;
      throw err;
    }
    updates.name = cleanName;
  }
  if (payload.phone !== undefined) {
    const phoneResult = normalizePhone(payload.phone, '91');
    if (!phoneResult.isValid) {
      const err = new Error(phoneResult.error || 'Please enter a valid mobile number.');
      err.statusCode = 400;
      throw err;
    }
    updates.phone = phoneResult.phone;
  }
  if (payload.email !== undefined) updates.email = String(payload.email || '').trim() || null;
  if (payload.state !== undefined) updates.state = String(payload.state || '').trim() || null;
  if (payload.district !== undefined) updates.district = String(payload.district || '').trim() || null;
  if (payload.source !== undefined) updates.source = String(payload.source || '').trim() || 'Manual';
  if (payload.status !== undefined) updates.status = String(payload.status || '').trim() || existing.status;
  if (payload.campaign_name !== undefined || payload.campaignName !== undefined) {
    updates.campaign_name = String(payload.campaign_name ?? payload.campaignName ?? '').trim() || null;
  }
  if (payload.company_name !== undefined || payload.companyName !== undefined) {
    updates.company_name = String(payload.company_name ?? payload.companyName ?? '').trim() || null;
  }
  if (payload.dl_number !== undefined || payload.dlNumber !== undefined) {
    updates.dl_number = String(payload.dl_number ?? payload.dlNumber ?? '').trim() || null;
  }
  if (payload.gst_number !== undefined || payload.gstNumber !== undefined) {
    updates.gst_number = String(payload.gst_number ?? payload.gstNumber ?? '').trim().toUpperCase() || null;
  }
  if (payload.assigned_to !== undefined || payload.assignedTo !== undefined) {
    const rawAssigned = payload.assigned_to !== undefined ? payload.assigned_to : payload.assignedTo;
    updates.assigned_to = rawAssigned ? Number(rawAssigned) : null;
  }
  if (payload.next_follow_up_at !== undefined || payload.nextFollowUpAt !== undefined) {
    const rawNext = payload.next_follow_up_at !== undefined ? payload.next_follow_up_at : payload.nextFollowUpAt;
    updates.next_follow_up_at = rawNext || null;
  }

  if (Object.keys(updates).length === 0) {
    return existing;
  }

  const prevStatus = existing.status;
  const prevAssigned = existing.assigned_to ? Number(existing.assigned_to) : null;

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const target = store.leads.find((l) => Number(l.id) === existing.id && Number(l.business_id) === numBusinessId);
    Object.assign(target, updates, { updated_at: new Date() });
    saveMemoryStore();
  } else {
    const setClauses = [];
    const params = [];
    for (const [col, val] of Object.entries(updates)) {
      if (col === 'next_follow_up_at') {
        setClauses.push(`${col} = ?`);
        params.push(parseSqlDateTime(val));
      } else {
        setClauses.push(`${col} = ?`);
        params.push(val);
      }
    }
    params.push(existing.id, numBusinessId);
    await executeQuery(
      `UPDATE leads SET ${setClauses.join(', ')}, updated_at = NOW() WHERE id = ? AND business_id = ?`,
      params
    );
  }

  const updated = await getLeadById(numBusinessId, existing.id);

  if (updates.status && updates.status !== prevStatus) {
    await recordLeadActivity({
      leadId: existing.id,
      businessId: numBusinessId,
      activityType: 'status_changed',
      title: updated.status,
      description: `Status updated from ${LEAD_STATUS_LABELS[prevStatus] || prevStatus} to ${LEAD_STATUS_LABELS[updated.status] || updated.status}`,
      actorName
    });
  } else if (updates.assigned_to !== undefined && Number(updates.assigned_to || 0) !== Number(prevAssigned || 0)) {
    await recordLeadActivity({
      leadId: existing.id,
      businessId: numBusinessId,
      activityType: 'assigned',
      title: updated.assigned_to_name ? `Assigned to ${updated.assigned_to_name}` : 'Lead unassigned',
      description: updated.assigned_to_name ? `Owner changed to ${updated.assigned_to_name}` : 'Lead marked as Unassigned',
      actorName
    });
  } else {
    await recordLeadActivity({
      leadId: existing.id,
      businessId: numBusinessId,
      activityType: 'edited',
      title: 'Lead details updated',
      description: 'Updated contact or business information.',
      actorName
    });
  }

  return getLeadById(numBusinessId, existing.id);
}

export async function addLeadFollowUp(businessId, rawId, payload = {}, user = null) {
  const numBusinessId = Number(businessId);
  const existing = await getLeadById(numBusinessId, rawId);
  const actorName = user?.name || user?.email || 'Team Member';
  const note = String(payload.note || payload.description || '').trim();
  const nextFollowUpAt = payload.next_follow_up_at || payload.nextFollowUpAt || null;
  const newStatus = payload.status ? String(payload.status).trim() : null;

  if (!note && !nextFollowUpAt) {
    const err = new Error('Please enter a follow-up note or next follow-up date.');
    err.statusCode = 400;
    throw err;
  }

  const updates = {};
  if (nextFollowUpAt) updates.next_follow_up_at = nextFollowUpAt;
  if (newStatus && newStatus !== existing.status) updates.status = newStatus;

  if (Object.keys(updates).length > 0) {
    if (isUsingFallback()) {
      const store = getMemoryStore();
      const target = store.leads.find((l) => Number(l.id) === existing.id && Number(l.business_id) === numBusinessId);
      Object.assign(target, updates, { updated_at: new Date() });
      saveMemoryStore();
    } else {
      const setClauses = [];
      const params = [];
      if (updates.next_follow_up_at !== undefined) {
        setClauses.push('next_follow_up_at = ?');
        params.push(parseSqlDateTime(updates.next_follow_up_at));
      }
      if (updates.status !== undefined) {
        setClauses.push('status = ?');
        params.push(updates.status);
      }
      params.push(existing.id, numBusinessId);
      await executeQuery(
        `UPDATE leads SET ${setClauses.join(', ')}, updated_at = NOW() WHERE id = ? AND business_id = ?`,
        params
      );
    }
  }

  const nextDescParts = [];
  if (note) nextDescParts.push(note);
  if (nextFollowUpAt) {
    const d = new Date(nextFollowUpAt);
    if (!isNaN(d.getTime())) {
      nextDescParts.push(`Next follow-up: ${d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`);
    }
  }

  await recordLeadActivity({
    leadId: existing.id,
    businessId: numBusinessId,
    activityType: 'follow_up',
    title: newStatus && newStatus !== existing.status ? newStatus : 'follow_up_added',
    description: nextDescParts.join(' • '),
    actorName,
    nextFollowUpAt
  });

  return getLeadById(numBusinessId, existing.id);
}

export async function deleteLead(businessId, rawId) {
  const numBusinessId = Number(businessId);
  const existing = await getLeadById(numBusinessId, rawId);

  if (isUsingFallback()) {
    const store = getMemoryStore();
    store.leads = (store.leads || []).filter((l) => !(Number(l.id) === existing.id && Number(l.business_id) === numBusinessId));
    store.lead_activities = (store.lead_activities || []).filter((a) => !(Number(a.lead_id) === existing.id && Number(a.business_id) === numBusinessId));
    saveMemoryStore();
    return { deleted: true, id: existing.id };
  }

  await ensureLeadsTables();
  await executeQuery('DELETE FROM lead_activities WHERE lead_id = ? AND business_id = ?', [existing.id, numBusinessId]);
  await executeQuery('DELETE FROM leads WHERE id = ? AND business_id = ?', [existing.id, numBusinessId]);
  return { deleted: true, id: existing.id };
}

/**
 * Find an existing lead for an Inbox conversation by contactId or normalized phone number.
 */
export async function findLeadByContactOrPhone(businessId, { contactId = null, phone = null } = {}) {
  const numBusinessId = Number(businessId);
  const numContactId = contactId ? Number(contactId) : null;
  const phoneResult = phone ? normalizePhone(phone, '91') : null;
  const normalizedPhone = phoneResult?.isValid ? phoneResult.phone : (phone ? String(phone).trim() : null);

  if (!numContactId && !normalizedPhone) return null;

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const usersMap = {};
    (store.users || []).forEach((u) => {
      usersMap[Number(u.id)] = u.name || u.email;
    });
    const found = (store.leads || []).find((l) => {
      if (Number(l.business_id) !== numBusinessId) return false;
      if (numContactId && Number(l.contact_id) === numContactId) return true;
      if (normalizedPhone && (l.phone === normalizedPhone || l.phone === phone)) return true;
      return false;
    });
    return found ? formatLeadRecord(found, usersMap) : null;
  }

  await ensureLeadsTables();

  const conditions = [];
  const params = [numBusinessId];
  if (numContactId) {
    conditions.push('l.contact_id = ?');
    params.push(numContactId);
  }
  if (normalizedPhone) {
    conditions.push('l.phone = ?');
    params.push(normalizedPhone);
  }
  if (phone && phone !== normalizedPhone) {
    conditions.push('l.phone = ?');
    params.push(String(phone).trim());
  }

  const rows = await executeQuery(
    `SELECT l.*, COALESCE(u.name, u.email) AS assigned_to_name
     FROM leads l
     LEFT JOIN users u ON l.assigned_to = u.id
     WHERE l.business_id = ? AND (${conditions.join(' OR ')})
     ORDER BY l.id DESC
     LIMIT 1`,
    params
  );

  return rows?.[0] ? formatLeadRecord(rows[0]) : null;
}

/**
 * Create a Lead from WhatsApp Inbox Contact Details or update its status if already present.
 */
export async function upsertLeadFromInbox(businessId, payload = {}, user = null) {
  const numBusinessId = Number(businessId);
  const existing = await findLeadByContactOrPhone(numBusinessId, {
    contactId: payload.contactId || payload.contact_id,
    phone: payload.phone
  });

  if (existing) {
    return updateLead(
      numBusinessId,
      existing.id,
      {
        status: payload.status || existing.status,
        ...(payload.assigned_to !== undefined ? { assigned_to: payload.assigned_to } : {})
      },
      user
    );
  }

  return createLead(
    numBusinessId,
    {
      name: payload.name || payload.phone || 'WhatsApp Contact',
      phone: payload.phone,
      email: payload.email || null,
      source: payload.source || 'WhatsApp',
      status: payload.status || 'new_lead',
      assigned_to: payload.assigned_to || payload.assignedTo || null
    },
    user
  );
}
