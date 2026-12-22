import bcrypt from "bcryptjs";
import pool from "../config/database.js";
import { generateToken } from "../utils/jwt.js";

// Register
export async function register(req, res) {
  const { name, email, password } = req.body || {};

  if (
    typeof name !== "string" ||
    typeof email !== "string" ||
    typeof password !== "string" ||
    !name.trim() ||
    !email.includes("@") ||
    password.length < 6
  ) {
    return res.status(400).json({
      message: "Provide valid name, email and password",
    });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, 10);

  const result = await pool.query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, $2, $3, 'student')
     ON CONFLICT (email) DO NOTHING
     RETURNING id, name, email, role`,
    [name.trim(), normalizedEmail, passwordHash],
  );

  if (!result.rows.length) {
    return res.status(409).json({
      message: "Email already registered",
    });
  }

  const user = result.rows[0];

  res.status(201).json({
    message: "Registration successful",
    user,
    token: generateToken(user.id),
  });
}

// Login
export async function login(req, res) {
  const { email, password } = req.body || {};

  if (typeof email !== "string" || typeof password !== "string") {
    return res.status(400).json({
      message: "Email and password are required",
    });
  }

  const result = await pool.query("SELECT * FROM users WHERE email = $1", [
    email.trim().toLowerCase(),
  ]);

  const user = result.rows[0];

  if (
    !user?.password_hash ||
    !(await bcrypt.compare(password, user.password_hash))
  ) {
    return res.status(401).json({
      message: "Invalid email or password",
    });
  }

  if (user.is_blocked) {
    return res.status(403).json({
      message: "Your account is blocked",
    });
  }

  res.json({
    message: "Login successful",
    token: generateToken(user.id),
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
  });
}

// Current user
export function getCurrentUser(req, res) {
  res.json(req.user);
}
