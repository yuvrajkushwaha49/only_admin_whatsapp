import { executeQuery, isUsingFallback, getMemoryStore, saveMemoryStore } from '../../database/db.js';
import { encodeHashId, decodeHashId } from '../../utils/hashId.js';
import { normalizePhone } from '../../utils/phone.js';
import { emitToTenant } from '../../socket.js';
import { notifyLeadOrInboxUsers } from '../notifications/notifications.service.js';
import logger from '../../utils/logger.js';

function isMemberOnlyRole(user) {
  const role = String(user?.role || '').toLowerCase();
  return role === 'agent' || role === 'marketer';
}

function assertMemberCanAccessLead(lead, user) {
  if (!isMemberOnlyRole(user)) return;
  if (!lead || Number(lead.assigned_to) !== Number(user?.id)) {
    const err = new Error('Access denied. You can only view leads allotted to you.');
    err.statusCode = 403;
    throw err;
  }
}

async function notifyLeadCreated(businessId, lead) {
  if (!lead) return;
  try {
    await notifyLeadOrInboxUsers({
      businessId,
      assignedUserId: lead.assigned_to || null,
      title: 'New Lead in Leads Manager',
      message: `${lead.name} (${lead.phone}) • Source: ${lead.source || 'Manual'}`,
      type: 'success',
      link: `/leads/${lead.hash_id || lead.id}`
    });
  } catch (err) {
    logger.warn(`[Leads] Failed to send lead created notification: ${err.message}`);
  }
}

async function notifyLeadAssigned(businessId, lead) {
  if (!lead?.assigned_to) return;
  try {
    await notifyLeadOrInboxUsers({
      businessId,
      assignedUserId: lead.assigned_to,
      includeOwnersAndAdmins: false,
      title: 'Lead Allotted to You',
      message: `${lead.name} (${lead.phone}) has been allotted to you.`,
      type: 'info',
      link: `/leads/${lead.hash_id || lead.id}`
    });
  } catch (err) {
    logger.warn(`[Leads] Failed to send lead assignment notification: ${err.message}`);
  }
}

