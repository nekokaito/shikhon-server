import express from "express";

import {
  getServerHealth,
  getDatabaseHealth,
} from "../controllers/health.controller.js";

const router = express.Router();

router.get("/", getServerHealth);
router.get("/database", getDatabaseHealth);

export default router;
