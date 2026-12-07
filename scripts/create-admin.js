require('dotenv').config();
const { getDb, closeDb } = require('../src/db/database');
const { hashPassword, validatePasswordStrength, normalizeEmail, cleanString } = require('../src/utils/security');
const { findAuthUserByEmail, createUser, assignRoleToUser } = require('../src/repositories/user-repository');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
      out[key] = val;
    }
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const email = cleanString(args.email || process.env.ADMIN_EMAIL);
  const password = String(args.password || process.env.ADMIN_PASSWORD || '');
  const firstName = cleanString(args.first || process.env.ADMIN_FIRST_NAME || 'DVTCH');
  const lastName = cleanString(args.last || process.env.ADMIN_LAST_NAME || 'Admin');

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('Usage: node scripts/create-admin.js --email admin@dvtch.eg --password <strongPassword> [--first DVTCH --last Admin]');
    process.exit(1);
  }

  const db = getDb();
  try {
    const existing = findAuthUserByEmail(db, normalizeEmail(email));
    if (existing) {
      const promoted = assignRoleToUser(db, existing.id, 'administrator');
      console.log(`Promoted existing account to administrator: ${promoted.email} (${promoted.roles.join(', ')})`);
      return;
    }

    const pwdIssue = validatePasswordStrength(password);
    if (pwdIssue) {
      console.error(`Invalid admin password: ${pwdIssue}`);
      process.exit(1);
    }

    const passwordHash = await hashPassword(password);
    const created = createUser(db, {
      firstName,
      lastName,
      email,
      passwordHash,
      roleName: 'administrator'
    });
    console.log(`Created administrator account: ${created.email} (id: ${created.id})`);
  } finally {
    closeDb();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
