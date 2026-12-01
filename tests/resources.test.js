
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(
  new URL('../backend/server.js', import.meta.url),
  'utf8'
);

function getResourceCreationHandler(
  mockQuery = async () => ({ rows: [] }),
  mockLoadResourceById = async () => null
) {
  const start = source.indexOf("app.post('/api/resources',");

  assert.ok(
    start >= 0,
    'Resource creation endpoint must exist'
  );

  const end = source.indexOf('\napp.', start + 1);

  const route = source.slice(
    start,
    end === -1 ? source.length : end
  );

  let handler;

  const context = {
    app: {
      post(path, middleware, callback) {
        handler = callback;
      }
    },
    requireAuth: () => {},
    query: mockQuery,
    loadResourceById: mockLoadResourceById,
    toResourceSummary: value => value,
    URL,
    console
  };

  vm.runInNewContext(route, context);

  assert.equal(typeof handler, 'function');

  return handler;
}

function mockResponse() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    }
  };
}

test('Resource sharing rejects missing required information', async () => {
  const handler = getResourceCreationHandler();

  const req = {
    body: {
      title: '',
      resourceType: 'PDF',
      url: 'https://example.com/notes.pdf'
    },
    user: {
      id: 1,
      role: 'student'
    }
  };

  const res = mockResponse();

  await handler(req, res);

  assert.equal(res.statusCode, 400);

  assert.equal(
    res.body.message,
    'Title, type and URL are required.'
  );
});

test('Resource sharing rejects an invalid URL', async () => {
  const handler = getResourceCreationHandler();

  const req = {
    body: {
      title: 'Biology Revision Notes',
      resourceType: 'PDF',
      url: 'not-a-valid-url',
      courseId: 4
    },
    user: {
      id: 1,
      role: 'student'
    }
  };

  const res = mockResponse();

  await handler(req, res);

  assert.equal(res.statusCode, 400);

  assert.equal(
    res.body.message,
    'Invalid resource URL.'
  );
});

const validResource = {
  title: 'Biology Revision Notes',
  resourceType: 'PDF',
  url: 'https://example.com/notes.pdf'
};

const student = {
  id: 2,
  role: 'student'
};

function resourceRequest(body, user = student) {
  return { body, user };
}

test('Resource sharing rejects unsupported URL protocols', async () => {
  const handler = getResourceCreationHandler();
  const res = mockResponse();

  await handler(resourceRequest({
    ...validResource,
    url: 'javascript:alert(1)',
    courseId: 4
  }), res);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, 'Invalid resource URL.');
});

test('Resource sharing rejects another users private file', async () => {
  const handler = getResourceCreationHandler();
  const res = mockResponse();

  await handler(resourceRequest({
    ...validResource,
    url: 'https://files.private.blob.vercel-storage.com/resources/99/notes.pdf',
    courseId: 4
  }), res);

  assert.equal(res.statusCode, 403);
  assert.equal(
    res.body.message,
    'You cannot share another user’s private file.'
  );
});

test('Resource sharing rejects an invalid group ID', async () => {
  const handler = getResourceCreationHandler();
  const res = mockResponse();

  await handler(resourceRequest({
    ...validResource,
    groupId: -5
  }), res);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, 'Invalid study group.');
});

test('Resource sharing rejects unauthorized group members', async () => {
  const queries = [];

  const handler = getResourceCreationHandler(
    async (sql, params) => {
      queries.push({ sql, params });
      return { rows: [] };
    }
  );

  const res = mockResponse();

  await handler(resourceRequest({
    ...validResource,
    groupId: 10
  }), res);

  assert.equal(res.statusCode, 403);
  assert.equal(
    res.body.message,
    'You are not authorised to share resources in this group.'
  );

  assert.equal(
    queries.some(({ sql }) => sql.includes('INSERT INTO resources')),
    false
  );
});

test('Resource sharing rejects an invalid course ID', async () => {
  const handler = getResourceCreationHandler();
  const res = mockResponse();

  await handler(resourceRequest({
    ...validResource,
    courseId: 0
  }), res);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, 'Please select a valid course.');
});

test('Resource sharing rejects students not enrolled in the course', async () => {
  const queries = [];

  const handler = getResourceCreationHandler(
    async (sql, params) => {
      queries.push({ sql, params });
      return { rows: [] };
    }
  );

  const res = mockResponse();

  await handler(resourceRequest({
    ...validResource,
    courseId: 4
  }), res);

  assert.equal(res.statusCode, 403);
  assert.equal(
    res.body.message,
    'You must be enrolled in this course to share resources.'
  );

  assert.equal(
    queries.some(({ sql }) => sql.includes('INSERT INTO resources')),
    false
  );
});

test('Authorized student successfully shares a course resource', async () => {
  const queries = [];
  const mockQuery = async (sql, params) => {
    queries.push({ sql, params });
    if (sql.includes('SELECT c.id')) {
      return { rows: [{ id: 4 }] };
    }
    if (sql.includes('INSERT INTO resources')) {
      return { rows: [{ id: 50 }] };
    }
    return { rows: [] };
  };
  const handler = getResourceCreationHandler(
    mockQuery,
    async () => ({
      id: 50,
      title: validResource.title,
      course_id: 4
    })
  );
  const res = mockResponse();
  await handler(resourceRequest({
    ...validResource,
    courseId: 4
  }), res);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.resource.title, validResource.title);
  assert.equal(res.body.resource.canDelete, true);
  assert.equal(
    queries.filter(({ sql }) =>
      sql.includes('INSERT INTO resources')
    ).length,
    1
  );
  assert.equal(
    queries.filter(({ sql }) => sql.includes('INSERT INTO student_notifications')
    ).length,
    1
  );
});

test('Authorized student successfully shares a group resource', async () => {
  const queries = [];

  const mockQuery = async (sql, params) => {
    queries.push({ sql, params });

    if (sql.includes('FROM study_groups sg')) {
      return {
        rows: [{
          id: 10,
          name: 'Biology Study Group'
        }]
      };
    }

    if (sql.includes('INSERT INTO resources')) {
      return { rows: [{ id: 51 }] };
    }

    return { rows: [] };
  };

  const handler = getResourceCreationHandler(
    mockQuery,
    async () => ({
      id: 51,
      title: validResource.title,
      group_id: 10
    })
  );

  const res = mockResponse();

  await handler(resourceRequest({
    ...validResource,
    groupId: 10
  }), res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.resource.group_id, 10);

  const saved = queries.find(({ sql }) =>
    sql.includes('INSERT INTO resources')
  );

  assert.ok(saved);

  assert.equal(
    queries.filter(({ sql }) =>
      sql.includes('INSERT INTO student_notifications')
    ).length,
    1
  );
});
