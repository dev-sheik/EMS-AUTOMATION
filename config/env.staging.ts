import { EnvConfig } from './types';

export const stagingConfig: EnvConfig = {
  name: 'staging',
  baseURL: 'http://localhost:5173',
  apiURL: 'http://localhost:4000/api',
  timeouts: { action: 15_000, navigation: 45_000, expect: 10_000 },
};
