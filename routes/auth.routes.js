import express from "express";

import {
  register,
  login,
  getCurrentUser,
  googleLogin,
  changePassword,
  updateProfile,
} from "../controllers/auth.controller.js";

import { authenticate } from "../middleware/auth.middleware.js";

const router = express.Router();

router.post("/register", register);
router.post("/login", login);
router.get("/me", authenticate, getCurrentUser);
router.put("/me", authenticate, updateProfile);
router.post("/google", googleLogin);
router.put("/change-password", authenticate, changePassword);

export default router;
