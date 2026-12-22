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

const manage = [authenticate, authorize("admin")];

router.get("/", getCategories);

router.post("/", ...manage, createCategory);

router.put("/:id", ...manage, updateCategory);

router.delete("/:id", ...manage, deleteCategory);

export default router;
