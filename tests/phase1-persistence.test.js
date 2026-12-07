const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { getDb, closeDb } = require('../src/db/database');
const { hashPassword, verifyPassword } = require('../src/utils/security');
const {
  createUser,
  findAuthUserByEmail,
  findPublicUserById,
  listPublicUsers
} = require('../src/repositories/user-repository');

test('Phase 1 Persistence Validation: user creation, retrieval, duplicate guard, non-plaintext password, restart durability', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dvtch-p1-'));
  const dbPath = path.join(tempDir, 'phase1.db');

  try {
    const db = getDb(dbPath);
    const plain = 'Secret123!';
    const passwordHash = await hashPassword(plain);

    assert.ok(passwordHash.startsWith('scrypt:'));
    assert.ok(!passwordHash.includes(plain));
    assert.equal(await verifyPassword(plain, passwordHash), true);
    assert.equal(await verifyPassword('WrongPass1', passwordHash), false);

    const created = createUser(db, {
      firstName: 'Omar',
      lastName: 'Hassan',
      email: 'Omar.Hassan@Example.com',
      phone: '01012345678',
      passwordHash,
      roleName: 'customer'
    });

    assert.ok(created.id);
    assert.equal(created.role, 'customer');
    assert.deepEqual(created.roles, ['customer']);
    assert.equal(created.password_hash, undefined);
    assert.equal(created.passwordHash, undefined);

    // Duplicate email (different casing) must fail at DB constraint level.
    assert.throws(() => {
      createUser(db, {
        firstName: 'Duplicate',
        lastName: 'User',
        email: 'omar.hassan@example.com',
        passwordHash
      });
    }, /UNIQUE/i);

    // Simulate application restart: close DB handle and re-open from disk.
    closeDb(dbPath);
    const reopened = getDb(dbPath);

    const authUser = findAuthUserByEmail(reopened, '  OMAR.HASSAN@EXAMPLE.COM ');
    assert.ok(authUser);
    assert.equal(authUser.id, created.id);
    assert.notEqual(authUser.password_hash, plain);
    assert.equal(await verifyPassword(plain, authUser.password_hash), true);

    const publicUser = findPublicUserById(reopened, created.id);
    assert.equal(publicUser.email, 'Omar.Hassan@Example.com');
    assert.equal(publicUser.password_hash, undefined);

    const allUsers = listPublicUsers(reopened);
    assert.equal(allUsers.length, 1);
    assert.equal(allUsers[0].password_hash, undefined);
  } finally {
    closeDb(dbPath);
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
