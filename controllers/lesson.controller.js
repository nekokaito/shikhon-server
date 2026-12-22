import pool from "../config/database.js";

// get lessons

export async function getLessons(req, res) {
  const { courseId } = req.params;

  const result = await pool.query(
    `SELECT l.id, l.title, l.description,
            l.duration_seconds, l.position, l.is_preview,
            CASE WHEN l.is_preview THEN l.video_url
                 ELSE NULL END AS video_url
     FROM lessons l
     JOIN courses c ON l.course_id = c.id
     WHERE l.course_id = $1
     AND c.status = 'published'
     ORDER BY l.position`,
    [courseId],
  );

  res.json(result.rows);
}

//  get lesson for managements

export async function getManageLessons(req, res) {
  const result = await pool.query(
    `SELECT l.*
     FROM lessons l
     JOIN courses c ON l.course_id = c.id
     WHERE l.course_id = $1
     AND (c.instructor_id = $2 OR $3 = 'admin')
     ORDER BY l.position`,
    [req.params.courseId, req.user.id, req.user.role],
  );

  res.json(result.rows);
}

// create lesson

export async function createLesson(req, res) {
  const { courseId } = req.params;

  const {
    title,
    description,
    video_url,
    duration_seconds,
    position,
    is_preview = false,
  } = req.body;

  if (
    !title ||
    !video_url ||
    !Number.isInteger(position) ||
    position < 1 ||
    !Number.isInteger(duration_seconds) ||
    duration_seconds < 0
  ) {
    return res.status(400).json({
      message: "Provide valid lesson information",
    });
  }

  const result = await pool.query(
    `INSERT INTO lessons
     (course_id, title, description, video_url,
      duration_seconds, position, is_preview)
     SELECT id, $1, $2, $3, $4, $5, $6
     FROM courses
     WHERE id = $7
     AND (instructor_id = $8 OR $9 = 'admin')
     RETURNING *`,
    [
      title,
      description,
      video_url,
      duration_seconds,
      position,
      is_preview,
      courseId,
      req.user.id,
      req.user.role,
    ],
  );

  if (!result.rowCount) {
    return res.status(404).json({
      message: "Course not found or access denied",
    });
  }

  res.status(201).json(result.rows[0]);
}

// update lesson

export async function updateLesson(req, res) {
  const { id } = req.params;

  const {
    title,
    description,
    video_url,
    duration_seconds,
    position,
    is_preview = false,
  } = req.body;

  if (
    !title ||
    !video_url ||
    !Number.isInteger(position) ||
    position < 1 ||
    !Number.isInteger(duration_seconds) ||
    duration_seconds < 0
  ) {
    return res.status(400).json({
      message: "Provide valid lesson information",
    });
  }

  const result = await pool.query(
    `UPDATE lessons l
     SET title = $1,
         description = $2,
         video_url = $3,
         duration_seconds = $4,
         position = $5,
         is_preview = $6
     FROM courses c
     WHERE l.course_id = c.id
     AND l.id = $7
     AND (c.instructor_id = $8 OR $9 = 'admin')
     RETURNING l.*`,
    [
      title,
      description,
      video_url,
      duration_seconds,
      position,
      is_preview,
      id,
      req.user.id,
      req.user.role,
    ],
  );

  if (!result.rowCount) {
    return res.status(404).json({
      message: "Lesson not found or access denied",
    });
  }

  res.json(result.rows[0]);
}

// delete lesson

export async function deleteLesson(req, res) {
  const result = await pool.query(
    `DELETE FROM lessons l
     USING courses c
     WHERE l.course_id = c.id
     AND l.id = $1
     AND (c.instructor_id = $2 OR $3 = 'admin')
     RETURNING l.id`,
    [req.params.id, req.user.id, req.user.role],
  );

  if (!result.rowCount) {
    return res.status(404).json({
      message: "Lesson not found or access denied",
    });
  }

  res.json({
    message: "Lesson deleted successfully",
  });
}

