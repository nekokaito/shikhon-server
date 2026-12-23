import express from "express";
import multer from "multer";

import { uploadImage } from "../controllers/upload.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 3 * 1024 * 1024,
  },
});

// Course image
router.post(
  "/image",
  authenticate,
  authorize("instructor", "admin"),
  upload.single("image"),
  uploadImage,
);

// Profile picture
router.post(
  "/avatar",
  authenticate,
  upload.single("image"),
  uploadImage,
);

export default router;
