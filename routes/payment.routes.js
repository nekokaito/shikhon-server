import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";
import { validateCourseId } from "../middleware/course-id.middleware.js";

import {
  initiatePayment,
  paymentSuccess,
  paymentFailed,
  getMyPayments,
  getAdminPayments,
} from "../controllers/payment.controller.js";

const router = Router();

router.post(
  "/initiate/:courseId",
  authenticate,
  authorize("student"),
  validateCourseId,
  initiatePayment,
);
router.get("/admin", authenticate, authorize("admin"), getAdminPayments);
router.get("/my-payments", authenticate, authorize("student"), getMyPayments);

router.post("/success", paymentSuccess);
router.post("/fail", paymentFailed);
router.post("/cancel", paymentFailed);
router.post("/ipn", paymentSuccess);

export default router;
