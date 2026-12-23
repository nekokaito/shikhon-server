import express from "express";

import {
  getCurrentUser,
  updateProfile,
  getUsers,
  updateUserRole,
  updateUserStatus,
} from "../controllers/user.controller.js";

import { authenticate } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";

const router = express.Router();

router.get("/me", authenticate, getCurrentUser);
router.put("/me", authenticate, updateProfile);

const adminOnly = [authenticate, authorize("admin")];

router.get("/", ...adminOnly, getUsers);
router.patch("/:id/role", ...adminOnly, updateUserRole);
router.patch("/:id/status", ...adminOnly, updateUserStatus);

export default router;
