import { executeQuery, isUsingFallback, getMemoryStore } from '../../database/db.js';
import { enqueueCampaign } from '../../queues/campaignQueue.js';
import { createAuditLog } from '../logs/logs.service.js';
import { createNotification } from '../notifications/notifications.service.js';
import { emitToTenant } from '../../socket.js';
import logger from '../../utils/logger.js';
import { encodeHashId, decodeHashId } from '../../utils/hashId.js';

export async function listCampaigns(businessId) {
  if (isUsingFallback()) {
    const store = getMemoryStore();
    return store.campaigns
      .filter(c => c.business_id === Number(businessId))
      .sort((a, b) => b.id - a.id)
      .map(c => ({ ...c, hash_id: encodeHashId(c.id) }));
  }

  const rows = await executeQuery(
    `SELECT c.*, t.name as template_name, wa.display_name as account_name 
     FROM campaigns c
     LEFT JOIN templates t ON c.template_id = t.id
     LEFT JOIN whatsapp_accounts wa ON c.whatsapp_account_id = wa.id
     WHERE c.business_id = ?
     ORDER BY c.created_at DESC`,
    [businessId]
  );
  return rows.map(c => ({ ...c, hash_id: encodeHashId(c.id) }));
}

export async function getCampaignDetails(businessId, campaignId) {
  const strId = String(campaignId || '').trim();
  if (/^\d+$/.test(strId)) {
    const error = new Error('Direct numeric campaign IDs are disabled for security. Please use the verified secure link from Campaigns.');
    error.statusCode = 403;
    throw error;
  }

  const numericId = decodeHashId(campaignId);
  if (!numericId) {
    const error = new Error('Campaign not found or invalid identifier.');
    error.statusCode = 404;
    throw error;
  }

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const campaign = store.campaigns.find(c => c.id === Number(numericId) && c.business_id === Number(businessId));
    if (!campaign) {
      const error = new Error('Campaign not found');
      error.statusCode = 404;
      throw error;
    }
    const template = store.templates.find(t => t.id === campaign.template_id);
    const account = store.whatsapp_accounts.find(a => a.id === campaign.whatsapp_account_id);
    const recipients = store.campaign_recipients.filter(r => r.campaign_id === Number(numericId));
    return {
      campaign: {
        ...campaign,
        hash_id: encodeHashId(campaign.id),
        template_name: template?.name || 'welcome_msg',
        template_components: template?.components || [],
        account_name: account?.display_name || account?.phone_number || 'Primary WhatsApp Account',
        account_phone: account?.phone_number || ''
      },
      recipients
    };
  }

  const campaigns = await executeQuery(
    `SELECT c.*, t.name as template_name, t.components as template_components, wa.display_name as account_name, wa.phone_number as account_phone
     FROM campaigns c
     LEFT JOIN templates t ON c.template_id = t.id
     LEFT JOIN whatsapp_accounts wa ON c.whatsapp_account_id = wa.id
     WHERE c.business_id = ? AND c.id = ? LIMIT 1`,
    [businessId, numericId]
  );

  if (campaigns.length === 0) {
    const error = new Error('Campaign not found');
    error.statusCode = 404;
    throw error;
  }

  const recipients = await executeQuery(
    `SELECT cr.*, c.name as contact_name
     FROM campaign_recipients cr
     LEFT JOIN contacts c ON cr.contact_id = c.id
     WHERE cr.business_id = ? AND cr.campaign_id = ?
     ORDER BY cr.id ASC LIMIT 100`,
    [businessId, numericId]
  );

  const camp = campaigns[0];
  camp.hash_id = encodeHashId(camp.id);
  return { campaign: camp, recipients };
}

export async function previewAudience(businessId, { tagIds = [], contactIds = [], groupIds = [], excludeTagIds = [] } = {}) {
  if (isUsingFallback()) {
    const store = getMemoryStore();
    let eligible = (store.contacts || []).filter(c => c.business_id === Number(businessId) && (c.status === 'active' || !c.status));

    if (Array.isArray(contactIds) && contactIds.length > 0) {
      const cIdNums = contactIds.map(Number);
      eligible = eligible.filter(c => cIdNums.includes(c.id));
    } else if (Array.isArray(groupIds) && groupIds.length > 0) {
      const gIdNums = groupIds.map(Number);
      const matchContactIds = (store.contact_group_members || []).filter(m => gIdNums.includes(m.group_id)).map(m => m.contact_id);
      eligible = eligible.filter(c => matchContactIds.includes(c.id));
    } else if (Array.isArray(tagIds) && tagIds.length > 0) {
      const matchContactIds = (store.contact_tags || []).filter(ct => tagIds.includes(ct.tag_id)).map(ct => ct.contact_id);
      eligible = eligible.filter(c => matchContactIds.includes(c.id));
    }

    return {
      estimatedCount: eligible.length,
      sampleContacts: eligible.slice(0, 5)
    };
  }

  let sql = `
    SELECT c.id, c.name, c.phone, c.email, c.is_opted_in
    FROM contacts c
    WHERE c.business_id = ? AND (c.status = 'active' OR c.status IS NULL)
  `;
  const params = [businessId];

  if (Array.isArray(contactIds) && contactIds.length > 0) {
    const cPlaceholders = contactIds.map(() => '?').join(',');
    sql += ` AND c.id IN (${cPlaceholders})`;
    params.push(...contactIds.map(Number));
  } else if (Array.isArray(groupIds) && groupIds.length > 0) {
    const gPlaceholders = groupIds.map(() => '?').join(',');
    sql += ` AND EXISTS (SELECT 1 FROM contact_group_members gm WHERE gm.contact_id = c.id AND gm.group_id IN (${gPlaceholders}))`;
    params.push(...groupIds.map(Number));
  } else if (Array.isArray(tagIds) && tagIds.length > 0) {
    const tPlaceholders = tagIds.map(() => '?').join(',');
    sql += ` AND EXISTS (SELECT 1 FROM contact_tags ct WHERE ct.contact_id = c.id AND ct.tag_id IN (${tPlaceholders}))`;
    params.push(...tagIds.map(Number));
  }

  const rows = await executeQuery(sql, params);
  return {
    estimatedCount: rows.length,
    sampleContacts: rows.slice(0, 5)
  };
}

