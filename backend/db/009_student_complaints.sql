
-- STUDYLINK STUDENT COMPLAINTS
-- Preserve submitted complaints and admin responses.

CREATE TABLE IF NOT EXISTS student_complaints (
    id BIGSERIAL PRIMARY KEY,

    student_user_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE RESTRICT,

    category TEXT NOT NULL
        CHECK (category IN (
            'Technical Issue',
            'Account & Login',
            'Courses & Resources',
            'Study Groups & Sessions',
            'Messaging & Notifications',
            'Other'
        )),

    subject VARCHAR(150) NOT NULL
        CHECK (length(trim(subject)) >= 5),

    description TEXT NOT NULL
        CHECK (length(trim(description)) BETWEEN 10 AND 3000),

    status TEXT NOT NULL DEFAULT 'Pending'
        CHECK (status IN (
            'Pending',
            'In Progress',
            'Resolved'
        )),

    admin_response TEXT
        CHECK (
            admin_response IS NULL
            OR length(admin_response) <= 3000
        ),

    handled_by_user_id BIGINT
        REFERENCES users(id) ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_student_complaints_student
ON student_complaints (student_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_student_complaints_status
ON student_complaints (status, created_at DESC);
