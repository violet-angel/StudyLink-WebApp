
-- STUDYLINK STUDENT RATINGS
-- One rating per student.
-- No existing data is deleted or modified.

CREATE TABLE IF NOT EXISTS student_ratings (
    id BIGSERIAL PRIMARY KEY,

    student_user_id BIGINT NOT NULL
        REFERENCES users(id)
        ON DELETE CASCADE,

    rating SMALLINT NOT NULL
        CHECK (rating BETWEEN 1 AND 5),

    feedback TEXT NOT NULL DEFAULT ''
        CHECK (char_length(feedback) <= 1000),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT student_ratings_unique_student
        UNIQUE (student_user_id)
);

CREATE INDEX IF NOT EXISTS
    idx_student_ratings_updated
ON student_ratings (updated_at DESC, id DESC);
