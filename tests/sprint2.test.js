
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(
  new URL('../backend/server.js', import.meta.url),
  'utf8'
);

function getGroupCreationHandler(mockQuery = async () => ({ rows: [] })) {
  const start = source.indexOf("app.post('/api/groups',");
  assert.ok(start >= 0, 'Group creation endpoint must exist');

  const end = source.indexOf("\napp.", start + 1);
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
    toArray: value => Array.isArray(value) ? value : [],
    toGroupSummary: value => value,
    console
  };

  vm.runInNewContext(route, context);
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

test('Group creation rejects a missing group name', async () => {
  const handler = getGroupCreationHandler();

  const req = {
    body: { description: 'Test study group' },
    user: { id: 1 }
  };

  const res = mockResponse();

  await handler(req, res);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, 'Group name is required.');
});

test('Study group is created successfully with valid details', async () => {
  const queries = [];

  const mockQuery = async (sql, params) => {
    queries.push({ sql, params });

    if (sql.includes('INSERT INTO study_groups')) {
      return {
        rows: [{
          id: 10,
          name: 'Biology Revision Group',
          description: 'Weekly revision sessions',
          owner_user_id: 1
        }]
      };
    }

    return { rows: [] };
  };

  const handler = getGroupCreationHandler(mockQuery);

  const req = {
    body: {
      name: 'Biology Revision Group',
      description: 'Weekly revision sessions'
    },
    user: { id: 1 }
  };

  const res = mockResponse();

  await handler(req, res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.group.name, 'Biology Revision Group');
  assert.equal(res.body.group.member_count, 1);
  assert.equal(queries.length, 2);

  assert.ok(
    queries[1].sql.includes('INSERT INTO group_enrollments')
  );
});


function getGroupEnrollmentHandler(
  mockLoadGroupById = async () => null,
  mockQuery = async () => ({ rows: [] })
) {
  const start = source.indexOf("app.post('/api/groups/:id/enroll'");
  assert.ok(start >= 0, 'Group enrolment endpoint must exist');

  const end = source.indexOf('\napp.', start + 1);
  const route = source.slice(start, end === -1 ? source.length : end);

  let handler;

  const context = {
    app: {
      post(path, middleware, callback) {
        handler = callback;
      }
    },
    requireAuth: () => {},
    loadGroupById: mockLoadGroupById,
    canManageEntity: () => false,
    query: mockQuery,
    toGroupSummary: value => value,
    console
  };

  vm.runInNewContext(route, context);
  return handler;
}

test('Group enrolment rejects a nonexistent group', async () => {
  const handler = getGroupEnrollmentHandler();

  const req = {
    params: { id: '99999' },
    user: { id: 1 }
  };

  const res = mockResponse();

  await handler(req, res);

  assert.equal(res.statusCode, 404);
  assert.equal(res.body.message, 'Group not found');
});


test('Student successfully joins an existing study group', async () => {
  const queries = [];

  const mockGroup = {
    id: 10,
    name: 'Biology Revision Group',
    owner_user_id: 1,
    requires_approval: false
  };

  const mockLoadGroupById = async (id) => {
    return id === 10 ? mockGroup : null;
  };

  const mockQuery = async (sql, params) => {
    queries.push({ sql, params });
    return { rows: [] };
  };

  const handler = getGroupEnrollmentHandler(
    mockLoadGroupById,
    mockQuery
  );

  const req = {
    params: { id: '10' },
    user: { id: 2 }
  };

  const res = mockResponse();

  await handler(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.group.name, 'Biology Revision Group');

  assert.equal(queries.length, 1);

  assert.ok(
    queries[0].sql.includes('INSERT INTO group_enrollments')
  );

  assert.ok(
    queries[0].sql.includes('ON CONFLICT')
  );

  assert.deepEqual(
    Array.from(queries[0].params),
    [10, 2]
  );
});


