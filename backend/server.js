import { registerStudentFeatures } from './lib/studentFeatures.js';
import crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { Client } from 'pg';
import { createAuthToken, getBearerToken, hashPassword, verifyAuthToken, verifyPassword } from './lib/auth.js';
import {
  enrollInCourse,
  healthcheck,
  isLocalStore,
  listClassmates,
  listCourses,
  loadCourseDetails,
  loadUserProfile,
  query,
  updateUserProfile,
} from './lib/db.js';
import { put, get } from '@vercel/blob';

const app = express();

app.get('/', (req, res) => {
  res.send('STUDYLINK backend is running!');
});

const PORT = process.env.PORT || 4000;
const clientDistPath = path.resolve(process.cwd(), 'dist');
const clientIndexPath = path.join(clientDistPath, 'index.html');
const hasClientBuild = fs.existsSync(clientIndexPath);
const allowedOrigins = String(
  process.env.CORS_ORIGIN ||
  'https://study-link-web-app.vercel.app,http://localhost:5180'
).split(',').map(origin => origin.trim()).filter(Boolean);

app.disable('x-powered-by');

app.use((req, res, next) => {
  const startedAt = Date.now();

  res.on('finish', () => {
    const duration = Date.now() - startedAt;
    // Keep logs compact so they remain readable in production terminals.
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms`);
  });

  next();
});

app.use(
  cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : true,
  }),
);
app.use(express.json({ limit: '50mb' }));

// Simple in-memory cache for AI fetches (prototype) - key: `${courseCode}:${topic}` -> { ts, results }
const aiFetchCache = new Map();

// Helper to run an operation with a short-lived Postgres client if DATABASE_URL is provided.
async function withPgClient(fn) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return null;
  const client = new Client({ connectionString: databaseUrl, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    try { await client.end(); } catch (e) { /* ignore */ }
  }
}

async function getCuratedLinksFromDb(client, courseCode) {
  const res = await client.query('SELECT label, url, type, source, added_at, added_by, metadata FROM curated_links WHERE course_code = $1 ORDER BY added_at DESC;', [courseCode]);
  return res.rows.map((r) => ({ label: r.label, url: r.url, type: r.type, source: r.source, addedAt: r.added_at, addedBy: r.added_by, metadata: r.metadata }));
}

async function saveCuratedLinkToDb(client, courseCode, resource, addedBy) {
  const sql = `INSERT INTO curated_links (course_code, label, url, type, source, added_at, added_by, metadata) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *;`;
  const metadata = { ...resource };
  delete metadata.label; delete metadata.url; delete metadata.type; delete metadata.source;
  const addedAt = new Date();
  const vals = [courseCode, resource.label || null, resource.url || null, resource.type || null, resource.source || null, addedAt, addedBy || null, metadata];
  const res = await client.query(sql, vals);
  return res.rows[0];
}

async function saveCurationFlagToDb(client, courseCode, resource, reason, flaggedBy) {
  const sql = `INSERT INTO curation_flags (course_code, url, reason, flagged_by, flagged_at, metadata) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *;`;
  const metadata = { ...resource };
  delete metadata.label; delete metadata.url; delete metadata.type; delete metadata.source;
  const flaggedAt = new Date();
  const vals = [courseCode, resource.url || null, reason || null, flaggedBy || null, flaggedAt, metadata];
  const res = await client.query(sql, vals);
  return res.rows[0];
}

function toArray(value) {
  return Array.isArray(value) ? value : [];
}

function toNumber(value) {
  return Number(value) || 0;
}

function formatSessionDate(startsAt) {
  if (!startsAt) {
    return { time: '', date: '', dayOfWeek: '', month: '' };
  }

  const date = new Date(startsAt);
  if (Number.isNaN(date.getTime())) {
    return { time: '', date: '', dayOfWeek: '', month: '' };
  }

  return {
    time: date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
    date: String(date.getDate()).padStart(2, '0'),
    dayOfWeek: date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase(),
    month: date.toLocaleDateString('en-US', { month: 'short' }),
  };
}

function toPublicUser(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    name: row.full_name,
    university: row.university || '',
    role: row.role || 'student',
    major: row.major || '',
    yearOfStudy: row.year_of_study || '',
    bio: row.bio || '',
  };
}

function toGroupSummary(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description || '',
    course: row.course_name || '',
    courseCode: row.course_code || '',
    meetingType: row.meeting_type || 'Hybrid',
    members: toNumber(row.member_count),
    image: row.image_url || '',
    ownerUserId: row.owner_user_id || null,
    joinRequirements: toArray(row.join_requirements),
    groupRules: toArray(row.group_rules),
    memberBenefits: toArray(row.member_benefits),
    newMemberSteps: toArray(row.new_member_steps),
    whoCanJoin: row.who_can_join || '',
    requiresApproval: Boolean(row.requires_approval),
    communicationChannel: row.communication_channel || '',
    scheduleNotes: row.schedule_notes || '',
    sessionCount: toNumber(row.session_count),
  };
}

function toSessionSummary(row) {
  const dateInfo = formatSessionDate(row.starts_at);

  return {
    id: row.id,
    title: row.title,
    startsAt: row.starts_at || null,
    time: dateInfo.time,
    location: row.location || '',
    group: row.group_name || '',
    groupId: row.group_id,
    courseCode: row.course_code || '',
    date: dateInfo.date,
    dayOfWeek: dateInfo.dayOfWeek,
    month: dateInfo.month,
    status: row.status || 'Upcoming',
    agenda: toArray(row.agenda),
    prepNotes: toArray(row.prep_notes),
    attendanceRules: toArray(row.attendance_rules),
    enrolledCount: toNumber(row.enrollment_count),
  };
}

  function toResourceSummary(row) {
    return {
      id: row.id,
      createdByUserId: row.created_by_user_id,
      groupId: row.group_id,
      courseId: row.course_id,
      title: row.title,
      type: row.resource_type || row.type,
      url: row.url,
      description: row.description || '',
      usageNotes: row.usage_notes || '',
      audience: row.audience || '',
      downloads: toNumber(row.download_count),
      createdAt: row.created_at
    };
  }

async function findUserByEmail(email) {
  const result = await query(
    `SELECT id, email, full_name, university, role,
            password_hash, auth_version, google_sub, major, year_of_study, bio,
            is_active, suspended_at, suspension_reason
     FROM users
     WHERE lower(email) = lower($1)
     LIMIT 1;`,
    [email],
  );

  return result.rows[0] || null;
}

async function findUserById(id) {
  const result = await query(
    `SELECT id, email, full_name, university, role,
            major, year_of_study, bio, auth_version,
            is_active, suspended_at, suspension_reason
     FROM users
     WHERE id = $1
     LIMIT 1;`,
    [id],
  );

  return result.rows[0] || null;
}

async function requireAuth(req, res, next) {
  const token = getBearerToken(req.headers.authorization);
  const payload = verifyAuthToken(token);
  if (!payload) {
    return res.status(401).json({
      message: 'Authentication required.'
    });
  }
  const user = await findUserById(Number(payload.sub));
  if (!user) {
    return res.status(401).json({
      message: 'Authentication required.'
    });
  }
  if (
  !Number.isSafeInteger(Number(payload.authVersion ?? 0)) ||
  Number(payload.authVersion ?? 0) !== Number(user.auth_version)
) {
  return res.status(401).json({
    message: 'Your session has expired. Please sign in again.',
    code: 'SESSION_REVOKED'
  });
}
  if (user.is_active === false) {
    return res.status(403).json({
      message: 'Your account has been suspended. Contact the system administrator.',
      code: 'ACCOUNT_SUSPENDED'
    });
  }
  req.user = toPublicUser(user);
  req.auth = payload;

  return next();
}

async function loadGroupById(id) {
  const result = await query(
    `SELECT
      g.*,
      (SELECT COUNT(*) FROM group_enrollments ge WHERE ge.group_id = g.id) AS member_count,
      (SELECT COUNT(*) FROM sessions s WHERE s.group_id = g.id) AS session_count
     FROM study_groups g
     WHERE g.id = $1
     LIMIT 1;`,
    [id],
  );

  return result.rows[0] || null;
}

async function loadSessionById(id) {
  const result = await query(
    `SELECT
      s.*,
      g.name AS group_name,
      g.course_code AS course_code,
      (SELECT COUNT(*) FROM session_enrollments se WHERE se.session_id = s.id) AS enrollment_count
     FROM sessions s
     JOIN study_groups g ON g.id = s.group_id
     WHERE s.id = $1
     LIMIT 1;`,
    [id],
  );

  return result.rows[0] || null;
}

async function loadResourceById(id) {
  const result = await query(
    `SELECT
      r.*,
      sg.owner_user_id AS group_owner_user_id,
      (SELECT COUNT(*)
       FROM resource_enrollments re
       WHERE re.resource_id = r.id) AS download_count
     FROM resources r
     LEFT JOIN study_groups sg ON sg.id = r.group_id
     WHERE r.id = $1
     LIMIT 1`,
    [id]
  );

  return result.rows[0] || null;
}

function canManageEntity(req, ownerUserId) {
  return req.user && (req.user.role === 'admin' || Number(ownerUserId) === Number(req.user.id));
}


const resourceAccessCondition = `
  (
    (
      r.resource_type = 'Link'
      AND r.audience = 'All students'
      AND r.course_id IS NULL
      AND r.group_id IS NULL
      AND r.created_by_user_id IS NULL
      AND r.usage_notes =
        'External educational reference for StudyLink demonstration.'
      AND r.url LIKE 'https://%'
    )
    OR r.created_by_user_id = $1
    OR $2 = 'admin'

    OR (
      r.group_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM study_groups sg
        WHERE sg.id = r.group_id
        AND (
          sg.owner_user_id = $1
          OR EXISTS (
            SELECT 1
            FROM group_enrollments ge
            WHERE ge.group_id = sg.id
            AND ge.user_id = $1
          )
        )
      )
    )
    OR (
      r.group_id IS NULL
      AND EXISTS (
        SELECT 1
        FROM course_enrollments ce
        WHERE ce.course_id = r.course_id
        AND ce.user_id = $1
      )
    )
  )
`;

function canDeleteResource(req, resource) {
  return (
    req.user.role === 'admin' ||
    String(resource.created_by_user_id) === String(req.user.id) ||
    (
      resource.group_id != null &&
      resource.group_owner_user_id != null &&
      String(resource.group_owner_user_id) === String(req.user.id)
    )
  );
}

app.post('/api/auth/signup', async (req, res) => {
  const { fullName, email, password, university } = req.body;

  if (!fullName || !email || !password) {
    return res.status(400).json({ message: 'Full name, email, and password are required.' });
  }

  if (String(password).trim().length < 8) {
    return res.status(400).json({ message: 'Password must be at least 8 characters long.' });
  }

  const existingUser = await findUserByEmail(email);
  if (existingUser) {
    return res.status(409).json({ message: 'An account with that email already exists.' });
  }

  const passwordHash = hashPassword(password);
  const result = await query(
    `INSERT INTO users (email, full_name, password_hash, university, role)
     VALUES ($1, $2, $3, $4, 'student')
     RETURNING id, email, full_name, university, role;`,
    [String(email).trim(), String(fullName).trim(), passwordHash, university ? String(university).trim() : null],
  );

  const user = toPublicUser(result.rows[0]);
  const token = createAuthToken(user, 0);
  return res.status(201).json({ user, token });
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: 'Email and password are required.' });
  }

  const userRecord = await findUserByEmail(email);
  const localDevelopmentUser = isLocalStore() && userRecord && !userRecord.password_hash;

  if (!userRecord || (!localDevelopmentUser && (!userRecord.password_hash || !verifyPassword(password, userRecord.password_hash)))) {
    return res.status(401).json({ message: 'Invalid email or password.' });
  }
  if (userRecord.is_active === false) {
    return res.status(403).json({
      message: 'Your account has been suspended. Contact the system administrator.',
      code: 'ACCOUNT_SUSPENDED'
    });
  }
  const user = toPublicUser(userRecord);
  const token = createAuthToken(
  user,
  Number(userRecord?.auth_version ?? 0)
);
  return res.json({ user, token });
});


/* GOOGLE SIGN-IN AND ACCOUNT LINKING */

const googleOAuthClient = new OAuth2Client();

app.post('/api/auth/google', async (req, res) => {
  const credential = req.body?.credential;
  const existingPassword = req.body?.existingPassword;

  if (
    !process.env.GOOGLE_CLIENT_ID ||
    !process.env.AUTH_SECRET ||
    process.env.AUTH_SECRET === 'dev-auth-secret-change-me'
  ) {
    return res.status(503).json({
      message: 'Google authentication is not configured.'
    });
  }

  if (
    typeof credential !== 'string' ||
    credential.length > 10000 ||
    credential.length < 100
  ) {
    return res.status(400).json({
      message: 'Invalid Google authentication response.'
    });
  }

  try {
    // Google verifies the token signature, issuer,
    // audience and expiration.
    const ticket = await googleOAuthClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID
    });

    const identity = ticket.getPayload();

    if (
      !identity?.sub ||
      !identity.email ||
      identity.email_verified !== true
    ) {
      return res.status(401).json({
        message: 'Google account verification failed.'
      });
    }

    const googleSub = identity.sub;
    const email = identity.email.trim().toLowerCase();
    const fullName = (
      identity.name || email.split('@')[0]
    ).trim().slice(0, 150);

    // First identify a returning user by Google's
    // stable account identifier, not their email.
    const linkedResult = await query(
      `SELECT id FROM users
       WHERE google_sub = $1
       LIMIT 1`,
      [googleSub]
    );

    let account;

    if (linkedResult.rows.length) {
      account = await findUserById(linkedResult.rows[0].id);

    } else {
      const existing = await findUserByEmail(email);

      if (existing) {
        if (existing.google_sub && existing.google_sub !== googleSub) {
          return res.status(409).json({
            message: 'This account is linked to another Google identity.'
          });
        }

        // Administrators must use their existing
        // authentication method.
        if (existing.role !== 'student') {
          return res.status(403).json({
            message: 'Google linking is unavailable for administrator accounts.'
          });
        }

        if (existing.is_active === false) {
          return res.status(403).json({
            message: 'This account is suspended.'
          });
        }

        // An existing StudyLink account must prove
        // ownership using its current password.
        if (
          typeof existingPassword !== 'string' ||
          !existingPassword
        ) {
          return res.status(409).json({
            code: 'LINK_PASSWORD_REQUIRED',
            message:
              'This email already has a StudyLink account. ' +
              'Enter your existing StudyLink password to link Google.'
          });
        }

        if (
          !existing.password_hash ||
          !verifyPassword(existingPassword, existing.password_hash)
        ) {
          return res.status(401).json({
            message: 'The existing StudyLink password is incorrect.'
          });
        }

        const linked = await query(
          `UPDATE users
           SET google_sub = $1,
               updated_at = NOW()
           WHERE id = $2
             AND google_sub IS NULL
             AND is_active = TRUE
           RETURNING id`,
          [googleSub, existing.id]
        );

        if (!linked.rows.length) {
          return res.status(409).json({
            message: 'Account linking could not be completed. Please retry.'
          });
        }

        account = await findUserById(existing.id);
      } else {
        // New Google users receive only the student role.
        const created = await query(
          `INSERT INTO users (
             email, full_name, password_hash,
             university, role, google_sub
           )
           VALUES ($1, $2, NULL, NULL, 'student', $3)
           RETURNING id`,
          [email, fullName, googleSub]
        );

        account = await findUserById(created.rows[0].id);
      }
    }

    if (!account || account.is_active === false) {
      return res.status(403).json({
        message: 'This StudyLink account is not active.'
      });
    }

    const user = toPublicUser(account);
    const token = createAuthToken(
      user,
      Number(account.auth_version ?? 0)
    );

    return res.json({
      user,
      token
    });

  } catch (error) {
    if (error?.code === '23505') {
      return res.status(409).json({
        message: 'An account with this email already exists. Please retry sign-in.'
      });
    }

    console.error('GOOGLE AUTH ERROR:', error.message);

    return res.status(401).json({
      message: 'Google sign-in could not be completed.'
    });
  }
});

/* STUDYLINK - FORGOT PASSWORD */

app.post('/api/auth/forgot-password', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();

  if (!email || email.length > 254 || !email.includes('@')) {
    return res.status(400).json({
      message: 'Enter a valid email address.'
    });
  }

  const genericMessage =
  'Password reset link sent. Please check your inbox and spam folder to reset your password.';

  const { RESEND_API_KEY, RESET_EMAIL_FROM, FRONTEND_URL } = process.env;

  if (!RESEND_API_KEY || !RESET_EMAIL_FROM || !FRONTEND_URL) {
    return res.status(503).json({
      message: 'Password recovery email is not configured yet.'
    });
  }

  let frontend;

  try {
    frontend = new URL(FRONTEND_URL);
    if (
      frontend.protocol !== 'https:' &&
      !(frontend.protocol === 'http:' &&
        frontend.hostname === 'localhost')
    ) {
      throw new Error('Invalid frontend protocol');
    }
  } catch {
    return res.status(503).json({
      message: 'Password recovery is not configured correctly.'
    });
  }

  try {
    const account = await query(
      `SELECT id, email
       FROM users
       WHERE LOWER(email) = $1
         AND is_active = TRUE
         AND password_hash IS NOT NULL
       LIMIT 1`,
      [email]
    );

    // Do not reveal whether an email address has an account.
    if (!account.rows.length) {
      return res.status(202).json({ message: genericMessage });
    }

    const user = account.rows[0];

    // Limit reset emails for this account to one per 10 minutes.
    const recent = await query(
      `SELECT 1 FROM password_reset_tokens
       WHERE user_id = $1
         AND created_at > NOW() - INTERVAL '10 minutes'
       LIMIT 1`,
      [user.id]
    );

    if (recent.rows.length) {
      return res.status(202).json({ message: genericMessage });
    }

    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto
      .createHash('sha256')
      .update(token)
      .digest('hex');

    await query(
      `INSERT INTO password_reset_tokens
        (user_id, token_hash, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '30 minutes')`,
      [user.id, tokenHash]
    );

    const resetUrl = new URL('/reset-password', frontend);
    resetUrl.hash = `token=${encodeURIComponent(token)}`;

    const emailResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: RESET_EMAIL_FROM,
        to: [user.email],
        subject: 'Reset your StudyLink password',
        text:
          'A password reset was requested for your StudyLink account.\n\n' +
          `Reset your password here:\n${resetUrl.toString()}\n\n` +
          'This link expires in 30 minutes and can be used only once.\n\n' +
          'If you did not request this, ignore this email.'
      })
    });

    if (!emailResponse.ok) {
      // Do not leave a reset token valid when sending failed.
      await query(
        'DELETE FROM password_reset_tokens WHERE token_hash = $1',
        [tokenHash]
      );
      console.error('Password reset email delivery failed.');
      return res.status(503).json({
        message: 'Unable to send recovery email. Please try again later.'
      });
    }

    return res.status(202).json({ message: genericMessage });

  } catch (error) {
    console.error('PASSWORD RECOVERY ERROR:', error.message);

    return res.status(500).json({
      message: 'Password recovery is temporarily unavailable.'
    });
  }
});


/* STUDYLINK - RESET PASSWORD */

app.post('/api/auth/reset-password', async (req, res) => {
  const token = String(req.body?.token || '');
  const newPassword = req.body?.newPassword;

  if (
    !/^[a-f0-9]{64}$/.test(token) ||
    typeof newPassword !== 'string' ||
    newPassword.length < 8 ||
    newPassword.length > 128
  ) {
    return res.status(400).json({
      message: 'Invalid reset link or password. Use 8–128 characters.'
    });
  }

  const tokenHash = crypto
    .createHash('sha256')
    .update(token)
    .digest('hex');

  try {
    const result = await withPgClient(async (client) => {
      await client.query('BEGIN');

      try {
        const found = await client.query(
          `SELECT id, user_id
           FROM password_reset_tokens
           WHERE token_hash = $1
             AND used_at IS NULL
             AND expires_at > NOW()
           FOR UPDATE`,
          [tokenHash]
        );

        if (!found.rows.length) {
          await client.query('ROLLBACK');
          return false;
        }

        const { id, user_id } = found.rows[0];

        const updated = await client.query(
          `UPDATE users
           SET password_hash = $1,
            auth_version = auth_version + 1,
            updated_at = NOW()
           WHERE id = $2
             AND is_active = TRUE
             AND password_hash IS NOT NULL
           RETURNING id`,
          [hashPassword(newPassword), user_id]
        );

        if (!updated.rows.length) {
          await client.query('ROLLBACK');
          return false;
        }

        // Invalidate every outstanding reset link for this user.
        await client.query(
          `UPDATE password_reset_tokens
           SET used_at = NOW()
           WHERE user_id = $1
             AND used_at IS NULL`,
          [user_id]
        );

        await client.query('COMMIT');
        return true;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    });

    if (result === null) {
      return res.status(503).json({
        message: 'Password recovery requires a database connection.'
      });
    }

    if (!result) {
      return res.status(400).json({
        message: 'This reset link is invalid or has expired.'
      });
    }

    return res.json({
      message: 'Password reset successfully. You can now sign in.'
    });
  } catch (error) {
    console.error('PASSWORD RESET ERROR:', error.message);

    return res.status(500).json({
      message: 'Unable to reset password.'
    });
  }
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

app.post('/api/auth/logout', (_req, res) => {
  return res.json({ message: 'Logged out successfully.' });
});


/* CHANGE PASSWORD - AUTHENTICATED USER */

app.patch('/api/profile/password', requireAuth, async (req, res) => {
  const currentPassword = req.body?.currentPassword;
  const newPassword = req.body?.newPassword;

  if (
    typeof currentPassword !== 'string' ||
    typeof newPassword !== 'string' ||
    !currentPassword ||
    newPassword.length < 8 ||
    newPassword.length > 128
  ) {
    return res.status(400).json({
      message: 'Enter your current password and a new password of 8–128 characters.'
    });
  }

  if (currentPassword === newPassword) {
    return res.status(400).json({
      message: 'Your new password must be different from your current password.'
    });
  }

  try {
    const account = await query(
      `SELECT password_hash
       FROM users
       WHERE id = $1 AND is_active = TRUE
       LIMIT 1`,
      [req.user.id]
    );

    const existingHash = account.rows[0]?.password_hash;

    if (
      !existingHash ||
      !verifyPassword(currentPassword, existingHash)
    ) {
      return res.status(400).json({
        message: 'Your current password is incorrect.'
      });
    }

    const newHash = hashPassword(newPassword);

    const result = await query(
      `UPDATE users
       SET password_hash = $1,
          auth_version = auth_version + 1,
          updated_at = NOW()
       WHERE id = $2
         AND password_hash = $3
         AND is_active = TRUE
       RETURNING id`,
      [newHash, req.user.id, existingHash]
    );

    if (!result.rows.length) {
      return res.status(409).json({
        message: 'Your account changed during this request. Please try again.'
      });
    }

    return res.json({
      message: 'Password changed successfully.'
    });
  } catch (error) {
    console.error('PASSWORD CHANGE ERROR:', error);

    return res.status(500).json({
      message: 'Unable to change password.'
    });
  }
});


/* =========================================
   STUDYLINK STUDENT RATINGS
   ========================================= */

/* GET THE LOGGED-IN STUDENT'S OWN RATING */

app.get('/api/student/my-rating', requireAuth, async (req, res) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({
      message: 'Student access required.'
    });
  }

  try {
    const result = await query(
      `SELECT
         id,
         rating,
         feedback,
         created_at AS "createdAt",
         updated_at AS "updatedAt"
       FROM student_ratings
       WHERE student_user_id = $1
       LIMIT 1`,
      [req.user.id]
    );

    return res.json({
      rating: result.rows[0] || null
    });
  } catch (error) {
    console.error('LOAD STUDENT RATING ERROR:', error);

    return res.status(500).json({
      message: 'Unable to load your rating.'
    });
  }
});


/* SUBMIT OR UPDATE A STUDENT RATING */

app.put('/api/student/my-rating', requireAuth, async (req, res) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({
      message: 'Only students can submit ratings.'
    });
  }

  const rating = req.body?.rating;
  const feedback = req.body?.feedback ?? '';

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({
      message: 'Please select a rating between 1 and 5.'
    });
  }

  if (
    typeof feedback !== 'string' ||
    feedback.trim().length > 1000
  ) {
    return res.status(400).json({
      message: 'Feedback must not exceed 1000 characters.'
    });
  }

  try {
    const result = await query(
      `INSERT INTO student_ratings (
         student_user_id,
         rating,
         feedback
       )
       VALUES ($1, $2, $3)
       ON CONFLICT (student_user_id)
       DO UPDATE SET
         rating = EXCLUDED.rating,
         feedback = EXCLUDED.feedback,
         updated_at = NOW()
       RETURNING
         id,
         rating,
         feedback,
         created_at AS "createdAt",
         updated_at AS "updatedAt"`,
      [req.user.id, rating, feedback.trim()]
    );

    return res.json({
      message: 'Your rating has been saved successfully.',
      rating: result.rows[0]
    });
  } catch (error) {
    console.error('SAVE STUDENT RATING ERROR:', error);

    return res.status(500).json({
      message: 'Unable to save your rating.'
    });
  }
});


/* SYSTEM ADMIN - RATING SUMMARY */

app.get('/api/admin/ratings/summary', requireAuth, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({
      message: 'System Admin access required.'
    });
  }

  try {
    const result = await query(
      `SELECT
         COUNT(*)::int AS total,
         ROUND(AVG(rating), 2) AS average,
         COUNT(*) FILTER (WHERE rating = 5)::int AS five_star,
         COUNT(*) FILTER (WHERE rating = 4)::int AS four_star,
         COUNT(*) FILTER (WHERE rating = 3)::int AS three_star,
         COUNT(*) FILTER (WHERE rating = 2)::int AS two_star,
         COUNT(*) FILTER (WHERE rating = 1)::int AS one_star
       FROM student_ratings`
    );

    const row = result.rows[0];

    return res.json({
      summary: {
        totalRatings: row.total,
        averageRating:
          row.average === null ? null : Number(row.average),
        distribution: {
          5: row.five_star,
          4: row.four_star,
          3: row.three_star,
          2: row.two_star,
          1: row.one_star
        }
      }
    });
  } catch (error) {
    console.error('RATING SUMMARY ERROR:', error);

    return res.status(500).json({
      message: 'Unable to load rating statistics.'
    });
  }
});


/* SYSTEM ADMIN - WEEKLY RATING ACTIVITY */

app.get('/api/admin/ratings/trend', requireAuth, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({
      message: 'System Admin access required.'
    });
  }

  try {
    const result = await query(`
      WITH weeks AS (
        SELECT generate_series(
          date_trunc('week', NOW()) - INTERVAL '7 weeks',
          date_trunc('week', NOW()),
          INTERVAL '1 week'
        ) AS week_start
      ),
      activity AS (
        SELECT
          date_trunc('week', updated_at) AS week_start,
          COUNT(*)::int AS rating_count,
          ROUND(AVG(rating), 2) AS average_rating
        FROM student_ratings
        WHERE updated_at >=
          date_trunc('week', NOW()) - INTERVAL '7 weeks'
        GROUP BY 1
      )
      SELECT
        TO_CHAR(w.week_start, 'Mon DD') AS label,
        COALESCE(a.rating_count, 0)::int AS "ratings",
        a.average_rating::float8 AS "averageRating"
      FROM weeks w
      LEFT JOIN activity a
        ON a.week_start = w.week_start
      ORDER BY w.week_start
    `);

    return res.json({
      trends: result.rows
    });
  } catch (error) {
    console.error('RATING TREND ERROR:', error);

    return res.status(500).json({
      message: 'Unable to load rating trends.'
    });
  }
});

/* SYSTEM ADMIN - VIEW ALL STUDENT RATINGS */

app.get('/api/admin/ratings', requireAuth, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({
      message: 'System Admin access required.'
    });
  }

  const page = Math.max(
    1,
    Math.min(100000, Number.parseInt(String(req.query.page || '1'), 10) || 1)
  );

  const pageSize = 10;

  const search = String(req.query.search || '')
    .trim()
    .slice(0, 100);

  const offset = (page - 1) * pageSize;

  try {
    const [countResult, ratingsResult] = await Promise.all([
      query(
        `SELECT COUNT(*)::int AS total
         FROM student_ratings r
         JOIN users u ON u.id = r.student_user_id
         WHERE (
           $1 = ''
           OR u.full_name ILIKE '%' || $1 || '%'
           OR u.email ILIKE '%' || $1 || '%'
         )`,
        [search]
      ),

      query(
        `SELECT
           r.id,
           r.rating,
           r.feedback,
           r.created_at AS "createdAt",
           r.updated_at AS "updatedAt",
           u.id AS "studentId",
           u.full_name AS "studentName",
           u.email AS "studentEmail"
         FROM student_ratings r
         JOIN users u ON u.id = r.student_user_id
         WHERE (
           $1 = ''
           OR u.full_name ILIKE '%' || $1 || '%'
           OR u.email ILIKE '%' || $1 || '%'
         )
         ORDER BY r.updated_at DESC, r.id DESC
         LIMIT $2 OFFSET $3`,
        [search, pageSize, offset]
      )
    ]);

    const total = countResult.rows[0].total;

    return res.json({
      ratings: ratingsResult.rows,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize))
    });
  } catch (error) {
    console.error('ADMIN RATINGS ERROR:', error);

    return res.status(500).json({
      message: 'Unable to load student ratings.'
    });
  }
});


/* ==========================================
   STUDYLINK COMPLAINTS MANAGEMENT
   ========================================== */

const complaintCategories = [
  'Technical Issue',
  'Account & Login',
  'Courses & Resources',
  'Study Groups & Sessions',
  'Messaging & Notifications',
  'Other'
];

const complaintStatuses = [
  'Pending',
  'In Progress',
  'Resolved'
];

/* STUDENT - SUBMIT A COMPLAINT */

app.post('/api/student/complaints', requireAuth, async (req, res) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({
      message: 'Student access required.'
    });
  }

  const category = req.body?.category;
  const subject = req.body?.subject;
  const description = req.body?.description;

  if (
    !complaintCategories.includes(category) ||
    typeof subject !== 'string' ||
    typeof description !== 'string' ||
    subject.trim().length < 5 ||
    subject.trim().length > 150 ||
    description.trim().length < 10 ||
    description.trim().length > 3000
  ) {
    return res.status(400).json({
      message: 'Select a category and enter a valid subject and description.'
    });
  }

  try {
    const result = await query(
      `INSERT INTO student_complaints (
         student_user_id,
         category,
         subject,
         description
       )
       VALUES ($1, $2, $3, $4)
       RETURNING
         id, category, subject, description,
         status,
         created_at AS "createdAt"`,
      [
        req.user.id,
        category,
        subject.trim(),
        description.trim()
      ]
    );

    return res.status(201).json({
      message: 'Your complaint has been submitted successfully.',
      complaint: result.rows[0]
    });
  } catch (error) {
    console.error('SUBMIT COMPLAINT ERROR:', error);
    return res.status(500).json({
      message: 'Unable to submit complaint.'
    });
  }
});


/* STUDENT - VIEW ONLY OWN COMPLAINTS */

app.get('/api/student/complaints', requireAuth, async (req, res) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({
      message: 'Student access required.'
    });
  }

  try {
    const result = await query(
      `SELECT
         id, category, subject, description,
         status,
         admin_response AS "adminResponse",
         created_at AS "createdAt",
         updated_at AS "updatedAt",
         resolved_at AS "resolvedAt"
       FROM student_complaints
       WHERE student_user_id = $1
       ORDER BY created_at DESC, id DESC`,
      [req.user.id]
    );

    return res.json({ complaints: result.rows });
  } catch (error) {
    console.error('LOAD STUDENT COMPLAINTS ERROR:', error);
    return res.status(500).json({
      message: 'Unable to load your complaints.'
    });
  }
});


/* SYSTEM ADMIN - COMPLAINT STATISTICS */

app.get('/api/admin/complaints/summary', requireAuth, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({
      message: 'System Admin access required.'
    });
  }

  try {
    const result = await query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (
          WHERE status = 'Pending'
        )::int AS pending,
        COUNT(*) FILTER (
          WHERE status = 'In Progress'
        )::int AS in_progress,
        COUNT(*) FILTER (
          WHERE status = 'Resolved'
        )::int AS resolved
      FROM student_complaints
    `);

    const row = result.rows[0];

    return res.json({
      summary: {
        total: row.total,
        pending: row.pending,
        inProgress: row.in_progress,
        resolved: row.resolved
      }
    });
  } catch (error) {
    console.error('COMPLAINT SUMMARY ERROR:', error);
    return res.status(500).json({
      message: 'Unable to load complaint statistics.'
    });
  }
});


