
import express from "express";

import {
  getBooks,
  streamBookPdf,
  uploadBooks,
  updateBooks,
  deleteBooks,
} from "../controllers/bookController.js";

import {
  login,
  agentsignup,
  getAgents,
  agentupdate,
  deleteAgent,
} from "../controllers/SignupController.js";

import uploadBook from "../middleware/uploadBook.js";

import {
  protect,
  authorizeRoles,
} from "../middleware/authMiddleware.js";

const router = express.Router();

// =========================
// UPLOAD BOOK - ADMIN ONLY
// =========================
router.post(
  "/upload",
  protect,
  authorizeRoles("admin"),
  uploadBook.fields([
    { name: "file", maxCount: 1 },
    { name: "img", maxCount: 1 },
  ]),
  uploadBooks
);

// =========================
// GET ALL BOOKS
// =========================
router.get("/", getBooks);

// =========================
// STREAM BOOK PDF
// ADMIN + AGENT
// =========================
router.get(
  "/:id/pdf",
  protect,
  streamBookPdf
);

// =========================
// UPDATE BOOK - ADMIN ONLY
// =========================
router.put(
  "/:id",
  protect,
  authorizeRoles("admin"),
  uploadBook.fields([
    { name: "file", maxCount: 1 },
    { name: "img", maxCount: 1 },
  ]),
  updateBooks
);

// =========================
// DELETE BOOK - ADMIN ONLY
// =========================
router.delete(
  "/:id",
  protect,
  authorizeRoles("admin"),
  deleteBooks
);

// =========================
// AGENT AUTH
// =========================
router.post(
  "/agentsignup",
  protect,
  authorizeRoles("admin"),
  agentsignup
);

router.post("/login", login);

router.get(
  "/agents",
  protect,
  authorizeRoles("admin"),
  getAgents
);

router.put(
  "/agents/:id",
  protect,
  authorizeRoles("admin"),
  agentupdate
);

router.delete(
  "/agents/:id",
  protect,
  authorizeRoles("admin"),
  deleteAgent
);

export default router;