function resolveTierDailyLimit(tier) {
  const t = String(tier || 'TIER_250').toUpperCase().trim();
  if (t.includes('UNLIMITED')) return null;
  if (t.includes('100K')) return 100000;
  if (t.includes('10K')) return 10000;
  if (t.includes('2K')) return 2000;
  if (t.includes('1K') || t === 'STANDARD') return 1000;
  if (t.includes('250')) return 250;
  if (t.includes('50')) return 50;
  const digits = parseInt(t.replace(/[^0-9]/g, ''), 10);
  return Number.isFinite(digits) && digits > 0 ? digits : 250;
}

export async function preflightCheck(businessId, { campaignId, whatsappAccountId, whatsappAccountIds = [], templateId, tagIds = [], contactIds = [], groupIds = [] } = {}) {
  const issues = [];

  if (campaignId) {
    let camp;
    if (isUsingFallback()) {
      const store = getMemoryStore();
      camp = store.campaigns.find(c => c.id === Number(campaignId) && c.business_id === Number(businessId));
    } else {
      const cRows = await executeQuery('SELECT * FROM campaigns WHERE id = ? AND business_id = ?', [campaignId, businessId]);
      camp = cRows[0];
    }
    if (camp) {
      if (!whatsappAccountId && whatsappAccountIds.length === 0) {
        whatsappAccountId = camp.whatsapp_account_id;
        const rawMappings = typeof camp.variable_mappings === 'string'
          ? JSON.parse(camp.variable_mappings || '{}')
          : (camp.variable_mappings || {});
        if (Array.isArray(rawMappings.sender_account_ids) && rawMappings.sender_account_ids.length > 0) {
          whatsappAccountIds = rawMappings.sender_account_ids;
        }
      }
      if (!templateId) {
        templateId = camp.template_id;
      }
    }
  }

  const accountIdsList = Array.isArray(whatsappAccountIds) && whatsappAccountIds.length > 0
    ? whatsappAccountIds.map(Number)
    : (whatsappAccountId ? [Number(whatsappAccountId)] : []);

  // 1. Verify WhatsApp Account(s)
  let accounts = [];
  if (isUsingFallback()) {
    const store = getMemoryStore();
    accounts = (store.whatsapp_accounts || []).filter(a => accountIdsList.includes(a.id) && a.business_id === Number(businessId));
    if (accounts.length === 0 && whatsappAccountId) {
      const single = (store.whatsapp_accounts || []).find(a => a.id === Number(whatsappAccountId) && a.business_id === Number(businessId));
      if (single) accounts = [single];
    }
  } else {
    if (accountIdsList.length > 0) {
      const placeholders = accountIdsList.map(() => '?').join(',');
      accounts = await executeQuery(
        `SELECT * FROM whatsapp_accounts 
         WHERE id IN (${placeholders}) 
           AND business_id = ? 
           AND (admin_status IS NULL OR admin_status != 'DEACTIVE')`,
        [...accountIdsList, businessId]
      );
    }
  }

  const primaryAccount = accounts[0];

  if (!primaryAccount) {
    issues.push('WhatsApp Account is not connected or has been deactivated by SuperAdmin.');
  } else if (accounts.some(a => a.status === 'disconnected' || a.status === 'restricted')) {
    issues.push('One or more selected WhatsApp Accounts are disconnected or require reauthorization.');
  }

  // 2. Verify Template Approval
  let template;
  if (isUsingFallback()) {
    const store = getMemoryStore();
    template = store.templates.find(t => t.id === Number(templateId) && t.business_id === Number(businessId));
  } else {
    const tRows = await executeQuery('SELECT * FROM templates WHERE id = ? AND business_id = ?', [templateId, businessId]);
    template = tRows[0];
  }

  if (!template) {
    issues.push('Selected template was not found.');
  } else if (template.status !== 'APPROVED') {
    issues.push(`Selected template status is "${template.status}". Only Meta-APPROVED templates can be sent.`);
  } else if (template.name === 'hello_world' && accounts.some(a => a.phone_number?.includes('+91') || a.display_name?.includes('Indian'))) {
    issues.push("Meta Policy Restriction (#131058): The 'hello_world' sample template can only be sent from Meta Public Test Numbers (+1 555-199-9056). Real Indian registered numbers require custom approved templates (e.g. welcome_msg).");
  }

  // 3. Audience Count
  let audienceCount = 0;
  if (campaignId) {
    if (isUsingFallback()) {
      const store = getMemoryStore();
      audienceCount = store.campaign_recipients.filter(cr => cr.campaign_id === Number(campaignId)).length;
    } else {
      const recRows = await executeQuery('SELECT COUNT(*) as count FROM campaign_recipients WHERE campaign_id = ?', [campaignId]);
      audienceCount = recRows[0]?.count || 0;
    }
  } else {
    const audience = await previewAudience(businessId, { tagIds, contactIds, groupIds });
    audienceCount = audience.estimatedCount;
  }

  if (audienceCount === 0) {
    issues.push('No eligible opted-in contacts found matching selected audience filters.');
  }

  // 4. Daily Limit, Sent in last 24h & Left Today for selected account(s)
  const effectiveAccountIds = accounts.length > 0 ? accounts.map(a => Number(a.id)) : accountIdsList;
  const hasUnlimited = accounts.some(a => resolveTierDailyLimit(a.messaging_limit_tier) === null);
  const dailyLimit = hasUnlimited
    ? null
    : (accounts.length > 0
        ? accounts.reduce((sum, a) => sum + (resolveTierDailyLimit(a.messaging_limit_tier) || 0), 0)
        : 250);

  let sentLast24h = 0;
  const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const campMsgs = (store.messages || []).filter(m =>
      Number(m.business_id) === Number(businessId) &&
      (effectiveAccountIds.length === 0 || effectiveAccountIds.includes(Number(m.whatsapp_account_id))) &&
      String(m.direction || '').toLowerCase() === 'outbound' &&
      ['sent', 'delivered', 'read'].includes(String(m.status || 'sent').toLowerCase()) &&
      new Date(m.created_at || 0).getTime() >= cutoffMs
    ).length;
    const directMsgs = (store.whatsapp_messages || []).filter(m =>
      Number(m.business_id) === Number(businessId) &&
      (effectiveAccountIds.length === 0 || effectiveAccountIds.includes(Number(m.whatsapp_account_id))) &&
      String(m.direction || '').toUpperCase() === 'OUTBOUND' &&
      String(m.message_status || '').toLowerCase() !== 'failed' &&
      new Date(m.sent_at || m.created_at || 0).getTime() >= cutoffMs
    ).length;
    sentLast24h = campMsgs + directMsgs;
  } else if (effectiveAccountIds.length > 0) {
    const accPlaceholders = effectiveAccountIds.map(() => '?').join(',');
    let campSent24h = 0;
    let directSent24h = 0;
    try {
      const mRows = await executeQuery(
        `SELECT COUNT(*) as total FROM messages
         WHERE business_id = ?
           AND whatsapp_account_id IN (${accPlaceholders})
           AND LOWER(direction) = 'outbound'
           AND status IN ('sent', 'delivered', 'read')
           AND created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)`,
        [Number(businessId), ...effectiveAccountIds]
      );
      campSent24h = Number(mRows?.[0]?.total || 0);
    } catch (_) {}

    try {
      const wRows = await executeQuery(
        `SELECT COUNT(*) as total FROM whatsapp_messages
         WHERE business_id = ?
           AND whatsapp_account_id IN (${accPlaceholders})
           AND direction = 'OUTBOUND'
           AND COALESCE(message_status, '') != 'failed'
           AND COALESCE(sent_at, created_at) >= DATE_SUB(NOW(), INTERVAL 24 HOUR)`,
        [Number(businessId), ...effectiveAccountIds]
      );
      directSent24h = Number(wRows?.[0]?.total || 0);
    } catch (_) {}

    sentLast24h = campSent24h + directSent24h;
  }

  const leftToday = dailyLimit === null ? null : Math.max(0, dailyLimit - sentLast24h);

  return {
    canProceed: issues.length === 0,
    issues,
    audienceCount,
    template: template ? {
      id: template.id,
      name: template.name,
      status: template.status,
      category: template.category
    } : null,
    dailyLimit,
    sentLast24h,
    leftToday,
    messagingTier: primaryAccount?.messaging_limit_tier || 'TIER_250',
    estimatedCost: 'Rate card estimates apply based on Meta promotional rates per country.'
  };
}

