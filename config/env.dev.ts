import { EnvConfig } from './types';

export const devConfig: EnvConfig = {
  name: 'dev',
  baseURL: 'https://www.saucedemo.com',
  apiURL: 'https://jsonplaceholder.typicode.com',
  timeouts: { action: 10_000, navigation: 30_000, expect: 7_000 },
};
