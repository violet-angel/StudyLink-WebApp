
-- STUDYLINK DEMO ACTIVITY - BATCH 2
-- Development/test Neon branch only.
-- Preserves existing records.
-- Safe to rerun without duplicating the same assignments.

BEGIN;

-- 1. COURSE ENROLLMENTS (UP TO 120)

WITH demo_users AS (
  SELECT id,
    ROW_NUMBER() OVER (ORDER BY email) AS rn
  FROM users
  WHERE email LIKE 'demo.student%@example.invalid'
),
available_courses AS (
  SELECT id,
    ROW_NUMBER() OVER (ORDER BY id) AS rn
  FROM courses
),
assignments AS (
  SELECT
    c.id AS course_id,
    u.id AS user_id,
    ROW_NUMBER() OVER (
      ORDER BY u.rn, c.rn
    ) AS sequence
  FROM demo_users u
  CROSS JOIN available_courses c
  WHERE MOD(u.rn + c.rn, 4) = 0
)
INSERT INTO course_enrollments (
  course_id, user_id, enrolled_at
)
SELECT
  a.course_id,
  a.user_id,
  NOW() - ((a.sequence % 42) * INTERVAL '1 day')
FROM assignments a
WHERE a.sequence <= 120
AND NOT EXISTS (
  SELECT 1 FROM course_enrollments e
  WHERE e.course_id = a.course_id
    AND e.user_id = a.user_id
);


-- 2. SESSION REGISTRATIONS (UP TO 120)

WITH assignments AS (
  SELECT
    s.id AS session_id,
    ge.user_id,
    ROW_NUMBER() OVER (
      ORDER BY s.id, ge.user_id
    ) AS sequence
  FROM sessions s
  JOIN group_enrollments ge
    ON ge.group_id = s.group_id
  JOIN users u ON u.id = ge.user_id
  WHERE u.email LIKE 'demo.student%@example.invalid'
    AND s.title LIKE 'Demo Study Session %'
)
INSERT INTO session_enrollments (
  session_id, user_id, enrolled_at
)
SELECT
  a.session_id,
  a.user_id,
  NOW() - ((a.sequence % 42) * INTERVAL '1 day')
FROM assignments a
WHERE a.sequence <= 120
AND NOT EXISTS (
  SELECT 1 FROM session_enrollments e
  WHERE e.session_id = a.session_id
    AND e.user_id = a.user_id
);


-- 3. RESOURCE ACCESS ACTIVITY (UP TO 150)
-- Uses only resources already present in StudyLink.

WITH demo_users AS (
  SELECT id,
    ROW_NUMBER() OVER (ORDER BY email) AS rn
  FROM users
  WHERE email LIKE 'demo.student%@example.invalid'
),
existing_resources AS (
  SELECT id,
    ROW_NUMBER() OVER (ORDER BY id) AS rn
  FROM resources
),
assignments AS (
  SELECT
    r.id AS resource_id,
    u.id AS user_id,
    ROW_NUMBER() OVER (
      ORDER BY u.rn, r.rn
    ) AS sequence
  FROM demo_users u
  CROSS JOIN existing_resources r
  WHERE MOD(u.rn + r.rn, 3) = 0
)
INSERT INTO resource_enrollments (
  resource_id, user_id, accessed_at
)
SELECT
  a.resource_id,
  a.user_id,
  NOW() - ((a.sequence % 42) * INTERVAL '1 day')
FROM assignments a
WHERE a.sequence <= 150
AND NOT EXISTS (
  SELECT 1 FROM resource_enrollments e
  WHERE e.resource_id = a.resource_id
    AND e.user_id = a.user_id
);


-- 4. DEMO NOTIFICATIONS (100)

WITH demo_users AS (
  SELECT id,
    ROW_NUMBER() OVER (ORDER BY email) AS rn
  FROM users
  WHERE email LIKE 'demo.student%@example.invalid'
),
generated AS (
  SELECT
    u.id AS user_id,
    n,
    'Demo notification ' ||
      LPAD(n::text, 3, '0') AS title
  FROM generate_series(1, 100) n
  JOIN demo_users u
    ON u.rn = ((n - 1) % 46) + 1
)
INSERT INTO student_notifications (
  user_id, kind, title, body, href, created_at
)
SELECT
  g.user_id,
  'demo_activity',
  g.title,
  'Synthetic StudyLink demonstration activity.',
  '/dashboard',
  NOW() - ((g.n % 42) * INTERVAL '1 day')
FROM generated g
WHERE NOT EXISTS (
  SELECT 1 FROM student_notifications sn
  WHERE sn.user_id = g.user_id
    AND sn.title = g.title
);


COMMIT;