/* SYSTEM ADMIN - SEARCH AND FILTER COMPLAINTS */

app.get('/api/admin/complaints', requireAuth, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({
      message: 'System Admin access required.'
    });
  }

  const page = Math.max(
    1,
    Math.min(100000, parseInt(String(req.query.page || '1'), 10) || 1)
  );

  const pageSize = 10;
  const search = String(req.query.search || '').trim().slice(0, 100);
  const status = String(req.query.status || 'All');

  if (status !== 'All' && !complaintStatuses.includes(status)) {
    return res.status(400).json({
      message: 'Invalid complaint status.'
    });
  }

  try {
    const condition = `
      WHERE ($1 = '' OR
        u.full_name ILIKE '%' || $1 || '%' OR
        u.email ILIKE '%' || $1 || '%' OR
        c.subject ILIKE '%' || $1 || '%'
      )
      AND ($2 = 'All' OR c.status = $2)
    `;

    const [countResult, rowsResult] = await Promise.all([
      query(
        `SELECT COUNT(*)::int AS total
         FROM student_complaints c
         JOIN users u ON u.id = c.student_user_id
         ${condition}`,
        [search, status]
      ),

      query(
        `SELECT
           c.id, c.category, c.subject,
           c.description, c.status,
           c.admin_response AS "adminResponse",
           c.created_at AS "createdAt",
           c.updated_at AS "updatedAt",
           c.resolved_at AS "resolvedAt",
           u.full_name AS "studentName",
           u.email AS "studentEmail"
         FROM student_complaints c
         JOIN users u ON u.id = c.student_user_id
         ${condition}
         ORDER BY c.created_at DESC, c.id DESC
         LIMIT $3 OFFSET $4`,
        [search, status, pageSize, (page - 1) * pageSize]
      )
    ]);

    const total = countResult.rows[0].total;

    return res.json({
      complaints: rowsResult.rows,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize))
    });
  } catch (error) {
    console.error('LOAD ADMIN COMPLAINTS ERROR:', error);
    return res.status(500).json({
      message: 'Unable to load complaints.'
    });
  }
});



