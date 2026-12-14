import { EnvConfig } from './types';

export const qaConfig: EnvConfig = {
  name: 'qa',
  baseURL: 'http://localhost:5173',
  apiURL: 'http://localhost:4000/api',
  timeouts: { action: 10_000, navigation: 30_000, expect: 5_000 },
};
