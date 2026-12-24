import { createApplication } from '../composition-root.ts';
import { readEnvironment } from '../config.ts';

const { collection, catalog } = createApplication(readEnvironment());
const reports = await collection.execute();
const matches = catalog.list().filter(({ verdict, isActive }) => verdict === 'match' && isActive);
console.log(`${matches.length} biens correspondent à tes critères.`);
if (reports.every(({ error }) => error !== null)) process.exitCode = 1;
