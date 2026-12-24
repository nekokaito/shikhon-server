import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";
import {
  getAdminOverview,
  getInstructorOverview,
  getStudentOverview,
} from "../controllers/dashboard.controller.js";

const router = Router();

router.use(authenticate);
router.get("/admin", authorize("admin"), getAdminOverview);
router.get("/instructor", authorize("instructor"), getInstructorOverview);
router.get("/student", authorize("student"), getStudentOverview);

export default router;
