
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(
  new URL('../backend/server.js', import.meta.url),
  'utf8'
);

function createEnvironment({
  recipientExists = true,
  recipientRole = 'student',
  sharedCourse = true
} = {}) {
  const queries = [];
  const routeStart = source.indexOf(
    '// POST: Send a private message.'
  );

  assert.ok(routeStart >= 0, 'Direct messaging route must exist');

  const routeEnd = source.indexOf(
    "app.get('/api/classmates'",
    routeStart
  );

  assert.ok(routeEnd > routeStart, 'Route boundary must exist');

  const routeCode = source.slice(routeStart, routeEnd);

  let handler;

  const context = {
    app: {
      post(path, middleware, callback) {
        if (
          path === '/api/student/direct-messages/:studentId'
        ) {
          handler = callback;
        }
      }
    },

    requireAuth: () => {},

    findUserById: async (id) => {
      if (!recipientExists) return null;

      return {
        id,
        full_name: 'Test Student',
        role: recipientRole
      };
    },

    canMessageClassmate: async () => sharedCourse,

    query: async (sql, params) => {
      queries.push({ sql, params });

      if (sql.includes('INSERT INTO student_direct_messages')) {
        return {
          rows: [{
            id: 50,
            senderId: params[0],
            recipientId: params[1],
            body: params[2],
            createdAt: '2026-11-29T10:00:00Z'
          }]
        };
      }

      return { rows: [] };
    },

    console
  };

  vm.runInNewContext(routeCode, context);

  assert.equal(typeof handler, 'function');

  async function send(
    body = 'Hello classmate',
    recipientId = '3',
    senderId = 2
  ) {
    const req = {
      params: { studentId: recipientId },
      body: { body },
      user: { id: senderId, role: 'student' }
    };

    const res = {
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

    await handler(req, res);
    return res;
  }

  return { send, queries };
}

// TEST 1
test('Valid direct message is saved successfully', async () => {
  const env = createEnvironment();
  const res = await env.send('Hello classmate');

  assert.equal(res.statusCode, 201);
  assert.equal(res.data.message.body, 'Hello classmate');
  assert.equal(res.data.message.senderId, 2);
  assert.equal(res.data.message.recipientId, 3);
});

// TEST 2
test('Empty direct messages are rejected', async () => {
  const env = createEnvironment();
  const res = await env.send('   ');

  assert.equal(res.statusCode, 400);
  assert.equal(
    res.data.message,
    'Message must contain 1–2000 characters.'
  );
  assert.equal(env.queries.length, 0);
});

// TEST 3
test('Messages exceeding 2000 characters are rejected', async () => {
  const env = createEnvironment();
  const res = await env.send('A'.repeat(2001));

  assert.equal(res.statusCode, 400);
  assert.equal(env.queries.length, 0);
});

// TEST 4
test('Invalid recipient IDs are rejected', async () => {
  const env = createEnvironment();
  const res = await env.send('Hello', 'invalid');

  assert.equal(res.statusCode, 400);
  assert.equal(res.data.message, 'Invalid recipient.');
});

// TEST 5
test('Students cannot send direct messages to themselves', async () => {
  const env = createEnvironment();
  const res = await env.send('Hello', '2', 2);

  assert.equal(res.statusCode, 400);
  assert.equal(res.data.message, 'Invalid recipient.');
});

// TEST 6
test('Messages to nonexistent students are rejected', async () => {
  const env = createEnvironment({
    recipientExists: false
  });

  const res = await env.send('Hello');

  assert.equal(res.statusCode, 404);
  assert.equal(res.data.message, 'Student not found.');
});

// TEST 7
test('Direct messages to non-student accounts are rejected', async () => {
  const env = createEnvironment({
    recipientRole: 'admin'
  });

  const res = await env.send('Hello');

  assert.equal(res.statusCode, 404);
  assert.equal(res.data.message, 'Student not found.');
});

// TEST 8
test('Students without a shared course cannot exchange messages', async () => {
  const env = createEnvironment({
    sharedCourse: false
  });

  const res = await env.send('Hello');

  assert.equal(res.statusCode, 403);
  assert.equal(
    res.data.message,
    'You must share an enrolled course to message this student.'
  );
  assert.equal(env.queries.length, 0);
});

// TEST 9
test('Direct message whitespace is trimmed before saving', async () => {
  const env = createEnvironment();

  const res = await env.send(
    '   Study session tomorrow   '
  );

  assert.equal(res.statusCode, 201);
  assert.equal(
    res.data.message.body,
    'Study session tomorrow'
  );
});

// TEST 10
test('Direct messages use parameterized SQL and correct user IDs', async () => {
  const env = createEnvironment();
  await env.send('Database revision tomorrow');

  assert.equal(env.queries.length, 1);

  const saved = env.queries[0];

  assert.match(
    saved.sql,
    /INSERT INTO student_direct_messages/
  );

  assert.match(saved.sql, /VALUES \(\$1, \$2, \$3\)/);

  assert.deepEqual(
    Array.from(saved.params),
    [2, 3, 'Database revision tomorrow']
  );
});
