import express from "express";

import {
  getCourses,
  getCourse,
  getAdminCourses,
  getAdminCourse,
  updateAdminCourseStatus,
  getMyCourses,
  createCourse,
  updateCourse,
  deleteCourse,
} from "../controllers/course.controller.js";

import { authenticate } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";
import { validateCourseId } from "../middleware/course-id.middleware.js";

const router = express.Router();

const manage = [authenticate, authorize("instructor", "admin")];
const admin = [authenticate, authorize("admin")];

router.get("/", getCourses);

router.get("/my-courses", ...manage, getMyCourses);

router.get("/admin", ...admin, getAdminCourses);
router.get("/admin/:id", ...admin, validateCourseId, getAdminCourse);
router.patch(
  "/admin/:id/status",
  ...admin,
  validateCourseId,
  updateAdminCourseStatus,
);

router.get("/:id", validateCourseId, getCourse);

router.post("/", ...manage, createCourse);

router.put("/:id", ...manage, updateCourse);

router.delete("/:id", ...manage, deleteCourse);

export default router;
