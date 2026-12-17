import { EnvConfig } from './types';

export const devConfig: EnvConfig = {
  name: 'dev',
  // The dev team's shared dev server (npm run test:dev).
  baseURL: 'https://emsdev.coesystems.in',
  apiURL: 'https://emsdev.coesystems.in/api',
  timeouts: { action: 10_000, navigation: 30_000, expect: 7_000 },
};
