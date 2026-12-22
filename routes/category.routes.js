import express from "express";

import {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} from "../controllers/category.controller.js";

import { authenticate } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";

const router = express.Router();

router.get("/", getCategories);

router.post("/", authenticate, authorize("admin"), createCategory);

router.put("/:id", authenticate, authorize("admin"), updateCategory);

router.delete("/:id", authenticate, authorize("admin"), deleteCategory);

export default router;
