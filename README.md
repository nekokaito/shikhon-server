# Shikhon API

Shikhon is a REST API for an online learning platform. Visitors can browse published courses and watch lesson previews. Instructors manage their own courses and lessons, while admins manage the course catalog across instructors. Students can create an account using an email and password or Google Sign-In.

The backend runs on **Node.js and Express 5**. PostgreSQL stores accounts and course data, bcrypt hashes passwords, and signed JSON Web Tokens (JWTs) authenticate API requests. Cloudinary stores uploaded images. Bun installs dependencies and runs the project scripts.

## Use case diagram

```mermaid
flowchart LR
    Visitor[Visitor]
    Student[Student]
    Instructor[Instructor]
    Admin[Admin]

    subgraph Shikhon["Shikhon API"]
        Browse([Browse the catalog and preview lessons])
        SignIn([Register or sign in])
        Profile([View and edit own profile])
        Password([Change own password])
        Own([Manage own courses and lessons])
        All([Manage any course and its lessons])
        Categories([Manage categories])
        Upload([Upload a course image])
    end

    Visitor --- Browse
    Visitor --- SignIn
    Student --- Profile
    Student --- Password
    Instructor --- Profile
    Instructor --- Password
    Instructor --- Own
    Instructor --- Upload
    Admin --- Profile
    Admin --- Password
    Admin --- All
    Admin --- Categories
    Admin --- Upload
```

Catalog browsing is public for every role. Registration through either sign-in method creates a student account. An instructor can manage only courses assigned to them and the lessons in those courses.

## Context DFD

The diagram shows the data exchanged between the API and the systems it talks to.

```mermaid
flowchart LR
    Client[Web client]
    API((Shikhon API))
    DB[(PostgreSQL)]
    Google[Google Identity]
    Cloudinary[Cloudinary]

    Client -->|Credentials, bearer tokens, catalog requests, and images| API
    API -->|Session tokens, catalog data, image URLs, and errors| Client
    API -->|Parameterized reads and writes| DB
    DB -->|Account and catalog records, query results| API
    API -->|Google public signing-key request| Google
    Google -->|Public keys for Google ID token verification| API
    API -->|Authenticated image upload| Cloudinary
    Cloudinary -->|Image URL and public ID| API
```

`server.js` checks the database connection before opening the HTTP port. `app.js` configures CORS, Helmet, JSON parsing, routes, and error handling. On each protected request, the authentication middleware verifies the JWT and loads the account from PostgreSQL. Role middleware checks the account's current role, and controllers apply course ownership rules in their database queries.

## Run locally

Use Node.js 24.x, Bun, and a PostgreSQL database with the `psql` client installed. Create an empty database named `shikhon`, then copy the example settings into a local `.env` file and substitute your credentials.

```dotenv
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/shikhon
JWT_SECRET=replace-with-a-long-random-secret
PORT=5000
CLIENT_URL=http://localhost:3000
GOOGLE_CLIENT_ID=
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
```

| Setting | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection URI. Required at startup. |
| `JWT_SECRET` | Signs and verifies the API's seven-day session tokens. Required for authentication. |
| `PORT` | HTTP port. Defaults to `5000`. |
| `CLIENT_URL` | Allowed browser origin. Defaults to `http://localhost:3000`. Set it to the frontend origin in deployment. |
| `GOOGLE_CLIENT_ID` | OAuth client ID whose audience the API expects on Google ID tokens. Set it to enable Google Sign-In. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Cloudinary credentials for image uploads. |

Run the initial migration once against the empty database. Supply the same database URI in the shell so `psql` can use it. On PowerShell, use `$env:DATABASE_URL` in place of `$DATABASE_URL`.

```bash
bun install --frozen-lockfile
psql -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -f database/schema.sql
bun run dev
```

Use `bun run start` to run the server without the development file watcher. The API is available at `http://localhost:5000` with the default settings.

```bash
curl -i http://localhost:5000/api/health
curl -i http://localhost:5000/api/health/database
curl "http://localhost:5000/api/courses?level=beginner&sort=price_asc"
```

To try instructor or admin endpoints locally, register an account and assign the desired role in your development database. Protected requests use the role currently stored in the database.

```sql
UPDATE users SET role = 'instructor' WHERE email = 'sam@example.test';
```

## Deploy to Vercel

