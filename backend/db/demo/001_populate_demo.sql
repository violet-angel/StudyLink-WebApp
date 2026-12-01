
-- STUDYLINK DEMONSTRATION DATA
-- Run on a TEST / DEVELOPMENT database only.
-- Preserves existing records.
-- Does not create login passwords.

BEGIN;

-- 1. CREATE 46 DEMO STUDENTS

INSERT INTO users (
  email,
  full_name,
  university,
  role,
  major,
  year_of_study,
  bio,
  is_active
)
SELECT
  'demo.student' || LPAD(n::text, 2, '0')
    || '@example.invalid',
  'Demo Student ' || LPAD(n::text, 2, '0'),
  'USIU-Africa',
  'student',
  (ARRAY[
    'Information Technology',
    'Computer Science',
    'Business Administration',
    'Software Engineering'
  ])[(n % 4) + 1],
  'Year ' || ((n % 4) + 1),
  'Synthetic account for StudyLink demonstration.',
  TRUE
FROM generate_series(1, 46) AS n
ON CONFLICT (email) DO NOTHING;


-- 2. CREATE 11 DEMO STUDY GROUPS

INSERT INTO study_groups (
  name,
  description,
  course_name,
  meeting_type,
  owner_user_id,
  who_can_join,
  requires_approval,
  group_rules,
  member_benefits
)
SELECT
  'Demo Study Group ' || LPAD(n::text, 2, '0'),
  'Demonstration group for collaborative learning.',
  'StudyLink Practice',
  (ARRAY[
    'Online',
    'Hybrid',
    'In-Person'
  ])[(n % 3) + 1],
  (
    SELECT id FROM users
    WHERE email =
      'demo.student' ||
      LPAD(n::text, 2, '0') ||
      '@example.invalid'
  ),
  'Students interested in collaborative learning',
  FALSE,
  '["Respect members", "Share relevant content"]'::jsonb,
  '["Group discussions", "Study sessions"]'::jsonb
FROM generate_series(1, 11) AS n
WHERE NOT EXISTS (
  SELECT 1 FROM study_groups
  WHERE name =
    'Demo Study Group ' || LPAD(n::text, 2, '0')
);


-- 3. CREATE GROUP MEMBERSHIPS

WITH demo_users AS (
  SELECT
    id,
    ROW_NUMBER() OVER (ORDER BY email) AS rn
  FROM users
  WHERE email LIKE 'demo.student%@example.invalid'
),
demo_groups AS (
  SELECT
    id,
    ROW_NUMBER() OVER (ORDER BY name) AS rn
  FROM study_groups
  WHERE name LIKE 'Demo Study Group %'
),
assignments AS (
  SELECT
    g.id AS group_id,
    u.id AS user_id,
    u.rn AS student_number
  FROM demo_users u
  CROSS JOIN demo_groups g
  WHERE MOD(g.rn + u.rn - 2, 11) < 3
     OR (
       u.rn <= 5
       AND MOD(g.rn + u.rn - 2, 11) = 3
     )
)
INSERT INTO group_enrollments (
  group_id, user_id, joined_at
)
SELECT
  group_id,
  user_id,
  NOW() - (
    (student_number % 35) * INTERVAL '1 day'
  )
FROM assignments
ON CONFLICT (group_id, user_id) DO NOTHING;


-- 4. CREATE 38 STUDY SESSIONS

WITH demo_groups AS (
  SELECT
    id,
    ROW_NUMBER() OVER (ORDER BY name) AS rn
  FROM study_groups
  WHERE name LIKE 'Demo Study Group %'
)
INSERT INTO sessions (
  group_id,
  title,
  starts_at,
  location,
  status,
  created_by_user_id,
  agenda
)
SELECT
  g.id,
  'Demo Study Session ' || LPAD(n::text, 2, '0'),
  NOW() + (n * INTERVAL '1 day'),
  CASE WHEN n % 2 = 0
    THEN 'Online'
    ELSE 'University Study Room'
  END,
  'Upcoming',
  (
    SELECT owner_user_id
    FROM study_groups
    WHERE id = g.id
  ),
  '["Revision", "Group discussion", "Questions"]'::jsonb
FROM generate_series(1, 38) AS n
JOIN demo_groups g
  ON g.rn = ((n - 1) % 11) + 1
WHERE NOT EXISTS (
  SELECT 1 FROM sessions
  WHERE title =
    'Demo Study Session ' || LPAD(n::text, 2, '0')
    AND group_id = g.id
);


-- 5. CREATE 200 HISTORICAL GROUP MESSAGES

WITH participants AS (
  SELECT
    ge.group_id,
    ge.user_id,
    ROW_NUMBER() OVER (
      ORDER BY ge.group_id, ge.user_id
    ) AS rn
  FROM group_enrollments ge
  JOIN study_groups g ON g.id = ge.group_id
  JOIN users u ON u.id = ge.user_id
  WHERE g.name LIKE 'Demo Study Group %'
    AND u.email LIKE 'demo.student%@example.invalid'
),
participant_count AS (
  SELECT COUNT(*) AS total FROM participants
),
generated AS (
  SELECT
    p.group_id,
    p.user_id,
    n,
    'Demo discussion message ' ||
       LPAD(n::text, 3, '0') ||
       ': Reviewing course concepts and sharing ideas.'
       AS message_body,
    NOW() - (
      (n % 42) * INTERVAL '1 day'
    ) - (
      (n % 12) * INTERVAL '1 hour'
    ) AS message_time
  FROM generate_series(1, 200) AS n
  CROSS JOIN participant_count pc
  JOIN participants p
    ON p.rn = ((n - 1) % pc.total) + 1
)
INSERT INTO student_messages (
  group_id,
  sender_user_id,
  body,
  created_at
)
SELECT
  group_id,
  user_id,
  message_body,
  message_time
FROM generated x
WHERE NOT EXISTS (
  SELECT 1 FROM student_messages m
  WHERE m.group_id = x.group_id
    AND m.body = x.message_body
);

COMMIT;