test('Student cannot directly join a group requiring approval', async () => {
  let databaseWriteCalled = false;

  const mockGroup = {
    id: 15,
    name: 'Private Study Group',
    owner_user_id: 1,
    requires_approval: true
  };

  const mockLoadGroupById = async () => mockGroup;

  const mockQuery = async () => {
    databaseWriteCalled = true;
    return { rows: [] };
  };

  const handler = getGroupEnrollmentHandler(
    mockLoadGroupById,
    mockQuery
  );

  const req = {
    params: { id: '15' },
    user: { id: 2 }
  };

  const res = mockResponse();

  await handler(req, res);

  assert.equal(res.statusCode, 403);
  assert.equal(
    res.body.message,
    'This group requires approval. Please request to join.'
  );
  assert.equal(databaseWriteCalled, false);
});


function getSessionCreationHandler(
  mockQuery = async () => ({ rows: [] }),
  mockCanManageEntity = () => false
) {
  const start = source.indexOf("app.post('/api/sessions',");
  assert.ok(start >= 0, 'Session creation endpoint must exist');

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
    canManageEntity: mockCanManageEntity,
    toArray: value => Array.isArray(value) ? value : [],
    loadSessionById: async () => null,
    toSessionSummary: value => value,
    console
  };

  vm.runInNewContext(route, context);
  return handler;
}

test('Session creation rejects missing required information', async () => {
  const handler = getSessionCreationHandler();

  const req = {
    body: {
      groupId: 10,
      title: 'Biology Revision Session'
      // startsAt is intentionally missing
    },
    user: { id: 1 }
  };

  const res = mockResponse();

  await handler(req, res);

  assert.equal(res.statusCode, 400);
  assert.equal(
    res.body.message,
    'Group, title, and start time are required.'
  );
});


test('Ordinary student cannot create a session', async () => {
  const handler = getSessionCreationHandler();

  const req = {
    body: {
      groupId: 10,
      title: 'Biology Revision Session',
      startsAt: '2026-12-01T10:00:00'
    },
    user: { id: 2 }
  };

  const res = mockResponse();

  await handler(req, res);

  assert.equal(res.statusCode, 404);
  assert.equal(
    res.body.message,
    'Study group not found.'
  );
});


test('Ordinary student cannot schedule a session in an existing group', async () => {
  const queries = [];

  const mockQuery = async (sql, params) => {
    queries.push({ sql, params });

    if (sql.includes('SELECT owner_user_id')) {
      return {
        rows: [{ owner_user_id: 1 }]
      };
    }

    return { rows: [] };
  };

  const handler = getSessionCreationHandler(
    mockQuery,
    () => false
  );

  const req = {
    body: {
      groupId: 10,
      title: 'Biology Revision Session',
      startsAt: '2026-12-01T10:00:00'
    },
    user: { id: 2 }
  };

  const res = mockResponse();

  await handler(req, res);

  assert.equal(res.statusCode, 403);

  assert.equal(
    res.body.message,
    'Only the group administrator can create sessions for this group.'
  );

  assert.equal(queries.length, 1);

  assert.ok(
    !queries.some(({ sql }) =>
      sql.includes('INSERT INTO sessions')
    )
  );
});


test('Group administrator successfully creates a study session', async () => {
  const queries = [];

  const mockQuery = async (sql, params) => {
    queries.push({ sql, params });

    if (sql.includes('SELECT owner_user_id')) {
      return { rows: [{ owner_user_id: 1 }] };
    }

    if (sql.includes('INSERT INTO sessions')) {
      return { rows: [{ id: 25 }] };
    }

    return { rows: [] };
  };

  const handler = getSessionCreationHandler(
    mockQuery,
    () => true
  );

  const req = {
    body: {
      groupId: 10,
      title: 'Biology Revision Session',
      startsAt: '2026-12-01T10:00:00',
      location: 'Online'
    },
    user: { id: 1 }
  };

  const res = mockResponse();

  await handler(req, res);

  assert.equal(res.statusCode, 201);

  assert.equal(
    queries.filter(({ sql }) =>
      sql.includes('INSERT INTO sessions (')
    ).length,
    1
  );

  assert.equal(
    queries.filter(({ sql }) =>
      sql.includes('INSERT INTO session_enrollments')
    ).length,
    1
  );

  assert.equal(
    queries.filter(({ sql }) =>
      sql.includes('INSERT INTO student_notifications')
    ).length,
    1,
    'Each session should trigger only one notification insertion'
  );
});