1. Import the repository in Vercel and use the repository root as the Root Directory. Vercel uses the Express preset from `vercel.json` and serves the app exported by `app.js` on Node.js 24.x. Leave the Build Command and Output Directory at their defaults.
2. Set `DATABASE_URL` to the hosted PostgreSQL connection URI. Use the provider's pooled URI if available and keep its SSL settings. Apply [`database/schema.sql`](database/schema.sql) once to a new database before deploying.
3. Add `JWT_SECRET` and `CLIENT_URL` in Vercel's environment settings. Set `CLIENT_URL` to the exact frontend origin, including `https://` and without a trailing slash. Set `GOOGLE_CLIENT_ID` if using Google Sign-In and the three `CLOUDINARY_*` variables if using image uploads. Configure the values for Preview too if you use preview deployments. `PORT` is only needed to override the local server port.
4. Deploy and check `/api/health` and `/api/health/database` on the deployment URL. Use that URL as the frontend's API base URL.

## API reference

Send JSON request bodies with `Content-Type: application/json`, except for multipart image uploads. Protected routes expect `Authorization: Bearer <token>`. All entity IDs in paths and request bodies are UUIDs.

Registration and both sign-in methods return a JWT in the `token` field. The API signs the token with `JWT_SECRET`. It carries the user ID and expires after seven days.

### Health and accounts

| Method | Endpoint | Access | Behavior |
| --- | --- | --- | --- |
| GET | `/` | Public | Returns the API welcome message. |
| GET | `/api/health` | Public | Confirms the HTTP server is running. |
| GET | `/api/health/database` | Public | Checks PostgreSQL connectivity and returns `503` when unavailable. |
| POST | `/api/auth/register` | Public | Creates a student with `name`, `email`, and `password` of at least six characters. Returns a user and token. |
| POST | `/api/auth/login` | Public | Accepts `email` and `password`. Returns a user with `avatar_url` and a token. |
| POST | `/api/auth/google` | Public | Accepts `credential`, a Google ID token from the client. Returns a user and token after verifying the ID token and Google email. |
| GET | `/api/users/me` | Signed in | Returns the current profile, including `role` and `avatar_url`. |
| PUT | `/api/users/me` | Signed in | Updates the display name and avatar. Returns `id`, `name`, `email`, `role`, and `avatar_url`. |
| PUT | `/api/auth/change-password` | Signed in | Accepts `currentPassword` and `newPassword`. Returns a confirmation message. |
| GET | `/api/users` | Admin | Lists users by name. |
| PATCH | `/api/users/:id/role` | Admin | Sets another user’s `role` to `student`, `instructor`, or `admin`. |
| PATCH | `/api/users/:id/status` | Admin | Sets another user’s `is_blocked` flag. |

Emails are trimmed and lowercased for password sign-up and login. Google Sign-In looks up returning accounts by their Google account ID. If the email already belongs to an account created through another sign-in method, the API returns `409`.

Profile updates require a nonblank `name`, which the server trims. Pass an `avatar_url` starting with `https://` to set the avatar, pass `null` to clear it, or omit the field to keep the current avatar.

Password changes require an account with a password and the correct `currentPassword`. The `newPassword` must be at least six characters long and differ from the current password. Invalid requests return `400`.

```bash
curl -X POST http://localhost:5000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"Sam","email":"sam@example.test","password":"example-password"}'
```

### Categories and courses

| Method | Endpoint | Access | Behavior |
| --- | --- | --- | --- |
| GET | `/api/categories` | Public | Lists categories by name. |
| POST | `/api/categories` | Admin | Creates a category from `name` and `slug`. |
| PUT | `/api/categories/:id` | Admin | Updates the name and slug. |
| DELETE | `/api/categories/:id` | Admin | Deletes an unused category. Categories referenced by a course return `409`. |
| GET | `/api/courses` | Public | Lists published courses with filtering, sorting, and pagination. |
| GET | `/api/courses/:id` | Public | Returns a published course with instructor and category names. |
| GET | `/api/courses/my-courses` | Instructor, admin | Lists the instructor's own courses or all courses for an admin, including drafts and archived courses. |
| POST | `/api/courses` | Instructor, admin | Creates a course assigned to the caller. |
| PUT | `/api/courses/:id` | Owner, admin | Updates course details and status. |
| DELETE | `/api/courses/:id` | Owner, admin | Archives the course and removes it from public listings. |

Course writes take `title`, `slug`, `description`, `category_id`, and a nonnegative `price`. `thumbnail_url` is optional. On creation, `level` defaults to `beginner` and `status` to `draft`. Updates also require `level` and `status`. Levels are `beginner`, `intermediate`, and `advanced`. Creation accepts `draft` or `published`, and updates also accept `archived`.

The public course list accepts `search` (case-insensitive title match), `category` (slug), `level`, `sort` (`latest`, `price_asc`, `price_desc`, or `title`), and `page` (default `1`). It returns `{ courses, total, page, totalPages }` with up to 12 courses per page.

### Lessons and uploads