/* SYSTEM ADMIN - UPDATE COMPLAINT AND NOTIFY STUDENT */

app.patch('/api/admin/complaints/:id', requireAuth, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({
      message: 'System Admin access required.'
    });
  }

  const id = Number(req.params.id);
  const status = req.body?.status;
  const adminResponse = req.body?.adminResponse ?? '';

  if (
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    !complaintStatuses.includes(status) ||
    typeof adminResponse !== 'string' ||
    adminResponse.trim().length > 3000
  ) {
    return res.status(400).json({
      message: 'Enter a valid complaint status and response.'
    });
  }

  const responseText = adminResponse.trim();

  if (status === 'Resolved' && !responseText) {
    return res.status(400).json({
      message: 'Provide a response before resolving a complaint.'
    });
  }

  try {
    // One SQL statement updates the complaint and inserts its
    // notification atomically. No notification is created
    // if neither the status nor the response changed.

    const result = await query(
      `
      WITH updated AS (
        UPDATE student_complaints
        SET
          status = $1,
          admin_response = NULLIF($2, ''),
          handled_by_user_id = $3,
          updated_at = NOW(),
          resolved_at = CASE
            WHEN $1 = 'Resolved' THEN
              CASE
                WHEN status = 'Resolved'
                  THEN COALESCE(resolved_at, NOW())
                ELSE NOW()
              END
            ELSE NULL
          END
        WHERE id = $4
          AND (
            status IS DISTINCT FROM $1
            OR admin_response IS DISTINCT FROM NULLIF($2, '')
          )
        RETURNING
          id,
          student_user_id,
          status,
          admin_response,
          updated_at,
          resolved_at
      ),
      notified AS (
        INSERT INTO student_notifications (
          user_id,
          kind,
          title,
          body,
          href
        )
        SELECT
          student_user_id,
          'complaint_update',
          CASE
            WHEN status = 'Resolved'
              THEN 'Complaint resolved'
            WHEN status = 'In Progress'
              THEN 'Complaint under review'
            ELSE 'Complaint updated'
          END,
          CASE
            WHEN status = 'Resolved'
              THEN 'Your complaint #' || id ||
                ' has been resolved. View the admin response.'
            WHEN admin_response IS NOT NULL
              THEN 'System Admin has updated complaint #' ||
                id || '. View the response and status.'
            ELSE
              'The status of complaint #' || id ||
                ' has changed to ' || status || '.'
          END,
          '/complaints'
        FROM updated
        RETURNING id
      )
      SELECT
        updated.id,
        updated.status,
        updated.admin_response AS "adminResponse",
        updated.updated_at AS "updatedAt",
        updated.resolved_at AS "resolvedAt",
        (SELECT COUNT(*)::int FROM notified)
          AS "notificationCount"
      FROM updated
      `,
      [
        status,
        responseText,
        req.user.id,
        id
      ]
    );

    if (!result.rows.length) {
      const existing = await query(
        `SELECT
           id,
           status,
           admin_response AS "adminResponse",
           updated_at AS "updatedAt",
           resolved_at AS "resolvedAt"
         FROM student_complaints
         WHERE id = $1`,
        [id]
      );

      if (!existing.rows.length) {
        return res.status(404).json({
          message: 'Complaint not found.'
        });
      }

      return res.json({
        message: 'No changes were needed.',
        complaint: existing.rows[0],
        notified: false
      });
    }

    const complaint = result.rows[0];

    return res.json({
      message: 'Complaint updated and student notified.',
      complaint,
      notified: complaint.notificationCount > 0
    });

  } catch (error) {
    console.error('COMPLAINT NOTIFICATION ERROR:', error);

    return res.status(500).json({
      message: 'Unable to update complaint and notification.'
    });
  }
});


app.get('/api/profile', requireAuth, async (req, res) => {
  const profile = await loadUserProfile(req.user.id);
  if (!profile) {
    return res.status(404).json({ message: 'Profile not found.' });
  }

  return res.json(profile);
});

app.patch('/api/profile', requireAuth, async (req, res) => {
  const profile = await updateUserProfile(req.user.id, req.body || {});
  if (!profile) {
    return res.status(404).json({ message: 'Profile not found.' });
  }

  return res.json(profile);
});


// Check whether two students share an enrolled course.
async function canMessageClassmate(senderId, recipientId) {
  const result = await query(
    `SELECT EXISTS (
       SELECT 1
       FROM course_enrollments mine
       JOIN course_enrollments theirs
         ON mine.course_id = theirs.course_id
       WHERE mine.user_id = $1
         AND theirs.user_id = $2
     ) AS allowed`,
    [senderId, recipientId]
  );

  return result.rows[0]?.allowed === true;
}

// GET: Load a private conversation.
app.get(
  '/api/student/direct-messages/:studentId',
  requireAuth,
  async (req, res) => {
    const senderId = Number(req.user.id);
    const recipientId = Number(req.params.studentId);

    if (
      !Number.isSafeInteger(recipientId) ||
      recipientId <= 0 ||
      recipientId === senderId
    ) {
      return res.status(400).json({
        message: 'Invalid recipient.'
      });
    }

    const recipient = await findUserById(recipientId);

    if (!recipient || recipient.role !== 'student') {
      return res.status(404).json({
        message: 'Student not found.'
      });
    }

    if (!(await canMessageClassmate(senderId, recipientId))) {
      return res.status(403).json({
        message: 'You must share an enrolled course to message this student.'
      });
    }

    const result = await query(
      `SELECT
         id,
         sender_user_id AS "senderId",
         recipient_user_id AS "recipientId",
         body,
         created_at AS "createdAt"
       FROM (
         SELECT *
         FROM student_direct_messages
         WHERE
           (sender_user_id = $1 AND recipient_user_id = $2)
           OR
           (sender_user_id = $2 AND recipient_user_id = $1)
         ORDER BY created_at DESC, id DESC
         LIMIT 100
       ) recent
       ORDER BY created_at ASC, id ASC`,
      [senderId, recipientId]
    );

    return res.json({
      student: {
        id: recipient.id,
        name: recipient.full_name
      },
      messages: result.rows
    });
  }
);

// POST: Send a private message.
app.post(
  '/api/student/direct-messages/:studentId',
  requireAuth,
  async (req, res) => {
    const senderId = Number(req.user.id);
    const recipientId = Number(req.params.studentId);
    const body = typeof req.body?.body === 'string'
      ? req.body.body.trim()
      : '';

    if (
      !Number.isSafeInteger(recipientId) ||
      recipientId <= 0 ||
      recipientId === senderId
    ) {
      return res.status(400).json({
        message: 'Invalid recipient.'
      });
    }

    if (!body || body.length > 2000) {
      return res.status(400).json({
        message: 'Message must contain 1–2000 characters.'
      });
    }

    const recipient = await findUserById(recipientId);

    if (!recipient || recipient.role !== 'student') {
      return res.status(404).json({
        message: 'Student not found.'
      });
    }

    if (!(await canMessageClassmate(senderId, recipientId))) {
      return res.status(403).json({
        message: 'You must share an enrolled course to message this student.'
      });
    }

    const result = await query(
      `INSERT INTO student_direct_messages
         (sender_user_id, recipient_user_id, body)
       VALUES ($1, $2, $3)
       RETURNING
         id,
         sender_user_id AS "senderId",
         recipient_user_id AS "recipientId",
         body,
         created_at AS "createdAt"`,
      [senderId, recipientId, body]
    );

    return res.status(201).json({
      message: result.rows[0]
    });
  }
);


app.get('/api/classmates', requireAuth, async (req, res) => {
  const classmates = await listClassmates({
    viewerUserId: req.user.id,
    search: req.query.search || '',
    courseCode: req.query.courseCode || '',
  });

  return res.json({ classmates });
});

app.get('/api/courses', requireAuth, async (req, res) => {
  const courses = await listCourses(req.user.id);
  return res.json({ courses });
});

app.get('/api/courses/:id', requireAuth, async (req, res) => {
  const course = await loadCourseDetails(req.params.id, req.user.id);
  if (!course) {
    return res.status(404).json({ message: 'Course not found.' });
  }

  return res.json({ course });
});

app.post('/api/courses/:id/enroll', requireAuth, async (req, res) => {
  const course = await enrollInCourse(Number(req.params.id), req.user.id);
  if (!course) {
    return res.status(404).json({ message: 'Course not found.' });
  }

  return res.json({ course });
});

