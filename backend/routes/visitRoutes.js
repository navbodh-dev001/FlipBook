
import express from "express";
import uploadVisitImage from "../middleware/uploadVisitImage.js";

import {
  createVisit,
  getVisits,
  getVisitById,
  updateVisit,
  deleteVisit,
} from "../controllers/visitController.js";

const router = express.Router();

// CREATE VISIT - SELFIE IMAGE
router.post(
  "/create",
  uploadVisitImage.single("photo"),
  createVisit
);

// GET ALL VISITS
router.get("/", getVisits);

// GET SINGLE VISIT
router.get("/:id", getVisitById);

// UPDATE VISIT
router.put("/:id", updateVisit);

// DELETE VISIT
router.delete("/:id", deleteVisit);

export default router;
