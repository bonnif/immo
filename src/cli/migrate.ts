import { connectToPostgres } from '../infrastructure/persistence/postgres-database.ts';
import { createSchema } from '../infrastructure/persistence/schema.ts';

const connectionString = process.env['DATABASE_URL'];
if (!connectionString) throw new Error('DATABASE_URL est obligatoire, voir .env.example');
const database = connectToPostgres(connectionString);
await createSchema(database);
await database.close();
console.log('Base de données à jour.');
