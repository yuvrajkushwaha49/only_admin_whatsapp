import bcrypt from 'bcryptjs';
import { executeQuery, isUsingFallback, getMemoryStore } from '../../database/db.js';

export async function listTeamMembers(businessId) {
  if (isUsingFallback()) {
    const store = getMemoryStore();
    return store.users
      .filter(u => u.business_id === Number(businessId))
      .map(({ password_hash, ...u }) => u);
  }

  return executeQuery(
    'SELECT id, name, email, role, is_email_verified, status, created_at FROM users WHERE business_id = ? ORDER BY created_at ASC',
    [businessId]
  );
}

export async function inviteMember(businessId, { name, email, role, password = 'TempPassword123!' }) {
  if (!['admin', 'marketer', 'agent'].includes(role)) {
    const error = new Error('Invalid role specified. Permitted roles: admin, marketer, agent');
    error.statusCode = 400;
    throw error;
  }

  const existing = await executeQuery('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
  if (existing.length > 0) {
    const error = new Error('A user with this email address already exists');
    error.statusCode = 409;
    throw error;
  }

  const passwordHash = await bcrypt.hash(password, 10);

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const newUser = {
      id: store.users.length + 1,
      business_id: Number(businessId),
      name,
      email,
      password_hash: passwordHash,
      role,
      is_email_verified: 1,
      status: 'active',
      created_at: new Date()
    };
    store.users.push(newUser);
    return { id: newUser.id, name, email, role, status: 'active' };
  }

  const result = await executeQuery(
    `INSERT INTO users (business_id, name, email, password_hash, role, is_email_verified, status)
     VALUES (?, ?, ?, ?, ?, TRUE, 'active')`,
    [businessId, name, email, passwordHash, role]
  );

  return { id: result.insertId, name, email, role, status: 'active' };
}

async function findWorkspaceUser(businessId, targetUserId) {
  if (isUsingFallback()) {
    const store = getMemoryStore();
    return (
      store.users.find(
        (u) => u.id === Number(targetUserId) && u.business_id === Number(businessId)
      ) || null
    );
  }

  const rows = await executeQuery(
    'SELECT id, business_id, name, email, role, is_email_verified, status, created_at FROM users WHERE id = ? AND business_id = ? LIMIT 1',
    [targetUserId, businessId]
  );
  return rows[0] || null;
}

function assertManagePermission(actorUser, targetUser, { allowSelfOwnerProfileEdit = false } = {}) {
  if (!targetUser) {
    const error = new Error('Team member not found');
    error.statusCode = 404;
    throw error;
  }

  const actorRole = (actorUser?.role || '').toLowerCase();
  const targetRole = (targetUser.role || '').toLowerCase();

  if (targetRole === 'superadmin') {
    const error = new Error('Cannot modify SuperAdmin account');
    error.statusCode = 403;
    throw error;
  }

  if (targetRole === 'owner') {
    if (
      allowSelfOwnerProfileEdit &&
      (actorRole === 'superadmin' || (actorRole === 'owner' && Number(actorUser?.id) === Number(targetUser.id)))
    ) {
      return;
    }
    const error = new Error('Cannot modify workspace Owner account');
    error.statusCode = 403;
    throw error;
  }
}

export async function updateMember(businessId, targetUserId, { name, email, role, password } = {}, actorUser = null) {
  const targetUser = await findWorkspaceUser(businessId, targetUserId);
  assertManagePermission(actorUser, targetUser, { allowSelfOwnerProfileEdit: true });

  const targetRole = (targetUser.role || '').toLowerCase();
  const isOwnerTarget = targetRole === 'owner';

  const nextName = name !== undefined ? String(name).trim() : targetUser.name;
  if (!nextName) {
    const error = new Error('Name is required');
    error.statusCode = 400;
    throw error;
  }

  const nextEmail = email !== undefined ? String(email).trim().toLowerCase() : targetUser.email;
  if (!nextEmail || !nextEmail.includes('@')) {
    const error = new Error('Valid email address is required');
    error.statusCode = 400;
    throw error;
  }

  let passwordHash = null;
  if (password !== undefined && String(password).length > 0) {
    const rawPassword = String(password);
    if (rawPassword.length < 6) {
      const error = new Error('Password must be at least 6 characters long');
      error.statusCode = 400;
      throw error;
    }
    passwordHash = await bcrypt.hash(rawPassword, 10);
  }

  let nextRole = targetRole;
  if (!isOwnerTarget && role !== undefined) {
    nextRole = String(role).trim().toLowerCase();
    if (!['admin', 'marketer', 'agent'].includes(nextRole)) {
      const error = new Error('Invalid role specified');
      error.statusCode = 400;
      throw error;
    }
  }

  if (actorUser && Number(actorUser.id) === Number(targetUser.id) && nextRole !== targetRole) {
    const error = new Error('You cannot change your own role');
    error.statusCode = 400;
    throw error;
  }

  if (nextEmail !== (targetUser.email || '').toLowerCase()) {
    if (isUsingFallback()) {
      const store = getMemoryStore();
      const dup = store.users.find(
        (u) => u.email.toLowerCase() === nextEmail && u.id !== Number(targetUserId)
      );
      if (dup) {
        const error = new Error('A user with this email address already exists');
        error.statusCode = 409;
        throw error;
      }
    } else {
      const dupRows = await executeQuery(
        'SELECT id FROM users WHERE email = ? AND id != ? LIMIT 1',
        [nextEmail, targetUserId]
      );
      if (dupRows.length > 0) {
        const error = new Error('A user with this email address already exists');
        error.statusCode = 409;
        throw error;
      }
    }
  }

  if (isUsingFallback()) {
    targetUser.name = nextName;
    targetUser.email = nextEmail;
    if (!isOwnerTarget) targetUser.role = nextRole;
    if (passwordHash) targetUser.password_hash = passwordHash;
    return {
      id: targetUser.id,
      name: targetUser.name,
      email: targetUser.email,
      role: targetUser.role,
      status: targetUser.status
    };
  }

  if (isOwnerTarget) {
    if (passwordHash) {
      await executeQuery(
        'UPDATE users SET name = ?, email = ?, password_hash = ? WHERE id = ? AND business_id = ? AND role = "owner"',
        [nextName, nextEmail, passwordHash, targetUserId, businessId]
      );
    } else {
      await executeQuery(
        'UPDATE users SET name = ?, email = ? WHERE id = ? AND business_id = ? AND role = "owner"',
        [nextName, nextEmail, targetUserId, businessId]
      );
    }
  } else {
    if (passwordHash) {
      await executeQuery(
        'UPDATE users SET name = ?, email = ?, role = ?, password_hash = ? WHERE id = ? AND business_id = ? AND role != "owner" AND role != "superadmin"',
        [nextName, nextEmail, nextRole, passwordHash, targetUserId, businessId]
      );
    } else {
      await executeQuery(
        'UPDATE users SET name = ?, email = ?, role = ? WHERE id = ? AND business_id = ? AND role != "owner" AND role != "superadmin"',
        [nextName, nextEmail, nextRole, targetUserId, businessId]
      );
    }
  }

  return {
    id: Number(targetUserId),
    name: nextName,
    email: nextEmail,
    role: nextRole,
    status: targetUser.status
  };
}

