import { createApplication } from '../composition-root.ts';
import { readEnvironment } from '../config.ts';

const { collection, catalog, close } = createApplication(readEnvironment());
const reports = await collection.execute();
if (reports === null) console.log('Une collecte est déjà en cours.');
const matches = (await catalog.list()).filter(({ verdict, isActive }) => verdict === 'match' && isActive);
console.log(`${matches.length} biens correspondent à tes critères.`);
if (reports?.every(({ error }) => error !== null)) process.exitCode = 1;
await close();
