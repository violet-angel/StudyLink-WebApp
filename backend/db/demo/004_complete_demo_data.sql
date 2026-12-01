
-- STUDYLINK DEMO DATA COMPLETION
-- Development database only
-- Maximum 30 records per category
-- Existing records remain unchanged

BEGIN;

-- 1. ADD STUDY GROUPS UP TO 30

WITH demo_students AS (
  SELECT
    id,
    ROW_NUMBER() OVER (ORDER BY email) AS rn
  FROM users
  WHERE email LIKE 'demo.student%@example.invalid'
),
candidate_groups AS (
  SELECT
    n,
    'Demo Study Group ' || LPAD(n::text, 2, '0') AS name
  FROM generate_series(12, 21) AS n
),
missing_groups AS (
  SELECT
    c.*,
    ROW_NUMBER() OVER (ORDER BY c.n) AS rn
  FROM candidate_groups c
  WHERE NOT EXISTS (
    SELECT 1
    FROM study_groups g
    WHERE g.name = c.name
  )
),
available_slots AS (
  SELECT GREATEST(0, 30 - COUNT(*)) AS slots
  FROM study_groups
)
INSERT INTO study_groups (
  name,
  description,
  course_name,
  meeting_type,
  owner_user_id,
  who_can_join,
  requires_approval
)
SELECT
  c.name,
  'Demonstration group for collaborative learning.',
  'StudyLink Practice',
  CASE WHEN c.n % 2 = 0 THEN 'Online' ELSE 'Hybrid' END,
  u.id,
  'Interested students',
  FALSE
FROM missing_groups c
CROSS JOIN available_slots s
JOIN demo_students u ON u.rn = c.n
WHERE c.rn <= s.slots;


-- 2. ADD ONE EDUCATIONAL RESOURCE IF BELOW 30

INSERT INTO resources (
  title,
  resource_type,
  url,
  description,
  audience,
  usage_notes
)
SELECT
  'Git Version Control Documentation',
  'Link',
  'https://git-scm.com/doc',
  'Official Git documentation for version control.',
  'All students',
  'External educational reference for StudyLink demonstration.'
WHERE (SELECT COUNT(*) FROM resources) < 30
AND NOT EXISTS (
  SELECT 1 FROM resources
  WHERE url = 'https://git-scm.com/doc'
);

COMMIT;