async function resolveAndReplaceCampaignRecipients(businessId, campaignId, { tagIds = [], contactIds = [], groupIds = [] } = {}) {
  const numBusinessId = Number(businessId);
  const numCampaignId = Number(campaignId);

  if (isUsingFallback()) {
    const store = getMemoryStore();
    store.campaign_recipients = (store.campaign_recipients || []).filter(r => r.campaign_id !== numCampaignId);

    let eligibleContacts = (store.contacts || []).filter(
      c => c.business_id === numBusinessId &&
        (c.status === 'active' || !c.status) &&
        (c.is_opted_in === null || c.is_opted_in === undefined || c.is_opted_in === true || c.is_opted_in === 1)
    );
    if (Array.isArray(contactIds) && contactIds.length > 0) {
      const cIdNums = contactIds.map(Number);
      eligibleContacts = eligibleContacts.filter(c => cIdNums.includes(c.id));
    } else if (Array.isArray(groupIds) && groupIds.length > 0) {
      const gIdNums = groupIds.map(Number);
      const matchContactIds = (store.contact_group_members || []).filter(m => gIdNums.includes(m.group_id)).map(m => m.contact_id);
      eligibleContacts = eligibleContacts.filter(c => matchContactIds.includes(c.id));
    } else if (Array.isArray(tagIds) && tagIds.length > 0) {
      const tIdNums = tagIds.map(Number);
      const matchContactIds = (store.contact_tags || []).filter(ct => tIdNums.includes(ct.tag_id)).map(ct => ct.contact_id);
      eligibleContacts = eligibleContacts.filter(c => matchContactIds.includes(c.id));
    }

    eligibleContacts.forEach((c) => {
      store.campaign_recipients.push({
        id: store.campaign_recipients.length + 1,
        business_id: numBusinessId,
        campaign_id: numCampaignId,
        contact_id: c.id,
        phone: c.phone,
        status: 'pending',
        created_at: new Date()
      });
    });

    return eligibleContacts.length;
  }

  let contactSelectSql = `
    SELECT c.id, c.phone 
    FROM contacts c 
    WHERE c.business_id = ? 
      AND (c.status = 'active' OR c.status IS NULL)
      AND (c.is_opted_in IS NULL OR c.is_opted_in = TRUE OR c.is_opted_in = 1)
  `;
  const params = [numBusinessId];

  if (Array.isArray(contactIds) && contactIds.length > 0) {
    const cPlaceholders = contactIds.map(() => '?').join(',');
    contactSelectSql += ` AND c.id IN (${cPlaceholders})`;
    params.push(...contactIds.map(Number));
  } else if (Array.isArray(groupIds) && groupIds.length > 0) {
    const gPlaceholders = groupIds.map(() => '?').join(',');
    contactSelectSql += ` AND EXISTS (SELECT 1 FROM contact_group_members gm WHERE gm.contact_id = c.id AND gm.group_id IN (${gPlaceholders}))`;
    params.push(...groupIds.map(Number));
  } else if (Array.isArray(tagIds) && tagIds.length > 0) {
    const tPlaceholders = tagIds.map(() => '?').join(',');
    contactSelectSql += ` AND EXISTS (SELECT 1 FROM contact_tags ct WHERE ct.contact_id = c.id AND ct.tag_id IN (${tPlaceholders}))`;
    params.push(...tagIds.map(Number));
  }

  const contacts = await executeQuery(contactSelectSql, params);
  await executeQuery('DELETE FROM campaign_recipients WHERE campaign_id = ? AND business_id = ?', [numCampaignId, numBusinessId]);

  const BATCH_SIZE = 500;
  for (let i = 0; i < contacts.length; i += BATCH_SIZE) {
    const chunk = contacts.slice(i, i + BATCH_SIZE);
    const placeholders = chunk.map(() => '(?, ?, ?, ?, "pending")').join(', ');
    const values = [];
    for (const c of chunk) {
      values.push(numBusinessId, numCampaignId, c.id, c.phone);
    }
    await executeQuery(
      `INSERT IGNORE INTO campaign_recipients (business_id, campaign_id, contact_id, phone, status) VALUES ${placeholders}`,
      values
    );
  }

  await executeQuery('UPDATE campaigns SET total_recipients = ? WHERE id = ?', [contacts.length, numCampaignId]);
  return contacts.length;
}

