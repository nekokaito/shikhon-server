import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";
import { validateCourseId } from "../middleware/course-id.middleware.js";

import {
  initiatePayment,
  paymentCallback,
  getPaymentStatus,
  checkPayment,
  getMyPayments,
  getAdminPayments,
} from "../controllers/payment.controller.js";

const router = Router();
const student = [authenticate, authorize("student")];

router.post(
  "/initiate/:courseId",
  ...student,
  validateCourseId,
  initiatePayment,
);
router.get("/admin", authenticate, authorize("admin"), getAdminPayments);
router.get("/my-payments", ...student, getMyPayments);
router.get("/status/:courseId", ...student, validateCourseId, getPaymentStatus);
router.post("/check/:id", ...student, validateCourseId, checkPayment);

router.post("/success", paymentCallback);
router.post("/fail", paymentCallback);
router.post("/cancel", paymentCallback);
router.post("/ipn", paymentCallback);

export default router;