export const DEFAULT_CAPTURE_KEYWORDS = ['interested', 'price', 'rate', 'quotation', 'details'];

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

    await executeQuery(`
      CREATE TABLE IF NOT EXISTS lead_capture_keywords (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        business_id BIGINT UNSIGNED NOT NULL,
        keyword VARCHAR(120) NOT NULL,
        sort_order INT NOT NULL DEFAULT 0,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_lck_biz_kw (business_id, keyword),
        INDEX idx_lck_biz_order (business_id, sort_order)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await executeQuery(`
      CREATE TABLE IF NOT EXISTS lead_custom_meta (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        business_id BIGINT UNSIGNED NOT NULL,
        meta_type VARCHAR(40) NOT NULL,
        meta_value VARCHAR(100) NOT NULL,
        label VARCHAR(150) NOT NULL,
        sort_order INT NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_lcm_biz_type_val (business_id, meta_type, meta_value),
        INDEX idx_lcm_biz_type (business_id, meta_type, sort_order)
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

  const countryCodeMatch = String(phone || '').match(/^\+?(\d{1,3})/);
  const countryCode = countryCodeMatch ? countryCodeMatch[1] : '91';
  const insertRes = await executeQuery(
    `INSERT INTO contacts (business_id, name, first_name, last_name, phone, country_code, email, status, is_opted_in)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active', 1)`,
    [numBusinessId, fullName, firstName, lastName, phone, countryCode, email || null]
  );
  return Number(insertRes.insertId);
}

async function syncLeadAssignmentToInbox(businessId, lead, assignedUserId, actorUser = null) {
  if (!lead) return;
  const numBusinessId = Number(businessId);
  const nextAssignedId = assignedUserId ? Number(assignedUserId) : null;

  try {
    let contactId = lead.contact_id ? Number(lead.contact_id) : null;
    if (!contactId && lead.phone) {
      contactId = await findOrCreateLinkedContact(numBusinessId, {
        name: lead.name || lead.phone,
        phone: lead.phone,
        email: lead.email,
        companyName: lead.company_name,
        state: lead.state,
        district: lead.district
      });
      if (contactId && !isUsingFallback()) {
        await executeQuery('UPDATE leads SET contact_id = ? WHERE id = ? AND business_id = ?', [
          contactId,
          lead.id,
          numBusinessId
        ]);
      }
    }

    const digits = String(lead.phone || '').replace(/\D/g, '');
    const last10 = digits.length >= 10 ? digits.slice(-10) : digits;

    if (isUsingFallback()) {
      const store = getMemoryStore();
      if (!store.whatsapp_conversations) store.whatsapp_conversations = [];

      if (store.contacts && (contactId || last10)) {
        store.contacts.forEach((c) => {
          if (Number(c.business_id) !== numBusinessId) return;
          const cLast10 = String(c.phone || '').replace(/\D/g, '').slice(-10);
          if ((contactId && Number(c.id) === contactId) || (last10 && cLast10 === last10)) {
            c.assigned_user_id = nextAssignedId;
            c.updated_at = new Date();
          }
        });
      }

      const matchingConvs = store.whatsapp_conversations.filter((c) => {
        if (Number(c.business_id) !== numBusinessId) return false;
        const cLast10 = String(c.customer_phone || '').replace(/\D/g, '').slice(-10);
        return (
          (contactId && Number(c.contact_id) === contactId) ||
          (last10 && cLast10 === last10)
        );
      });

      if (matchingConvs.length > 0) {
        matchingConvs.forEach((conv) => {
          conv.assigned_user_id = nextAssignedId;
          if (nextAssignedId && conv.status === 'closed') conv.status = 'open';
          conv.updated_at = new Date();
        });
        saveMemoryStore();
        const { getConversation } = await import('../inbox/inbox.service.js');
        for (const conv of matchingConvs) {
          const hydrated = await getConversation(numBusinessId, conv.id);
          if (hydrated) {
            emitToTenant(numBusinessId, 'inbox:conversation_updated', { conversation: hydrated });
          }
        }
      } else if (nextAssignedId && contactId) {
        const accounts = (store.whatsapp_accounts || []).filter(
          (a) => Number(a.business_id) === numBusinessId
        );
        const targetAcc =
          accounts.find((a) => a.status === 'connected' || a.connection_status === 'CONNECTED') ||
          accounts.find((a) => a.is_primary) ||
          accounts[0];
        if (targetAcc) {
          const nextId =
            Math.max(0, ...store.whatsapp_conversations.map((c) => Number(c.id) || 0)) + 1;
          const newConv = {
            id: nextId,
            business_id: numBusinessId,
            whatsapp_account_id: targetAcc.id,
            contact_id: contactId,
            customer_phone: lead.phone,
            assigned_user_id: nextAssignedId,
            status: 'open',
            unread_count: 0,
            last_message_text: 'Lead assigned — ready to chat',
            last_message_at: new Date(),
            created_at: new Date(),
            updated_at: new Date()
          };
          store.whatsapp_conversations.push(newConv);
          saveMemoryStore();
          const { getConversation } = await import('../inbox/inbox.service.js');
          const hydrated = await getConversation(numBusinessId, newConv.id);
          if (hydrated) {
            emitToTenant(numBusinessId, 'inbox:conversation_updated', { conversation: hydrated });
          }
        }
      }
      return;
    }

    if (contactId || last10) {
      await executeQuery(
        `UPDATE contacts SET assigned_user_id = ?, updated_at = NOW()
         WHERE business_id = ? AND (
           (? IS NOT NULL AND id = ?) OR
           (? != '' AND RIGHT(REPLACE(REPLACE(phone, '+', ''), ' ', ''), 10) = ?)
         )`,
        [nextAssignedId, numBusinessId, contactId, contactId, last10, last10]
      );
    }

    const convRows = await executeQuery(
      `SELECT id, status FROM whatsapp_conversations
       WHERE business_id = ? AND (
         (? IS NOT NULL AND contact_id = ?) OR
         customer_phone = ? OR
         (? != '' AND RIGHT(REPLACE(REPLACE(customer_phone, '+', ''), ' ', ''), 10) = ?)
       )`,
      [numBusinessId, contactId, contactId, lead.phone || '', last10, last10]
    );

    const { getConversation } = await import('../inbox/inbox.service.js');

    if (convRows && convRows.length > 0) {
      for (const conv of convRows) {
        await executeQuery(
          `UPDATE whatsapp_conversations
           SET assigned_user_id = ?,
               status = CASE WHEN ? IS NOT NULL AND status = 'closed' THEN 'open' ELSE status END,
               updated_at = NOW()
           WHERE id = ? AND business_id = ?`,
          [nextAssignedId, nextAssignedId, conv.id, numBusinessId]
        );
        if (actorUser?.id) {
          try {
            await executeQuery(
              `INSERT INTO whatsapp_conversation_assignments (business_id, conversation_id, assigned_to, assigned_by, created_at)
               VALUES (?, ?, ?, ?, NOW())`,
              [numBusinessId, conv.id, nextAssignedId, actorUser.id]
            );
          } catch (_) {}
        }
        const hydrated = await getConversation(numBusinessId, conv.id);
        if (hydrated) {
          emitToTenant(numBusinessId, 'inbox:conversation_updated', { conversation: hydrated });
        }
      }
    } else if (nextAssignedId && contactId) {
      const accRows = await executeQuery(
        `SELECT id FROM whatsapp_accounts
         WHERE business_id = ?
         ORDER BY (status = 'connected' OR connection_status = 'CONNECTED') DESC, is_primary DESC, id ASC
         LIMIT 1`,
        [numBusinessId]
      );
      const targetAccountId = accRows?.[0]?.id;
      if (targetAccountId) {
        const ins = await executeQuery(
          `INSERT INTO whatsapp_conversations
             (business_id, whatsapp_account_id, contact_id, customer_phone, assigned_user_id, status, unread_count, last_message_text, last_message_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'open', 0, 'Lead assigned — ready to chat', NOW(), NOW(), NOW())
           ON DUPLICATE KEY UPDATE
             assigned_user_id = VALUES(assigned_user_id),
             status = 'open',
             updated_at = NOW()`,
          [numBusinessId, targetAccountId, contactId, lead.phone, nextAssignedId]
        );
        let convId = ins?.insertId ? Number(ins.insertId) : null;
        if (!convId) {
          const fallbackRows = await executeQuery(
            'SELECT id FROM whatsapp_conversations WHERE business_id = ? AND contact_id = ? LIMIT 1',
            [numBusinessId, contactId]
          );
          convId = fallbackRows?.[0]?.id ? Number(fallbackRows[0].id) : null;
        }
        if (convId) {
          const hydrated = await getConversation(numBusinessId, convId);
          if (hydrated) {
            emitToTenant(numBusinessId, 'inbox:conversation_updated', { conversation: hydrated });
          }
        }
      }
    }
  } catch (syncErr) {
    logger.warn(`[LeadAssignSync] Non-fatal sync error for lead #${lead.id}: ${syncErr.message}`);
  }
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

function buildMySqlLeadsWhere(numBusinessId, filters = {}, user = null) {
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

  const where = ['l.business_id = ?'];
  const params = [numBusinessId];

  if (isMemberOnlyRole(user)) {
    where.push('l.assigned_to = ?');
    params.push(Number(user.id));
  }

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
  if (!isMemberOnlyRole(user) && assignedTo && assignedTo !== 'all') {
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

  return { whereSql: where.join(' AND '), params };
}

export async function listLeads(businessId, filters = {}, user = null) {
  const numBusinessId = Number(businessId);
  const limit = Math.min(100, Math.max(1, parseInt(filters.limit, 10) || 20));
  const requestedPage = Math.max(1, parseInt(filters.page, 10) || 1);
  const memberOnly = isMemberOnlyRole(user);

  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.leads) store.leads = [];
    const usersMap = {};
    (store.users || []).forEach((u) => {
      usersMap[Number(u.id)] = u.name || u.email;
    });

    const allBusinessLeads = store.leads
      .filter((l) => {
        if (Number(l.business_id) !== numBusinessId) return false;
        if (memberOnly && Number(l.assigned_to) !== Number(user.id)) return false;
        return true;
      })
      .map((l) => formatLeadRecord(l, usersMap));

    const stats = computeLeadStats(allBusinessLeads);
    const effectiveFilters = memberOnly ? { ...filters, assignedTo: 'all' } : filters;
    const filtered = applyInMemoryFilters(allBusinessLeads, effectiveFilters)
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

  const { whereSql, params } = buildMySqlLeadsWhere(numBusinessId, filters, user);

  const countRows = await executeQuery(
    `SELECT COUNT(*) AS cnt FROM leads l WHERE ${whereSql}`,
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
     WHERE ${whereSql}
     ORDER BY l.created_at DESC, l.id DESC
     LIMIT ${limit} OFFSET ${offset}`,
    params
  );

  const scopeSql = memberOnly ? 'business_id = ? AND assigned_to = ?' : 'business_id = ?';
  const scopeParams = memberOnly ? [numBusinessId, Number(user.id)] : [numBusinessId];

  const statsRows = await executeQuery(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN status IN ('new_lead', 'callback_requested', 'followup') THEN 1 ELSE 0 END) AS newOrCallback,
       SUM(CASE WHEN status IN ('qualified', 'converted') THEN 1 ELSE 0 END) AS qualifiedOrConverted,
       SUM(CASE WHEN assigned_to IS NOT NULL THEN 1 ELSE 0 END) AS assigned
     FROM leads WHERE ${scopeSql}`,
    scopeParams
  );

  const metaRows = await executeQuery(
    `SELECT DISTINCT source, campaign_name, state, district FROM leads WHERE ${scopeSql}`,
    scopeParams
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

export async function getLeadById(businessId, rawId, user = null) {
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
    const formatted = formatLeadRecord(lead, usersMap);
    assertMemberCanAccessLead(formatted, user);
    const activities = (store.lead_activities || [])
      .filter((a) => Number(a.lead_id) === leadId && Number(a.business_id) === numBusinessId)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at) || b.id - a.id);

    return {
      ...formatted,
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

  const formatted = formatLeadRecord(rows[0]);
  assertMemberCanAccessLead(formatted, user);

  const activities = await executeQuery(
    `SELECT * FROM lead_activities WHERE lead_id = ? AND business_id = ? ORDER BY created_at DESC, id DESC`,
    [leadId, numBusinessId]
  );

  return {
    ...formatted,
    activities: activities || []
  };
}

export async function createLead(businessId, payload = {}, user = null, options = {}) {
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
  let assignedTo = payload.assigned_to || payload.assignedTo ? Number(payload.assigned_to || payload.assignedTo) : null;
  if (isMemberOnlyRole(user) && user?.id) {
    assignedTo = Number(user.id);
  }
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

    if (assignedTo) {
      await syncLeadAssignmentToInbox(numBusinessId, newLead, assignedTo, user);
    }

    const createdLead = await getLeadById(numBusinessId, nextId);
    if (!options?.skipNotification) {
      await notifyLeadCreated(numBusinessId, createdLead);
    }
    if (!options?.skipSocketEmit) {
      try {
        emitToTenant(numBusinessId, 'leads:updated', { lead: createdLead, action: 'created' });
      } catch (_) {}
    }

    return createdLead;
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

  const createdLead = await getLeadById(numBusinessId, newLeadId);
  if (assignedTo) {
    await syncLeadAssignmentToInbox(numBusinessId, createdLead, assignedTo, user);
  }

  if (!options?.skipNotification) {
    await notifyLeadCreated(numBusinessId, createdLead);
  }
  if (!options?.skipSocketEmit) {
    try {
      emitToTenant(numBusinessId, 'leads:updated', { lead: createdLead, action: 'created' });
    } catch (_) {}
  }

  return createdLead;
}

export async function updateLead(businessId, rawId, payload = {}, user = null) {
  const numBusinessId = Number(businessId);
  const existing = await getLeadById(numBusinessId, rawId, user);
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
    const requestedAssigned = rawAssigned ? Number(rawAssigned) : null;
    if (isMemberOnlyRole(user) && Number(requestedAssigned || 0) !== Number(user?.id || 0)) {
      const err = new Error('Only Workspace Owner or Team Lead can reassign leads.');
      err.statusCode = 403;
      throw err;
    }
    updates.assigned_to = requestedAssigned;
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

  if (updates.assigned_to !== undefined) {
    await syncLeadAssignmentToInbox(numBusinessId, updated, updates.assigned_to, user);
  }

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

  const finalLead = await getLeadById(numBusinessId, existing.id);
  if (
    updates.assigned_to !== undefined &&
    Number(updates.assigned_to || 0) !== Number(prevAssigned || 0) &&
    finalLead?.assigned_to
  ) {
    await notifyLeadAssigned(numBusinessId, finalLead);
  }
  try {
    emitToTenant(numBusinessId, 'leads:updated', { lead: finalLead, action: 'updated' });
  } catch (_) {}

  return finalLead;
}

export async function addLeadFollowUp(businessId, rawId, payload = {}, user = null) {
  const numBusinessId = Number(businessId);
  const existing = await getLeadById(numBusinessId, rawId, user);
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

export async function deleteLead(businessId, rawId, user = null) {
  const numBusinessId = Number(businessId);
  const existing = await getLeadById(numBusinessId, rawId, user);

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
export async function findLeadByContactOrPhone(businessId, { contactId = null, phone = null } = {}, user = null) {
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
    const formatted = found ? formatLeadRecord(found, usersMap) : null;
    if (formatted && isMemberOnlyRole(user) && Number(formatted.assigned_to) !== Number(user?.id)) {
      return null;
    }
    return formatted;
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

  const formatted = rows?.[0] ? formatLeadRecord(rows[0]) : null;
  if (formatted && isMemberOnlyRole(user) && Number(formatted.assigned_to) !== Number(user?.id)) {
    return null;
  }
  return formatted;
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

// =========================================================================
// Capture Keywords, Lead Settings & Auto-Capture on Inbound WhatsApp Replies
// =========================================================================

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildKeywordMatcherRegex(keyword) {
  const clean = String(keyword || '').trim();
  if (!clean) return null;
  const escaped = escapeRegExp(clean).replace(/\s+/g, '\\s+');
  return new RegExp(`(?:^|[^\\p{L}\\p{N}_])${escaped}(?:[^\\p{L}\\p{N}_]|$)`, 'iu');
}

const NEGATIVE_REPLY_PATTERN = /\b(not\s+interested|no\s+thanks|stop|unsubscribe|stopall|opt\s*out|don'?t\s+(?:want|message|contact)|never\s+interested)\b/i;

export async function ensureDefaultKeywordsSeeded(businessId) {
  const numBusinessId = Number(businessId);
  if (!numBusinessId) return;

  await ensureLeadsTables();

  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.lead_capture_keywords) store.lead_capture_keywords = [];
    if (!store.lead_custom_meta) store.lead_custom_meta = [];

    const hasInit = store.lead_custom_meta.some(
      (m) => Number(m.business_id) === numBusinessId && m.meta_type === 'keyword_init'
    );
    const hasExisting = store.lead_capture_keywords.some((k) => Number(k.business_id) === numBusinessId);

    if (!hasInit && !hasExisting) {
      let nextId = Math.max(0, ...store.lead_capture_keywords.map((k) => Number(k.id) || 0)) + 1;
      DEFAULT_CAPTURE_KEYWORDS.forEach((kw, idx) => {
        store.lead_capture_keywords.push({
          id: nextId++,
          business_id: numBusinessId,
          keyword: kw,
          sort_order: idx,
          is_active: 1,
          created_at: new Date(),
          updated_at: new Date()
        });
      });
      const nextMetaId = Math.max(0, ...store.lead_custom_meta.map((m) => Number(m.id) || 0)) + 1;
      store.lead_custom_meta.push({
        id: nextMetaId,
        business_id: numBusinessId,
        meta_type: 'keyword_init',
        meta_value: '1',
        label: 'Initialized',
        sort_order: 0,
        created_at: new Date()
      });
      saveMemoryStore();
    }
    return;
  }

  await ensureLeadsTables();

  const initRows = await executeQuery(
    'SELECT id FROM lead_custom_meta WHERE business_id = ? AND meta_type = "keyword_init" LIMIT 1',
    [numBusinessId]
  );
  if (initRows && initRows.length > 0) return;

  const existingRows = await executeQuery(
    'SELECT COUNT(*) as total FROM lead_capture_keywords WHERE business_id = ?',
    [numBusinessId]
  );
  if (Number(existingRows?.[0]?.total || 0) === 0) {
    for (let i = 0; i < DEFAULT_CAPTURE_KEYWORDS.length; i += 1) {
      await executeQuery(
        `INSERT IGNORE INTO lead_capture_keywords (business_id, keyword, sort_order, is_active)
         VALUES (?, ?, ?, 1)`,
        [numBusinessId, DEFAULT_CAPTURE_KEYWORDS[i], i]
      );
    }
  }

  await executeQuery(
    `INSERT IGNORE INTO lead_custom_meta (business_id, meta_type, meta_value, label, sort_order)
     VALUES (?, 'keyword_init', '1', 'Initialized', 0)`,
    [numBusinessId]
  );
}

export async function getCaptureSettings(businessId) {
  const numBusinessId = Number(businessId);
  if (isUsingFallback()) {
    const store = getMemoryStore();
    const row = (store.lead_custom_meta || []).find(
      (m) => Number(m.business_id) === numBusinessId && m.meta_type === 'capture_default_status'
    );
    return { defaultStatus: row?.meta_value || 'grey_lead' };
  }

  await ensureLeadsTables();
  const rows = await executeQuery(
    'SELECT meta_value FROM lead_custom_meta WHERE business_id = ? AND meta_type = "capture_default_status" LIMIT 1',
    [numBusinessId]
  );
  return { defaultStatus: rows?.[0]?.meta_value || 'grey_lead' };
}

export async function updateCaptureSettings(businessId, { defaultStatus = 'grey_lead' } = {}) {
  const numBusinessId = Number(businessId);
  const cleanStatus = String(defaultStatus || 'grey_lead').trim() || 'grey_lead';

  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.lead_custom_meta) store.lead_custom_meta = [];
    const existing = store.lead_custom_meta.find(
      (m) => Number(m.business_id) === numBusinessId && m.meta_type === 'capture_default_status'
    );
    if (existing) {
      existing.meta_value = cleanStatus;
    } else {
      const nextId = Math.max(0, ...store.lead_custom_meta.map((m) => Number(m.id) || 0)) + 1;
      store.lead_custom_meta.push({
        id: nextId,
        business_id: numBusinessId,
        meta_type: 'capture_default_status',
        meta_value: cleanStatus,
        label: LEAD_STATUS_LABELS[cleanStatus] || cleanStatus,
        sort_order: 0,
        created_at: new Date()
      });
    }
    saveMemoryStore();
    return { defaultStatus: cleanStatus };
  }

  await ensureLeadsTables();
  await executeQuery(
    'DELETE FROM lead_custom_meta WHERE business_id = ? AND meta_type = "capture_default_status"',
    [numBusinessId]
  );
  await executeQuery(
    `INSERT INTO lead_custom_meta (business_id, meta_type, meta_value, label, sort_order)
     VALUES (?, 'capture_default_status', ?, ?, 0)`,
    [numBusinessId, cleanStatus, LEAD_STATUS_LABELS[cleanStatus] || cleanStatus]
  );
  return { defaultStatus: cleanStatus };
}

export async function listCaptureKeywords(businessId) {
  const numBusinessId = Number(businessId);
  await ensureDefaultKeywordsSeeded(numBusinessId);

  if (isUsingFallback()) {
    const store = getMemoryStore();
    return (store.lead_capture_keywords || [])
      .filter((k) => Number(k.business_id) === numBusinessId)
      .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0) || Number(a.id) - Number(b.id));
  }

  return executeQuery(
    `SELECT id, business_id, keyword, sort_order, is_active, created_at, updated_at
     FROM lead_capture_keywords
     WHERE business_id = ?
     ORDER BY sort_order ASC, id ASC`,
    [numBusinessId]
  );
}

export async function createCaptureKeyword(businessId, { keyword, sort_order } = {}) {
  const numBusinessId = Number(businessId);
  const cleanKw = String(keyword || '').trim().toLowerCase();
  if (!cleanKw) {
    const err = new Error('Keyword name is required.');
    err.statusCode = 400;
    throw err;
  }

  await ensureDefaultKeywordsSeeded(numBusinessId);
  const existingList = await listCaptureKeywords(numBusinessId);
  const nextOrder =
    sort_order !== undefined && sort_order !== '' && Number.isFinite(Number(sort_order))
      ? Number(sort_order)
      : existingList.length > 0
      ? Math.max(...existingList.map((k) => Number(k.sort_order || 0))) + 1
      : 0;

  if (existingList.some((k) => String(k.keyword || '').trim().toLowerCase() === cleanKw)) {
    const err = new Error(`Keyword "${cleanKw}" already exists.`);
    err.statusCode = 409;
    throw err;
  }

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const nextId = Math.max(0, ...store.lead_capture_keywords.map((k) => Number(k.id) || 0)) + 1;
    const item = {
      id: nextId,
      business_id: numBusinessId,
      keyword: cleanKw,
      sort_order: nextOrder,
      is_active: 1,
      created_at: new Date(),
      updated_at: new Date()
    };
    store.lead_capture_keywords.push(item);
    saveMemoryStore();
    return item;
  }

  const res = await executeQuery(
    `INSERT INTO lead_capture_keywords (business_id, keyword, sort_order, is_active)
     VALUES (?, ?, ?, 1)`,
    [numBusinessId, cleanKw, nextOrder]
  );
  const rows = await executeQuery(
    'SELECT * FROM lead_capture_keywords WHERE id = ? AND business_id = ? LIMIT 1',
    [res.insertId, numBusinessId]
  );
  return rows?.[0];
}

