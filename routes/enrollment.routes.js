import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";
import { validateCourseId } from "../middleware/course-id.middleware.js";

import {
  getMyCourses,
  checkEnrollment,
} from "../controllers/enrollment.controller.js";

const router = Router();

router.use(authenticate, authorize("student"));

router.get("/my-courses", getMyCourses);

router.get("/check/:courseId", validateCourseId, checkEnrollment);

export default router;
