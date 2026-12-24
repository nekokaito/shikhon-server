import pool from "../config/database.js";
import { queryPayment, validatePayment } from "../config/sslcommerz.js";

const successful = ["VALID", "VALIDATED"];
const terminal = {
  FAILED: "failed",
  CANCELLED: "cancelled",
  EXPIRED: "expired",
};

export function trustedGatewayUrl(value) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (
      url.origin === "https://sandbox.sslcommerz.com" &&
      !url.username &&
      !url.password
    ) {
      return url.href;
    }
  } catch {
    return null;
  }
  return null;
}

export async function withEnrollmentLock(id, work) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const {
      rows: [enrollment],
    } = await db.query("SELECT * FROM enrollments WHERE id = $1 FOR UPDATE", [
      id,
    ]);
    const result = await work(db, enrollment);
    await db.query("COMMIT");
    return result;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}

function validId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,50}$/.test(value);
}

async function verifiedPayment(payment, validationId) {
  if (!validId(validationId)) return null;
  const verified = await validatePayment(validationId);
  const amount = String(verified?.amount);
  if (
    verified?.APIConnect !== "DONE" ||
    !successful.includes(verified.status) ||
    verified.tran_id !== payment.transaction_id ||
    verified.val_id !== validationId ||
    !/^\d+(\.\d{1,2})?$/.test(amount) ||
    Number(amount) !== Number(payment.amount) ||
    verified.currency !== payment.currency ||
    String(verified.risk_level) !== "0"
  )
    return null;

  return {
    status: "paid",
    validationId,
    method: String(verified.card_type || "SSLCommerz").slice(0, 50),
  };
}

async function queryEvidence(payment) {
  if (payment.session_key) {
    const session = await queryPayment({ sessionKey: payment.session_key });
    if (
      session?.APIConnect === "DONE" &&
      session.tran_id === payment.transaction_id &&
      (!session.sessionkey || session.sessionkey === payment.session_key)
    ) {
      if (successful.includes(session.status) && validId(session.val_id)) {
        return verifiedPayment(payment, session.val_id);
      }
      if (Object.hasOwn(terminal, session.status))
        return { status: terminal[session.status] };
      if (["PENDING", "UNATTEMPTED"].includes(session.status)) {
        // A pending bank transaction may still settle. Resume only an explicitly unattempted session.
        return {
          status: "pending",
          gatewayUrl:
            session.status === "UNATTEMPTED"
              ? trustedGatewayUrl(payment.gateway_url)
              : null,
        };
      }
    }
  }

  const result = await queryPayment({ transactionId: payment.transaction_id });
  if (result?.APIConnect !== "DONE" || !Array.isArray(result.element))
    return null;

  const matching = result.element.filter(
    (item) => item?.tran_id === payment.transaction_id,
  );
  const success = matching.find((item) => successful.includes(item.status));
  if (success) return verifiedPayment(payment, success.val_id);

  // The transaction API can return several bank attempts for one merchant ID.
  if (
    matching.length &&
    matching.length === result.element.length &&
    matching.every((item) => Object.hasOwn(terminal, item.status))
  ) {
    if (matching.some((item) => item.status === "EXPIRED"))
      return { status: "expired" };
    if (matching.some((item) => item.status === "CANCELLED"))
      return { status: "cancelled" };
    return { status: "failed" };
  }
  return null;
}

export function applyOutcome(payment, outcome) {
  return withEnrollmentLock(payment.enrollment_id, async (db) => {
    const {
      rows: [current],
    } = await db.query("SELECT * FROM payments WHERE id = $1", [payment.id]);
    if (["paid", "review"].includes(current.status)) return current;

    if (outcome.status !== "paid") {
      if (current.status !== "pending") return current;
      const {
        rows: [updated],
      } = await db.query(
        "UPDATE payments SET status = $1 WHERE id = $2 RETURNING *",
        [outcome.status, current.id],
      );
      return updated;
    }

    const { rowCount } = await db.query(
      "SELECT 1 FROM payments WHERE enrollment_id = $1 AND status = 'paid'",
      [current.enrollment_id],
    );
    const status = rowCount ? "review" : "paid";
    const {
      rows: [updated],
    } = await db.query(
      `UPDATE payments
       SET status = $1, validation_id = $2, payment_method = $3, paid_at = NOW()
       WHERE id = $4 RETURNING *`,
      [status, outcome.validationId, outcome.method, current.id],
    );
    if (status === "paid") {
      await db.query(
        `UPDATE enrollments SET status = 'active', enrolled_at = COALESCE(enrolled_at, NOW())
         WHERE id = $1`,
        [current.enrollment_id],
      );
    }
    return updated;
  });
}

export async function reconcilePayment(payment, validationId) {
  if (["paid", "review"].includes(payment.status)) return { payment };

  let outcome;
  try {
    outcome = validationId
      ? await verifiedPayment(payment, validationId)
      : await queryEvidence(payment);
  } catch {
    // Network and malformed gateway responses provide no evidence of a terminal outcome.
  }

  if (!outcome || outcome.status === "pending") {
    const {
      rows: [current],
    } = await pool.query("SELECT * FROM payments WHERE id = $1", [payment.id]);
    return {
      payment: current,
      gatewayUrl: current.status === "pending" ? outcome?.gatewayUrl : null,
    };
  }
  return { payment: await applyOutcome(payment, outcome) };
}