export async function updateCaptureKeyword(businessId, kwId, { keyword, sort_order, is_active } = {}) {
  const numBusinessId = Number(businessId);
  const idNum = Number(kwId);

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const target = (store.lead_capture_keywords || []).find(
      (k) => Number(k.id) === idNum && Number(k.business_id) === numBusinessId
    );
    if (!target) {
      const err = new Error('Capture keyword not found.');
      err.statusCode = 404;
      throw err;
    }
    if (keyword !== undefined) {
      const clean = String(keyword || '').trim().toLowerCase();
      if (!clean) {
        const err = new Error('Keyword name cannot be empty.');
        err.statusCode = 400;
        throw err;
      }
      target.keyword = clean;
    }
    if (sort_order !== undefined && Number.isFinite(Number(sort_order))) {
      target.sort_order = Number(sort_order);
    }
    if (is_active !== undefined) {
      target.is_active = is_active ? 1 : 0;
    }
    target.updated_at = new Date();
    saveMemoryStore();
    return target;
  }

  await ensureLeadsTables();
  const rows = await executeQuery(
    'SELECT * FROM lead_capture_keywords WHERE id = ? AND business_id = ? LIMIT 1',
    [idNum, numBusinessId]
  );
  if (!rows || rows.length === 0) {
    const err = new Error('Capture keyword not found.');
    err.statusCode = 404;
    throw err;
  }

  const updates = [];
  const params = [];
  if (keyword !== undefined) {
    const clean = String(keyword || '').trim().toLowerCase();
    if (!clean) {
      const err = new Error('Keyword name cannot be empty.');
      err.statusCode = 400;
      throw err;
    }
    updates.push('keyword = ?');
    params.push(clean);
  }
  if (sort_order !== undefined && Number.isFinite(Number(sort_order))) {
    updates.push('sort_order = ?');
    params.push(Number(sort_order));
  }
  if (is_active !== undefined) {
    updates.push('is_active = ?');
    params.push(is_active ? 1 : 0);
  }

  if (updates.length > 0) {
    params.push(idNum, numBusinessId);
    await executeQuery(
      `UPDATE lead_capture_keywords SET ${updates.join(', ')}, updated_at = NOW() WHERE id = ? AND business_id = ?`,
      params
    );
  }

  const updated = await executeQuery(
    'SELECT * FROM lead_capture_keywords WHERE id = ? AND business_id = ? LIMIT 1',
    [idNum, numBusinessId]
  );
  return updated?.[0];
}

