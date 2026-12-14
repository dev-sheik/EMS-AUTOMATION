import { APIRequestContext, APIResponse, expect } from '@playwright/test';
import { credentials } from '../config';

/** Thin wrapper over APIRequestContext adding auth, JSON handling and status assertions. */
export class ApiHelper {
  constructor(private readonly request: APIRequestContext) {}

  private headers(): Record<string, string> {
    return credentials.apiToken ? { Authorization: `Bearer ${credentials.apiToken}` } : {};
  }

  async get(url: string, params?: Record<string, string | number>): Promise<APIResponse> {
    return this.request.get(url, { headers: this.headers(), params });
  }

  async post<T>(url: string, data: T): Promise<APIResponse> {
    return this.request.post(url, { headers: this.headers(), data });
  }

  async put<T>(url: string, data: T): Promise<APIResponse> {
    return this.request.put(url, { headers: this.headers(), data });
  }

  async delete(url: string): Promise<APIResponse> {
    return this.request.delete(url, { headers: this.headers() });
  }

  static async expectStatus(res: APIResponse, status: number): Promise<void> {
    expect(res.status(), `${res.url()} -> ${await res.text()}`).toBe(status);
  }
}