export async function updateMemberRole(businessId, targetUserId, newRole, actorUser = null) {
  if (!['admin', 'marketer', 'agent'].includes(newRole)) {
    const error = new Error('Invalid role specified');
    error.statusCode = 400;
    throw error;
  }

  const targetUser = await findWorkspaceUser(businessId, targetUserId);
  assertManagePermission(actorUser, targetUser);

  if (isUsingFallback()) {
    targetUser.role = newRole;
    return { id: targetUser.id, role: newRole };
  }

  await executeQuery(
    'UPDATE users SET role = ? WHERE id = ? AND business_id = ? AND role != "owner" AND role != "superadmin"',
    [newRole, targetUserId, businessId]
  );

  return { id: Number(targetUserId), role: newRole };
}

export async function updateMemberStatus(businessId, targetUserId, status, actorUser = null) {
  const nextStatus = String(status || '').trim().toLowerCase();
  if (!['active', 'suspended'].includes(nextStatus)) {
    const error = new Error('Invalid status specified. Permitted statuses: active, suspended');
    error.statusCode = 400;
    throw error;
  }

  if (actorUser && Number(actorUser.id) === Number(targetUserId)) {
    const error = new Error('You cannot pause or suspend your own account');
    error.statusCode = 400;
    throw error;
  }

  const targetUser = await findWorkspaceUser(businessId, targetUserId);
  assertManagePermission(actorUser, targetUser);

  if (isUsingFallback()) {
    targetUser.status = nextStatus;
    return { id: targetUser.id, status: nextStatus };
  }

  await executeQuery(
    'UPDATE users SET status = ? WHERE id = ? AND business_id = ? AND role != "owner" AND role != "superadmin"',
    [nextStatus, targetUserId, businessId]
  );

  return { id: Number(targetUserId), status: nextStatus };
}

export async function removeMember(businessId, targetUserId, actorUser = null) {
  if (actorUser && Number(actorUser.id) === Number(targetUserId)) {
    const error = new Error('You cannot remove your own account');
    error.statusCode = 400;
    throw error;
  }

  const targetUser = await findWorkspaceUser(businessId, targetUserId);
  assertManagePermission(actorUser, targetUser);

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const idx = store.users.findIndex(
      (u) => u.id === Number(targetUserId) && u.business_id === Number(businessId)
    );
    if (idx !== -1) {
      store.users.splice(idx, 1);
    }
    return { success: true };
  }

  await executeQuery(
    'DELETE FROM users WHERE id = ? AND business_id = ? AND role != "owner" AND role != "superadmin"',
    [targetUserId, businessId]
  );
  return { success: true };
}

export async function changeMemberPassword(businessId, targetUserId, { password } = {}, actorUser = null) {
  const rawPassword = String(password || '');
  if (rawPassword.length < 6) {
    const error = new Error('Password must be at least 6 characters long');
    error.statusCode = 400;
    throw error;
  }

  const targetUser = await findWorkspaceUser(businessId, targetUserId);
  assertManagePermission(actorUser, targetUser, { allowSelfOwnerProfileEdit: true });

  const passwordHash = await bcrypt.hash(rawPassword, 10);

  if (isUsingFallback()) {
    targetUser.password_hash = passwordHash;
    return { id: targetUser.id, updated: true };
  }

  await executeQuery(
    'UPDATE users SET password_hash = ? WHERE id = ? AND business_id = ? AND role != "superadmin"',
    [passwordHash, targetUserId, businessId]
  );

  return { id: Number(targetUserId), updated: true };
}

export default {
  listTeamMembers,
  inviteMember,
  updateMember,
  updateMemberRole,
  updateMemberStatus,
  changeMemberPassword,
  removeMember
};
