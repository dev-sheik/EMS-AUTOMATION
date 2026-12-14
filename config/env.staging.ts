import { EnvConfig } from './types';

export const stagingConfig: EnvConfig = {
  name: 'staging',
  baseURL: 'https://www.saucedemo.com',
  apiURL: 'https://jsonplaceholder.typicode.com',
  timeouts: { action: 15_000, navigation: 45_000, expect: 10_000 },
};
