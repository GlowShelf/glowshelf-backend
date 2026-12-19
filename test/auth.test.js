const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST ||= 'localhost';
process.env.DB_NAME ||= 'glowshelf';
process.env.DB_USER ||= 'glowshelf_app';
process.env.JWT_SECRET ||= 'test_secret_bukan_untuk_production';

const { validateLogin } = require('../src/validators/auth.validator');
const { signToken, auth } = require('../src/middleware/auth');

function jalankanValidator(body) {
  const req = { body };
  let nextError;

  validateLogin(req, {}, (error) => {
    nextError = error;
  });

  return { req, nextError };
}

test('validateLogin menolak email yang tidak valid', () => {
  const { nextError } = jalankanValidator({
    email: 'bukan-email',
    password: 'password123',
  });

  assert.equal(nextError.statusCode, 400);
  assert.ok(nextError.details.length > 0);
});

test('validateLogin menolak password kurang dari 6 karakter', () => {
  const { nextError } = jalankanValidator({
    email: 'user@example.com',
    password: '12345',
  });

  assert.equal(nextError.statusCode, 400);
});

test('validateLogin menormalkan email dan signToken bisa diverifikasi auth', () => {
  const { req, nextError } = jalankanValidator({
    email: '  User@Example.COM  ',
    password: 'password123',
  });

  assert.equal(nextError, undefined);
  assert.equal(req.body.email, 'user@example.com');

  const token = signToken({ id: 7, name: 'Anggota Uji', npm: '10203009' });
  const authReq = { headers: { authorization: `Bearer ${token}` } };
  let authError;

  auth(authReq, {}, (error) => {
    authError = error;
  });

  assert.equal(authError, undefined);
  assert.equal(authReq.user.id, 7);
  assert.equal(authReq.user.npm, '10203009');
});
