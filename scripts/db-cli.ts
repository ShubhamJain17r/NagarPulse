import { closeDb, getRawDb } from '../src/db/client';
import { ensureMigrated } from '../src/db/migrate';
import { reseedDemoDataPreservingReal, seedDemoDataIfEmpty } from '../src/data/demo-seed';

async function main(): Promise<void> {
  const subcommand = process.argv[2]?.trim();

  if (subcommand !== 'migrate' && subcommand !== 'seed' && subcommand !== 'reseed-demo') {
    console.error('Usage: tsx scripts/db-cli.ts <migrate|seed|reseed-demo>');
    process.exitCode = 1;
    return;
  }

  try {
    const db = await getRawDb();
    console.info(`[nagarpulse-db] Connected using dialect: ${db.dialect}`);

    const migrationResult = await ensureMigrated(db);
    console.info(
      `[nagarpulse-db] Migrations applied=${migrationResult.applied.length}, skipped=${migrationResult.skipped.length}`
    );

    if (subcommand === 'seed') {
      const seedResult = await seedDemoDataIfEmpty(db);
      console.info(
        `[nagarpulse-db] Seed status: seeded=${seedResult.seeded}, locations=${seedResult.locationsInserted}, incidents=${seedResult.incidentsInserted}, vehicles=${seedResult.vehiclesInserted}, clusters=${seedResult.clustersComputed}`
      );
    } else if (subcommand === 'reseed-demo') {
      const seedResult = await reseedDemoDataPreservingReal(db);
      console.info(
        `[nagarpulse-db] Reseed demo status: locations=${seedResult.locationsInserted}, incidents=${seedResult.incidentsInserted}, vehicles=${seedResult.vehiclesInserted}, clusters=${seedResult.clustersComputed}`
      );
    }
  } catch (err) {
    console.error('[nagarpulse-db] Command failed:', err);
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

void main();