export async function createCampaign(businessId, { name, purpose, whatsappAccountId, whatsappAccountIds = [], templateId, tagIds = [], contactIds = [], groupIds = [], variableMappings = {}, headerMediaUrl = null, scheduledAt = null }, userId = null, ipAddress = '127.0.0.1') {
  const audience = await previewAudience(businessId, { tagIds, contactIds, groupIds });

  // Support single or multiple sending accounts
  const accountIdsList = Array.isArray(whatsappAccountIds) && whatsappAccountIds.length > 0 
    ? whatsappAccountIds.map(Number) 
    : [Number(whatsappAccountId)];
  const primaryAccountId = accountIdsList[0];

  const resolvedHeaderMediaUrl = (headerMediaUrl || variableMappings?.header_media_url || '').trim();
  const enrichedMappings = {
    ...variableMappings,
    sender_account_ids: accountIdsList,
    audience_selection: { tagIds, contactIds, groupIds },
    ...(resolvedHeaderMediaUrl ? { header_media_url: resolvedHeaderMediaUrl } : {})
  };

  const isScheduled = Boolean(scheduledAt && new Date(scheduledAt).getTime() > Date.now());
  const initialStatus = isScheduled ? 'scheduled' : 'draft';
  const parsedScheduledAt = isScheduled ? new Date(scheduledAt) : null;

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const newId = store.campaigns.length + 1;
    const campaign = {
      id: newId,
      business_id: Number(businessId),
      whatsapp_account_id: primaryAccountId,
      template_id: Number(templateId),
      created_by: userId ? Number(userId) : null,
      name,
      purpose,
      status: initialStatus,
      total_recipients: audience.estimatedCount,
      sent_count: 0,
      delivered_count: 0,
      read_count: 0,
      failed_count: 0,
      scheduled_at: parsedScheduledAt,
      variable_mappings: enrichedMappings,
      created_at: new Date()
    };
    store.campaigns.push(campaign);
    campaign.total_recipients = await resolveAndReplaceCampaignRecipients(businessId, newId, { tagIds, contactIds, groupIds });

    if (isScheduled) {
      createAuditLog({
        businessId: Number(businessId),
        userId: userId ? Number(userId) : null,
        action: 'CAMPAIGN_SCHEDULE',
        entityType: 'CAMPAIGNS',
        entityId: newId,
        details: { message: `Campaign "${name}" scheduled for broadcast at ${parsedScheduledAt.toISOString()}` },
        ipAddress
      }).catch(() => {});

      createNotification({
        businessId: Number(businessId),
        title: 'Campaign Scheduled',
        message: `Campaign "${name}" has been scheduled for broadcast on ${parsedScheduledAt.toLocaleString()}.`,
        type: 'info',
        link: `/campaigns/${encodeHashId(newId)}`
      }).catch(() => {});
    }

    return { ...campaign, hash_id: encodeHashId(newId) };
  }

  const result = await executeQuery(
    `INSERT INTO campaigns (business_id, whatsapp_account_id, template_id, created_by, name, purpose, status, total_recipients, variable_mappings, scheduled_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [businessId, primaryAccountId, templateId, userId || null, name, purpose, initialStatus, audience.estimatedCount, JSON.stringify(enrichedMappings), parsedScheduledAt]
  );
  const campaignId = result.insertId;
  const recipientCount = await resolveAndReplaceCampaignRecipients(businessId, campaignId, { tagIds, contactIds, groupIds });

  logger.info(`[CreateCampaign] Saved ${recipientCount} recipients for Campaign #${campaignId} (Status: ${initialStatus})`);

  if (isScheduled) {
    createAuditLog({
      businessId,
      userId: userId || null,
      action: 'CAMPAIGN_SCHEDULE',
      entityType: 'CAMPAIGNS',
      entityId: campaignId,
      details: { message: `Campaign "${name}" scheduled for broadcast at ${parsedScheduledAt.toISOString()}` },
      ipAddress
    }).catch(() => {});

    createNotification({
      businessId,
      title: 'Campaign Scheduled',
      message: `Campaign "${name}" has been scheduled for broadcast on ${parsedScheduledAt.toLocaleString()}.`,
      type: 'info',
      link: `/campaigns/${encodeHashId(campaignId)}`
    }).catch(() => {});
  } else {
    createAuditLog({
      businessId,
      userId: userId || null,
      action: 'CAMPAIGN_CREATE',
      entityType: 'CAMPAIGNS',
      entityId: campaignId,
      details: { message: `Campaign "${name}" saved as draft with ${recipientCount} recipients` },
      ipAddress
    }).catch(() => {});
  }

  return {
    id: campaignId,
    hash_id: encodeHashId(campaignId),
    name,
    total_recipients: recipientCount,
    status: initialStatus,
    scheduled_at: parsedScheduledAt
  };
}

