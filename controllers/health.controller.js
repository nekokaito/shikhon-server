import pool from "../config/database.js";

export function getServerHealth(req, res) {
  res.status(200).json({
    success: true,
    message: "Shikhon API is running",
  });
}

export async function getDatabaseHealth(req, res) {
  try {
    await pool.query("SELECT 1");

    res.status(200).json({
      success: true,
      message: "Database connected successfully",
    });
  } catch (error) {
    console.error(error.message);

    res.status(503).json({
      success: false,
      message: "Database unavailable",
    });
  }
}