| Method | Endpoint | Access | Behavior |
| --- | --- | --- | --- |
| GET | `/api/lessons/course/:courseId` | Public | Lists lessons in a published course by position. Only previews include a video URL. |
| GET | `/api/lessons/manage/:courseId` | Instructor, admin | Returns full lesson records for the instructor's own course or any course for an admin. |
| POST | `/api/lessons/course/:courseId` | Owner, admin | Adds a lesson to the course. |
| PUT | `/api/lessons/:id` | Owner, admin | Updates a lesson. |
| DELETE | `/api/lessons/:id` | Owner, admin | Deletes a lesson. |
| POST | `/api/uploads/image` | Instructor, admin | Uploads a course image. |
| POST | `/api/uploads/avatar` | Signed in | Uploads a profile image. |

Lesson writes take `title`, `video_url`, integer `duration_seconds` (zero or higher), and integer `position` (one or higher, unique within each course). `description` is optional and `is_preview` defaults to `false`. The public response sets `video_url` to `null` on lessons without previews.

Both upload endpoints accept one JPEG, PNG, or WebP file up to 3 MiB in the multipart field `image` and return `201` with `image_url` and `public_id`. Pass the returned `image_url` as `thumbnail_url` in a course write or as `avatar_url` in `PUT /api/users/me` to save it to the profile.

### Response conventions

Creates generally return `201`. Reads, updates, deletes, and sign-ins return `200` on success. Errors include a `message`. The authentication middleware returns `401` for missing, invalid, or expired tokens and `403` when the associated account is missing or blocked. Role checks return `403` when the account lacks a required role. These authentication and role responses contain only `message`.

The global error handler includes `success: false` in its responses. Other common status codes are `400` for invalid input, `404` for missing resources or denied course mutations, `409` for constraint conflicts, and `413` for oversized requests.

## Database ER diagram

[The initial migration](database/schema.sql) creates seven PostgreSQL tables, along with their foreign keys, uniqueness rules, checks, and indexes.

```mermaid
erDiagram
    USERS ||--o{ COURSES : instructs
    CATEGORIES ||--o{ COURSES : groups
    COURSES ||--o{ LESSONS : contains
    USERS ||--o{ ENROLLMENTS : registers
    COURSES ||--o{ ENROLLMENTS : receives
    ENROLLMENTS ||--o{ PAYMENTS : records
    ENROLLMENTS ||--o{ LESSON_PROGRESS : tracks
    LESSONS ||--o{ LESSON_PROGRESS : tracks

    USERS {
        uuid id PK
        varchar name
        varchar email UK
        text password_hash
        text google_id UK
        text avatar_url
        varchar role
        timestamptz created_at
        boolean is_blocked
    }

    CATEGORIES {
        uuid id PK
        varchar name UK
        varchar slug UK
        timestamptz created_at
    }

    COURSES {
        uuid id PK
        uuid instructor_id FK
        uuid category_id FK
        varchar title
        varchar slug UK
        text description
        text thumbnail_url
        numeric price
        varchar level
        varchar status
        timestamptz created_at
        timestamptz updated_at
    }

    LESSONS {
        uuid id PK
        uuid course_id FK
        varchar title
        text description
        text video_url
        integer duration_seconds
        integer position
        boolean is_preview
        timestamptz created_at
    }

    ENROLLMENTS {
        uuid id PK
        uuid user_id FK
        uuid course_id FK
        varchar status
        timestamptz enrolled_at
        timestamptz created_at
    }

    LESSON_PROGRESS {
        uuid id PK
        uuid enrollment_id FK
        uuid lesson_id FK
        uuid course_id FK "Part of both foreign keys"
        integer watched_seconds
        boolean is_completed
        timestamptz completed_at
        timestamptz updated_at
    }

    PAYMENTS {
        uuid id PK
        uuid enrollment_id FK
        varchar transaction_id UK
        text validation_id UK
        numeric amount
        varchar currency
        varchar payment_method
        varchar status
        timestamptz paid_at
        timestamptz created_at
    }
```

An enrollment is unique per user and course. Each lesson progress row connects an enrollment and lesson from the same course, and an enrollment can have at most one paid payment. Enrollment, checkout, and progress tracking are modeled in PostgreSQL and have no HTTP endpoints in this version.

## Project layout and verification

| Path | Responsibility |
| --- | --- |
| [server.js](server.js) | Database readiness and HTTP startup |
| [app.js](app.js) and [routes/](routes/) | Express setup and route definitions |
| [controllers/](controllers/) | Request handling and parameterized SQL |
| [middleware/](middleware/) | Authentication, role checks, and error responses |
| [utils/jwt.js](utils/jwt.js) | Signs session tokens |
| [config/](config/) | PostgreSQL, Google, and Cloudinary clients |
| [database/](database/) | PostgreSQL schema migration |

The health and catalog requests above provide a local smoke check. `bun run test` runs the automated checks. Some malformed write requests can currently return `500` where a `400` would be expected.