export async function updateCampaign(businessId, campaignId, { name, purpose, whatsappAccountId, whatsappAccountIds = [], templateId, tagIds = [], contactIds = [], groupIds = [], variableMappings = {}, headerMediaUrl = null, scheduledAt = null }, userId = null, ipAddress = '127.0.0.1') {
  const bId = Number(businessId);
  const cId = decodeHashId(campaignId);
  if (!cId) {
    const error = new Error('Campaign not found or invalid identifier');
    error.statusCode = 404;
    throw error;
  }

  const accountIdsList = Array.isArray(whatsappAccountIds) && whatsappAccountIds.length > 0
    ? whatsappAccountIds.map(Number)
    : [Number(whatsappAccountId)];
  const primaryAccountId = accountIdsList[0];

  const resolvedHeaderMediaUrl = (headerMediaUrl || variableMappings?.header_media_url || '').trim();
  const enrichedMappings = {
    ...variableMappings,
    sender_account_ids: accountIdsList,
    audience_selection: { tagIds, contactIds, groupIds },
    ...(resolvedHeaderMediaUrl ? { header_media_url: resolvedHeaderMediaUrl } : {})
  };

  const isScheduled = Boolean(scheduledAt && new Date(scheduledAt).getTime() > Date.now());
  const nextStatus = isScheduled ? 'scheduled' : 'draft';
  const parsedScheduledAt = isScheduled ? new Date(scheduledAt) : null;

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const camp = (store.campaigns || []).find(c => c.id === cId && c.business_id === bId);
    if (!camp) {
      const error = new Error('Campaign not found');
      error.statusCode = 404;
      throw error;
    }
    if (!['draft', 'scheduled'].includes(String(camp.status || '').toLowerCase())) {
      const error = new Error('Only draft or scheduled campaigns can be edited');
      error.statusCode = 400;
      throw error;
    }
    camp.name = name || camp.name;
    camp.purpose = purpose ?? camp.purpose;
    camp.whatsapp_account_id = primaryAccountId || camp.whatsapp_account_id;
    camp.template_id = Number(templateId) || camp.template_id;
    camp.variable_mappings = enrichedMappings;
    camp.scheduled_at = parsedScheduledAt;
    camp.status = nextStatus;
    camp.total_recipients = await resolveAndReplaceCampaignRecipients(bId, cId, { tagIds, contactIds, groupIds });
    return { ...camp, hash_id: encodeHashId(cId) };
  }

  const rows = await executeQuery('SELECT id, status FROM campaigns WHERE id = ? AND business_id = ? LIMIT 1', [cId, bId]);
  if (!rows.length) {
    const error = new Error('Campaign not found');
    error.statusCode = 404;
    throw error;
  }
  if (!['draft', 'scheduled'].includes(String(rows[0].status || '').toLowerCase())) {
    const error = new Error('Only draft or scheduled campaigns can be edited');
    error.statusCode = 400;
    throw error;
  }

  await executeQuery(
    `UPDATE campaigns
     SET name = ?, purpose = ?, whatsapp_account_id = ?, template_id = ?, variable_mappings = ?, scheduled_at = ?, status = ?, updated_at = NOW()
     WHERE id = ? AND business_id = ?`,
    [name, purpose || null, primaryAccountId, Number(templateId), JSON.stringify(enrichedMappings), parsedScheduledAt, nextStatus, cId, bId]
  );

  const recipientCount = await resolveAndReplaceCampaignRecipients(bId, cId, { tagIds, contactIds, groupIds });
  return {
    id: cId,
    hash_id: encodeHashId(cId),
    name,
    total_recipients: recipientCount,
    status: nextStatus,
    scheduled_at: parsedScheduledAt
  };
}

