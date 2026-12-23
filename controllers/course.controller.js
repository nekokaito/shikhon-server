import pool from "../config/database.js";

const courseColumns = "c.*, u.name AS instructor_name, cat.name AS category_name";
const courseTables = `
  FROM courses c
  JOIN users u ON c.instructor_id = u.id
  JOIN categories cat ON c.category_id = cat.id
`;
const selectCourses = `SELECT ${courseColumns} ${courseTables}`;

const sortOptions = {
  latest: "c.created_at DESC",
  price_asc: "c.price ASC",
  price_desc: "c.price DESC",
  title: "c.title ASC",
};
const levels = ["", "beginner", "intermediate", "advanced"];

function isFilterText(value, maxLength) {
  return (
    typeof value === "string" &&
    value.length <= maxLength &&
    !value.includes("\0")
  );
}

export async function getCourses(req, res) {
  const {
    search = "",
    category = "",
    level = "",
    sort = "latest",
    page: pageParam = "1",
  } = req.query;
  const page =
    typeof pageParam === "string" && /^\d{1,10}$/.test(pageParam)
      ? Number(pageParam)
      : 0;

  if (
    !isFilterText(search, 200) ||
    !isFilterText(category, 120) ||
    !levels.includes(level) ||
    typeof sort !== "string" ||
    !Object.hasOwn(sortOptions, sort) ||
    page < 1 ||
    page > 2_147_483_647
  ) {
    return res.status(400).json({ message: "Invalid course catalog filters" });
  }

  const limit = 12;
  const offset = (page - 1) * limit;

  const conditions = `
    WHERE c.status = 'published'
    AND c.title ILIKE $1
    AND ($2 = '' OR cat.slug = $2)
    AND ($3 = '' OR c.level = $3)
  `;

  // Treat LIKE wildcards typed into title search as literal characters.
  const titlePattern = search.trim().replace(/[\\%_]/g, "\\$&");
  const values = [`%${titlePattern}%`, category, level];

  const result = await pool.query(
    `SELECT ${courseColumns}, u.avatar_url AS instructor_avatar_url
     ${courseTables}
     ${conditions}
     ORDER BY ${sortOptions[sort]}, c.id
     LIMIT $4 OFFSET $5`,
    [...values, limit, offset],
  );

  const count = await pool.query(
    `SELECT COUNT(*)
     FROM courses c
     JOIN categories cat ON c.category_id = cat.id
     ${conditions}`,
    values,
  );

  const total = Number(count.rows[0].count);

  res.json({
    courses: result.rows,
    total,
    page,
    totalPages: Math.ceil(total / limit),
  });
}

// get single course

export async function getCourse(req, res) {
  const { id } = req.params;

  const result = await pool.query(
    `SELECT ${courseColumns}, u.avatar_url AS instructor_avatar_url,
            curriculum.lesson_count, curriculum.duration_seconds
     ${courseTables}
     CROSS JOIN LATERAL (
       SELECT COUNT(*) AS lesson_count,
              COALESCE(SUM(duration_seconds), 0) AS duration_seconds
       FROM lessons
       WHERE course_id = c.id
     ) curriculum
     WHERE c.id = $1 AND c.status = 'published'`,
    [id],
  );

  if (!result.rowCount) {
    return res.status(404).json({
      message: "Course not found",
    });
  }

  const course = result.rows[0];
  res.json({
    ...course,
    lesson_count: Number(course.lesson_count),
    duration_seconds: Number(course.duration_seconds),
  });
}

export async function getAdminCourses(req, res) {
  const result = await pool.query(
    `${selectCourses} ORDER BY c.created_at DESC, c.id`,
  );

  res.json(result.rows);
}

export async function getAdminCourse(req, res) {
  const result = await pool.query(
    `${selectCourses} WHERE c.id = $1`,
    [req.params.id],
  );

  if (!result.rowCount) {
    return res.status(404).json({ message: "Course not found" });
  }

  res.json(result.rows[0]);
}

