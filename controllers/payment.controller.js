import { randomBytes } from "node:crypto";
import pool from "../config/database.js";
import { createPaymentSession, validatePayment } from "../config/sslcommerz.js";

// Initiate payment for a course

export async function initiatePayment(req, res) {
  const { courseId } = req.params;
  const {
    name = req.user.name,
    phone,
    address,
    city,
    postcode,
  } = req.body ?? {};
  const userId = req.user.id;

  if (
    typeof name !== "string" ||
    !name.trim() ||
    (req.body?.name !== undefined && [...name.trim()].length > 50)
  ) {
    return res
      .status(400)
      .json({ message: "Enter a billing name of up to 50 characters" });
  }

  const {
    rows: [course],
  } = await pool.query(
    `SELECT * FROM courses
     WHERE id = $1 AND status = 'published'`,
    [courseId],
  );

  if (!course) {
    return res.status(404).json({ message: "Course not found" });
  }

  if (Number(course.price) < 10 || Number(course.price) > 500000) {
    return res.status(400).json({ message: "Invalid payment amount" });
  }

  if (
    ![phone, address, city, postcode].every(
      (value) => typeof value === "string" && value.trim(),
    )
  ) {
    return res.status(400).json({ message: "Billing details required" });
  }

  const {
    rows: [enrollment],
  } = await pool.query(
    `INSERT INTO enrollments (user_id, course_id)
     VALUES ($1, $2)
     ON CONFLICT (user_id, course_id)
     DO UPDATE SET user_id = EXCLUDED.user_id
     RETURNING *`,
    [userId, courseId],
  );

  if (enrollment.status === "active") {
    return res.status(409).json({ message: "Already enrolled" });
  }

  const transactionId = randomBytes(12).toString("hex");

  const {
    rows: [payment],
  } = await pool.query(
    `INSERT INTO payments (enrollment_id, transaction_id, amount)
     SELECT $1, $2, $3
     WHERE NOT EXISTS (
       SELECT 1 FROM payments
       WHERE enrollment_id = $1 AND status = 'paid'
     )
     ON CONFLICT (enrollment_id)
     WHERE status = 'pending'
     DO NOTHING
     RETURNING id`,
    [enrollment.id, transactionId, course.price],
  );

  if (!payment) {
    return res.status(409).json({
      message: "Payment already exists",
    });
  }

  const url = `${process.env.SERVER_URL}/api/payments`;

  const session = await createPaymentSession({
    total_amount: course.price,
    currency: "BDT",
    tran_id: transactionId,

    success_url: `${url}/success`,
    fail_url: `${url}/fail`,
    cancel_url: `${url}/cancel`,
    ipn_url: `${url}/ipn`,

    cus_name: name.trim(),
    cus_email: req.user.email,
    cus_phone: phone,
    cus_add1: address,
    cus_city: city,
    cus_postcode: postcode,
    cus_country: "Bangladesh",

    shipping_method: "NO",
    product_name: course.title,
    product_category: "Education",
    product_profile: "non-physical-goods",
  });

  if (session.status !== "SUCCESS" || !session.GatewayPageURL) {
    return res.status(502).json({
      message: "Payment initialization failed",
    });
  }

  const gatewayUrl = new URL(session.GatewayPageURL);

  if (gatewayUrl.origin !== "https://sandbox.sslcommerz.com") {
    return res.status(502).json({ message: "Invalid gateway URL" });
  }

  await pool.query(
    `UPDATE payments
     SET session_key = $1, gateway_url = $2
     WHERE id = $3`,
    [session.sessionkey, gatewayUrl.href, payment.id],
  );

  res.json({ gatewayUrl: gatewayUrl.href });
}

// payment success handler

export async function paymentSuccess(req, res) {
  const { tran_id, val_id } = req.body ?? {};

  if (typeof tran_id !== "string" || typeof val_id !== "string" || !val_id) {
    return res.status(400).json({ message: "Invalid payment" });
  }

  const {
    rows: [payment],
  } = await pool.query("SELECT * FROM payments WHERE transaction_id = $1", [
    tran_id,
  ]);

  if (!payment) {
    return res.status(404).json({ message: "Payment not found" });
  }

  const verified = await validatePayment(val_id);

  if (
    !["VALID", "VALIDATED"].includes(verified.status) ||
    verified.tran_id !== tran_id ||
    verified.val_id !== val_id ||
    Number(verified.amount) !== Number(payment.amount) ||
    verified.currency !== payment.currency ||
    String(verified.risk_level) !== "0"
  ) {
    return res.status(400).json({
      message: "Payment verification failed",
    });
  }

  await pool.query(
    `WITH paid_payment AS (
       UPDATE payments
       SET status = 'paid',
           validation_id = $1,
           payment_method = $2,
           paid_at = NOW()
       WHERE transaction_id = $3
       AND status = 'pending'
       RETURNING enrollment_id
     )
     UPDATE enrollments
     SET status = 'active', enrolled_at = NOW()
     WHERE id IN (
       SELECT enrollment_id FROM paid_payment
     )`,
    [val_id, String(verified.card_type || "SSLCommerz").slice(0, 50), tran_id],
  );

  const {
    rows: [current],
  } = await pool.query(
    "SELECT status FROM payments WHERE transaction_id = $1",
    [tran_id],
  );

  if (current.status !== "paid") {
    return res.status(409).json({ message: "Payment requires review" });
  }

  if (req.path === "/ipn") {
    return res.json({ success: true });
  }

  res.redirect(
    303,
    `${process.env.CLIENT_URL}/dashboard/student?payment=success`,
  );
}

export function paymentFailed(req, res) {
  res.redirect(
    303,
    `${process.env.CLIENT_URL}/dashboard/student?payment=pending`,
  );
}

export async function getMyPayments(req, res) {
  const { rows } = await pool.query(
    `SELECT p.id, p.amount, p.status,
            p.transaction_id, p.payment_method,
            p.created_at, c.title AS course_title
     FROM payments p
     JOIN enrollments e ON p.enrollment_id = e.id
     JOIN courses c ON e.course_id = c.id
     WHERE e.user_id = $1
     ORDER BY p.created_at DESC`,
    [req.user.id],
  );

  res.json(rows);
}

// Get all payments for admin

export async function getAdminPayments(req, res) {
  const { rows } = await pool.query(
    `SELECT p.id, p.amount, p.status,
            p.transaction_id, p.payment_method,
            p.created_at, p.paid_at,
            c.title AS course_title,
            u.name AS student_name,
            u.email AS student_email
     FROM payments p
     JOIN enrollments e ON p.enrollment_id = e.id
     JOIN courses c ON e.course_id = c.id
     JOIN users u ON e.user_id = u.id
     ORDER BY p.created_at DESC`,
  );

  res.json(rows);
}
