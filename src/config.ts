import { z } from 'zod';
import type { SearchCriteria } from './domain/search-criteria.ts';

export const SEARCH_CRITERIA: SearchCriteria = {
  city: 'La Ciotat',
  maxPrice: 360_000,
  rooms: 3,
  minSurface: 55,
};

const environmentSchema = z.object({
  GLM_API_KEY: z.string().min(1, 'GLM_API_KEY est obligatoire, voir .env.example'),
  GLM_MODEL: z.string().default('glm-4.5-air'),
  STREAM_ESTATE_API_KEY: z.string().optional(),
  DATABASE_URL: z.string().min(1),
  APP_PASSWORD: z.string().min(12, 'APP_PASSWORD doit faire au moins 12 caractères'),
  SESSION_SECRET: z.string().min(32),
  PORT: z.coerce.number().int().default(4310),
});

export type Environment = z.infer<typeof environmentSchema>;

export function readEnvironment(variables: NodeJS.ProcessEnv = process.env): Environment {
  const result = environmentSchema.safeParse(variables);
  if (!result.success) throw new Error(`Configuration invalide\n${z.prettifyError(result.error)}`);
  return result.data;
}
