import pool from "../config/database.js";

// Current user
export function getCurrentUser(req, res) {
  res.json(req.user);
}

// Update profile
export async function updateProfile(req, res) {
  const { name, avatar_url = req.user.avatar_url } = req.body || {};

  if (typeof name !== "string" || !name.trim()) {
    return res.status(400).json({
      message: "Name is required",
    });
  }

  if (
    avatar_url != null &&
    (typeof avatar_url !== "string" || !avatar_url.startsWith("https://"))
  ) {
    return res.status(400).json({
      message: "Invalid avatar URL",
    });
  }

  const result = await pool.query(
    `UPDATE users
     SET name = $1, avatar_url = $2
     WHERE id = $3
     RETURNING id, name, email, role, avatar_url`,
    [name.trim(), avatar_url, req.user.id],
  );

  res.json(result.rows[0]);
}

const roles = ["student", "instructor", "admin"];

// Get all users
export async function getUsers(req, res) {
  const result = await pool.query(
    `SELECT id, name, email, role, avatar_url, is_blocked
     FROM users
     ORDER BY name ASC`,
  );

  res.json(result.rows);
}

// Update user role
export async function updateUserRole(req, res) {
  const { id } = req.params;
  const { role } = req.body || {};

  if (!roles.includes(role)) {
    return res.status(400).json({
      message: "Invalid role",
    });
  }

  if (id.toLowerCase() === req.user.id) {
    return res.status(400).json({
      message: "You cannot change your own role",
    });
  }

  const result = await pool.query(
    `UPDATE users SET role = $1
     WHERE id = $2
     RETURNING id, name, email, role, avatar_url, is_blocked`,
    [role, id],
  );

  if (!result.rows.length) {
    return res.status(404).json({
      message: "User not found",
    });
  }

  res.json(result.rows[0]);
}

// Block or unblock user
export async function updateUserStatus(req, res) {
  const { id } = req.params;
  const { is_blocked } = req.body || {};

  if (typeof is_blocked !== "boolean") {
    return res.status(400).json({
      message: "Invalid account status",
    });
  }

  if (id.toLowerCase() === req.user.id) {
    return res.status(400).json({
      message: "You cannot change your own account status",
    });
  }

  const result = await pool.query(
    `UPDATE users SET is_blocked = $1
     WHERE id = $2
     RETURNING id, name, email, role, avatar_url, is_blocked`,
    [is_blocked, id],
  );

  if (!result.rows.length) {
    return res.status(404).json({
      message: "User not found",
    });
  }

  res.json(result.rows[0]);
}