app.post('/api/contact', async (req, res) => {
  const { name, email, subject, message } = req.body;

  if (!name || !email || !message) {
    return res.status(400).json({ message: 'Name, email, and message are required.' });
  }

  await query(
    `INSERT INTO contact_messages (name, email, subject, message)
     VALUES ($1, $2, $3, $4);`,
    [String(name).trim(), String(email).trim(), subject ? String(subject).trim() : null, String(message).trim()],
  );

  return res.json({ message: 'Contact request received. Our team will follow up shortly.' });
});


app.get('/api/groups', requireAuth, async (req, res) => {
  const result = await query(
    `SELECT
       g.*,
       (SELECT COUNT(*)
        FROM group_enrollments ge
        WHERE ge.group_id = g.id) AS member_count,
       (SELECT COUNT(*)
        FROM sessions s
        WHERE s.group_id = g.id) AS session_count,
       EXISTS (
         SELECT 1 FROM group_enrollments ge
         WHERE ge.group_id = g.id AND ge.user_id = $1
       ) AS is_member,
       (
         SELECT r.status
         FROM group_membership_requests r
         WHERE r.group_id = g.id AND r.user_id = $1
         LIMIT 1
       ) AS request_status
     FROM study_groups g
     ORDER BY g.created_at DESC, g.id DESC`,
    [req.user.id]
  );

  return res.json({
    groups: result.rows.map(row => ({
      ...toGroupSummary(row),
      isOwner: Number(row.owner_user_id) === Number(req.user.id),
      isMember:
        Boolean(row.is_member) ||
        Number(row.owner_user_id) === Number(req.user.id),
      requestStatus: row.request_status || null
    }))
  });
});


app.get('/api/groups/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const groupRow = await loadGroupById(id);
  if (!groupRow) {
    return res.status(404).json({ message: 'Group not found' });
  }
  const statusResult = await query(
  `SELECT
     EXISTS (
       SELECT 1 FROM group_enrollments
       WHERE group_id = $1 AND user_id = $2
     ) AS is_member,
     (
       SELECT status
       FROM group_membership_requests
       WHERE group_id = $1 AND user_id = $2
       LIMIT 1
     ) AS request_status`,
  [id, req.user.id]
);

const isOwner =
  Number(groupRow.owner_user_id) === Number(req.user.id);

  const sessionsResult = await query(
    `SELECT
      s.*,
      g.name AS group_name,
      g.course_code AS course_code,
      (SELECT COUNT(*) FROM session_enrollments se WHERE se.session_id = s.id) AS enrollment_count
     FROM sessions s
     JOIN study_groups g ON g.id = s.group_id
     WHERE s.group_id = $1
     ORDER BY s.starts_at ASC NULLS LAST, s.id ASC;`,
    [id],
  );

  const membersResult = await query(
    `SELECT
      u.email,
      u.full_name AS name,
      ge.joined_at AS enrolled_at
     FROM group_enrollments ge
     JOIN users u ON u.id = ge.user_id
     WHERE ge.group_id = $1
     ORDER BY ge.joined_at ASC;`,
    [id],
  );

  return res.json({
    group: {
      ...toGroupSummary(groupRow),
      isOwner,
      isMember: isOwner || Boolean(statusResult.rows[0]?.is_member),
      requestStatus: statusResult.rows[0]?.request_status || null,
      sessions: sessionsResult.rows.map(toSessionSummary),
      membersList: membersResult.rows.map((row) => ({
        email: row.email,
        name: row.name,
        enrolledAt: row.enrolled_at,
      })),
    },
  });
});

app.post('/api/groups', requireAuth, async (req, res) => {
  try {
  console.log('GROUP CREATE: Request received');
  const {
    name,
    description,
    courseName,
    courseCode,
    meetingType,
    imageUrl,
    whoCanJoin,
    joinRequirements,
    groupRules,
    memberBenefits,
    newMemberSteps,
    communicationChannel,
    scheduleNotes,
    requiresApproval,
  } = req.body;

  if (!name) {
    return res.status(400).json({ message: 'Group name is required.' });
  }
  console.log('GROUP CREATE: Starting database INSERT');
  const result = await query(
    `INSERT INTO study_groups (
      name,
      description,
      course_name,
      course_code,
      meeting_type,
      image_url,
      who_can_join,
      join_requirements,
      group_rules,
      member_benefits,
      new_member_steps,
      communication_channel,
      schedule_notes,
      owner_user_id,
      requires_approval
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, $12, $13, $14, $15)
    RETURNING *;`,
    [
      String(name).trim(),
      description ? String(description).trim() : null,
      courseName ? String(courseName).trim() : null,
      courseCode ? String(courseCode).trim() : null,
      meetingType || 'Hybrid',
      imageUrl ? String(imageUrl).trim() : null,
      whoCanJoin ? String(whoCanJoin).trim() : null,
      JSON.stringify(toArray(joinRequirements)),
      JSON.stringify(toArray(groupRules)),
      JSON.stringify(toArray(memberBenefits)),
      JSON.stringify(toArray(newMemberSteps)),
      communicationChannel ? String(communicationChannel).trim() : null,
      scheduleNotes ? String(scheduleNotes).trim() : null,
      req.user.id,
      requiresApproval === true,
    ],
  );
  console.log('GROUP CREATE: INSERT successful, loading saved group');
  await query(
  `INSERT INTO group_enrollments (group_id, user_id)
   VALUES ($1, $2)
   ON CONFLICT (group_id, user_id) DO NOTHING`,
  [result.rows[0].id, req.user.id]
);

return res.status(201).json({
  group: toGroupSummary({
    ...result.rows[0],
    member_count: 1,
    session_count: 0,
  }),
});

} catch (error) {
  console.error('CREATE GROUP FAILED:', error);

  return res.status(500).json({
    message: 'Unable to create study group.',
    errorCode: error.code || 'DATABASE_ERROR'
  });
}
});


app.patch('/api/groups/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await loadGroupById(id);
  if (!existing) {
    return res.status(404).json({ message: 'Group not found' });
  }

  if (!canManageEntity(req, existing.owner_user_id)) {
    return res.status(403).json({ message: 'You do not have permission to update this group.' });
  }

  const {
    name,
    description,
    courseName,
    courseCode,
    meetingType,
    imageUrl,
    whoCanJoin,
    joinRequirements,
    groupRules,
    memberBenefits,
    newMemberSteps,
    communicationChannel,
    scheduleNotes,
    requiresApproval,
  } = req.body;

  await query(
    `UPDATE study_groups
     SET
       name = COALESCE($1, name),
       description = COALESCE($2, description),
       course_name = COALESCE($3, course_name),
       course_code = COALESCE($4, course_code),
       meeting_type = COALESCE($5, meeting_type),
       image_url = COALESCE($6, image_url),
       who_can_join = COALESCE($7, who_can_join),
       join_requirements = COALESCE($8::jsonb, join_requirements),
       group_rules = COALESCE($9::jsonb, group_rules),
       member_benefits = COALESCE($10::jsonb, member_benefits),
       new_member_steps = COALESCE($11::jsonb, new_member_steps),
       communication_channel = COALESCE($12, communication_channel),
       schedule_notes = COALESCE($13, schedule_notes),
       requires_approval = COALESCE($14, requires_approval),
       updated_at = NOW()
     WHERE id = $15;`,
    [
      name ? String(name).trim() : null,
      description ? String(description).trim() : null,
      courseName ? String(courseName).trim() : null,
      courseCode ? String(courseCode).trim() : null,
      meetingType || null,
      imageUrl ? String(imageUrl).trim() : null,
      whoCanJoin ? String(whoCanJoin).trim() : null,
      joinRequirements ? JSON.stringify(toArray(joinRequirements)) : null,
      groupRules ? JSON.stringify(toArray(groupRules)) : null,
      memberBenefits ? JSON.stringify(toArray(memberBenefits)) : null,
      newMemberSteps ? JSON.stringify(toArray(newMemberSteps)) : null,
      communicationChannel ? String(communicationChannel).trim() : null,
      scheduleNotes ? String(scheduleNotes).trim() : null,
      typeof requiresApproval === 'boolean' ? requiresApproval : null,
      id,
    ],
  );

  const updated = await loadGroupById(id);
  return res.json({ group: toGroupSummary(updated) });
});
 

app.delete('/api/groups/:id/leave', requireAuth, async (req, res) => {
  const groupId = Number(req.params.id);

  if (!Number.isSafeInteger(groupId) || groupId <= 0) {
    return res.status(400).json({ message: 'Invalid group ID.' });
  }

  const group = await loadGroupById(groupId);

  if (!group) {
    return res.status(404).json({ message: 'Group not found.' });
  }

  if (Number(group.owner_user_id) === Number(req.user.id)) {
    return res.status(403).json({
      message: 'Group owners cannot exit their own groups.'
    });
  }

  const result = await query(
    `DELETE FROM group_enrollments
     WHERE group_id = $1 AND user_id = $2
     RETURNING user_id`,
    [groupId, req.user.id]
  );

  if (!result.rows.length) {
    return res.status(404).json({
      message: 'You are not a member of this group.'
    });
  }

  return res.json({
    message: 'You have successfully exited the group.'
  });
});

app.delete('/api/groups/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await loadGroupById(id);
  if (!existing) {
    return res.status(404).json({ message: 'Group not found' });
  }

  if (!canManageEntity(req, existing.owner_user_id)) {
    return res.status(403).json({ message: 'You do not have permission to delete this group.' });
  }

  await query('DELETE FROM study_groups WHERE id = $1;', [id]);
  return res.status(204).send();
});

app.post('/api/groups/:id/enroll', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const group = await loadGroupById(id);
  if (!group) {
    return res.status(404).json({ message: 'Group not found' });
  }

  if (
    group.requires_approval &&
    !canManageEntity(req, group.owner_user_id)
  ) {
    return res.status(403).json({
      message: 'This group requires approval. Please request to join.'
    });
  }


  await query(
    `INSERT INTO group_enrollments (group_id, user_id)
     VALUES ($1, $2)
     ON CONFLICT (group_id, user_id) DO NOTHING;`,
    [id, req.user.id],
  );

  const updated = await loadGroupById(id);
  return res.json({ group: toGroupSummary(updated) });
});

app.get('/api/groups/:id/my-request', requireAuth, async (req, res) => {
  try {
    const groupId = Number(req.params.id);

    if (!Number.isSafeInteger(groupId) || groupId <= 0) {
      return res.status(400).json({
        message: 'Invalid group ID.'
      });
    }

    const result = await query(
      `SELECT status
       FROM group_membership_requests
       WHERE group_id = $1 AND user_id = $2
       LIMIT 1`,
      [groupId, req.user.id]
    );

    return res.json({
      status: result.rows[0]?.status || null
    });
  } catch (error) {
    console.error('Failed to load membership status:', error);

    return res.status(500).json({
      message: 'Unable to retrieve membership status.'
    });
  }
});

// Submit a membership request
app.post('/api/groups/:id/request-join', requireAuth, async (req, res) => {
  const groupId = Number(req.params.id);
  if (!Number.isSafeInteger(groupId) || groupId <= 0) {
    return res.status(400).json({ message: 'Invalid group ID.' });
  }

  const group = await loadGroupById(groupId);
  if (!group) {
    return res.status(404).json({ message: 'Group not found.' });
  }
  if (!group.requires_approval) {
    return res.status(400).json({ message: 'This group is open for direct joining.' });
  }

  const existing = await query(
    'SELECT 1 FROM group_enrollments WHERE group_id=$1 AND user_id=$2',
    [groupId, req.user.id]
  );
  if (existing.rows.length) {
    return res.status(409).json({ message: 'Already a member.' });
  }

  const result = await query(
    `INSERT INTO group_membership_requests
       (group_id, user_id, status)
     VALUES ($1, $2, 'pending')
     ON CONFLICT (group_id, user_id)
     DO UPDATE SET status='pending',
       requested_at=NOW(), reviewed_at=NULL, reviewed_by=NULL
     RETURNING *`,
    [groupId, req.user.id]
  );

  return res.status(201).json({
    message: 'Request submitted.',
    request: result.rows[0]
  });
});

// Group owner views membership requests
app.get('/api/groups/:id/requests', requireAuth, async (req, res) => {
  const groupId = Number(req.params.id);
  if (!Number.isSafeInteger(groupId) || groupId <= 0) {
    return res.status(400).json({ message: 'Invalid group ID.' });
  }

  const group = await loadGroupById(groupId);
  if (!group) return res.status(404).json({ message: 'Group not found.' });

  if (!canManageEntity(req, group.owner_user_id)) {
    return res.status(403).json({ message: 'Permission denied.' });
  }

  const result = await query(
    `SELECT r.id, r.user_id AS "userId",
       u.full_name AS "studentName", r.status,
       r.requested_at AS "requestedAt"
     FROM group_membership_requests r
     JOIN users u ON u.id = r.user_id
     WHERE r.group_id=$1
     ORDER BY r.requested_at DESC`,
    [groupId]
  );

  return res.json({ requests: result.rows });
});

