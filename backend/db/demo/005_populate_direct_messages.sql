
-- STUDYLINK DEMONSTRATION DIRECT MESSAGES
-- Development database only
-- Maximum 30 direct messages in total
-- Existing messages are preserved
-- Safe to rerun

BEGIN;

WITH demo_users AS (
  SELECT
    id,
    ROW_NUMBER() OVER (ORDER BY email) AS rn
  FROM users
  WHERE email LIKE 'demo.student%@example.invalid'
    AND role = 'student'
),
candidate_messages AS (
  SELECT
    n,
    ((n - 1) % 5) + 1 AS pair_number,
    CASE
      WHEN n % 2 = 1 THEN
        'Demo message ' || LPAD(n::text, 3, '0') ||
        ': Hello! Have you reviewed the study materials?'
      ELSE
        'Demo message ' || LPAD(n::text, 3, '0') ||
        ': Yes, I am preparing for our next discussion.'
    END AS message_body
  FROM generate_series(1, 25) AS n
),
prepared_messages AS (
  SELECT
    c.n,
    sender.id AS sender_id,
    recipient.id AS recipient_id,
    c.message_body,
    NOW() - ((25 - c.n) * INTERVAL '1 day')
      AS message_time
  FROM candidate_messages c

  JOIN demo_users sender
    ON sender.rn =
      CASE
        WHEN c.n % 2 = 1
        THEN c.pair_number * 2 - 1
        ELSE c.pair_number * 2
      END

  JOIN demo_users recipient
    ON recipient.rn =
      CASE
        WHEN c.n % 2 = 1
        THEN c.pair_number * 2
        ELSE c.pair_number * 2 - 1
      END
),
missing_messages AS (
  SELECT
    p.*,
    ROW_NUMBER() OVER (ORDER BY p.n) AS slot_number
  FROM prepared_messages p
  WHERE NOT EXISTS (
    SELECT 1
    FROM student_direct_messages m
    WHERE m.body = p.message_body
      AND m.sender_user_id = p.sender_id
      AND m.recipient_user_id = p.recipient_id
  )
),
available_slots AS (
  SELECT GREATEST(0, 30 - COUNT(*)) AS slots
  FROM student_direct_messages
)
INSERT INTO student_direct_messages (
  sender_user_id,
  recipient_user_id,
  body,
  created_at
)
SELECT
  m.sender_id,
  m.recipient_id,
  m.message_body,
  m.message_time
FROM missing_messages m
CROSS JOIN available_slots s
WHERE m.slot_number <= s.slots;

COMMIT;
