import express from "express";

import {
  getCourses,
  getCourse,
  getMyCourses,
  createCourse,
  updateCourse,
  deleteCourse,
} from "../controllers/course.controller.js";

import { authenticate } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";

const router = express.Router();

const manage = [authenticate, authorize("instructor", "admin")];

router.get("/", getCourses);

router.get("/my-courses", ...manage, getMyCourses);

router.get("/:id", getCourse);

router.post("/", authenticate, ...manage, createCourse);

router.put("/:id", authenticate, ...manage, updateCourse);

router.delete("/:id", ...manage, deleteCourse);

export default router;
