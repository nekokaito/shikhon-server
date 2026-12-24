import { randomBytes } from "node:crypto";
import pool from "../config/database.js";
import { createPaymentSession, getCredentials } from "../config/sslcommerz.js";
import {
  applyOutcome,
  reconcilePayment,
  trustedGatewayUrl,
  withEnrollmentLock,
} from "../services/payment.service.js";

const pendingMessage =
  "Payment confirmation is pending. Check the status again before paying.";

function paymentResult(res, status, { id, amount, gatewayUrl } = {}) {
  return res.json({
    status,
    ...(id && { paymentId: id }),
    ...(amount && { amount }),
    ...(gatewayUrl && { gatewayUrl }),
    ...(status === "pending" && !gatewayUrl && { message: pendingMessage }),
  });
}

async function getCheckoutPayment(userId, courseId) {
  const {
    rows: [payment],
  } = await pool.query(
    `SELECT p.* FROM payments p
     JOIN enrollments e ON e.id = p.enrollment_id
     WHERE e.user_id = $1 AND e.course_id = $2
     ORDER BY (p.status = 'paid') DESC, (p.status = 'pending') DESC, p.created_at DESC, p.id DESC
     LIMIT 1`,
    [userId, courseId],
  );
  return payment;
}

export async function getPaymentStatus(req, res) {
  const payment = await getCheckoutPayment(req.user.id, req.params.courseId);
  return paymentResult(res, payment?.status ?? null, payment);
}

export async function checkPayment(req, res) {
  const {
    rows: [payment],
  } = await pool.query(
    `SELECT p.* FROM payments p
     JOIN enrollments e ON e.id = p.enrollment_id
     WHERE p.id = $1 AND e.user_id = $2`,
    [req.params.id, req.user.id],
  );
  if (!payment) return res.status(404).json({ message: "Payment not found" });

  const result = await reconcilePayment(payment);
  if (req.body?.resume === true && result.gatewayUrl) {
    const { rowCount } = await pool.query(
      `SELECT 1 FROM payments p
       JOIN enrollments e ON e.id = p.enrollment_id
       JOIN courses c ON c.id = e.course_id
       WHERE p.id = $1 AND p.status = 'pending' AND e.status <> 'active'
       AND c.status = 'published'`,
      [payment.id],
    );
    if (rowCount)
      return paymentResult(res, "pending", {
        ...payment,
        gatewayUrl: result.gatewayUrl,
      });
  }
  return paymentResult(res, result.payment.status, result.payment);
}

async function reservePayment(userId, course) {
  const {
    rows: [enrollment],
  } = await pool.query(
    `INSERT INTO enrollments (user_id, course_id)
     VALUES ($1, $2)
     ON CONFLICT (user_id, course_id) DO UPDATE SET user_id = EXCLUDED.user_id
     RETURNING id`,
    [userId, course.id],
  );
  return withEnrollmentLock(enrollment.id, async (db, current) => {
    if (current.status === "active") return { status: "paid" };
    const {
      rows: [existing],
    } = await db.query(
      "SELECT id, status, amount FROM payments WHERE enrollment_id = $1 AND status IN ('pending', 'paid')",
      [current.id],
    );
    if (existing) return existing;

    // Commit the transaction ID before contacting the gateway, so a lost response can be queried.
    const {
      rows: [payment],
    } = await db.query(
      `INSERT INTO payments (enrollment_id, transaction_id, amount)
       VALUES ($1, $2, $3) RETURNING *`,
      [current.id, randomBytes(12).toString("hex"), course.price],
    );
    return { payment };
  });
}