// Approve or reject a membership request
app.patch('/api/groups/:id/requests/:requestId',
  requireAuth, async (req, res) => {
    const groupId = Number(req.params.id);
    const requestId = Number(req.params.requestId);
    const { status } = req.body || {};

    if (![groupId, requestId].every(
      value => Number.isSafeInteger(value) && value > 0
    )) {
      return res.status(400).json({ message: 'Invalid ID.' });
    }

    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ message: 'Invalid decision.' });
    }

    const group = await loadGroupById(groupId);
    if (!group) return res.status(404).json({ message: 'Group not found.' });

    if (!canManageEntity(req, group.owner_user_id)) {
      return res.status(403).json({ message: 'Permission denied.' });
    }

    const outcome = await withPgClient(async client => {
      await client.query('BEGIN');
      try {
        const result = await client.query(
          `SELECT * FROM group_membership_requests
           WHERE id=$1 AND group_id=$2 AND status='pending'
           FOR UPDATE`,
          [requestId, groupId]
        );

        if (!result.rows.length) {
          await client.query('ROLLBACK');
          return null;
        }

        const request = result.rows[0];

        if (status === 'approved') {
          await client.query(
            `INSERT INTO group_enrollments (group_id, user_id)
             VALUES ($1,$2)
             ON CONFLICT (group_id,user_id) DO NOTHING`,
            [groupId, request.user_id]
          );
        }

        await client.query(
          `UPDATE group_membership_requests
           SET status=$1, reviewed_at=NOW(), reviewed_by=$2
           WHERE id=$3`,
          [status, req.user.id, requestId]
        );

        await client.query('COMMIT');
        return request;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    });

    if (!outcome) {
      return res.status(409).json({
        message: 'Request not pending or database unavailable.'
      });
    }
    
try {
  await query(
    `INSERT INTO student_notifications
       (user_id, kind, title, body, href)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      outcome.user_id,
      'group_membership',
      status === 'approved'
        ? 'Group Membership Approved'
        : 'Group Membership Rejected',
      status === 'approved'
        ? 'Your request to join a study group has been approved.'
        : 'Your request to join a study group has been declined.',
      `/groups/${groupId}`
    ]
  );
} catch (notificationError) {
  console.error(
    'Membership request processed, but notification failed:',
    notificationError
  );
}

    return res.json({ message: `Request ${status}.` });
  }
);


// Prototype AI fetcher endpoint - returns curated/stubbed links for a course/topic
app.post('/api/ai/fetch', requireAuth, async (req, res) => {
  const { courseCode, topic } = req.body || {};
  const cacheKey = `${String(courseCode || '').toUpperCase()}:${String(topic || '').trim()}`;
  const TTL = 1000 * 60 * 10; // 10 minutes
  const cached = aiFetchCache.get(cacheKey);
  if (cached && (Date.now() - cached.ts) < TTL) {
    return res.json({ results: cached.results, cached: true });
  }

  // In prototype mode we return safe, curated links (replace with real search integration later)
  const results = [];

  if (String(courseCode || '').toUpperCase() === 'APT3060') {
    results.push(
      { label: 'Android Activity lifecycle - official docs', url: 'https://developer.android.com/guide/components/activities/activity-lifecycle', type: 'Note', source: 'developer.android.com' },
      { label: 'Activity lifecycle MCQ examples', url: 'https://www.javatpoint.com/android-activity-lifecycle', type: 'MCQ', source: 'javatpoint.com' },
      { label: 'Mobile UI design checklist (Material Design)', url: 'https://material.io/design', type: 'PDF', source: 'material.io' },
    );
  } else {
    // Generic safe fallback links
    results.push(
      { label: `${topic || 'Topic'} - general PDFs`, url: `https://www.google.com/search?q=${encodeURIComponent((topic || courseCode) + ' filetype:pdf')}`, type: 'PDF', source: 'google.com' },
      { label: `${topic || 'Topic'} - YouTube`, url: `https://www.youtube.com/results?search_query=${encodeURIComponent((topic || courseCode))}`, type: 'Video', source: 'youtube.com' },
    );
  }

  aiFetchCache.set(cacheKey, { ts: Date.now(), results });
  return res.json({ results });
});

// Accept curated link and persist to backend/curated_links.json - simple prototype persistence
app.post('/api/ai/accept', requireAuth, async (req, res) => {
  const { courseCode, resource } = req.body || {};
  if (!courseCode || !resource || !resource.url) {
    return res.status(400).json({ message: 'courseCode and resource.url are required' });
  }
  // Try to persist to Postgres if configured, otherwise fall back to file-based persistence
  const course = String(courseCode || '').toUpperCase();
  try {
    const dbResult = await withPgClient(async (client) => {
      if (!client) return null;
      return await saveCuratedLinkToDb(client, course, resource, req.user.email || req.user.id);
    });

    if (dbResult) {
      // still append analytics
      try {
        const analyticsPath = path.join(process.cwd(), 'backend', 'ai_analytics.log');
        const entry = { event: 'accept', courseCode: course, resource: { ...resource }, by: req.user.email || req.user.id, at: new Date().toISOString(), persisted: 'db' };
        fs.appendFileSync(analyticsPath, JSON.stringify(entry) + '\n', 'utf8');
      } catch (err) {
        console.error('Failed writing analytics log', err);
      }

      return res.json({ saved: true, resource: { ...resource, persisted: 'db' } });
    }
  } catch (err) {
    console.error('DB save failed, falling back to file:', err && err.message ? err.message : err);
  }

  // fallback: file-based persistence
  const filePath = path.join(process.cwd(), 'backend', 'curated_links.json');
  let current = {};
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      current = raw ? JSON.parse(raw) : {};
    }
  } catch (err) {
    console.error('Failed reading curated links file', err);
    current = {};
  }

  const list = Array.isArray(current[course]) ? current[course] : [];
  list.push({ ...resource, addedAt: new Date().toISOString(), addedBy: req.user.email || req.user.id });
  current[course] = list;

  try {
    fs.writeFileSync(filePath, JSON.stringify(current, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed writing curated links file', err);
    return res.status(500).json({ message: 'Failed to persist curated link' });
  }

  try {
    const analyticsPath = path.join(process.cwd(), 'backend', 'ai_analytics.log');
    const entry = { event: 'accept', courseCode: course, resource: { ...resource }, by: req.user.email || req.user.id, at: new Date().toISOString(), persisted: 'file' };
    fs.appendFileSync(analyticsPath, JSON.stringify(entry) + '\n', 'utf8');
  } catch (err) {
    console.error('Failed writing analytics log', err);
  }

  return res.json({ saved: true, resource });
});

// Return persisted curated links for a course (prototype)
app.get('/api/ai/links', requireAuth, async (req, res) => {
  const courseCode = String(req.query.courseCode || '').toUpperCase();
  // Try DB first
  try {
    const dbResult = await withPgClient(async (client) => {
      if (!client) return null;
      return await getCuratedLinksFromDb(client, courseCode);
    });

    if (dbResult) {
      return res.json({ links: dbResult });
    }
  } catch (err) {
    console.error('DB fetch failed, falling back to file:', err && err.message ? err.message : err);
  }

  const filePath = path.join(process.cwd(), 'backend', 'curated_links.json');
  try {
    if (!fs.existsSync(filePath)) return res.json({ links: [] });
    const raw = fs.readFileSync(filePath, 'utf8');
    const current = raw ? JSON.parse(raw) : {};
    const links = current[courseCode] || [];
    return res.json({ links });
  } catch (err) {
    console.error('Failed reading curated links file', err);
    return res.status(500).json({ message: 'Failed to read curated links' });
  }
});

// Flag a curated link for review (prototype) - stores a small flag record
app.post('/api/ai/flag', requireAuth, async (req, res) => {
  const { courseCode, resource, reason } = req.body || {};
  if (!courseCode || !resource || !resource.url) {
    return res.status(400).json({ message: 'courseCode and resource.url are required' });
  }
  const course = String(courseCode || '').toUpperCase();
  try {
    const dbResult = await withPgClient(async (client) => {
      if (!client) return null;
      return await saveCurationFlagToDb(client, course, resource, reason || '', req.user.email || req.user.id);
    });

    if (dbResult) {
      try {
        const analyticsPath = path.join(process.cwd(), 'backend', 'ai_analytics.log');
        const logEntry = { event: 'flag', courseCode: course, resource: { ...resource }, reason: reason || '', by: req.user.email || req.user.id, at: new Date().toISOString(), persisted: 'db' };
        fs.appendFileSync(analyticsPath, JSON.stringify(logEntry) + '\n', 'utf8');
      } catch (err) {
        console.error('Failed writing analytics log', err);
      }
      return res.json({ ok: true, persisted: 'db' });
    }
  } catch (err) {
    console.error('DB flag save failed, falling back to file:', err && err.message ? err.message : err);
  }

  const filePath = path.join(process.cwd(), 'backend', 'curation_flags.json');
  let current = [];
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      current = raw ? JSON.parse(raw) : [];
    }
  } catch (err) {
    console.error('Failed reading curation flags file', err);
    current = [];
  }

  const entry = { courseCode: course, resource: { ...resource }, reason: reason || '', flaggedAt: new Date().toISOString(), flaggedBy: req.user.email || req.user.id };
  current.push(entry);

  try {
    fs.writeFileSync(filePath, JSON.stringify(current, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed writing curation flags file', err);
    return res.status(500).json({ message: 'Failed to persist flag' });
  }

  try {
    const analyticsPath = path.join(process.cwd(), 'backend', 'ai_analytics.log');
    const logEntry = { event: 'flag', courseCode: course, resource: { ...resource }, reason: reason || '', by: req.user.email || req.user.id, at: new Date().toISOString(), persisted: 'file' };
    fs.appendFileSync(analyticsPath, JSON.stringify(logEntry) + '\n', 'utf8');
  } catch (err) {
    console.error('Failed writing analytics log', err);
  }

  return res.json({ ok: true });
});


app.get('/api/sessions', requireAuth, async (req, res) => {
  const result = await query(
    `SELECT
      s.*,
      g.name AS group_name,
      g.course_code AS course_code,
      (SELECT COUNT(*)
       FROM session_enrollments se
       WHERE se.session_id = s.id) AS enrollment_count,
      EXISTS (
        SELECT 1
        FROM session_enrollments se
        WHERE se.session_id = s.id
          AND se.user_id = $1
      ) AS is_enrolled,
      (
        SELECT a.status
        FROM session_attendance a
        WHERE a.session_id = s.id
          AND a.user_id = $1
        LIMIT 1
      ) AS attendance_status
     FROM sessions s
     JOIN study_groups g ON g.id = s.group_id
     ORDER BY s.starts_at ASC NULLS LAST, s.id ASC;`,
    [req.user.id]
  );

  return res.json({
    sessions: result.rows.map(row => ({
      ...toSessionSummary(row),
      isEnrolled: Boolean(row.is_enrolled),
      isHost: Number(row.created_by_user_id) === Number(req.user.id),
      attendanceStatus: row.attendance_status || 'unmarked'
    }))
  });
});


app.get('/api/sessions/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const sessionRow = await loadSessionById(id);
  if (!sessionRow) {
    return res.status(404).json({ message: 'Session not found' });
  }

  const attendeesResult = await query(
    `SELECT
      u.email,
      u.full_name AS name,
      se.enrolled_at AS enrolled_at
     FROM session_enrollments se
     JOIN users u ON u.id = se.user_id
     WHERE se.session_id = $1
     ORDER BY se.enrolled_at ASC;`,
    [id],
  );

  return res.json({
    session: {
      ...toSessionSummary(sessionRow),
      attendees: attendeesResult.rows.map((row) => ({
        email: row.email,
        name: row.name,
        enrolledAt: row.enrolled_at,
      })),
    },
  });
});

app.post('/api/sessions', requireAuth, async (req, res) => {
  const {
    groupId,
    title,
    startsAt,
    location,
    status,
    agenda,
    prepNotes,
    attendanceRules,
  } = req.body;

  if (!groupId || !title || !startsAt) {
    return res.status(400).json({ message: 'Group, title, and start time are required.' });
  }

const selectedGroupId = Number(groupId);

if (!Number.isSafeInteger(selectedGroupId) || selectedGroupId <= 0) {
  return res.status(400).json({
    message: 'Invalid study group.'
  });
}

const groupResult = await query(
  `SELECT owner_user_id
   FROM study_groups
   WHERE id = $1
   LIMIT 1`,
  [selectedGroupId]
);

if (groupResult.rows.length === 0) {
  return res.status(404).json({
    message: 'Study group not found.'
  });
}

const groupOwnerId = groupResult.rows[0].owner_user_id;

if (!canManageEntity(req, groupOwnerId)) {
  return res.status(403).json({
    message: 'Only the group administrator can create sessions for this group.'
  });
}


  const result = await query(
    `INSERT INTO sessions (
      group_id,
      title,
      starts_at,
      location,
      status,
      agenda,
      prep_notes,
      attendance_rules,
      created_by_user_id
    ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9)
    RETURNING id;`,
    [
      Number(groupId),
      String(title).trim(),
      startsAt,
      location ? String(location).trim() : null,
      status || 'Upcoming',
      JSON.stringify(toArray(agenda)),
      JSON.stringify(toArray(prepNotes)),
      JSON.stringify(toArray(attendanceRules)),
      req.user.id,
    ],
  );
  
await query(
  `INSERT INTO session_enrollments (session_id, user_id)
   VALUES ($1, $2)
   ON CONFLICT (session_id, user_id) DO NOTHING`,
  [result.rows[0].id, req.user.id]
);
  
  
try {
  await query(
    `INSERT INTO student_notifications
       (user_id, kind, title, body, href)
     SELECT
       ge.user_id,
       'new_session',
       'New Study Session Scheduled',
       $3,
       '/sessions'
     FROM group_enrollments ge
     WHERE ge.group_id = $1
       AND ge.user_id <> $2`,
    [
      Number(groupId),
      req.user.id,
      `A new study session "${String(title).trim()}" has been scheduled.`
    ]
  );
} catch (notificationError) {
  console.error(
    'Session created, but notification delivery failed:',
    notificationError
  );
}

  const created = await loadSessionById(result.rows[0].id);
  return res.status(201).json({ session: toSessionSummary(created) });
});

app.patch('/api/sessions/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await loadSessionById(id);
  if (!existing) {
    return res.status(404).json({ message: 'Session not found' });
  }

  const groupOwnerResult = await query('SELECT owner_user_id FROM study_groups WHERE id = $1 LIMIT 1;', [existing.group_id]);
  const groupOwnerUserId = groupOwnerResult.rows[0]?.owner_user_id;
  if (!canManageEntity(req, existing.created_by_user_id) && !canManageEntity(req, groupOwnerUserId)) {
    return res.status(403).json({ message: 'You do not have permission to update this session.' });
  }

  const {
    groupId,
    title,
    startsAt,
    location,
    status,
    agenda,
    prepNotes,
    attendanceRules,
  } = req.body;

if (groupId !== undefined && groupId !== null) {
  const destinationGroupId = Number(groupId);

  if (!Number.isSafeInteger(destinationGroupId) || destinationGroupId <= 0) {
    return res.status(400).json({
      message: 'Invalid destination group.'
    });
  }

  const destination = await query(
    `SELECT owner_user_id
     FROM study_groups
     WHERE id = $1
     LIMIT 1`,
    [destinationGroupId]
  );

  if (destination.rows.length === 0) {
    return res.status(404).json({
      message: 'Destination group not found.'
    });
  }

  if (
    destinationGroupId !== Number(existing.group_id) &&
    !canManageEntity(req, destination.rows[0].owner_user_id)
  ) {
    return res.status(403).json({
      message: 'You cannot move this session to a group you do not manage.'
    });
  }
}


  await query(
    `UPDATE sessions
     SET
       group_id = COALESCE($1, group_id),
       title = COALESCE($2, title),
       starts_at = COALESCE($3, starts_at),
       location = COALESCE($4, location),
       status = COALESCE($5, status),
       agenda = COALESCE($6::jsonb, agenda),
       prep_notes = COALESCE($7::jsonb, prep_notes),
       attendance_rules = COALESCE($8::jsonb, attendance_rules),
       updated_at = NOW()
     WHERE id = $9;`,
    [
      groupId ? Number(groupId) : null,
      title ? String(title).trim() : null,
      startsAt || null,
      location ? String(location).trim() : null,
      status || null,
      agenda ? JSON.stringify(toArray(agenda)) : null,
      prepNotes ? JSON.stringify(toArray(prepNotes)) : null,
      attendanceRules ? JSON.stringify(toArray(attendanceRules)) : null,
      id,
    ],
  );

  const updated = await loadSessionById(id);
  return res.json({ session: toSessionSummary(updated) });
});