export async function deleteCampaign(businessId, campaignId) {
  const bId = Number(businessId);
  const cId = decodeHashId(campaignId);
  if (!cId) {
    const error = new Error('Campaign not found or invalid identifier');
    error.statusCode = 404;
    throw error;
  }

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const exists = (store.campaigns || []).some(c => c.id === cId && c.business_id === bId);
    if (!exists) {
      const error = new Error('Campaign not found');
      error.statusCode = 404;
      throw error;
    }
    store.campaign_recipients = (store.campaign_recipients || []).filter(r => r.campaign_id !== cId);
    store.campaigns = (store.campaigns || []).filter(c => !(c.id === cId && c.business_id === bId));
    return { success: true };
  }

  const rows = await executeQuery('SELECT id FROM campaigns WHERE id = ? AND business_id = ? LIMIT 1', [cId, bId]);
  if (!rows.length) {
    const error = new Error('Campaign not found');
    error.statusCode = 404;
    throw error;
  }

  await executeQuery('DELETE FROM campaign_recipients WHERE campaign_id = ? AND business_id = ?', [cId, bId]);
  await executeQuery('DELETE FROM campaigns WHERE id = ? AND business_id = ?', [cId, bId]);
  return { success: true };
}

export async function startCampaign(businessId, campaignId, userId = null, ipAddress = '127.0.0.1') {
  const bId = Number(businessId);
  const cId = decodeHashId(campaignId, true);
  if (!cId) {
    const error = new Error('Campaign not found or invalid identifier');
    error.statusCode = 404;
    throw error;
  }

  let exists = false;
  if (isUsingFallback()) {
    const store = getMemoryStore();
    exists = store.campaigns.some(c => c.id === cId && c.business_id === bId);
  } else {
    const rows = await executeQuery('SELECT id FROM campaigns WHERE id = ? AND business_id = ? LIMIT 1', [cId, bId]);
    exists = rows.length > 0;
  }
  if (!exists) {
    const error = new Error('Campaign not found');
    error.statusCode = 404;
    throw error;
  }

  // If campaign references a disconnected account while workspace now has a connected primary account, rebind cleanly
  if (isUsingFallback()) {
    const store = getMemoryStore();
    const camp = (store.campaigns || []).find(c => c.id === cId && c.business_id === bId);
    const boundAcc = camp ? (store.whatsapp_accounts || []).find(a => a.id === camp.whatsapp_account_id) : null;
    if (camp && (!boundAcc || boundAcc.status !== 'connected')) {
      const connectedPrimary = (store.whatsapp_accounts || []).find(a => a.business_id === bId && a.status === 'connected');
      if (connectedPrimary) camp.whatsapp_account_id = connectedPrimary.id;
    }
  } else {
    const campRows = await executeQuery('SELECT whatsapp_account_id FROM campaigns WHERE id = ? AND business_id = ? LIMIT 1', [cId, bId]);
    const currentAccId = campRows?.[0]?.whatsapp_account_id;
    const accRows = currentAccId
      ? await executeQuery('SELECT status FROM whatsapp_accounts WHERE id = ? AND business_id = ? LIMIT 1', [currentAccId, bId])
      : [];
    if (!accRows[0] || accRows[0].status !== 'connected') {
      const connectedRows = await executeQuery(
        "SELECT id FROM whatsapp_accounts WHERE business_id = ? AND status = 'connected' ORDER BY is_primary DESC, updated_at DESC, id DESC LIMIT 1",
        [bId]
      );
      if (connectedRows[0]?.id) {
        await executeQuery('UPDATE campaigns SET whatsapp_account_id = ? WHERE id = ? AND business_id = ?', [
          connectedRows[0].id,
          cId,
          bId
        ]);
      }
    }
  }

  const preflight = await preflightCheck(businessId, { campaignId: cId });
  await enqueueCampaign(cId, businessId);
  createAuditLog({
    businessId,
    userId: userId || null,
    action: 'CAMPAIGN_LAUNCH',
    entityType: 'CAMPAIGNS',
    entityId: cId,
    details: { message: `Campaign broadcast launched`, preflightReady: preflight.canProceed },
    ipAddress
  }).catch(() => {});
  return { success: true, hash_id: encodeHashId(cId), message: 'Campaign queued for dispatch' };
}

export async function pauseCampaign(businessId, campaignId) {
  const bId = Number(businessId);
  const cId = decodeHashId(campaignId);
  if (!cId) {
    const error = new Error('Campaign not found or invalid identifier');
    error.statusCode = 404;
    throw error;
  }

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const c = store.campaigns.find(camp => camp.id === cId && camp.business_id === bId);
    if (c) c.status = 'paused';
  } else {
    await executeQuery('UPDATE campaigns SET status = "paused" WHERE id = ? AND business_id = ?', [cId, bId]);
  }

  emitToTenant(bId, 'campaign:status_update', {
    campaignId: cId,
    status: 'paused'
  });

  return { success: true, status: 'paused' };
}

export async function cancelCampaign(businessId, campaignId) {
  const bId = Number(businessId);
  const cId = decodeHashId(campaignId);
  if (!cId) {
    const error = new Error('Campaign not found or invalid identifier');
    error.statusCode = 404;
    throw error;
  }

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const c = store.campaigns.find(camp => camp.id === cId && camp.business_id === bId);
    if (c) c.status = 'cancelled';
  } else {
    await executeQuery('UPDATE campaigns SET status = "cancelled" WHERE id = ? AND business_id = ?', [cId, bId]);
  }

  emitToTenant(bId, 'campaign:status_update', {
    campaignId: cId,
    status: 'cancelled'
  });

  return { success: true, status: 'cancelled' };
}