export async function deleteCaptureKeyword(businessId, kwId) {
  const numBusinessId = Number(businessId);
  const idNum = Number(kwId);

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const before = (store.lead_capture_keywords || []).length;
    store.lead_capture_keywords = (store.lead_capture_keywords || []).filter(
      (k) => !(Number(k.id) === idNum && Number(k.business_id) === numBusinessId)
    );
    if (store.lead_capture_keywords.length === before) {
      const err = new Error('Capture keyword not found.');
      err.statusCode = 404;
      throw err;
    }
    saveMemoryStore();
    return { deleted: true };
  }

  await ensureLeadsTables();
  const res = await executeQuery(
    'DELETE FROM lead_capture_keywords WHERE id = ? AND business_id = ?',
    [idNum, numBusinessId]
  );
  if (!res?.affectedRows) {
    const err = new Error('Capture keyword not found.');
    err.statusCode = 404;
    throw err;
  }
  return { deleted: true };
}

export async function listLeadCustomMeta(businessId) {
  const numBusinessId = Number(businessId);
  if (isUsingFallback()) {
    const store = getMemoryStore();
    return (store.lead_custom_meta || [])
      .filter((m) => Number(m.business_id) === numBusinessId && (m.meta_type === 'status' || m.meta_type === 'source'))
      .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0) || Number(a.id) - Number(b.id));
  }

  await ensureLeadsTables();
  return executeQuery(
    `SELECT id, meta_type, meta_value, label, sort_order, created_at
     FROM lead_custom_meta
     WHERE business_id = ? AND meta_type IN ('status', 'source')
     ORDER BY sort_order ASC, id ASC`,
    [numBusinessId]
  );
}

