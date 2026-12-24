import { join } from 'node:path';
import { z } from 'zod';
import type { SearchCriteria } from './domain/search-criteria.ts';

export const SEARCH_CRITERIA: SearchCriteria = {
  city: 'La Ciotat',
  maxPrice: 360_000,
  rooms: 3,
  minSurface: 55,
};

const ROOT = join(import.meta.dirname, '..');

const environmentSchema = z.object({
  GLM_API_KEY: z.string().min(1, 'GLM_API_KEY est obligatoire, voir .env.example'),
  GLM_MODEL: z.string().default('glm-4.5-air'),
  STREAM_ESTATE_API_KEY: z.string().optional(),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().default(4310),
  DATABASE_PATH: z.string().default(join(ROOT, 'data', 'immo.db')),
});

export type Environment = z.infer<typeof environmentSchema>;

export const PUBLIC_DIRECTORY = join(ROOT, 'public');

export function readEnvironment(variables: NodeJS.ProcessEnv = process.env): Environment {
  const result = environmentSchema.safeParse(variables);
  if (!result.success) throw new Error(`Configuration invalide\n${z.prettifyError(result.error)}`);
  return result.data;
}