export async function resendCampaign(businessId, campaignId, { target = 'all', mode = 'new', name = null } = {}, userId = null, ipAddress = '127.0.0.1') {
  const bId = Number(businessId);
  const cId = decodeHashId(campaignId);
  if (!cId) {
    const error = new Error('Campaign not found or invalid identifier');
    error.statusCode = 404;
    throw error;
  }

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const source = store.campaigns.find(c => c.id === cId && c.business_id === bId);
    if (!source) {
      const err = new Error('Campaign not found');
      err.statusCode = 404;
      throw err;
    }

    const allRecipients = store.campaign_recipients.filter(r => r.campaign_id === cId && r.business_id === bId);
    let targetRecipients = [];

    if (target === 'failed') {
      targetRecipients = allRecipients.filter(r => r.status === 'failed');
    } else if (target === 'unread') {
      targetRecipients = allRecipients.filter(r => r.status !== 'read');
    } else {
      targetRecipients = allRecipients.length > 0 ? allRecipients : store.contacts.filter(c => c.business_id === bId);
    }

    if (targetRecipients.length === 0) {
      targetRecipients = store.contacts.filter(c => c.business_id === bId).slice(0, 5);
    }

    if (mode === 'existing') {
      const targetContactIds = new Set(targetRecipients.map(r => r.contact_id || r.id));
      store.campaign_recipients.forEach(r => {
        if (r.campaign_id === cId && targetContactIds.has(r.contact_id)) {
          r.status = 'pending';
          r.error_message = null;
          r.sent_at = null;
          r.delivered_at = null;
          r.read_at = null;
        }
      });
      source.status = 'running';
      source.started_at = new Date();
      source.completed_at = null;

      createAuditLog({
        businessId: bId,
        userId: userId ? Number(userId) : null,
        action: 'CAMPAIGN_LAUNCH',
        entityType: 'CAMPAIGNS',
        entityId: cId,
        details: { message: `Re-dispatched campaign "${source.name}" to ${targetRecipients.length} recipients (Filter: ${target})`, resendMode: 'existing' },
        ipAddress
      }).catch(() => {});

      createNotification({
        businessId: bId,
        title: 'Campaign Re-dispatched',
        message: `Campaign "${source.name}" has been re-dispatched to ${targetRecipients.length} recipients.`,
        type: 'success',
        link: `/campaigns/${cId}`
      }).catch(() => {});

      enqueueCampaign(cId, bId).catch(() => {});

      return {
        success: true,
        message: `Campaign "${source.name}" re-dispatched to ${targetRecipients.length} recipients`,
        data: { campaignId: cId, resentCount: targetRecipients.length, mode: 'existing' }
      };
    } else {
      const newId = (store.campaigns.length > 0 ? Math.max(...store.campaigns.map(c => c.id || 0)) : 0) + 1;
      const campaignName = name?.trim() || `${source.name} (Resend)`;
      const newCampaign = {
        ...source,
        id: newId,
        name: campaignName,
        status: 'draft',
        total_recipients: targetRecipients.length,
        sent_count: 0,
        delivered_count: 0,
        read_count: 0,
        failed_count: 0,
        started_at: null,
        completed_at: null,
        created_at: new Date()
      };
      store.campaigns.unshift(newCampaign);

      targetRecipients.forEach(r => {
        const contactId = r.contact_id || r.id;
        const phone = r.phone;
        const recId = (store.campaign_recipients.length > 0 ? Math.max(...store.campaign_recipients.map(x => x.id || 0)) : 0) + 1;
        store.campaign_recipients.push({
          id: recId,
          business_id: bId,
          campaign_id: newId,
          contact_id: contactId,
          phone,
          status: 'pending',
          created_at: new Date()
        });
      });

      createAuditLog({
        businessId: bId,
        userId: userId ? Number(userId) : null,
        action: 'CAMPAIGN_LAUNCH',
        entityType: 'CAMPAIGNS',
        entityId: newId,
        details: { message: `Resent campaign as new broadcast "${newCampaign.name}" with ${targetRecipients.length} recipients`, originalCampaignId: cId },
        ipAddress
      }).catch(() => {});

      createNotification({
        businessId: bId,
        title: 'Campaign Resent',
        message: `New broadcast "${newCampaign.name}" created and launched with ${targetRecipients.length} recipients.`,
        type: 'success',
        link: `/campaigns/${newId}`
      }).catch(() => {});

      enqueueCampaign(newId, bId).catch(() => {});

      return {
        success: true,
        message: `New campaign "${newCampaign.name}" created and queued for dispatch`,
        data: { campaignId: newId, campaign: newCampaign, resentCount: targetRecipients.length, mode: 'new' }
      };
    }
  }

  // MySQL Execution
  const sources = await executeQuery('SELECT * FROM campaigns WHERE id = ? AND business_id = ? LIMIT 1', [cId, bId]);
  if (sources.length === 0) {
    const err = new Error('Campaign not found');
    err.statusCode = 404;
    throw err;
  }
  const source = sources[0];

  let recSql = 'SELECT contact_id, phone, status FROM campaign_recipients WHERE campaign_id = ? AND business_id = ?';
  const recParams = [cId, bId];
  if (target === 'failed') {
    recSql += ' AND status = "failed"';
  } else if (target === 'unread') {
    recSql += ' AND status != "read"';
  }

  let targetRecipients = await executeQuery(recSql, recParams);

  if (targetRecipients.length === 0 && target === 'all') {
    targetRecipients = await executeQuery(
      'SELECT id as contact_id, phone FROM contacts WHERE business_id = ? AND (status = "active" OR status IS NULL) LIMIT 100',
      [bId]
    );
  }

  if (targetRecipients.length === 0) {
    const err = new Error(`No recipients found matching target filter: ${target}`);
    err.statusCode = 400;
    throw err;
  }

  if (mode === 'existing') {
    let updateRecSql = 'UPDATE campaign_recipients SET status = "pending", error_message = NULL, sent_at = NULL, delivered_at = NULL, read_at = NULL WHERE campaign_id = ? AND business_id = ?';
    const updateParams = [cId, bId];
    if (target === 'failed') {
      updateRecSql += ' AND status = "failed"';
    } else if (target === 'unread') {
      updateRecSql += ' AND status != "read"';
    }
    await executeQuery(updateRecSql, updateParams);

    await executeQuery(
      'UPDATE campaigns SET status = "running", started_at = NOW(), completed_at = NULL, sent_count = 0, delivered_count = 0, read_count = 0, failed_count = 0 WHERE id = ? AND business_id = ?',
      [cId, bId]
    );

    createAuditLog({
      businessId: bId,
      userId: userId ? Number(userId) : null,
      action: 'CAMPAIGN_LAUNCH',
      entityType: 'CAMPAIGNS',
      entityId: cId,
      details: { message: `Re-dispatched campaign "${source.name}" to ${targetRecipients.length} recipients`, filter: target },
      ipAddress
    }).catch(() => {});

    createNotification({
      businessId: bId,
      title: 'Campaign Re-dispatched',
      message: `Campaign "${source.name}" has been re-dispatched to ${targetRecipients.length} recipients.`,
      type: 'success',
      link: `/campaigns/${cId}`
    }).catch(() => {});

    enqueueCampaign(cId, bId).catch(() => {});

    return {
      success: true,
      message: `Campaign "${source.name}" re-dispatched to ${targetRecipients.length} recipients`,
      data: { campaignId: cId, resentCount: targetRecipients.length, mode: 'existing' }
    };
  } else {
    const campaignName = name?.trim() || `${source.name} (Resend)`;
    const newCampRes = await executeQuery(
      `INSERT INTO campaigns (business_id, whatsapp_account_id, template_id, created_by, name, purpose, status, total_recipients, variable_mappings, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, NOW())`,
      [bId, source.whatsapp_account_id, source.template_id, userId || null, campaignName, source.purpose, targetRecipients.length, typeof source.variable_mappings === 'string' ? source.variable_mappings : JSON.stringify(source.variable_mappings || {})]
    );
    const newCampaignId = newCampRes.insertId;

    // Bulk INSERT recipients in batches of 500
    const RESEND_BATCH = 500;
    for (let i = 0; i < targetRecipients.length; i += RESEND_BATCH) {
      const chunk = targetRecipients.slice(i, i + RESEND_BATCH);
      const placeholders = chunk.map(() => '(?, ?, ?, ?, "pending", NOW())').join(', ');
      const values = [];
      for (const rec of chunk) {
        values.push(bId, newCampaignId, rec.contact_id, rec.phone);
      }
      await executeQuery(
        `INSERT IGNORE INTO campaign_recipients (business_id, campaign_id, contact_id, phone, status, created_at) VALUES ${placeholders}`,
        values
      );
    }

    createAuditLog({
      businessId: bId,
      userId: userId ? Number(userId) : null,
      action: 'CAMPAIGN_LAUNCH',
      entityType: 'CAMPAIGNS',
      entityId: newCampaignId,
      details: { message: `Resent campaign as new broadcast "${campaignName}" with ${targetRecipients.length} recipients`, originalCampaignId: cId },
      ipAddress
    }).catch(() => {});

    createNotification({
      businessId: bId,
      title: 'Campaign Resent',
      message: `New broadcast "${campaignName}" created and queued for dispatch to ${targetRecipients.length} recipients.`,
      type: 'success',
      link: `/campaigns/${newCampaignId}`
    }).catch(() => {});

    enqueueCampaign(newCampaignId, bId).catch(() => {});

    return {
      success: true,
      message: `New campaign "${campaignName}" created and queued for dispatch`,
      data: { campaignId: newCampaignId, resentCount: targetRecipients.length, mode: 'new' }
    };
  }
}

