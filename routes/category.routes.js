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

const adminOnly = [authenticate, authorize("admin")];

router.get("/", getCategories);

router.post("/", ...adminOnly, createCategory);

router.put("/:id", ...adminOnly, updateCategory);

router.delete("/:id", ...adminOnly, deleteCategory);

export default router;
