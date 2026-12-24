BEGIN;

CREATE TABLE public.users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name varchar(100) NOT NULL,
    email varchar(255) NOT NULL UNIQUE,
    password_hash text,
    google_id text UNIQUE,
    avatar_url text,
    role varchar(20) NOT NULL DEFAULT 'student',
    created_at timestamptz NOT NULL DEFAULT now(),
    is_blocked boolean NOT NULL DEFAULT false,
    CONSTRAINT users_check CHECK (password_hash IS NOT NULL OR google_id IS NOT NULL),
    CONSTRAINT users_email_check CHECK (email = lower(trim(email))),
    CONSTRAINT users_role_check CHECK (role IN ('student', 'instructor', 'admin'))
);

CREATE TABLE public.categories (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name varchar(100) NOT NULL UNIQUE,
    slug varchar(120) NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.courses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    instructor_id uuid NOT NULL REFERENCES public.users (id),
    category_id uuid NOT NULL REFERENCES public.categories (id),
    title varchar(200) NOT NULL,
    slug varchar(220) NOT NULL UNIQUE,
    description text NOT NULL,
    thumbnail_url text,
    price numeric(10, 2) NOT NULL DEFAULT 0,
    level varchar(20) NOT NULL DEFAULT 'beginner',
    status varchar(20) NOT NULL DEFAULT 'draft',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT courses_level_check CHECK (level IN ('beginner', 'intermediate', 'advanced')),
    CONSTRAINT courses_price_check CHECK (price >= 0),
    CONSTRAINT courses_status_check CHECK (status IN ('draft', 'published', 'archived'))
);

CREATE TABLE public.lessons (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id uuid NOT NULL REFERENCES public.courses (id),
    title varchar(200) NOT NULL,
    description text,
    video_url text NOT NULL,
    duration_seconds integer NOT NULL DEFAULT 0,
    "position" integer NOT NULL,
    is_preview boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT lessons_duration_seconds_check CHECK (duration_seconds >= 0),
    CONSTRAINT lessons_position_check CHECK ("position" > 0),
    CONSTRAINT lessons_course_id_position_key UNIQUE (course_id, "position"),
    CONSTRAINT lessons_id_course_id_key UNIQUE (id, course_id)
);

CREATE TABLE public.enrollments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES public.users (id),
    course_id uuid NOT NULL REFERENCES public.courses (id),
    status varchar(20) NOT NULL DEFAULT 'pending',
    enrolled_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT enrollments_status_check CHECK (status IN ('pending', 'active', 'cancelled')),
    CONSTRAINT enrollments_check CHECK (status <> 'active' OR enrolled_at IS NOT NULL),
    CONSTRAINT enrollments_user_id_course_id_key UNIQUE (user_id, course_id),
    CONSTRAINT enrollments_id_course_id_key UNIQUE (id, course_id)
);

CREATE TABLE public.lesson_progress (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    enrollment_id uuid NOT NULL,
    lesson_id uuid NOT NULL,
    course_id uuid NOT NULL,
    watched_seconds integer NOT NULL DEFAULT 0,
    is_completed boolean NOT NULL DEFAULT false,
    completed_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT lesson_progress_watched_seconds_check CHECK (watched_seconds >= 0),
    CONSTRAINT lesson_progress_check CHECK (is_completed = (completed_at IS NOT NULL)),
    CONSTRAINT lesson_progress_enrollment_id_lesson_id_key UNIQUE (enrollment_id, lesson_id),
    -- The shared course_id ensures both references belong to the same course.
    CONSTRAINT lesson_progress_enrollment_id_course_id_fkey
        FOREIGN KEY (enrollment_id, course_id) REFERENCES public.enrollments (id, course_id),
    CONSTRAINT lesson_progress_lesson_id_course_id_fkey
        FOREIGN KEY (lesson_id, course_id) REFERENCES public.lessons (id, course_id) ON DELETE CASCADE
);

CREATE TABLE public.payments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    enrollment_id uuid NOT NULL REFERENCES public.enrollments (id),
    transaction_id varchar(100) NOT NULL UNIQUE,
    validation_id text UNIQUE,
    session_key varchar(50),
    gateway_url text,
    amount numeric(10, 2) NOT NULL,
    currency varchar(3) NOT NULL DEFAULT 'BDT',
    payment_method varchar(50),
    status varchar(20) NOT NULL DEFAULT 'pending',
    paid_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT payments_amount_check CHECK (amount > 0),
    CONSTRAINT payments_currency_check CHECK (currency = 'BDT'),
    CONSTRAINT payments_status_check CHECK (status IN ('pending', 'paid', 'failed', 'cancelled', 'expired', 'review')),
    CONSTRAINT payments_check CHECK (status <> 'paid' OR (paid_at IS NOT NULL AND validation_id IS NOT NULL))
);

CREATE INDEX idx_courses_category ON public.courses (category_id);
CREATE INDEX idx_courses_instructor ON public.courses (instructor_id);
CREATE INDEX idx_courses_status ON public.courses (status);
CREATE INDEX idx_enrollments_course ON public.enrollments (course_id);
CREATE INDEX idx_progress_lesson ON public.lesson_progress (lesson_id);
CREATE INDEX idx_payments_enrollment ON public.payments (enrollment_id);
CREATE UNIQUE INDEX idx_one_pending_payment ON public.payments (enrollment_id) WHERE status = 'pending';
CREATE UNIQUE INDEX idx_one_successful_payment ON public.payments (enrollment_id) WHERE status = 'paid';

COMMIT;
