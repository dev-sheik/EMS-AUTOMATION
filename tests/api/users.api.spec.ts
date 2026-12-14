import { test, expect } from '@playwright/test';
import { ApiHelper } from '../../utils/apiHelper';

interface User {
  id: number;
  name: string;
  email: string;
}

test.describe('Users API', () => {
  let api: ApiHelper;

  test.beforeEach(({ request }) => {
    api = new ApiHelper(request);
  });

  test('GET /users returns a list', async () => {
    const res = await api.get('/users');
    await ApiHelper.expectStatus(res, 200);
    const users: User[] = await res.json();
    expect(users.length).toBeGreaterThan(0);
    expect(users[0]).toMatchObject({ id: expect.any(Number), email: expect.stringContaining('@') });
  });

  test('GET /users/:id returns a single user', async () => {
    const res = await api.get('/users/1');
    await ApiHelper.expectStatus(res, 200);
    expect((await res.json()).id).toBe(1);
  });

  test('GET unknown user returns 404', async () => {
    await ApiHelper.expectStatus(await api.get('/users/99999'), 404);
  });

  test('POST /users creates a user', async () => {
    const res = await api.post('/users', { name: 'QA Tester', email: 'qa@example.com' });
    await ApiHelper.expectStatus(res, 201);
    expect(await res.json()).toMatchObject({ name: 'QA Tester' });
  });
});