export async function createLeadCustomMeta(businessId, { metaType, label, sort_order = 0 } = {}) {
  const numBusinessId = Number(businessId);
  const cleanType = metaType === 'source' ? 'source' : 'status';
  const cleanLabel = String(label || '').trim();
  if (!cleanLabel) {
    const err = new Error('Name is required.');
    err.statusCode = 400;
    throw err;
  }
  const cleanValue =
    cleanType === 'source'
      ? cleanLabel
      : cleanLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.lead_custom_meta) store.lead_custom_meta = [];
    const dup = store.lead_custom_meta.find(
      (m) => Number(m.business_id) === numBusinessId && m.meta_type === cleanType && m.meta_value === cleanValue
    );
    if (dup) {
      const err = new Error(`"${cleanLabel}" already exists.`);
      err.statusCode = 409;
      throw err;
    }
    const nextId = Math.max(0, ...store.lead_custom_meta.map((m) => Number(m.id) || 0)) + 1;
    const item = {
      id: nextId,
      business_id: numBusinessId,
      meta_type: cleanType,
      meta_value: cleanValue,
      label: cleanLabel,
      sort_order: Number(sort_order) || 0,
      created_at: new Date()
    };
    store.lead_custom_meta.push(item);
    saveMemoryStore();
    return item;
  }

  await ensureLeadsTables();
  const res = await executeQuery(
    `INSERT INTO lead_custom_meta (business_id, meta_type, meta_value, label, sort_order)
     VALUES (?, ?, ?, ?, ?)`,
    [numBusinessId, cleanType, cleanValue, cleanLabel, Number(sort_order) || 0]
  );
  const rows = await executeQuery('SELECT * FROM lead_custom_meta WHERE id = ? LIMIT 1', [res.insertId]);
  return rows?.[0];
}

