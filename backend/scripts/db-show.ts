// `npm run db:show` - prints what is in the database, in plain tables.
import { PrismaClient } from '@prisma/client';
import { embeddedEnabled } from '../src/db/config.js';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROLE_LABEL = { ADMIN: 'Admin', UNIT_HEAD: 'Unit head', STAFF: 'Staff' } as const;
const day = (d: Date) => d.toISOString().slice(0, 10);

export async function showDatabase() {
  const prisma = new PrismaClient();
  try {
    const [settings, units, staff, recipients, holidays] = await Promise.all([
      prisma.settings.findUnique({ where: { id: 1 } }),
      prisma.unit.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { staff: true } } } }),
      prisma.staff.findMany({ orderBy: { staffNumber: 'asc' }, include: { unit: true } }),
      prisma.reportRecipient.findMany({ include: { unit: true }, orderBy: { name: 'asc' } }),
      prisma.holiday.findMany({ orderBy: { date: 'asc' } }),
    ]);

    console.log('\n=== UNITS ===');
    console.table(units.map((u) => ({ Unit: u.name, People: u._count.staff })));

    console.log('\n=== STAFF ===');
    console.table(
      staff.map((s) => ({
        'Staff ID': s.staffNumber,
        Name: s.fullName,
        Role: ROLE_LABEL[s.role],
        Unit: s.unit?.name ?? '(all units)',
        Email: s.email ?? '',
        'PIN saved safely': s.pinHash.startsWith('$2') ? 'yes' : 'NO',
      }))
    );

    console.log('\n=== BOSSES (get the emails, no login) ===');
    console.table(recipients.map((r) => ({ Name: r.name, Email: r.email, Reports: r.unit?.name ?? 'all units' })));

    console.log('\n=== PUBLIC HOLIDAYS ===');
    console.table(holidays.map((h) => ({ Date: day(h.date), Holiday: h.name })));

    if (settings) {
      console.log('\n=== SETTINGS ===');
      console.table({
        'Bank name': settings.bankName,
        'Time zone': settings.timezone,
        'Late from': settings.lateThreshold,
        'Reference hours': `${settings.referenceStart} - ${settings.referenceEnd}`,
        'Clock-out allowed until': settings.clockOutCutoff,
        'Morning email': settings.morningReportTime,
        'Closing email': settings.closingReportTime,
        'Email days': settings.reportDays,
        'Auto logout after (seconds)': settings.autoLogoutSeconds,
      });
    }
  } finally {
    await prisma.$disconnect();
  }
}

const ranDirectly = path.resolve(process.argv[1] ?? '').toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (ranDirectly) {
  const pg = embeddedEnabled() ? await (await import('../src/db/embedded.js')).ensureEmbeddedDb() : null;
  try {
    await showDatabase();
  } finally {
    if (pg) await pg.stop();
  }
}