export async function exportCampaignCsv(businessId, campaignId) {
  const { campaign, recipients } = await getCampaignDetails(businessId, campaignId);
  let csv = `Campaign ID,${campaign.id}\n`;
  csv += `Campaign Name,${(campaign.name || '').replace(/,/g, ' ')}\n`;
  csv += `Template,${(campaign.template_name || '').replace(/,/g, ' ')}\n`;
  csv += `Account,${(campaign.account_name || '').replace(/,/g, ' ')}\n`;
  csv += `Status,${campaign.status}\n`;
  csv += `Recipients,${campaign.total_recipients || 0}\n`;
  csv += `Sent,${campaign.sent_count || 0}\n`;
  csv += `Delivered,${campaign.delivered_count || 0}\n`;
  csv += `Read,${campaign.read_count || 0}\n`;
  csv += `Failed,${campaign.failed_count || 0}\n\n`;

  csv += 'Recipient Phone,Contact Name,Status,Error Reason,Dispatched At\n';
  (recipients || []).forEach(r => {
    csv += `"${r.phone_number || r.phone || ''}","${(r.contact_name || '').replace(/"/g, '""')}","${r.status || ''}","${(r.error_message || '').replace(/"/g, '""')}","${r.sent_at || ''}"\n`;
  });

  return {
    content: csv,
    filename: `campaign_${campaignId}_report_${new Date().toISOString().slice(0, 10)}.csv`
  };
}

export default {
  listCampaigns,
  getCampaignDetails,
  previewAudience,
  preflightCheck,
  createCampaign,
  updateCampaign,
  deleteCampaign,
  startCampaign,
  pauseCampaign,
  cancelCampaign,
  resendCampaign
};
