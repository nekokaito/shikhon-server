import bcrypt from "bcryptjs";
import pool from "../config/database.js";
import { generateToken } from "../utils/jwt.js";
import googleClient from "../config/google.js";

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
      avatar_url: user.avatar_url,
    },
  });
}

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

// Change password
export async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body || {};

  if (
    typeof currentPassword !== "string" ||
    typeof newPassword !== "string" ||
    !currentPassword ||
    newPassword.length < 6
  ) {
    return res.status(400).json({
      message: "Provide a valid current and new password",
    });
  }

  const result = await pool.query(
    "SELECT password_hash FROM users WHERE id = $1",
    [req.user.id],
  );

  const user = result.rows[0];

  if (!user?.password_hash) {
    return res.status(400).json({
      message: "This account does not have a password",
    });
  }

  const isMatch = await bcrypt.compare(currentPassword, user.password_hash);

  if (!isMatch) {
    return res.status(400).json({
      message: "Current password is incorrect",
    });
  }

  if (currentPassword === newPassword) {
    return res.status(400).json({
      message: "New password must be different",
    });
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);

  await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [
    passwordHash,
    req.user.id,
  ]);

  res.json({
    message: "Password changed successfully",
  });
}

// google login

export async function googleLogin(req, res) {
  const { credential } = req.body || {};

  if (!credential) {
    return res.status(400).json({
      message: "Google credential is required",
    });
  }

  let payload;

  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    payload = ticket.getPayload();
  } catch {
    return res.status(401).json({
      message: "Invalid Google credential",
    });
  }

  const { sub, name, email, picture, email_verified } = payload;

  if (!email_verified || !email) {
    return res.status(401).json({
      message: "Google email is not verified",
    });
  }

  const result = await pool
    .query(
      `INSERT INTO users
      (google_id, name, email, avatar_url, role)
     VALUES ($1, $2, $3, $4, 'student')
     ON CONFLICT (google_id) DO NOTHING
     RETURNING id, name, email, role, avatar_url, is_blocked`,
      [sub, name, email.toLowerCase(), picture],
    )
    .catch((error) => {
      if (error.code === "23505") return null;
      throw error;
    });

  if (!result) {
    return res.status(409).json({
      message: "Email already registered. Use your original login method.",
    });
  }

  let user = result.rows[0];

  if (!user) {
    const existing = await pool.query(
      `SELECT id, name, email, role, avatar_url, is_blocked
       FROM users WHERE google_id = $1`,
      [sub],
    );

    user = existing.rows[0];
  }

  if (!user || user.is_blocked) {
    return res.status(403).json({
      message: "Access denied",
    });
  }

  res.json({
    message: "Google login successful",
    user,
    token: generateToken(user.id),
  });
}
