// Demo data for development and testing. Safe to run more than once: it updates instead of duplicating.
// Every demo account uses the shared test PIN (DEMO_PIN, default 123456). Running this again resets demo PINs.
import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';

const DEMO_PIN = process.env.DEMO_PIN || '123456';
const date = (iso: string) => new Date(`${iso}T00:00:00Z`);

const UNITS = ['Operations', 'Customer Service'];

const STAFF: { staffNumber: string; fullName: string; role: Role; unit: string | null; email: string }[] = [
  { staffNumber: 'ADM001', fullName: 'System Admin', role: Role.ADMIN, unit: null, email: 'admin@example.com' },
  { staffNumber: 'STF001', fullName: 'Saad', role: Role.UNIT_HEAD, unit: 'Operations', email: 'saad@example.com' },
  { staffNumber: 'STF002', fullName: 'Yaa', role: Role.STAFF, unit: 'Operations', email: 'yaa@example.com' },
  { staffNumber: 'STF003', fullName: 'Benedicta', role: Role.STAFF, unit: 'Operations', email: 'benedicta@example.com' },
  { staffNumber: 'STF004', fullName: 'Gabby', role: Role.UNIT_HEAD, unit: 'Customer Service', email: 'gabby@example.com' },
  { staffNumber: 'STF005', fullName: 'Kabutey', role: Role.STAFF, unit: 'Customer Service', email: 'kabutey@example.com' },
];

const BOSSES = [
  { name: 'Boss One (demo)', email: 'boss.one@example.com' },
  { name: 'Boss Two (demo)', email: 'boss.two@example.com' },
];

const HOLIDAYS = [
  { date: '2026-12-25', name: 'Christmas Day' },
  { date: '2026-12-26', name: 'Boxing Day' },
  { date: '2027-01-01', name: "New Year's Day" },
];

/** Loads (or resets) the demo data. Also used by the automated tests. */
export async function seedDemoData(prisma: PrismaClient, { quiet = false } = {}) {
  await prisma.settings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });

  const unitIds: Record<string, string> = {};
  for (const name of UNITS) {
    const u = await prisma.unit.upsert({ where: { name }, update: {}, create: { name } });
    unitIds[name] = u.id;
  }

  const pinHash = await bcrypt.hash(DEMO_PIN, 10);
  for (const s of STAFF) {
    const data = {
      fullName: s.fullName,
      role: s.role,
      unitId: s.unit ? unitIds[s.unit] : null,
      email: s.email,
      pinHash,
      mustChangePin: false, // demo accounts keep the shared test PIN
      isActive: true,
      failedPinAttempts: 0,
      lockedUntil: null,
    };
    await prisma.staff.upsert({ where: { staffNumber: s.staffNumber }, update: data, create: { staffNumber: s.staffNumber, ...data } });
  }

  for (const b of BOSSES) {
    const existing = await prisma.reportRecipient.findFirst({ where: { email: b.email, unitId: null } });
    if (existing) await prisma.reportRecipient.update({ where: { id: existing.id }, data: { name: b.name, isActive: true } });
    else await prisma.reportRecipient.create({ data: { ...b, unitId: null } });
  }

  for (const h of HOLIDAYS) {
    await prisma.holiday.upsert({ where: { date: date(h.date) }, update: { name: h.name }, create: { date: date(h.date), name: h.name } });
  }

  if (!quiet) console.log(`Demo data loaded: ${UNITS.length} units, ${STAFF.length} accounts, ${BOSSES.length} bosses, ${HOLIDAYS.length} holidays.`);
}

// Run directly (`npx prisma db seed`): load the demo data into the database in .env.
if (process.argv[1] && path.resolve(fileURLToPath(import.meta.url)).toLowerCase() === path.resolve(process.argv[1]).toLowerCase()) {
  // Never on the real server: the demo accounts all share a PIN anyone could guess.
  // A public demo site (render.yaml) runs in production mode on purpose, and says so with DEMO_SITE=true.
  if (process.env.NODE_ENV === 'production' && process.env.DEMO_SITE !== 'true') {
    console.error('\nThe demo data is not loaded on a production server (NODE_ENV=production).\nTo create the first admin there, use: npm run create-admin -- ADM001 "Full Name"\n');
    process.exit(1);
  }
  const prisma = new PrismaClient();
  seedDemoData(prisma)
    .catch((e) => {
      console.error(e);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