app.delete('/api/sessions/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await loadSessionById(id);
  if (!existing) {
    return res.status(404).json({ message: 'Session not found' });
  }

  const groupOwnerResult = await query('SELECT owner_user_id FROM study_groups WHERE id = $1 LIMIT 1;', [existing.group_id]);
  const groupOwnerUserId = groupOwnerResult.rows[0]?.owner_user_id;
  if (!canManageEntity(req, existing.created_by_user_id) && !canManageEntity(req, groupOwnerUserId)) {
    return res.status(403).json({ message: 'You do not have permission to delete this session.' });
  }

  await query('DELETE FROM sessions WHERE id = $1;', [id]);
  return res.status(204).send();
});


app.post('/api/sessions/:id/enroll', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({
        message: 'Invalid session ID.'
      });
    }

    const session = await loadSessionById(id);

    if (!session) {
      return res.status(404).json({
        message: 'Session not found.'
      });
    }

    // Verify the student belongs to the associated study group.
    const membership = await query(
      `SELECT
         EXISTS (
           SELECT 1
           FROM group_enrollments
           WHERE group_id = $1 AND user_id = $2
         ) AS is_member,
         EXISTS (
           SELECT 1
           FROM study_groups
           WHERE id = $1 AND owner_user_id = $2
         ) AS is_owner`,
      [session.group_id, req.user.id]
    );

    const isMember = membership.rows[0]?.is_member === true;
    const isOwner = membership.rows[0]?.is_owner === true;

    if (!isMember && !isOwner) {
      return res.status(403).json({
        message: 'You must join the study group before enrolling in its sessions.'
      });
    }

    if (session.status === 'Completed' || session.status === 'Full') {
      return res.status(400).json({
        message: 'This session is not accepting enrolments.'
      });
    }

    await query(
      `INSERT INTO session_enrollments (session_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT (session_id, user_id) DO NOTHING`,
      [id, req.user.id]
    );

    const updated = await loadSessionById(id);

    return res.json({
      session: {
        ...toSessionSummary(updated),
        isEnrolled: true
      }
    });

  } catch (error) {
    console.error('Session enrolment failed:', error);

    return res.status(500).json({
      message: 'Unable to enrol in session.'
    });
  }
});


app.get('/api/sessions/:id/my-attendance', requireAuth, async (req, res) => {
  try {
    const sessionId = Number(req.params.id);

    if (!Number.isSafeInteger(sessionId) || sessionId <= 0) {
      return res.status(400).json({ message: 'Invalid session ID.' });
    }

    const result = await query(
      `SELECT a.status
       FROM session_attendance a
       WHERE a.session_id = $1
         AND a.user_id = $2
       LIMIT 1`,
      [sessionId, req.user.id]
    );

    return res.json({
      status: result.rows[0]?.status || 'unmarked'
    });
  } catch (error) {
    console.error('Failed to load student attendance:', error);
    return res.status(500).json({
      message: 'Unable to load attendance status.'
    });
  }
});

app.get('/api/sessions/:id/attendance', requireAuth, async (req, res) => {
  try {
    const sessionId = Number(req.params.id);

    if (!Number.isSafeInteger(sessionId) || sessionId <= 0) {
      return res.status(400).json({ message: 'Invalid session ID.' });
    }

    const session = await loadSessionById(sessionId);
    if (!session) {
      return res.status(404).json({ message: 'Session not found.' });
    }

    const groupResult = await query(
      'SELECT owner_user_id FROM study_groups WHERE id = $1',
      [session.group_id]
    );

    const groupOwnerId = groupResult.rows[0]?.owner_user_id;

    const canManage =
      canManageEntity(req, groupOwnerId) ||
      canManageEntity(req, session.created_by_user_id);

    // Only session managers can retrieve the full attendance roster.
    if (!canManage) {
      return res.status(403).json({ message: 'Permission denied.' });
    }

    const result = await query(
      `SELECT
         u.id AS "userId",
         u.full_name AS "studentName",
         u.email,
         COALESCE(a.status, 'unmarked') AS status
       FROM session_enrollments se
       JOIN users u ON u.id = se.user_id
       LEFT JOIN session_attendance a
         ON a.session_id = se.session_id AND a.user_id = se.user_id
       WHERE se.session_id = $1
       ORDER BY u.full_name ASC`,
      [sessionId]
    );

    return res.json({
      attendance: result.rows,
      canManage: true
    });
  } catch (error) {
    console.error('Failed to load session attendance:', error);
    return res.status(500).json({ message: 'Unable to load attendance.' });
  }
});

