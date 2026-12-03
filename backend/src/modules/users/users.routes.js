import { Router } from 'express';
import * as usersService from './users.service.js';
import { authenticate } from '../../middleware/auth.js';
import { requireTenant, requireRole } from '../../middleware/tenant.js';

const router = Router();

router.use(authenticate, requireTenant);

router.get('/', async (req, res, next) => {
  try {
    const result = await usersService.listTeamMembers(req.businessId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});
router.post('/invite', requireRole(['owner', 'admin']), async (req, res, next) => {
  try {
    const result = await usersService.inviteMember(req.businessId, req.body);
    res.status(201).json({ success: true, message: 'Team member invited', data: result });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireRole(['owner', 'admin']), async (req, res, next) => {
  try {
    const result = await usersService.updateMember(req.businessId, req.params.id, req.body, req.user);
    res.json({ success: true, message: 'Team member updated', data: result });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/role', requireRole(['owner', 'admin']), async (req, res, next) => {
  try {
    const result = await usersService.updateMemberRole(req.businessId, req.params.id, req.body.role, req.user);
    res.json({ success: true, message: 'Member role updated', data: result });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', requireRole(['owner', 'admin']), async (req, res, next) => {
  try {
    const result = await usersService.updateMemberStatus(req.businessId, req.params.id, req.body.status, req.user);
    res.json({
      success: true,
      message: result.status === 'suspended' ? 'Member account paused' : 'Member account activated',
      data: result
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/password', requireRole(['owner', 'admin']), async (req, res, next) => {
  try {
    const result = await usersService.changeMemberPassword(req.businessId, req.params.id, req.body, req.user);
    res.json({
      success: true,
      message: 'Password updated successfully',
      data: result
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireRole(['owner', 'admin']), async (req, res, next) => {
  try {
    await usersService.removeMember(req.businessId, req.params.id, req.user);
    res.json({ success: true, message: 'Member removed from workspace' });
  } catch (err) {
    next(err);
  }
});

export default router;