export async function deleteLeadCustomMeta(businessId, metaId) {
  const numBusinessId = Number(businessId);
  const idNum = Number(metaId);
  if (isUsingFallback()) {
    const store = getMemoryStore();
    store.lead_custom_meta = (store.lead_custom_meta || []).filter(
      (m) => !(Number(m.id) === idNum && Number(m.business_id) === numBusinessId)
    );
    saveMemoryStore();
    return { deleted: true };
  }
  await ensureLeadsTables();
  await executeQuery('DELETE FROM lead_custom_meta WHERE id = ? AND business_id = ?', [idNum, numBusinessId]);
  return { deleted: true };
}

/**
 * Evaluate incoming WhatsApp reply (free-text or interactive/template button click)
 * against company Capture Keywords and automatically add/update Lead in Manage Customer Leads.
 */
export async function captureLeadFromInboundWebhook(
  businessId,
  { contactId = null, phone = null, contactName = null, msgType = 'text', textBody = '', rawMsg = null } = {}
) {
  try {
    const numBusinessId = Number(businessId);
    if (!numBusinessId || !phone) return null;

    const btnTitle =
      rawMsg?.interactive?.button_reply?.title ||
      rawMsg?.interactive?.list_reply?.title ||
      rawMsg?.button?.text ||
      '';
    const btnPayload =
      rawMsg?.interactive?.button_reply?.id ||
      rawMsg?.interactive?.list_reply?.id ||
      rawMsg?.button?.payload ||
      '';

    const candidates = [textBody, btnTitle, btnPayload]
      .map((v) => String(v || '').trim())
      .filter(Boolean);

    if (candidates.length === 0) return null;

    const keywords = await listCaptureKeywords(numBusinessId);
    const activeKeywords = (keywords || []).filter((k) => k.is_active !== 0 && String(k.keyword || '').trim());
    if (activeKeywords.length === 0) return null;

    let matchedKeyword = null;
    let matchedCandidate = candidates[0];

    for (const candidate of candidates) {
      const isNegativeCandidate = NEGATIVE_REPLY_PATTERN.test(candidate);
      for (const kwRow of activeKeywords) {
        const kwText = String(kwRow.keyword || '').trim();
        // Do not let "Not Interested" trigger a positive keyword like "interested" unless keyword itself starts with "not "/"no "
        if (isNegativeCandidate && !/^(not|no|never)\b/i.test(kwText)) {
          continue;
        }
        const regex = buildKeywordMatcherRegex(kwText);
        if (regex && regex.test(candidate)) {
          matchedKeyword = kwText;
          matchedCandidate = candidate;
          break;
        }
      }
      if (matchedKeyword) break;
    }

    if (!matchedKeyword) return null;

    const isButtonReply =
      msgType === 'button' ||
      msgType === 'interactive' ||
      Boolean(btnTitle || btnPayload);

    // Resolve most recent campaign sent to this contact for attribution
    let campaignName = null;
    try {
      if (isUsingFallback()) {
        const store = getMemoryStore();
        const normPhone = String(phone).replace(/\D/g, '').slice(-10);
        const rec = (store.campaign_recipients || [])
          .filter(
            (r) =>
              Number(r.business_id) === numBusinessId &&
              ((contactId && Number(r.contact_id) === Number(contactId)) ||
                (normPhone && String(r.phone || '').replace(/\D/g, '').slice(-10) === normPhone))
          )
          .sort((a, b) => Number(b.id) - Number(a.id))[0];
        if (rec) {
          const camp = (store.campaigns || []).find((c) => Number(c.id) === Number(rec.campaign_id));
          if (camp?.name) campaignName = camp.name;
        }
      } else {
        const normPhone = String(phone).replace(/\D/g, '').slice(-10);
        const campRows = await executeQuery(
          `SELECT c.name
           FROM campaign_recipients cr
           JOIN campaigns c ON c.id = cr.campaign_id
           WHERE cr.business_id = ?
             AND (
               (? IS NOT NULL AND cr.contact_id = ?)
               OR RIGHT(REPLACE(REPLACE(cr.phone, '+', ''), ' ', ''), 10) = ?
             )
           ORDER BY COALESCE(cr.sent_at, cr.created_at) DESC, cr.id DESC
           LIMIT 1`,
          [numBusinessId, contactId || null, contactId || null, normPhone]
        );
        if (campRows?.[0]?.name) {
          campaignName = campRows[0].name;
        }
      }
    } catch (_) {}

    const { defaultStatus } = await getCaptureSettings(numBusinessId);
    const triggerDesc = isButtonReply
      ? `Button clicked: "${matchedCandidate}" (matched keyword "${matchedKeyword}")`
      : `Chat reply: "${matchedCandidate}" (matched keyword "${matchedKeyword}")`;

    const existingLead = await findLeadByContactOrPhone(numBusinessId, {
      contactId,
      phone
    });

    let resultLead = existingLead;

    if (existingLead) {
      // Update campaign_name if not previously recorded and log the reply activity
      if (campaignName && !existingLead.campaign_name) {
        if (isUsingFallback()) {
          const store = getMemoryStore();
          const target = (store.leads || []).find((l) => Number(l.id) === existingLead.id);
          if (target) {
            target.campaign_name = campaignName;
            saveMemoryStore();
          }
        } else {
          await executeQuery(
            'UPDATE leads SET campaign_name = ?, updated_at = NOW() WHERE id = ? AND business_id = ?',
            [campaignName, existingLead.id, numBusinessId]
          );
        }
      }

      await recordLeadActivity({
        leadId: existingLead.id,
        businessId: numBusinessId,
        activityType: 'keyword_capture',
        title: `Auto-Capture Keyword: "${matchedKeyword}"`,
        description: triggerDesc,
        actorName: 'WhatsApp Auto-Capture'
      });

      resultLead = await getLeadById(numBusinessId, existingLead.id);
    } else {
      resultLead = await createLead(
        numBusinessId,
        {
          name: contactName || phone || 'WhatsApp Contact',
          phone,
          source: 'WhatsApp',
          status: defaultStatus || 'grey_lead',
          campaign_name: campaignName,
          added_by: isButtonReply
            ? `Auto-Capture (Button: ${matchedKeyword})`
            : `Auto-Capture (Keyword: ${matchedKeyword})`
        },
        { name: 'WhatsApp Auto-Capture' },
        { skipSocketEmit: true }
      );

      if (resultLead?.id) {
        await recordLeadActivity({
          leadId: resultLead.id,
          businessId: numBusinessId,
          activityType: 'keyword_capture',
          title: `Captured via "${matchedKeyword}"`,
          description: triggerDesc,
          actorName: 'WhatsApp Auto-Capture'
        });
      }
    }

    try {
      emitToTenant(numBusinessId, 'leads:updated', {
        lead: resultLead,
        matchedKeyword,
        trigger: isButtonReply ? 'button' : 'keyword'
      });
    } catch (_) {}

    logger.info(
      `🎯 [LeadAutoCapture] Captured lead ${phone} for biz ${numBusinessId} via ${isButtonReply ? 'button' : 'keyword'} "${matchedKeyword}"`
    );

    return resultLead;
  } catch (err) {
    logger.warn(`[LeadAutoCapture] Non-fatal error while evaluating inbound lead capture: ${err.message}`);
    return null;
  }
}