function getAttendanceHandler(
  mockQuery = async () => ({ rows: [] }),
  mockLoadSessionById = async () => null,
  mockCanManageEntity = () => false
) {
  const start = source.indexOf(
    "app.patch('/api/sessions/:id/attendance/:userId'"
  );

  assert.ok(start >= 0, 'Attendance endpoint must exist');

  const end = source.indexOf('\napp.', start + 1);
  const route = source.slice(
    start,
    end === -1 ? source.length : end
  );

  let handler;

  const context = {
    app: {
      patch(path, middleware, callback) {
        handler = callback;
      }
    },
    requireAuth: () => {},
    query: mockQuery,
    loadSessionById: mockLoadSessionById,
    canManageEntity: mockCanManageEntity,
    console
  };

  vm.runInNewContext(route, context);
  return handler;
}

test('Attendance rejects an invalid status', async () => {
  const handler = getAttendanceHandler();

  const req = {
    params: {
      id: '25',
      userId: '2'
    },
    body: {
      status: 'unknown'
    },
    user: { id: 1 }
  };

  const res = mockResponse();

  await handler(req, res);

  assert.equal(res.statusCode, 400);
  assert.equal(
    res.body.message,
    'Invalid attendance status.'
  );
});


test('Ordinary student cannot mark another student attendance', async () => {
  const queries = [];

  const mockQuery = async (sql, params) => {
    queries.push({ sql, params });

    if (sql.includes('SELECT owner_user_id FROM study_groups')) {
      return { rows: [{ owner_user_id: 1 }] };
    }

    return { rows: [] };
  };

  const mockSession = {
    id: 25,
    group_id: 10,
    created_by_user_id: 1,
    title: 'Biology Revision Session'
  };

  const handler = getAttendanceHandler(
    mockQuery,
    async () => mockSession,
    () => false
  );

  const req = {
    params: { id: '25', userId: '3' },
    body: { status: 'present' },
    user: { id: 2 }
  };

  const res = mockResponse();

  await handler(req, res);

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.message, 'Permission denied.');

  assert.ok(
    !queries.some(({ sql }) =>
      sql.includes('INSERT INTO session_attendance')
    )
  );
});



test('Group administrator successfully marks student attendance', async () => {
  const queries = [];

  const mockQuery = async (sql, params) => {
    queries.push({ sql, params });

    if (sql.includes('SELECT owner_user_id FROM study_groups')) {
      return { rows: [{ owner_user_id: 1 }] };
    }
    if (sql.includes('SELECT 1 FROM session_enrollments')) {
      return { rows: [{ '?column?': 1 }] };
    }
    return { rows: [] };
  };
  const mockSession = {
    id: 25,
    group_id: 10,
    created_by_user_id: 1,
    title: 'Biology Revision Session'
  };
  const handler = getAttendanceHandler(
    mockQuery,
    async () => mockSession,
    () => true
  );
  const req = {
    params: { id: '25', userId: '3' },
    body: { status: 'present' },
    user: { id: 1 }
  };
  const res = mockResponse();
  await handler(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.message, 'Attendance saved.');
  assert.equal(res.body.status, 'present');

  const attendanceInsert = queries.find(({ sql }) =>
    sql.includes('INSERT INTO session_attendance')
  );
  assert.ok(attendanceInsert, 'Attendance record must be saved');
  const notificationInserts = queries.filter(({ sql }) =>
  sql.includes('INSERT INTO student_notifications')
);

assert.equal(
  notificationInserts.length,
  1,
  'Attendance marking should generate one notification'
);
  assert.deepEqual(
    Array.from(attendanceInsert.params),
    [25, 3, 'present', 1]
  );
});
