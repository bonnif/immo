import { handleSchedule } from '@vercel/schedules';
import { createApplication } from '../src/composition-root.ts';
import { readEnvironment } from '../src/config.ts';

const { collection } = createApplication(readEnvironment());

/** Private function: only Vercel's scheduler can call it. */
export const POST = handleSchedule(async () => {
  await collection.execute();
});
