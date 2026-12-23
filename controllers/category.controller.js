import pool from "../config/database.js";

// Get all categories
export async function getCategories(req, res) {
  const result = await pool.query("SELECT * FROM categories ORDER BY name");

  res.json(result.rows);
}

// Create category
export async function createCategory(req, res) {
  const { name, slug } = req.body;

  if (!name?.trim() || !slug?.trim()) {
    return res.status(400).json({
      message: "Name and slug are required",
    });
  }

  const result = await pool.query(
    `INSERT INTO categories (name, slug)
     VALUES ($1, $2)
     ON CONFLICT DO NOTHING
     RETURNING *`,
    [name.trim(), slug.trim().toLowerCase()],
  );

  if (!result.rowCount) {
    return res.status(409).json({
      message: "Category already exists",
    });
  }

  res.status(201).json(result.rows[0]);
}

// Update category
export async function updateCategory(req, res) {
  const { id } = req.params;
  const { name, slug } = req.body;

  if (!name?.trim() || !slug?.trim()) {
    return res.status(400).json({
      message: "Name and slug are required",
    });
  }

  const result = await pool.query(
    `UPDATE categories
     SET name = $1, slug = $2
     WHERE id = $3
     RETURNING *`,
    [name.trim(), slug.trim().toLowerCase(), id],
  );

  if (!result.rowCount) {
    return res.status(404).json({
      message: "Category not found",
    });
  }

  res.json(result.rows[0]);
}

// Delete category

export async function deleteCategory(req, res) {
  const { id } = req.params;

  const result = await pool.query(
    `DELETE FROM categories
     WHERE id = $1
     AND NOT EXISTS (
       SELECT 1 FROM courses WHERE category_id = $1
     )
     RETURNING id`,
    [id],
  );

  if (!result.rowCount) {
    const category = await pool.query(
      "SELECT id FROM categories WHERE id = $1",
      [id],
    );

    if (!category.rowCount) {
      return res.status(404).json({
        message: "Category not found",
      });
    }

    return res.status(409).json({
      message: "Cannot delete a category containing courses",
    });
  }

  res.json({ message: "Category deleted" });
}