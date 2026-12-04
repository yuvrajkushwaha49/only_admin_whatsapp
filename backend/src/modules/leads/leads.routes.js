import { Router } from 'express';
import * as leadsController from './leads.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { requireTenant, requireRole } from '../../middleware/tenant.js';

const router = Router();

router.use(authenticate, requireTenant);

router.get('/', leadsController.list);
router.get('/export', requireRole(['owner']), leadsController.exportCsv);
router.post('/import', requireRole(['owner', 'admin']), leadsController.importBulk);
router.get('/lookup', leadsController.lookup);
router.post('/upsert-from-inbox', requireRole(['owner', 'admin', 'marketer', 'agent']), leadsController.upsertFromInbox);

// Capture Keywords & Lead Management Config
router.get('/capture-keywords', leadsController.listCaptureKeywords);
router.post('/capture-keywords', requireRole(['owner', 'admin', 'marketer']), leadsController.createCaptureKeyword);
router.put('/capture-keywords/settings', requireRole(['owner', 'admin', 'marketer']), leadsController.updateCaptureSettings);
router.put('/capture-keywords/:kwId', requireRole(['owner', 'admin', 'marketer']), leadsController.updateCaptureKeyword);
router.patch('/capture-keywords/:kwId', requireRole(['owner', 'admin', 'marketer']), leadsController.updateCaptureKeyword);
router.delete('/capture-keywords/:kwId', requireRole(['owner', 'admin', 'marketer']), leadsController.deleteCaptureKeyword);

router.get('/meta', leadsController.listLeadMeta);
router.post('/meta', requireRole(['owner', 'admin', 'marketer']), leadsController.createLeadMeta);
router.delete('/meta/:metaId', requireRole(['owner', 'admin', 'marketer']), leadsController.deleteLeadMeta);

router.get('/:id', leadsController.details);
router.post('/', requireRole(['owner', 'admin', 'marketer', 'agent']), leadsController.create);
router.put('/:id', requireRole(['owner', 'admin', 'marketer', 'agent']), leadsController.update);
router.patch('/:id', requireRole(['owner', 'admin', 'marketer', 'agent']), leadsController.update);
router.post('/:id/follow-ups', requireRole(['owner', 'admin', 'marketer', 'agent']), leadsController.addFollowUp);
router.delete('/:id', requireRole(['owner', 'admin', 'marketer']), leadsController.remove);

export default router;
