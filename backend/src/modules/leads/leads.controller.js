import * as leadsService from './leads.service.js';

export async function list(req, res, next) {
  try {
    const result = await leadsService.listLeads(req.businessId, req.query);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function details(req, res, next) {
  try {
    const lead = await leadsService.getLeadById(req.businessId, req.params.id);
    res.json({ success: true, data: lead });
  } catch (error) {
    next(error);
  }
}

export async function create(req, res, next) {
  try {
    const lead = await leadsService.createLead(req.businessId, req.body, req.user);
    res.status(201).json({ success: true, data: lead });
  } catch (error) {
    next(error);
  }
}

export async function update(req, res, next) {
  try {
    const lead = await leadsService.updateLead(req.businessId, req.params.id, req.body, req.user);
    res.json({ success: true, data: lead });
  } catch (error) {
    next(error);
  }
}

export async function addFollowUp(req, res, next) {
  try {
    const lead = await leadsService.addLeadFollowUp(req.businessId, req.params.id, req.body, req.user);
    res.status(201).json({ success: true, data: lead });
  } catch (error) {
    next(error);
  }
}

export async function remove(req, res, next) {
  try {
    const result = await leadsService.deleteLead(req.businessId, req.params.id);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function lookup(req, res, next) {
  try {
    const lead = await leadsService.findLeadByContactOrPhone(req.businessId, {
      contactId: req.query.contactId,
      phone: req.query.phone
    });
    res.json({ success: true, data: lead });
  } catch (error) {
    next(error);
  }
}

export async function upsertFromInbox(req, res, next) {
  try {
    const lead = await leadsService.upsertLeadFromInbox(req.businessId, req.body, req.user);
    res.json({ success: true, data: lead });
  } catch (error) {
    next(error);
  }
}

export async function listCaptureKeywords(req, res, next) {
  try {
    const [keywords, settings] = await Promise.all([
      leadsService.listCaptureKeywords(req.businessId),
      leadsService.getCaptureSettings(req.businessId)
    ]);
    res.json({ success: true, data: { keywords, settings } });
  } catch (error) {
    next(error);
  }
}

export async function createCaptureKeyword(req, res, next) {
  try {
    const item = await leadsService.createCaptureKeyword(req.businessId, req.body);
    res.status(201).json({ success: true, data: item });
  } catch (error) {
    next(error);
  }
}

export async function updateCaptureKeyword(req, res, next) {
  try {
    const item = await leadsService.updateCaptureKeyword(req.businessId, req.params.kwId, req.body);
    res.json({ success: true, data: item });
  } catch (error) {
    next(error);
  }
}

export async function deleteCaptureKeyword(req, res, next) {
  try {
    const result = await leadsService.deleteCaptureKeyword(req.businessId, req.params.kwId);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function updateCaptureSettings(req, res, next) {
  try {
    const result = await leadsService.updateCaptureSettings(req.businessId, req.body);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function listLeadMeta(req, res, next) {
  try {
    const items = await leadsService.listLeadCustomMeta(req.businessId);
    res.json({ success: true, data: items });
  } catch (error) {
    next(error);
  }
}

export async function createLeadMeta(req, res, next) {
  try {
    const item = await leadsService.createLeadCustomMeta(req.businessId, req.body);
    res.status(201).json({ success: true, data: item });
  } catch (error) {
    next(error);
  }
}

export async function deleteLeadMeta(req, res, next) {
  try {
    const result = await leadsService.deleteLeadCustomMeta(req.businessId, req.params.metaId);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}
