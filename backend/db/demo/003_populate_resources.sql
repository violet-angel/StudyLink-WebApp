
-- STUDYLINK - DEMO LEARNING RESOURCES
-- Development Neon branch only
-- Preserves existing uploaded resources
-- Inserts external educational links, not files
-- Safe to rerun

BEGIN;

WITH curated_resources (
  title,
  resource_type,
  url,
  description
) AS (
  VALUES
  (
    'JavaScript Programming Guide',
    'Link',
    'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide',
    'JavaScript programming fundamentals and advanced concepts.'
  ),
  (
    'Introduction to JavaScript',
    'Link',
    'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Introduction',
    'Introduction to the JavaScript language.'
  ),
  (
    'Python Programming Tutorial',
    'Link',
    'https://docs.python.org/3/tutorial/',
    'Official Python programming tutorial.'
  ),
  (
    'React Development Guide',
    'Link',
    'https://react.dev/learn',
    'React components, state and user interfaces.'
  ),
  (
    'React Application Setup',
    'Link',
    'https://react.dev/learn/creating-a-react-app',
    'Introduction to creating React applications.'
  ),
  (
    'TypeScript Handbook',
    'Link',
    'https://www.typescriptlang.org/docs/handbook/intro.html',
    'TypeScript language and static typing.'
  ),
  (
    'PostgreSQL Database Tutorial',
    'Link',
    'https://www.postgresql.org/docs/current/tutorial.html',
    'PostgreSQL databases and SQL fundamentals.'
  ),
  (
    'PostgreSQL Getting Started',
    'Link',
    'https://www.postgresql.org/docs/current/tutorial-start.html',
    'Getting started with PostgreSQL.'
  ),
  (
    'OWASP Web Application Security',
    'Link',
    'https://owasp.org/projects/top-ten',
    'Web application security risks and best practices.'
  ),
  (
    'MIT OpenCourseWare',
    'Link',
    'https://ocw.mit.edu/',
    'Free university-level learning materials.'
  ),
  (
    'Khan Academy Computing',
    'Link',
    'https://www.khanacademy.org/computing',
    'Computing, algorithms and computer science.'
  ),
  (
    'OpenStax Higher Education',
    'Link',
    'https://openstax.org/higher-education',
    'Open educational textbooks and learning resources.'
  ),
  (
    'OpenStax Business',
    'Link',
    'https://openstax.org/subjects/business',
    'Business and management textbooks.'
  ),
  (
    'OpenStax Computer Science',
    'Link',
    'https://openstax.org/subjects/computer-science',
    'Computer science educational materials.'
  ),
  (
    'OpenStax Mathematics',
    'Link',
    'https://openstax.org/subjects/math',
    'Mathematics learning materials and textbooks.'
  ),
  (
    'OpenStax Science',
    'Link',
    'https://openstax.org/subjects/science',
    'Science subjects and educational textbooks.'
  ),
  (
    'OpenStax Social Sciences',
    'Link',
    'https://openstax.org/subjects/social-sciences',
    'Social science learning resources.'
  ),
  (
    'OpenStax College Success',
    'Link',
    'https://openstax.org/subjects/college-success',
    'Academic success and college learning skills.'
  )
)
INSERT INTO resources (
  title,
  resource_type,
  url,
  description,
  usage_notes,
  audience,
  created_at
)
SELECT
  cr.title,
  cr.resource_type,
  cr.url,
  cr.description,
  'External educational reference for StudyLink demonstration.',
  'All students',
  NOW()
FROM curated_resources cr
WHERE NOT EXISTS (
  SELECT 1
  FROM resources r
  WHERE r.title = cr.title
    AND r.url = cr.url
);

COMMIT;
