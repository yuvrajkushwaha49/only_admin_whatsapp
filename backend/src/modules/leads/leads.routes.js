import { Router } from 'express';
import * as leadsController from './leads.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { requireTenant, requireRole } from '../../middleware/tenant.js';

const router = Router();

router.use(authenticate, requireTenant);

router.get('/', leadsController.list);
router.get('/lookup', leadsController.lookup);
router.post('/upsert-from-inbox', requireRole(['owner', 'admin', 'marketer', 'agent']), leadsController.upsertFromInbox);
router.get('/:id', leadsController.details);
router.post('/', requireRole(['owner', 'admin', 'marketer', 'agent']), leadsController.create);
router.put('/:id', requireRole(['owner', 'admin', 'marketer', 'agent']), leadsController.update);
router.patch('/:id', requireRole(['owner', 'admin', 'marketer', 'agent']), leadsController.update);
router.post('/:id/follow-ups', requireRole(['owner', 'admin', 'marketer', 'agent']), leadsController.addFollowUp);
router.delete('/:id', requireRole(['owner', 'admin', 'marketer']), leadsController.remove);

export default router;
