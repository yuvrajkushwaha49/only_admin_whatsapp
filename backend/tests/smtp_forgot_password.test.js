import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';

process.env.DATABASE_HOST = '127.0.0.1';
process.env.DATABASE_PORT = '19999';
process.env.NODE_ENV = 'test';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'test-encryption-key-32-chars-min!!';

const { checkConnection, getMemoryStore } = await import('../src/database/db.js');
const emailService = await import('../src/services/emailService.js');
const authService = await import('../src/modules/auth/auth.service.js');

await checkConnection();

test('SMTP config saves encrypted password, hides plaintext, and falls back cleanly', async () => {
  const store = getMemoryStore();
  store.smtp_settings = null;
  delete process.env.SMTP_HOST;
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;

  const initial = await emailService.getSmtpConfigForAdmin();
  assert.equal(initial.configured, false);
  assert.equal(initial.source, 'none');

  const saved = await emailService.saveSmtpConfig({
    host: 'smtp.gmail.com',
    port: 587,
    secure: false,
    user: 'alerts@drtlifesciences.com',
    pass: 'super-secret-app-password',
    fromName: 'DRT Life Sciences',
    fromEmail: 'alerts@drtlifesciences.com',
    isActive: true,
    updatedBy: 1
  });

  assert.equal(saved.configured, true);
  assert.equal(saved.source, 'database');
  assert.equal(saved.hasPassword, true);
  assert.equal(saved.pass, undefined);
  assert.ok(store.smtp_settings.smtp_pass_encrypted);
  assert.notEqual(store.smtp_settings.smtp_pass_encrypted, 'super-secret-app-password');

  // Updating without pass preserves existing encrypted password
  const updated = await emailService.saveSmtpConfig({
    host: 'smtp.hostinger.com',
    port: 465,
    secure: true,
    user: 'alerts@drtlifesciences.com',
    pass: '',
    fromName: 'DRT Support',
    fromEmail: 'alerts@drtlifesciences.com',
    isActive: true,
    updatedBy: 1
  });

  assert.equal(updated.host, 'smtp.hostinger.com');
  assert.equal(updated.port, 465);
  assert.equal(updated.secure, true);
  assert.equal(updated.hasPassword, true);

  const active = await emailService.loadActiveSmtpConfig();
  assert.equal(active.pass, 'super-secret-app-password');
});

test('Forgot password OTP flow: request -> verify -> reset password -> login with new password', async () => {
  const store = getMemoryStore();
  store.smtp_settings = null;
  emailService.resetTransporterCache();

  const email = 'otp.reset.test@drtlifesciences.com';
  const oldHash = await bcrypt.hash('OldPass123!', 10);
  store.users.push({
    id: 9901,
    business_id: 2,
    name: 'OTP Test User',
    email,
    password_hash: oldHash,
    role: 'admin',
    status: 'active'
  });

  const reqRes = await authService.requestPasswordResetOtp({ email });
  assert.equal(reqRes.email, email);
  assert.ok(reqRes.devOtp);
  assert.equal(reqRes.devOtp.length, 6);

  // Wrong OTP increments attempts and rejects
  await assert.rejects(
    () => authService.verifyPasswordResetOtp({ email, otp: '000000' }),
    (err) => err.code === 'INVALID_OTP'
  );

  // Valid OTP returns resetToken
  const verifyRes = await authService.verifyPasswordResetOtp({ email, otp: reqRes.devOtp });
  assert.equal(verifyRes.verified, true);
  assert.ok(verifyRes.resetToken);

  // Reset password with resetToken
  const resetRes = await authService.resetPasswordWithToken({
    email,
    resetToken: verifyRes.resetToken,
    newPassword: 'NewStrongPassword123!'
  });
  assert.equal(resetRes.success, true);

  // Reusing same resetToken must fail
  await assert.rejects(
    () => authService.resetPasswordWithToken({
      email,
      resetToken: verifyRes.resetToken,
      newPassword: 'AnotherPassword123!'
    }),
    (err) => err.code === 'INVALID_RESET_SESSION'
  );

  // Login succeeds with new password
  const loginRes = await authService.login({ email, password: 'NewStrongPassword123!' });
  assert.ok(loginRes.token);
  assert.equal(loginRes.user.email, email);
});
