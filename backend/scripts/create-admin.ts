// `npm run create-admin -- <Staff ID> "<Full name>" [email]`
// Creates an admin account (or gives an existing one a fresh temporary PIN) straight from the server.
// Used once on a new installation, where there is no demo data and so no one yet to log in as.
// Also the way back in if every admin is locked out or has forgotten their PIN.
import { prisma } from '../src/db/prisma.js';
import { embeddedEnabled } from '../src/db/config.js';
import { generateTempPin, hashPin } from '../src/auth/pin.js';
import { audit, who } from '../src/audit/log.js';

class Refused extends Error {}

function refuse(message: string) {
  console.error(`\n${message}\n\nUsage: npm run create-admin -- ADM001 "Full Name" [email]\n`);
  process.exitCode = 1;
}

const [rawId, rawName, rawEmail] = process.argv.slice(2);
const staffNumber = (rawId ?? '').trim().toUpperCase();
const fullName = (rawName ?? '').trim();
const email = (rawEmail ?? '').trim().toLowerCase() || null;

function inputProblem(): string | null {
  if (!/^[A-Z0-9._-]{1,30}$/.test(staffNumber)) return 'Give a Staff ID (letters, numbers, dots, dashes and underscores).';
  if (!fullName || fullName.length > 100) return "Give the person's full name, in quotes.";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "That email address doesn't look right.";
  return null;
}

async function createAdmin() {
  await prisma.settings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
  const existing = await prisma.staff.findUnique({ where: { staffNumber } });
  if (existing && existing.role !== 'ADMIN') {
    throw new Refused(`${who(existing)} already exists and is not an admin. Use a different Staff ID, or change their role on the Staff Members page.`);
  }
  if (email) {
    const clash = await prisma.staff.findUnique({ where: { email } });
    if (clash && clash.staffNumber !== staffNumber) throw new Refused(`That email address already belongs to ${who(clash)}.`);
  }

  const tempPin = generateTempPin();
  const fields = {
    fullName,
    pinHash: await hashPin(tempPin),
    mustChangePin: true,
    isActive: true,
    failedPinAttempts: 0,
    lockedUntil: null,
    ...(email ? { email } : {}),
  };
  const person = existing
    ? await prisma.staff.update({ where: { id: existing.id }, data: fields })
    : await prisma.staff.create({ data: { staffNumber, role: 'ADMIN', unitId: null, ...fields } });
  // Any old logins for this account stop working.
  await prisma.session.deleteMany({ where: { staffId: person.id } });

  await audit(null, {
    category: 'SECURITY',
    action: existing ? 'PIN_RESET' : 'STAFF_ADDED',
    actor: { id: null, name: 'Server command line' },
    target: { id: person.id, name: who(person) },
    summary: existing ? `Gave admin ${who(person)} a new temporary PIN (from the server)` : `Added admin ${who(person)} (from the server)`,
  });

  console.log(`\n${existing ? 'Gave a new temporary PIN to' : 'Created the admin account for'} ${who(person)}.`);
  console.log(`\n  Staff ID:       ${person.staffNumber}\n  Temporary PIN:  ${tempPin}\n`);
  console.log('Give these to the person. When they first log in, they must choose their own PIN.');
  console.log('This PIN is not saved anywhere and will not be shown again.\n');
}

const problem = inputProblem();
if (problem) {
  refuse(problem);
} else {
  const db = embeddedEnabled() ? await (await import('../src/db/embedded.js')).ensureEmbeddedDb() : null;
  try {
    await createAdmin();
  } catch (e) {
    if (e instanceof Refused) refuse(e.message);
    else throw e;
  } finally {
    await prisma.$disconnect();
    if (db) await db.stop();
  }
}