/**
 * Bulk upload / import leads (permitted for Workspace Owner & Team Leader).
 */
export async function importLeadsBulk(businessId, rows = [], user = null) {
  const numBusinessId = Number(businessId);
  if (!Array.isArray(rows) || rows.length === 0) {
    const err = new Error('Please upload at least one lead row.');
    err.statusCode = 400;
    throw err;
  }

  await ensureLeadsTables();

  const existingPhones = new Set();
  if (isUsingFallback()) {
    const store = getMemoryStore();
    (store.leads || [])
      .filter((l) => Number(l.business_id) === numBusinessId)
      .forEach((l) => {
        if (l.phone) existingPhones.add(String(l.phone).trim());
      });
  } else {
    const phoneRows = await executeQuery(
      'SELECT phone FROM leads WHERE business_id = ?',
      [numBusinessId]
    );
    phoneRows.forEach((r) => {
      if (r.phone) existingPhones.add(String(r.phone).trim());
    });
  }

  let imported = 0;
  let skipped = 0;
  const errors = [];
  const assignedCounts = new Map();

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i] || {};
    const name = String(row.name || '').trim();
    const rawPhone = String(row.phone || '').trim();
    if (!name || !rawPhone) {
      errors.push(`Row ${i + 1}: Missing name or phone`);
      continue;
    }

    const phoneResult = normalizePhone(rawPhone, '91');
    if (!phoneResult.isValid) {
      errors.push(`Row ${i + 1}: ${phoneResult.error || 'Invalid mobile number'}`);
      continue;
    }

    if (existingPhones.has(phoneResult.phone)) {
      skipped += 1;
      continue;
    }

    try {
      const created = await createLead(
        numBusinessId,
        {
          name,
          phone: phoneResult.phone,
          email: row.email,
          state: row.state,
          district: row.district,
          source: row.source || 'CSV Upload',
          status: row.status || 'new_lead',
          campaign_name: row.campaign_name || row.campaignName,
          company_name: row.company_name || row.companyName,
          dl_number: row.dl_number || row.dlNumber,
          gst_number: row.gst_number || row.gstNumber,
          assigned_to: row.assigned_to || row.assignedTo
        },
        user,
        { skipNotification: true, skipSocketEmit: true }
      );
      existingPhones.add(phoneResult.phone);
      imported += 1;
      if (created?.assigned_to) {
        const uid = Number(created.assigned_to);
        assignedCounts.set(uid, (assignedCounts.get(uid) || 0) + 1);
      }
    } catch (err) {
      errors.push(`Row ${i + 1}: ${err.message}`);
    }
  }

  if (imported > 0) {
    try {
      await notifyLeadOrInboxUsers({
        businessId: numBusinessId,
        title: `Bulk Leads Uploaded (${imported})`,
        message: `${imported} new lead(s) added to Leads Manager${skipped ? ` (${skipped} duplicates skipped)` : ''}.`,
        type: 'success',
        link: '/leads'
      });
      for (const [uid, cnt] of assignedCounts.entries()) {
        await notifyLeadOrInboxUsers({
          businessId: numBusinessId,
          assignedUserId: uid,
          includeOwnersAndAdmins: false,
          title: `${cnt} Lead${cnt > 1 ? 's' : ''} Allotted to You`,
          message: `${cnt} uploaded lead(s) were assigned to you in Leads Manager.`,
          type: 'info',
          link: '/leads'
        });
      }
    } catch (_) {}
  }

  try {
    emitToTenant(numBusinessId, 'leads:updated', { imported, skipped });
  } catch (_) {}

  return {
    total: rows.length,
    imported,
    skipped,
    failed: errors.length,
    errors: errors.slice(0, 20)
  };
}

