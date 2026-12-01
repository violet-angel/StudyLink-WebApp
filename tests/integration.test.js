
import test from 'node:test';
import assert from 'node:assert/strict';

const BACKEND =
  'https://studylink-webapp-backend.vercel.app';

const FRONTEND =
  'https://study-link-web-app.vercel.app';

async function request(url, options = {}) {
  return fetch(url, {
    ...options,
    signal: AbortSignal.timeout(15000)
  });
}

test('IT01 - Backend health endpoint is accessible', async () => {
  const response = await request(`${BACKEND}/api/health`);

  assert.equal(response.status, 200);

  const data = await response.json();

  assert.ok(data);
});

test('IT02 - Deployed frontend is accessible', async () => {
  const response = await request(FRONTEND);

  assert.equal(response.status, 200);

  const html = await response.text();

  assert.match(html, /<html/i);
});

test('IT03 - Student dashboard requires authentication', async () => {
  const response = await request(
    `${BACKEND}/api/student/dashboard`
  );

  assert.equal(response.status, 401);
});

test('IT04 - Invalid authentication token is rejected', async () => {
  const response = await request(
    `${BACKEND}/api/student/dashboard`,
    {
      headers: {
        Authorization: 'Bearer invalid-test-token'
      }
    }
  );

  assert.equal(response.status, 401);
});

test('IT05 - Admin API rejects unauthenticated access', async () => {
  const response = await request(
    `${BACKEND}/api/admin/users`
  );

  assert.equal(response.status, 401);
});
