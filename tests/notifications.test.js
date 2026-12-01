
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(
  new URL('..', import.meta.url)
);

// Locate the existing notification endpoints.
function findNotificationSource(directory) {
  const entries = fs.readdirSync(directory, {
    withFileTypes: true
  });

  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      if ([
        'node_modules', '.git', '.next',
        'dist', '.vercel'
      ].includes(entry.name)) {
        continue;
      }

      const found = findNotificationSource(fullPath);
      if (found) return found;
    }

    if (
      entry.isFile() &&
      /\.(js|mjs|cjs)$/.test(entry.name)
    ) {
      const content = fs.readFileSync(
        fullPath,
        'utf8'
      );

      if (
        content.includes(
          '/api/student/notifications/:notificationId/read'
        ) &&
        content.includes(
          '/api/student/notifications'
        )
      ) {
        return content;
      }
    }
  }

  return null;
}

const source = findNotificationSource(
  path.join(projectRoot, 'backend')
);

assert.ok(
  source,
  'Student notification endpoints must exist in backend'
);

// Extract one route without executing the whole server.
function extractRoute(method, routePath) {
  const marker = `app.${method}('${routePath}'`;
  const start = source.indexOf(marker);

  assert.ok(
    start >= 0,
    `Endpoint not found: ${method.toUpperCase()} ${routePath}`
  );

  const end = source.indexOf('}));', start);

  assert.ok(end > start, 'Route closing statement not found');

  return source.slice(start, end + 4);
}

const getRoute = extractRoute(
  'get',
  '/api/student/notifications'
);

const patchRoute = extractRoute(
  'patch',
  '/api/student/notifications/:notificationId/read'
);

function createEnvironment({
  notifications = [],
  updatedRows = [{ id: 5 }]
} = {}) {
  const queries = [];
  const handlers = {};

  const mockQuery = async (sql, params) => {
    queries.push({ sql, params });

    if (sql.includes('SELECT id,kind,title,body,href')) {
      return { rows: notifications };
    }

    if (sql.includes('UPDATE student_notifications')) {
      return { rows: updatedRows };
    }

    return { rows: [] };
  };

  const context = {
    app: {
      get(route, middleware, handler) {
        handlers.get = handler;
      },
      patch(route, middleware, handler) {
        handlers.patch = handler;
      }
    },

    requireAuth: () => {},

    safe: handler => handler,

    id: value => {
      const number = Number(value);
      return Number.isSafeInteger(number) && number > 0
        ? number
        : null;
    },

    query: mockQuery,
    console
  };

  vm.runInNewContext(getRoute, context);
  vm.runInNewContext(patchRoute, context);

  function mockResponse() {
    return {
      statusCode: 200,

      status(code) {
        this.statusCode = code;
        return this;
      },

      json(data) {
        this.data = data;
        return this;
      }
    };
  }

  async function getNotifications(userId = 2) {
    const req = {
      user: { id: userId }
    };

    const res = mockResponse();

    await handlers.get(req, res);

    return res;
  }

  async function markRead(
    notificationId = '5',
    userId = 2
  ) {
    const req = {
      params: { notificationId },
      user: { id: userId }
    };

    const res = mockResponse();

    await handlers.patch(req, res);

    return res;
  }

  return {
    queries,
    getNotifications,
    markRead
  };
}

const sampleNotifications = [
  {
    id: 5,
    kind: 'new_resource',
    title: 'New Course Resource',
    body: 'New revision notes available',
    href: '/courses/4#shared',
    createdAt: '2026-11-29T12:00:00Z',
    readAt: null
  },
  {
    id: 4,
    kind: 'new_session',
    title: 'New Study Session',
    body: 'A study session has been scheduled',
    href: '/sessions',
    createdAt: '2026-11-28T10:00:00Z',
    readAt: '2026-11-28T11:00:00Z'
  }
];

// TEST 1
test('Student successfully retrieves notifications', async () => {
  const env = createEnvironment({
    notifications: sampleNotifications
  });

  const res = await env.getNotifications();

  assert.equal(res.statusCode, 200);
  assert.equal(res.data.notifications.length, 2);
});

// TEST 2
test('Unread notifications are counted correctly', async () => {
  const env = createEnvironment({
    notifications: sampleNotifications
  });

  const res = await env.getNotifications();

  assert.equal(res.data.unread, 1);
});

// TEST 3
test('Empty notification list is handled correctly', async () => {
  const env = createEnvironment({
    notifications: []
  });

  const res = await env.getNotifications();

  assert.equal(res.statusCode, 200);
  assert.equal(res.data.notifications.length, 0);
  assert.equal(res.data.unread, 0);
});

// TEST 4
test('Notification retrieval is restricted to current student', async () => {
  const env = createEnvironment({
    notifications: sampleNotifications
  });

  await env.getNotifications(7);

  assert.equal(env.queries.length, 1);

  assert.match(
    env.queries[0].sql,
    /WHERE user_id=\$1/
  );

  assert.deepEqual(
    Array.from(env.queries[0].params),
    [7]
  );
});

// TEST 5
test('Notification retrieval limits results to 40', async () => {
  const env = createEnvironment();

  await env.getNotifications();

  assert.match(
    env.queries[0].sql,
    /ORDER BY created_at DESC LIMIT 40/
  );
});

// TEST 6
test('Invalid notification IDs are rejected', async () => {
  const env = createEnvironment();

  const res = await env.markRead('invalid');

  assert.equal(res.statusCode, 400);
  assert.equal(
    res.data.message,
    'Invalid notification ID.'
  );
  assert.equal(env.queries.length, 0);
});

// TEST 7
test('Student successfully marks notification as read', async () => {
  const env = createEnvironment({
    updatedRows: [{ id: 5 }]
  });

  const res = await env.markRead('5');

  assert.equal(res.statusCode, 200);
  assert.equal(res.data.ok, true);
});

// TEST 8
test('Nonexistent notification cannot be marked as read', async () => {
  const env = createEnvironment({
    updatedRows: []
  });

  const res = await env.markRead('999');

  assert.equal(res.statusCode, 404);
  assert.equal(
    res.data.message,
    'Notification not found.'
  );
});

// TEST 9
test('Notification update checks ownership', async () => {
  const env = createEnvironment({
    updatedRows: []
  });

  await env.markRead('5', 2);

  assert.equal(env.queries.length, 1);

  assert.match(
    env.queries[0].sql,
    /WHERE id=\$1 AND user_id=\$2/
  );

  assert.deepEqual(
    Array.from(env.queries[0].params),
    [5, 2]
  );
});

// TEST 10
test('Marking notification as read preserves existing read timestamp', async () => {
  const env = createEnvironment({
    updatedRows: [{ id: 5 }]
  });

  const res = await env.markRead('5');

  assert.equal(res.statusCode, 200);

  assert.match(
    env.queries[0].sql,
    /coalesce\(read_at,now\(\)\)/
  );

  assert.equal(env.queries.length, 1);
});
