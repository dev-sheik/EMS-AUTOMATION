export interface EnvConfig {
  name: 'dev' | 'qa' | 'staging';
  baseURL: string;
  apiURL: string;
  timeouts: { action: number; navigation: number; expect: number };
}
