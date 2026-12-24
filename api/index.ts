import { waitUntil } from '@vercel/functions';
import { createApplication } from '../src/composition-root.ts';
import { readEnvironment } from '../src/config.ts';

const api = createApplication(readEnvironment()).createApi(waitUntil);

export default { fetch: (request: Request) => api.fetch(request) };
