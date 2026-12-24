import pool from "../config/database.js";

export async function getAdminOverview(_req, res) {
  const {
    rows: [stats],
  } = await pool.query(`
    SELECT
      (SELECT count(*) FROM users) AS users,
      (SELECT count(*) FROM users WHERE role = 'student') AS students,
      (SELECT count(*) FROM users WHERE role = 'instructor') AS instructors,
      (SELECT count(*) FROM courses) AS courses,
      (SELECT count(*) FROM courses WHERE status = 'published') AS "publishedCourses",
      (SELECT count(*) FROM enrollments WHERE status = 'active') AS "activeEnrollments",
      (SELECT COALESCE(sum(amount), 0) FROM payments WHERE status = 'paid') AS revenue,
      (SELECT count(*) FROM payments WHERE status = 'pending') AS "pendingPayments"
  `);
  res.json(stats);
}

export async function getInstructorOverview(req, res) {
  const {
    rows: [stats],
  } = await pool.query(
    `
    WITH own_courses AS (
      SELECT id, status FROM courses WHERE instructor_id = $1
    )
    SELECT
      (SELECT count(*) FROM own_courses) AS courses,
      (SELECT count(*) FROM own_courses WHERE status = 'published') AS "publishedCourses",
      (SELECT count(*) FROM lessons WHERE course_id IN (SELECT id FROM own_courses)) AS lessons,
      (SELECT count(*) FROM enrollments WHERE status = 'active'
        AND course_id IN (SELECT id FROM own_courses)) AS "activeEnrollments"
  `,
    [req.user.id],
  );
  res.json(stats);
}

export async function getStudentOverview(req, res) {
  const {
    rows: [stats],
  } = await pool.query(
    `
    WITH active AS (
      SELECT id, course_id FROM enrollments WHERE user_id = $1 AND status = 'active'
    ), progress AS (
      SELECT a.id, count(lp.lesson_id) AS completed, count(l.id) AS total
      FROM active a
      JOIN lessons l ON l.course_id = a.course_id
      LEFT JOIN lesson_progress lp
        ON lp.enrollment_id = a.id AND lp.lesson_id = l.id AND lp.is_completed
      GROUP BY a.id
    )
    SELECT
      (SELECT count(*) FROM active) AS "activeCourses",
      (SELECT COALESCE(sum(completed), 0)::bigint FROM progress) AS "completedLessons",
      (SELECT count(*) FROM progress WHERE completed = total) AS "completedCourses",
      (SELECT COALESCE(sum(p.amount), 0) FROM payments p
        JOIN enrollments e ON e.id = p.enrollment_id
        WHERE e.user_id = $1 AND p.status = 'paid') AS "totalPaid"
  `,
    [req.user.id],
  );
  res.json(stats);
}
