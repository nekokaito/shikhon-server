import express from "express";

import {
  getLessons,
  getManageLessons,
  getEnrolledLessons,
  createLesson,
  updateLesson,
  deleteLesson,
  completeLesson,
} from "../controllers/lesson.controller.js";

import { authenticate } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";
import { validateCourseId } from "../middleware/course-id.middleware.js";

const router = express.Router();

const manage = [authenticate, authorize("instructor", "admin")];

router.get("/course/:courseId", validateCourseId, getLessons);

router.get("/manage/:courseId", ...manage, validateCourseId, getManageLessons);

router.get(
  "/learn/:courseId",
  authenticate,
  authorize("student"),
  validateCourseId,
  getEnrolledLessons,
);

router.post("/course/:courseId", ...manage, createLesson);

router.put("/:id", ...manage, updateLesson);

router.patch(
  "/:id/complete",
  authenticate,
  authorize("student"),
  validateCourseId,
  completeLesson,
);

router.delete("/:id", ...manage, deleteLesson);

export default router;