app.patch('/api/sessions/:id/attendance/:userId', requireAuth, async (req, res) => {
  try {
    const sessionId = Number(req.params.id);
    const userId = Number(req.params.userId);
    const { status } = req.body || {};

    if (
      !Number.isSafeInteger(sessionId) || sessionId <= 0 ||
      !Number.isSafeInteger(userId) || userId <= 0
    ) {
      return res.status(400).json({ message: 'Invalid session or student ID.' });
    }

    if (!['present', 'absent', 'late'].includes(status)) {
      return res.status(400).json({ message: 'Invalid attendance status.' });
    }

    const session = await loadSessionById(sessionId);
    if (!session) {
      return res.status(404).json({ message: 'Session not found.' });
    }

    const groupResult = await query(
      'SELECT owner_user_id FROM study_groups WHERE id = $1',
      [session.group_id]
    );

    const groupOwnerId = groupResult.rows[0]?.owner_user_id;

    if (
      !canManageEntity(req, groupOwnerId) &&
      !canManageEntity(req, session.created_by_user_id)
    ) {
      return res.status(403).json({ message: 'Permission denied.' });
    }

    const enrolled = await query(
      `SELECT 1 FROM session_enrollments
       WHERE session_id = $1 AND user_id = $2`,
      [sessionId, userId]
    );

    if (!enrolled.rows.length) {
      return res.status(400).json({
        message: 'Student is not enrolled in this session.'
      });
    }

    await query(
      `INSERT INTO session_attendance
         (session_id, user_id, status, marked_by, marked_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (session_id, user_id)
       DO UPDATE SET
         status = EXCLUDED.status,
         marked_by = EXCLUDED.marked_by,
         marked_at = NOW()`,
      [sessionId, userId, status, req.user.id]
    );
    
try {
  const attendanceLabel =
    status.charAt(0).toUpperCase() + status.slice(1);

  await query(
    `INSERT INTO student_notifications
       (user_id, kind, title, body, href)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      userId,
      'session_attendance',
      'Study Session Attendance Updated',
      `Your attendance for "${session.title}" has been marked as ${attendanceLabel}.`,
      '/sessions'
    ]
  );
} catch (notificationError) {
  console.error(
    'Attendance saved, but notification failed:',
    notificationError
  );
}

    return res.json({
      message: 'Attendance saved.',
      userId,
      status
    });
  } catch (error) {
    console.error('Failed to update session attendance:', error);
    return res.status(500).json({ message: 'Unable to save attendance.' });
  }
});

app.get('/api/resources', requireAuth, async (req, res) => {
  try {
    const result = await query(
      `SELECT
        r.*,
        sg.owner_user_id AS group_owner_user_id,
        (SELECT COUNT(*)
         FROM resource_enrollments re
         WHERE re.resource_id = r.id) AS download_count
       FROM resources r
       LEFT JOIN study_groups sg ON sg.id = r.group_id
       WHERE ${resourceAccessCondition}
       ORDER BY r.created_at DESC, r.id DESC`,
      [req.user.id, req.user.role]
    );

    return res.json({
      resources: result.rows.map(row => ({
        ...toResourceSummary(row),
        canDelete: canDeleteResource(req, row)
      }))
    });

  } catch (error) {
    console.error('RESOURCE LIST ERROR:', error);
    return res.status(500).json({
      message: 'Unable to load resources.'
    });
  }
});


app.get('/api/resources/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);

    const result = await query(
      `SELECT
        r.*,
        sg.owner_user_id AS group_owner_user_id,
        (SELECT COUNT(*)
         FROM resource_enrollments re
         WHERE re.resource_id = r.id) AS download_count
       FROM resources r
       LEFT JOIN study_groups sg ON sg.id = r.group_id
       WHERE r.id = $3
       AND ${resourceAccessCondition}`,
      [req.user.id, req.user.role, id]
    );

    const resource = result.rows[0];

    if (!resource) {
      return res.status(404).json({
        message: 'Resource not found or access denied.'
      });
    }

    const canDelete = canDeleteResource(req, resource);

    let accesses = [];

    if (canDelete) {
      const accessResult = await query(
        `SELECT
          u.email,
          u.full_name AS name,
          re.accessed_at AS enrolled_at
         FROM resource_enrollments re
         JOIN users u ON u.id = re.user_id
         WHERE re.resource_id = $1
         ORDER BY re.accessed_at ASC`,
        [id]
      );

      accesses = accessResult.rows.map(row => ({
        email: row.email,
        name: row.name,
        enrolledAt: row.enrolled_at
      }));
    }

    return res.json({
      resource: {
        ...toResourceSummary(resource),
        canDelete,
        accesses
      }
    });

  } catch (error) {
    console.error('RESOURCE ACCESS ERROR:', error);

    return res.status(500).json({
      message: 'Unable to access resource.'
    });
  }
});


// Get current user's saved resources (personal library)

app.get('/api/my/resources', requireAuth, async (req, res) => {
  try {
    const result = await query(
      `SELECT
        r.*,
        sg.owner_user_id AS group_owner_user_id
       FROM resources r
       LEFT JOIN study_groups sg ON sg.id = r.group_id
       WHERE ${resourceAccessCondition}
       AND (
         r.created_by_user_id = $1
         OR EXISTS (
           SELECT 1
           FROM resource_enrollments re
           WHERE re.resource_id = r.id
           AND re.user_id = $1
         )
       )
       ORDER BY r.created_at DESC, r.id DESC`,
      [req.user.id, req.user.role]
    );

    return res.json({
      resources: result.rows.map(row => ({
        ...toResourceSummary(row),
        canDelete: canDeleteResource(req, row)
      }))
    });

  } catch (error) {
    console.error('MY RESOURCES ERROR:', error);

    return res.status(500).json({
      message: 'Unable to load your resources.'
    });
  }
});


// Remove a resource from current user's library
app.delete('/api/my/resources/:id', requireAuth, async (req, res) => {
  const resourceId = Number(req.params.id);
  await query('DELETE FROM resource_enrollments WHERE resource_id = $1 AND user_id = $2;', [resourceId, req.user.id]);
  return res.status(204).send();
});




app.post('/api/resources', requireAuth, async (req, res) => {
  try {
    const {
      title,
      resourceType,
      url,
      description,
      usageNotes,
      courseId,
      groupId
    } = req.body;

    if (!title?.trim() || !resourceType || !url) {
      return res.status(400).json({
        message: 'Title, type and URL are required.'
      });
    }

    let parsedCourseId = null;
    let parsedGroupId = null;

    let resourceUrl;

    try {
      resourceUrl = new URL(url);

      if (!['http:', 'https:'].includes(resourceUrl.protocol)) {
        throw new Error('Invalid URL');
      }

      if (
        resourceUrl.hostname.endsWith('.private.blob.vercel-storage.com') &&
        !resourceUrl.pathname.startsWith(`/resources/${req.user.id}/`)
      ) {
        return res.status(403).json({
          message: 'You cannot share another user’s private file.'
        });
      }
    } catch {
      return res.status(400).json({
        message: 'Invalid resource URL.'
      });
    }

    // GROUP RESOURCE
    if (groupId != null && groupId !== '') {
      parsedGroupId = Number(groupId);

      if (!Number.isSafeInteger(parsedGroupId) || parsedGroupId <= 0) {
        return res.status(400).json({
          message: 'Invalid study group.'
        });
      }

      const groupResult = await query(
        `SELECT sg.id, sg.name, sg.course_code
         FROM study_groups sg
         WHERE sg.id = $1
         AND (
           sg.owner_user_id = $2
           OR $3 = 'admin'
           OR EXISTS (
             SELECT 1
             FROM group_enrollments ge
             WHERE ge.group_id = sg.id
             AND ge.user_id = $2
           )
         )`,
        [parsedGroupId, req.user.id, req.user.role]
      );

      if (!groupResult.rows.length) {
        return res.status(403).json({
          message: 'You are not authorised to share resources in this group.'
        });
      }

      // A study group does not require a registered course.
      parsedCourseId = null;

    } else {
      // COURSE RESOURCE
      parsedCourseId = Number(courseId);

      if (
        !Number.isSafeInteger(parsedCourseId) ||
        parsedCourseId <= 0
      ) {
        return res.status(400).json({
          message: 'Please select a valid course.'
        });
      }

      const courseResult = await query(
        `SELECT c.id
         FROM courses c
         WHERE c.id = $1
         AND (
           $3 = 'admin'
           OR EXISTS (
             SELECT 1
             FROM course_enrollments ce
             WHERE ce.course_id = c.id
             AND ce.user_id = $2
           )
         )`,
        [parsedCourseId, req.user.id, req.user.role]
      );

      if (!courseResult.rows.length) {
        return res.status(403).json({
          message: 'You must be enrolled in this course to share resources.'
        });
      }
    }

    // SAVE RESOURCE
    const result = await query(
      `INSERT INTO resources (
        title,
        resource_type,
        url,
        description,
        usage_notes,
        audience,
        created_by_user_id,
        course_id,
        group_id
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      RETURNING id`,
      [
        String(title).trim(),
        String(resourceType).trim(),
        String(url).trim(),
        description || null,
        usageNotes || 'Shared study material.',
        parsedGroupId
          ? 'Study group members'
          : 'Enrolled course students',
        req.user.id,
        parsedCourseId,
        parsedGroupId
      ]
    );

    const resourceId = result.rows[0].id;

    // SEND NOTIFICATIONS
    try {
      if (parsedGroupId) {
        await query(
          `INSERT INTO student_notifications (
            user_id,
            kind,
            title,
            body,
            href
          )
          SELECT
            members.user_id,
            'new_resource',
            'New Group Resource',
            $2,
            $3
          FROM (
            SELECT user_id
            FROM group_enrollments
            WHERE group_id = $1

            UNION

            SELECT owner_user_id AS user_id
            FROM study_groups
            WHERE id = $1
          ) members
          WHERE members.user_id <> $4`,
          [
            parsedGroupId,
            `A new resource "${String(title).trim()}" has been shared in your study group.`,
            `/groups/${parsedGroupId}`,
            req.user.id
          ]
        );

      } else {
        const notificationResult = await query(
          `INSERT INTO student_notifications (
            user_id,
            kind,
            title,
            body,
            href
          )
          SELECT DISTINCT
            ce.user_id,
            'new_resource',
            'New Course Resource',
            $2,
            '/courses/' || ce.course_id::text || '#shared'
          FROM course_enrollments ce
          WHERE ce.course_id = $1
          AND ce.user_id <> $3
          RETURNING user_id`,
          [
            parsedCourseId,
            `A new resource "${String(title).trim()}" has been shared in your course.`,
            req.user.id
          ]
        );

console.log('COURSE RESOURCE NOTIFICATIONS:', {
  courseId: parsedCourseId,
  uploaderId: req.user.id,
  recipients: notificationResult.rows
});
      }
    } catch (notificationError) {
      console.error(
        'RESOURCE NOTIFICATION ERROR:',
        notificationError
      );
    }

    const created = await loadResourceById(resourceId);

    return res.status(201).json({
      resource: {
        ...toResourceSummary(created),
        canDelete: true
      }
    });

  } catch (error) {
    console.error('RESOURCE CREATION ERROR:', error);

    return res.status(500).json({
      message: 'Unable to save resource.'
    });
  }
});




app.patch('/api/resources/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await loadResourceById(id);
  if (!existing) {
    return res.status(404).json({ message: 'Resource not found' });
  }

  const creatorResult = await query('SELECT created_by_user_id FROM resources WHERE id = $1 LIMIT 1;', [id]);
  const creatorUserId = creatorResult.rows[0]?.created_by_user_id;
  if (!canManageEntity(req, creatorUserId)) {
    return res.status(403).json({ message: 'You do not have permission to update this resource.' });
  }

  const { title, resourceType, url, description, usageNotes, audience } = req.body;
  await query(
    `UPDATE resources
     SET
       title = COALESCE($1, title),
       resource_type = COALESCE($2, resource_type),
       url = COALESCE($3, url),
       description = COALESCE($4, description),
       usage_notes = COALESCE($5, usage_notes),
       audience = COALESCE($6, audience),
       updated_at = NOW()
     WHERE id = $7;`,
    [
      title ? String(title).trim() : null,
      resourceType ? String(resourceType).trim() : null,
      url ? String(url).trim() : null,
      description ? String(description).trim() : null,
      usageNotes ? String(usageNotes).trim() : null,
      audience ? String(audience).trim() : null,
      id,
    ],
  );

  const updated = await loadResourceById(id);
  return res.json({ resource: toResourceSummary(updated) });
});

app.delete('/api/resources/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({
        message: 'Invalid resource ID.'
      });
    }

    const result = await query(
      `SELECT
        r.id,
        r.created_by_user_id,
        r.group_id,
        sg.owner_user_id AS group_owner_user_id
      FROM resources r
      LEFT JOIN study_groups sg ON sg.id = r.group_id
      WHERE r.id = $1`,
      [id]
    );

    const resource = result.rows[0];

    if (!resource) {
      return res.status(404).json({
        message: 'Resource not found.'
      });
    }

    const isSystemAdmin = req.user.role === 'admin';

    const isUploader =
      String(resource.created_by_user_id) === String(req.user.id);

    const isGroupAdmin =
      resource.group_id != null &&
      resource.group_owner_user_id != null &&
      String(resource.group_owner_user_id) === String(req.user.id);

    if (!isSystemAdmin && !isUploader && !isGroupAdmin) {
      return res.status(403).json({
        message: 'You do not have permission to delete this resource.'
      });
    }

    await query(
      'DELETE FROM resources WHERE id = $1',
      [id]
    );

    return res.status(204).send();

  } catch (error) {
    console.error('RESOURCE DELETE ERROR:', error);

    return res.status(500).json({
      message: 'Unable to delete resource.'
    });
  }
});


app.post('/api/resources/:id/enroll', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);

    const result = await query(
      `SELECT r.*
       FROM resources r
       WHERE r.id = $3
       AND ${resourceAccessCondition}`,
      [req.user.id, req.user.role, id]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        message: 'Resource not found or access denied.'
      });
    }

    await query(
      `INSERT INTO resource_enrollments (
        resource_id,
        user_id
      )
      VALUES ($1, $2)
      ON CONFLICT (resource_id, user_id) DO NOTHING`,
      [id, req.user.id]
    );

    const updated = await loadResourceById(id);

    return res.json({
      resource: {
        ...toResourceSummary(updated),
        canDelete: canDeleteResource(req, updated)
      }
    });

  } catch (error) {
    console.error('RESOURCE ENROLMENT ERROR:', error);

    return res.status(500).json({
      message: 'Unable to save resource.'
    });
  }
});


// Academic management endpoints (schools / programs / courses)
app.get('/api/academic/schools', requireAuth, async (_req, res) => {
  const result = await query('SELECT id, name, short_code FROM schools ORDER BY name ASC;');
  return res.json({ schools: result.rows });
});

app.post('/api/academic/schools', requireAuth, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Admin permission required.' });
  }

  const { name, shortCode } = req.body || {};
  if (!name) return res.status(400).json({ message: 'School name is required.' });

  const result = await query(
    'INSERT INTO schools (name, short_code) VALUES ($1, $2) RETURNING id, name, short_code;',
    [String(name).trim(), shortCode ? String(shortCode).trim() : null],
  );

  return res.status(201).json({ school: result.rows[0] });
});


/* EDIT SCHOOL - ADMIN ONLY */

app.patch('/api/academic/schools/:id', requireAuth, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({
      message: 'Admin permission required.'
    });
  }

  const id = Number(req.params.id);
  const name = String(req.body?.name || '').trim();

  if (!Number.isSafeInteger(id) || id <= 0 || !name) {
    return res.status(400).json({
      message: 'Enter a valid school name.'
    });
  }

  try {
    const duplicate = await query(
      `SELECT id FROM schools
       WHERE LOWER(name) = LOWER($1)
       AND id <> $2
       LIMIT 1`,
      [name, id]
    );

    if (duplicate.rows.length) {
      return res.status(409).json({
        message: 'Another school already has this name.'
      });
    }

    const result = await query(
      `UPDATE schools
       SET name = $1
       WHERE id = $2
       RETURNING id, name, short_code`,
      [name, id]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        message: 'School not found.'
      });
    }

    return res.json({
      message: 'School updated successfully.',
      school: result.rows[0]
    });
  } catch (error) {
    console.error('SCHOOL UPDATE ERROR:', error);
    return res.status(500).json({
      message: 'Unable to update school.'
    });
  }
});


/* DELETE SCHOOL - BLOCK WHEN RELATED RECORDS EXIST */

app.delete('/api/academic/schools/:id', requireAuth, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({
      message: 'Admin permission required.'
    });
  }

  const id = Number(req.params.id);

  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(400).json({
      message: 'Invalid school ID.'
    });
  }

  try {
    const result = await query(
      `DELETE FROM schools s
       WHERE s.id = $1
       AND NOT EXISTS (
         SELECT 1 FROM programs p
         WHERE p.school_id = s.id
       )
       RETURNING s.id`,
      [id]
    );

    if (!result.rows.length) {
      const existing = await query(
        'SELECT id FROM schools WHERE id = $1',
        [id]
      );

      return res.status(existing.rows.length ? 409 : 404).json({
        message: existing.rows.length
          ? 'Cannot delete this school because it contains programs.'
          : 'School not found.'
      });
    }

    return res.json({
      message: 'School deleted successfully.'
    });
  } catch (error) {
    console.error('SCHOOL DELETE ERROR:', error);
    return res.status(409).json({
      message: 'Cannot delete this school while related records exist.'
    });
  }
});


app.get('/api/academic/programs', requireAuth, async (req, res) => {
  const schoolId = req.query.schoolId ? Number(req.query.schoolId) : null;
  let result;
  if (schoolId) {
    result = await query('SELECT id, school_id, name, code FROM programs WHERE school_id = $1 ORDER BY name ASC;', [schoolId]);
  } else {
    result = await query('SELECT id, school_id, name, code FROM programs ORDER BY name ASC;');
  }

  return res.json({ programs: result.rows });
});

app.post('/api/academic/programs', requireAuth, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Admin permission required.' });
  }

  const { schoolId, name, code } = req.body || {};
  if (!schoolId || !name) return res.status(400).json({ message: 'School and program name are required.' });

  const result = await query(
    'INSERT INTO programs (school_id, name, code) VALUES ($1, $2, $3) RETURNING id, school_id, name, code;'
    , [Number(schoolId), String(name).trim(), code ? String(code).trim() : null],
  );

  return res.status(201).json({ program: result.rows[0] });
});


/* EDIT ACADEMIC PROGRAM */

app.patch('/api/academic/programs/:id', requireAuth, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({
      message: 'Admin permission required.'
    });
  }

  const id = Number(req.params.id);
  const schoolId = Number(req.body?.schoolId);
  const name = String(req.body?.name || '').trim();

  if (
    !Number.isSafeInteger(id) || id <= 0 ||
    !Number.isSafeInteger(schoolId) || schoolId <= 0 ||
    !name
  ) {
    return res.status(400).json({
      message: 'Enter a valid program name and select a school.'
    });
  }

  try {
    const result = await query(
      `UPDATE programs p
       SET name = $1, school_id = $2
       WHERE p.id = $3
         AND EXISTS (
           SELECT 1 FROM schools s WHERE s.id = $2
         )
         AND NOT EXISTS (
           SELECT 1 FROM programs other
           WHERE other.id <> p.id
             AND other.school_id = $2
             AND LOWER(TRIM(other.name)) = LOWER($1)
         )
       RETURNING p.id, p.name, p.school_id, p.code`,
      [name, schoolId, id]
    );

    if (result.rows.length) {
      return res.json({
        message: 'Program updated successfully.',
        program: result.rows[0]
      });
    }

    const existing = await query(
      'SELECT id FROM programs WHERE id = $1',
      [id]
    );

    return res.status(existing.rows.length ? 409 : 404).json({
      message: existing.rows.length
        ? 'Update blocked. Check the school or duplicate program name.'
        : 'Program not found.'
    });
  } catch (error) {
    console.error('PROGRAM UPDATE ERROR:', error);
    return res.status(500).json({
      message: 'Unable to update program.'
    });
  }
});


/* DELETE PROGRAM ONLY IF IT HAS NO COURSES */

app.delete('/api/academic/programs/:id', requireAuth, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({
      message: 'Admin permission required.'
    });
  }

  const id = Number(req.params.id);

  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(400).json({
      message: 'Invalid program ID.'
    });
  }

  try {
    const result = await query(
      `DELETE FROM programs p
       WHERE p.id = $1
         AND NOT EXISTS (
           SELECT 1 FROM courses c
           WHERE c.program_id = p.id
         )
       RETURNING p.id`,
      [id]
    );

    if (result.rows.length) {
      return res.json({
        message: 'Program deleted successfully.'
      });
    }

    const existing = await query(
      'SELECT id FROM programs WHERE id = $1',
      [id]
    );

    return res.status(existing.rows.length ? 409 : 404).json({
      message: existing.rows.length
        ? 'Cannot delete a program containing courses.'
        : 'Program not found.'
    });
  } catch (error) {
    console.error('PROGRAM DELETE ERROR:', error);

    return res.status(409).json({
      message: 'Cannot delete this program while related records exist.'
    });
  }
});

app.get('/api/academic/courses', requireAuth, async (req, res) => {
  const programId = req.query.programId ? Number(req.query.programId) : null;
  let result;
  if (programId) {
    result = await query(
      'SELECT id, program_id, semester_id, code, title, description FROM courses WHERE program_id = $1 ORDER BY code ASC;'
      , [programId],
    );
  } else {
    result = await query('SELECT id, program_id, semester_id, code, title, description FROM courses ORDER BY code ASC;');
  }

  return res.json({ courses: result.rows });
});

app.get('/api/academic/courses/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const result = await query(
    `SELECT
      c.id,
      c.program_id,
      c.semester_id,
      c.code,
      c.title,
      c.description,
      p.name AS program_name,
      p.code AS program_code,
      y.year_number AS year_number,
      s.name AS semester_name
     FROM courses c
     LEFT JOIN programs p ON p.id = c.program_id
     LEFT JOIN semesters s ON s.id = c.semester_id
     LEFT JOIN years y ON y.id = s.year_id
     WHERE c.id = $1
     LIMIT 1;`,
    [id],
  );

  if (!result.rows[0]) {
    return res.status(404).json({ message: 'Course not found.' });
  }

  return res.json({ course: result.rows[0] });
});


app.post('/api/academic/courses', requireAuth, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({
      message: 'Admin permission required.'
    });
  }

  const {
    programId,
    semesterId,
    code,
    title,
    description
  } = req.body || {};

  if (
    !programId ||
    !String(code || '').trim() ||
    !String(title || '').trim()
  ) {
    return res.status(400).json({
      message: 'Program, course code and title are required.'
    });
  }

  try {
    const programResult = await query(
      'SELECT id, name FROM programs WHERE id = $1;',
      [Number(programId)]
    );

    if (!programResult.rows.length) {
      return res.status(400).json({
        message: 'Selected program does not exist.'
      });
    }

    const program = programResult.rows[0];
    const courseCode = String(code).trim().toUpperCase();

    const existing = await query(
      'SELECT id FROM courses WHERE UPPER(TRIM(code)) = $1 LIMIT 1;',
      [courseCode]
    );

    if (existing.rows.length) {
      return res.status(409).json({
        message: 'A course with this code already exists.'
      });
    }

    const result = await query(`
      INSERT INTO courses (
        program_id,
        semester_id,
        code,
        category,
        title,
        description,
        created_by_user_id
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING
        id,
        program_id,
        semester_id,
        code,
        category,
        title,
        description;
    `, [
      Number(programId),
      semesterId ? Number(semesterId) : null,
      courseCode,
      program.name,
      String(title).trim(),
      description ? String(description).trim() : null,
      req.user.id
    ]);

    return res.status(201).json({
      course: result.rows[0]
    });

  } catch (error) {
    console.error('ACADEMIC COURSE CREATION ERROR:', error);

    return res.status(500).json({
      message: 'Unable to create course. Check the server logs.'
    });
  }
});


/* ADMIN - EDIT COURSE */

app.patch('/api/academic/courses/:id', requireAuth, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Admin permission required.' });
  }

  const id = Number(req.params.id);
  const programId = Number(req.body?.programId);
  const code = String(req.body?.code || '').trim().toUpperCase();
  const title = String(req.body?.title || '').trim();
  const description = String(req.body?.description || '').trim();

  if (
    !Number.isSafeInteger(id) || id <= 0 ||
    !Number.isSafeInteger(programId) || programId <= 0 ||
    !code || !title
  ) {
    return res.status(400).json({
      message: 'Select a program and enter the course code and name.'
    });
  }

  try {
    const program = await query(
      'SELECT name FROM programs WHERE id = $1',
      [programId]
    );

    if (!program.rows.length) {
      return res.status(400).json({
        message: 'Selected program does not exist.'
      });
    }

    const duplicate = await query(
      `SELECT id FROM courses
       WHERE UPPER(TRIM(code)) = $1 AND id <> $2
       LIMIT 1`,
      [code, id]
    );

    if (duplicate.rows.length) {
      return res.status(409).json({
        message: 'Another course already uses this code.'
      });
    }

    const updated = await query(
      `UPDATE courses
       SET program_id = $1,
           code = $2,
           title = $3,
           description = $4,
           category = $5
       WHERE id = $6
       RETURNING id, program_id, code, title, description`,
      [programId, code, title, description || null, program.rows[0].name, id]
    );

    if (!updated.rows.length) {
      return res.status(404).json({ message: 'Course not found.' });
    }

    return res.json({
      message: 'Course updated successfully.',
      course: updated.rows[0]
    });
  } catch (error) {
    console.error('COURSE UPDATE ERROR:', error);
    return res.status(error.code === '23505' ? 409 : 500).json({
      message: error.code === '23505'
        ? 'A course with this code already exists.'
        : 'Unable to update course.'
    });
  }
});


/* ADMIN - DELETE ONLY A COURSE WITH NO REFERENCES */

app.delete('/api/academic/courses/:id', requireAuth, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Admin permission required.' });
  }

  const id = Number(req.params.id);

  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(400).json({ message: 'Invalid course ID.' });
  }

  try {
    const outcome = await withPgClient(async (client) => {
      await client.query('BEGIN');

      try {
        const course = await client.query(
          'SELECT id FROM courses WHERE id = $1 FOR UPDATE',
          [id]
        );

        if (!course.rows.length) {
          await client.query('ROLLBACK');
          return { status: 404, message: 'Course not found.' };
        }

        // Detect all foreign keys referring to courses.
        // This also protects relationships that use ON DELETE CASCADE.
        const references = await client.query(`
          SELECT
            n.nspname AS schema_name,
            t.relname AS table_name,
            a.attname AS column_name,
            array_length(c.conkey, 1) AS column_count,
            ra.attname AS referenced_column
          FROM pg_constraint c
          JOIN pg_class t ON t.oid = c.conrelid
          JOIN pg_namespace n ON n.oid = t.relnamespace
          JOIN pg_attribute a
            ON a.attrelid = t.oid AND a.attnum = c.conkey[1]
          JOIN pg_attribute ra
            ON ra.attrelid = c.confrelid AND ra.attnum = c.confkey[1]
          WHERE c.contype = 'f'
            AND c.confrelid = 'courses'::regclass
        `);

        for (const ref of references.rows) {
          // Fail closed for relationships we cannot safely inspect.
          if (
            Number(ref.column_count) !== 1 ||
            ref.referenced_column !== 'id'
          ) {
            await client.query('ROLLBACK');
            return {
              status: 409,
              message: 'Course has a relationship requiring manual review.'
            };
          }

          const quote = (value) =>
            '"' + String(value).replace(/"/g, '""') + '"';

          const table =
            `${quote(ref.schema_name)}.${quote(ref.table_name)}`;
          const column = quote(ref.column_name);

          const linked = await client.query(
            `SELECT EXISTS (
               SELECT 1 FROM ${table} WHERE ${column} = $1
             ) AS found`,
            [id]
          );

          if (linked.rows[0].found) {
            await client.query('ROLLBACK');
            return {
              status: 409,
              message: `Cannot delete: related records exist in ${ref.table_name}.`
            };
          }
        }

        // Also check known logical relationships, even if no FK exists.
        for (const table of [
          'course_enrollments',
          'course_resources',
          'resources'
        ]) {
          const exists = await client.query(
            'SELECT to_regclass($1) AS table_name',
            [`public.${table}`]
          );

          if (!exists.rows[0].table_name) continue;

          const columns = await client.query(
            `SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public'
               AND table_name = $1
               AND column_name = 'course_id'`,
            [table]
          );

          if (!columns.rows.length) continue;

          const linked = await client.query(
            `SELECT EXISTS (
               SELECT 1 FROM public."${table}"
               WHERE course_id = $1
             ) AS found`,
            [id]
          );

          if (linked.rows[0].found) {
            await client.query('ROLLBACK');
            return {
              status: 409,
              message: `Cannot delete: related records exist in ${table}.`
            };
          }
        }

        const deleted = await client.query(
          'DELETE FROM courses WHERE id = $1 RETURNING id',
          [id]
        );

        await client.query('COMMIT');

        return deleted.rows.length
          ? { status: 200, message: 'Course deleted successfully.' }
          : { status: 404, message: 'Course not found.' };
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    });

    if (!outcome) {
      return res.status(503).json({
        message: 'Course deletion requires a database connection.'
      });
    }

    return res.status(outcome.status).json({
      message: outcome.message
    });
  } catch (error) {
    console.error('COURSE DELETE ERROR:', error);
    return res.status(409).json({
      message: 'Course deletion was blocked. Related data was not intentionally deleted.'
    });
  }
});

app.get('/api/academic/courses/:id/resources', requireAuth, async (req, res) => {

  if (req.user.role !== 'admin') {
    return res.status(403).json({
      message: 'Admin permission required.'
    });
  }

  const courseId = Number(req.params.id);

  if (!Number.isSafeInteger(courseId) || courseId <= 0) {
    return res.status(400).json({
      message: 'Invalid course ID.'
    });
  }

  try {
    const result = await query(`
      SELECT
        id,
        course_id,
        title,
        url,
        resource_type,
        created_at
      FROM resources
      WHERE course_id = $1
      AND group_id IS NULL
      ORDER BY created_at DESC;
    `, [courseId]);

    return res.json({
      resources: result.rows
    });

  } catch (error) {
    console.error('ACADEMIC RESOURCE FETCH ERROR:', error);

    return res.status(500).json({
      message: 'Unable to retrieve resources.'
    });
  }
});


app.post('/api/academic/courses/:id/resources', requireAuth, async (req, res) => {

  if (req.user.role !== 'admin') {
    return res.status(403).json({
      message: 'Admin permission required.'
    });
  }

  const courseId = Number(req.params.id);

  const { title, url, resourceType } = req.body || {};

  if (
    !Number.isSafeInteger(courseId) ||
    courseId <= 0 ||
    !String(title || '').trim() ||
    !String(url || '').trim()
  ) {
    return res.status(400).json({
      message: 'Valid course, resource title and URL are required.'
    });
  }

  let resourceUrl;

  try {
    const parsedUrl = new URL(String(url).trim());

    if (!['https:', 'http:'].includes(parsedUrl.protocol)) {
      throw new Error('Invalid protocol');
    }

    resourceUrl = parsedUrl.href;
    if (
      parsedUrl.hostname.endsWith('.private.blob.vercel-storage.com') &&
      !parsedUrl.pathname.startsWith(`/resources/${req.user.id}/`)
    ) {
      return res.status(403).json({
        message: 'You cannot attach a private file owned by another user.'
      });
    }

  } catch {
    return res.status(400).json({
      message: 'Invalid resource URL.'
    });
  }

  try {
    const course = await query(
      'SELECT id, title FROM courses WHERE id = $1;',
      [courseId]
    );

    if (!course.rows.length) {
      return res.status(404).json({
        message: 'Course not found.'
      });
    }

    const result = await query(`
      INSERT INTO resources (
        course_id,
        group_id,
        title,
        url,
        resource_type,
        description,
        audience,
        created_by_user_id
      )
      VALUES ($1, NULL, $2, $3, $4, $5, $6, $7)
      RETURNING
        id,
        course_id,
        title,
        url,
        resource_type;
    `, [
      courseId,
      String(title).trim(),
      resourceUrl,
      String(resourceType || 'link').toLowerCase() === 'pdf'
        ? 'PDF'
        : 'Link',
      'Academic resource provided by the system administrator.',
      'All enrolled students',
      req.user.id
    ]);

    // Notify enrolled students
    try {
      await query(`
        INSERT INTO student_notifications (
          user_id,
          kind,
          title,
          body,
          href
        )
        SELECT DISTINCT
          ce.user_id,
          'new_resource',
          'New Academic Resource',
          $2,
          '/courses/' || ce.course_id::text || '#shared'
        FROM course_enrollments ce
        WHERE ce.course_id = $1
        AND ce.user_id <> $3;
      `, [
        courseId,
        `The system administrator has shared "${String(title).trim()}" in your course.`,
        req.user.id
      ]);

    } catch (notificationError) {
      console.error(
        'ACADEMIC RESOURCE NOTIFICATION ERROR:',
        notificationError
      );
    }

    return res.status(201).json({
      resource: result.rows[0]
    });

  } catch (error) {
    console.error('ACADEMIC RESOURCE CREATION ERROR:', error);

    return res.status(500).json({
      message: 'Unable to create academic resource.'
    });
  }
});


registerStudentFeatures({ app, requireAuth, query });

app.get('/api/health', async (_req, res) => {
  try {
    await healthcheck();
    if (isLocalStore()) {
      return res.json({ status: 'degraded', database: 'local-fallback' });
    }

    return res.json({ status: 'ok', database: 'connected' });
  } catch {
    return res.status(503).json({ status: 'degraded', database: 'unavailable' });
  }
});

app.get('/', (_req, res) => {
  if (hasClientBuild) {
    return res.sendFile(clientIndexPath);
  }

  res.json({
    message: 'StudyLink backend is running.',
    health: '/api/health',
    frontend: 'Use the Vite frontend to access the app UI.',
  });
});

if (hasClientBuild) {
  app.use(express.static(clientDistPath));
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(clientIndexPath);
  });
}


// Upload resources to private Vercel Blob storage
app.post('/api/uploads', requireAuth, async (req, res) => {
  const { filename, data } = req.body || {};

  if (!filename || !data) {
    return res.status(400).json({
      message: 'Filename and file data are required.'
    });
  }

  try {
    const extension = path.extname(filename).toLowerCase();

    const allowedTypes = {
      '.pdf': 'application/pdf',
      '.doc': 'application/msword',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.ppt': 'application/vnd.ms-powerpoint',
      '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      '.txt': 'text/plain',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    };

    if (!allowedTypes[extension]) {
      return res.status(400).json({
        message: 'Unsupported file type.'
      });
    }

    const buffer = Buffer.from(
      String(data).replace(/^data:[^;]+;base64,/, ''),
      'base64'
    );

    if (!buffer.length || buffer.length > 3 * 1024 * 1024) {
      return res.status(400).json({
        message: 'Maximum file size is 3 MB.'
      });
    }

    const safeName = path.basename(filename)
      .replace(/[^a-zA-Z0-9_.-]/g, '_');

    const blob = await put(
      `resources/${req.user.id}/${safeName}`,
      buffer,
      {
        access: 'private',
        addRandomSuffix: true,
        contentType: allowedTypes[extension]
      }
    );

    return res.json({
      url: blob.url,
      filename: safeName,
      message: 'File uploaded successfully.'
    });

  } catch (error) {
    console.error('FILE UPLOAD ERROR:', error);

    return res.status(500).json({
      message: 'Unable to upload file.'
    });
  }
});

// Authenticated resource download

app.get('/api/resources/:id/download', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({
        message: 'Invalid resource ID.'
      });
    }

    const result = await query(
      `SELECT r.*
       FROM resources r
       WHERE r.id = $3
       AND ${resourceAccessCondition}`,
      [req.user.id, req.user.role, id]
    );

    const resource = result.rows[0];

    if (!resource) {
      return res.status(404).json({
        message: 'Resource not found or access denied.'
      });
    }

    const blobUrl = new URL(resource.url);

    if (
      blobUrl.protocol !== 'https:' ||
      !blobUrl.hostname.endsWith('.private.blob.vercel-storage.com') ||
      !blobUrl.pathname.startsWith('/resources/')
    ) {
      return res.status(400).json({
        message: 'Invalid stored file.'
      });
    }

    const blob = await get(
      decodeURIComponent(blobUrl.pathname.slice(1)),
      { access: 'private' }
    );

    if (!blob || blob.statusCode !== 200) {
      return res.status(404).json({
        message: 'File not found.'
      });
    }

    const contentType = blob.blob.contentType;

    const previewable = [
      'application/pdf',
      'image/png',
      'image/jpeg',
      'text/plain'
    ].includes(contentType);

    const disposition =
      req.query.mode === 'preview' && previewable
        ? 'inline'
        : 'attachment';

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', disposition);

    const file = await new Response(blob.stream).arrayBuffer();

    return res.send(Buffer.from(file));

  } catch (error) {
    console.error('DOWNLOAD ERROR:', error);

    return res.status(500).json({
      message: 'Unable to open or download resource.'
    });
  }
});



app.use((_req, res) => {
  res.status(404).json({ message: 'Route not found. Use /api/health or the frontend app.' });
});


if (
  process.env.NODE_ENV === 'production' &&
  (!process.env.AUTH_SECRET ||
    process.env.AUTH_SECRET === 'dev-auth-secret-change-me')
) {
  throw new Error('AUTH_SECRET must be configured in production.');
}

async function start() {
  await healthcheck();

  app.listen(PORT, () => {
    console.log(`Backend server listening at http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  start().catch((error) => {
    console.error('Failed to start backend server:', error);
    process.exit(1);
  });
}

export default app;



