import pool from "../config/database.js";

export async function getMyCourses(req, res) {
  const { rows } = await pool.query(
    `SELECT c.*, e.enrolled_at,
            u.name AS instructor_name
     FROM enrollments e
     JOIN courses c ON e.course_id = c.id
     JOIN users u ON c.instructor_id = u.id
     WHERE e.user_id = $1 AND e.status = 'active'
     ORDER BY e.enrolled_at DESC`,
    [req.user.id],
  );

  res.json(rows);
}

export async function checkEnrollment(req, res) {
  const { rows } = await pool.query(
    `SELECT status FROM enrollments
     WHERE user_id = $1 AND course_id = $2`,
    [req.user.id, req.params.courseId],
  );

  res.json({
    enrolled: rows[0]?.status === "active",
    status: rows[0]?.status ?? null,
  });
}
