import jwt from "jsonwebtoken";
import pool from "../config/database.js";

export async function authenticate(req, res, next) {
  const token = req.headers.authorization?.split(" ")[1];

  if (!token) {
    return res.status(401).json({
      message: "Access Denied",
    });
  }

  let decoded;

  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({
      message: "Invalid or expire token",
    });
  }

  const result = await pool.query(
    `SELECT id, name, email, role, avatar_url, is_blocked FROM users WHERE id = $1`,
    [decoded.id],
  );

  const user = result.rows[0];

  if (!user || user.is_blocked) {
      return res.status(403).json({
            message: "Access Denied"
      })
  }

  req.user = user;
  next()
}