/**
 * Export leads as CSV (Owner & SuperAdmin only).
 */
export async function exportLeadsCsv(businessId, filters = {}) {
  const numBusinessId = Number(businessId);
  let records = [];

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const usersMap = {};
    (store.users || []).forEach((u) => {
      usersMap[Number(u.id)] = u.name || u.email;
    });
    const allBusinessLeads = (store.leads || [])
      .filter((l) => Number(l.business_id) === numBusinessId)
      .map((l) => formatLeadRecord(l, usersMap));
    records = applyInMemoryFilters(allBusinessLeads, filters).sort(
      (a, b) => new Date(b.created_at) - new Date(a.created_at)
    );
  } else {
    await ensureLeadsTables();
    const { whereSql, params } = buildMySqlLeadsWhere(numBusinessId, filters);
    const rows = await executeQuery(
      `SELECT l.*, COALESCE(u.name, u.email) AS assigned_to_name
       FROM leads l
       LEFT JOIN users u ON l.assigned_to = u.id
       WHERE ${whereSql}
       ORDER BY l.created_at DESC, l.id DESC`,
      params
    );
    records = rows.map((r) => formatLeadRecord(r));
  }

  const headers = [
    'Name',
    'Phone',
    'Email',
    'Company',
    'Status',
    'Source',
    'Campaign',
    'Assigned To',
    'State',
    'District',
    'DL Number',
    'GST Number',
    'Created At'
  ];

  const escapeCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [headers.map(escapeCell).join(',')];

  for (const lead of records) {
    lines.push(
      [
        lead.name || '',
        lead.phone || '',
        lead.email || '',
        lead.company_name || '',
        LEAD_STATUS_LABELS[lead.status] || lead.status || '',
        lead.source || '',
        lead.campaign_name || '',
        lead.assigned_to_name || 'Unassigned',
        lead.state || '',
        lead.district || '',
        lead.dl_number || '',
        lead.gst_number || '',
        lead.created_at ? new Date(lead.created_at).toISOString() : ''
      ]
        .map(escapeCell)
        .join(',')
    );
  }

  return lines.join('\n');
}