export async function initiatePayment(req, res) {
  const { courseId } = req.params;
  const { id: userId, email } = req.user;
  const {
    rows: [course],
  } = await pool.query(
    "SELECT id, title, price FROM courses WHERE id = $1 AND status = 'published'",
    [courseId],
  );
  if (!course) return res.status(404).json({ message: "Course not found" });

  const previous = await getCheckoutPayment(userId, courseId);
  if (previous?.status === "paid") return paymentResult(res, "paid", previous);
  if (previous?.status === "pending") {
    const result = await reconcilePayment(previous);
    // A late verified payment on another attempt could have activated the enrollment.
    const current = await getCheckoutPayment(userId, courseId);
    if (current?.status === "paid") return paymentResult(res, "paid", current);
    if (current?.status === "pending") {
      const sameAttempt =
        result.payment.id === current.id && result.payment.status === "pending";
      return paymentResult(res, "pending", {
        ...current,
        gatewayUrl: sameAttempt ? result.gatewayUrl : null,
      });
    }
  }

  const {
    name = req.user.name,
    phone,
    address,
    city,
    postcode,
  } = req.body ?? {};
  if (
    typeof name !== "string" ||
    !name.trim() ||
    (req.body?.name !== undefined && [...name.trim()].length > 50)
  ) {
    return res
      .status(400)
      .json({ message: "Enter a billing name of up to 50 characters" });
  }
  if (
    ![phone, address, city, postcode].every(
      (value) => typeof value === "string" && value.trim(),
    )
  ) {
    return res.status(400).json({ message: "Billing details required" });
  }
  if (Number(course.price) < 10 || Number(course.price) > 500000) {
    return res.status(400).json({ message: "Invalid payment amount" });
  }

  let callbackBase;
  try {
    getCredentials();
    const server = new URL(process.env.SERVER_URL);
    if (!["https:", "http:"].includes(server.protocol))
      throw new Error("Invalid server URL");
    callbackBase = new URL("/api/payments/", server).href;
  } catch {
    return res.status(503).json({
      message: "The payment gateway is not configured. Try again later.",
    });
  }

  const reservation = await reservePayment(userId, course);
  if (!reservation.payment)
    return paymentResult(res, reservation.status, reservation);
  const { payment } = reservation;

  let session;
  try {
    session = await createPaymentSession({
      total_amount: payment.amount,
      currency: payment.currency,
      tran_id: payment.transaction_id,
      success_url: callbackBase + "success",
      fail_url: callbackBase + "fail",
      cancel_url: callbackBase + "cancel",
      ipn_url: callbackBase + "ipn",
      cus_name: [...name.trim()].slice(0, 50).join(""),
      cus_email: email,
      cus_phone: phone.trim(),
      cus_add1: address.trim(),
      cus_city: city.trim(),
      cus_postcode: postcode.trim(),
      cus_country: "Bangladesh",
      shipping_method: "NO",
      product_name: course.title,
      product_category: "Education",
      product_profile: "non-physical-goods",
    });
  } catch {
    return paymentResult(res, "pending", payment);
  }

  if (
    session?.status === "FAILED" &&
    typeof session.failedreason === "string" &&
    session.failedreason.trim() &&
    !session.sessionkey &&
    !session.GatewayPageURL
  ) {
    const updated = await applyOutcome(payment, { status: "failed" });
    return paymentResult(res, updated.status, updated);
  }

  const gatewayUrl = trustedGatewayUrl(session?.GatewayPageURL);
  const sessionKey =
    typeof session?.sessionkey === "string" && session.sessionkey.length <= 50
      ? session.sessionkey
      : null;

  if (session?.status !== "SUCCESS" || !sessionKey)
    return paymentResult(res, "pending", payment);

  const result = await withEnrollmentLock(
    payment.enrollment_id,
    async (db, enrollment) => {
      const {
        rows: [updated],
      } = await db.query(
        `UPDATE payments SET session_key = $1, gateway_url = $2
       WHERE id = $3 AND status = 'pending' RETURNING status`,
        [sessionKey, gatewayUrl, payment.id],
      );
      if (enrollment.status === "active") return { status: "paid" };
      if (updated) return { status: updated.status, gatewayUrl };

      const {
        rows: [current],
      } = await db.query("SELECT status FROM payments WHERE id = $1", [
        payment.id,
      ]);
      return current;
    },
  );
  return paymentResult(res, result.status, {
    ...payment,
    gatewayUrl: result.gatewayUrl,
  });
}

export async function paymentCallback(req, res) {
  const { tran_id, val_id } = req.body ?? {};
  const ipn = req.path === "/ipn";
  if (typeof tran_id !== "string" || !/^[a-zA-Z0-9_-]{1,50}$/.test(tran_id)) {
    return res.status(400).json({ message: "Invalid transaction ID" });
  }

  const {
    rows: [payment],
  } = await pool.query("SELECT * FROM payments WHERE transaction_id = $1", [
    tran_id,
  ]);
  if (!payment) return res.status(404).json({ message: "Payment not found" });

  const validationId = ["/fail", "/cancel"].includes(req.path) ? null : val_id;
  const result = await reconcilePayment(payment, validationId);
  if (ipn) {
    if (result.payment.status === "pending") {
      return res.status(503).json({ message: pendingMessage });
    }
    return res.json({ status: result.payment.status });
  }
  return res.redirect(
    303,
    new URL("/dashboard/student/payments", process.env.CLIENT_URL).href,
  );
}

export async function getMyPayments(req, res) {
  const { rows } = await pool.query(
    `SELECT p.id, p.amount, p.status,
            p.transaction_id, p.payment_method,
            p.created_at, e.course_id, c.title AS course_title,
            (c.status = 'published' AND e.status <> 'active' AND p.status = 'pending') AS can_resume,
            (c.status = 'published' AND e.status <> 'active'
             AND p.status IN ('failed', 'cancelled', 'expired')
             AND NOT EXISTS (
               SELECT 1 FROM payments newer
               WHERE newer.enrollment_id = e.id
               AND (newer.status IN ('paid', 'pending')
                    OR (newer.created_at, newer.id) > (p.created_at, p.id))
             )) AS can_retry
     FROM payments p
     JOIN enrollments e ON p.enrollment_id = e.id
     JOIN courses c ON e.course_id = c.id
     WHERE e.user_id = $1
     ORDER BY p.created_at DESC, p.id DESC`,
    [req.user.id],
  );

  res.json(rows);
}

export async function getAdminPayments(_req, res) {
  const { rows } = await pool.query(
    `SELECT p.id, p.amount, p.status,
            p.transaction_id, p.payment_method,
            p.created_at, p.paid_at, e.course_id,
            c.title AS course_title,
            u.name AS student_name,
            u.email AS student_email
     FROM payments p
     JOIN enrollments e ON p.enrollment_id = e.id
     JOIN courses c ON e.course_id = c.id
     JOIN users u ON e.user_id = u.id
     ORDER BY p.created_at DESC, p.id DESC`,
  );

  res.json(rows);
}