export async function updateAdminCourseStatus(req, res) {
  const { status } = req.body ?? {};

  if (!["draft", "published", "archived"].includes(status)) {
    return res.status(400).json({ message: "Invalid course status" });
  }

  const result = await pool.query(
    `UPDATE courses
     SET status = $1, updated_at = NOW()
     WHERE id = $2
     RETURNING id, status`,
    [status, req.params.id],
  );

  if (!result.rowCount) {
    return res.status(404).json({ message: "Course not found" });
  }

  res.json(result.rows[0]);
}

// create a course 


export async function createCourse(req, res) {
  const {
    title,
    slug,
    description,
    category_id,
    thumbnail_url,
    price,
    level = "beginner",
    status = "draft",
  } = req.body;

  if (
    !title ||
    !slug ||
    !description ||
    !category_id ||
    price == null ||
    price === "" ||
    !Number.isFinite(Number(price)) ||
    Number(price) < 0
  ) {
    return res.status(400).json({
      message: "Provide valid course information",
    });
  }

  if (
    !["beginner", "intermediate", "advanced"].includes(level) ||
    !["draft", "published"].includes(status)
  ) {
    return res.status(400).json({
      message: "Invalid level or status",
    });
  }

  const result = await pool.query(
    `INSERT INTO courses
     (instructor_id, category_id, title, slug,
      description, thumbnail_url, price, level, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      req.user.id,
      category_id,
      title,
      slug,
      description,
      thumbnail_url,
      price,
      level,
      status,
    ],
  );

  res.status(201).json(result.rows[0]);
}

// get my course


export async function getMyCourses(req, res) {
  const result = await pool.query(
    `SELECT * FROM courses
     WHERE instructor_id = $1 OR $2 = 'admin'
     ORDER BY created_at DESC`,
    [req.user.id, req.user.role],
  );

  res.json(result.rows);
}


// update a course 


export async function updateCourse(req, res) {
  const { id } = req.params;

  const {
    title,
    slug,
    description,
    category_id,
    thumbnail_url,
    price,
    level,
    status,
  } = req.body;
  const hasThumbnail = Object.hasOwn(req.body, "thumbnail_url");

  if (
    !title ||
    !slug ||
    !description ||
    !category_id ||
    price == null ||
    price === "" ||
    !Number.isFinite(Number(price)) ||
    Number(price) < 0
  ) {
    return res.status(400).json({
      message: "Provide valid course information",
    });
  }

  if (
    !["beginner", "intermediate", "advanced"].includes(level) ||
    !["draft", "published", "archived"].includes(status)
  ) {
    return res.status(400).json({
      message: "Invalid level or status",
    });
  }

  if (
    hasThumbnail &&
    thumbnail_url !== null &&
    typeof thumbnail_url !== "string"
  ) {
    return res.status(400).json({ message: "Invalid course thumbnail" });
  }

  const result = await pool.query(
    `UPDATE courses
     SET title = $1,
         slug = $2,
         description = $3,
         category_id = $4,
         thumbnail_url = CASE WHEN $12 THEN $5 ELSE thumbnail_url END,
         price = $6,
         level = $7,
         status = $8,
         updated_at = NOW()
     WHERE id = $9
     AND (instructor_id = $10 OR $11 = 'admin')
     RETURNING *`,
    [
      title,
      slug,
      description,
      category_id,
      thumbnail_url,
      price,
      level,
      status,
      id,
      req.user.id,
      req.user.role,
      hasThumbnail,
    ],
  );

  if (!result.rowCount) {
    return res.status(404).json({
      message: "Course not found or access denied",
    });
  }

  res.json(result.rows[0]);
}


// delete a course 


export async function deleteCourse(req, res) {
  const { id } = req.params;

  const result = await pool.query(
    `UPDATE courses
     SET status = 'archived', updated_at = NOW()
     WHERE id = $1
     AND (instructor_id = $2 OR $3 = 'admin')
     RETURNING id`,
    [id, req.user.id, req.user.role],
  );

  if (!result.rowCount) {
    return res.status(404).json({
      message: "Course not found or access denied",
    });
  }

  res.json({ message: "Course archived successfully" });
}
