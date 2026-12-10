import multer from "multer";

// Store files temporarily in memory
const storage = multer.memoryStorage();

// Allow PDF and image files
const fileFilter = (req, file, cb) => {
  if (
    file.mimetype === "application/pdf" ||
    file.mimetype.startsWith("image/")
  ) {
    cb(null, true);
  } else {
    cb(
      new Error("Only PDF and image files are allowed"),
      false
    );
  }
};

const uploadBook = multer({
  storage,
  fileFilter,
 limits: {
  fileSize: 40 * 1024 * 1024,

  },
});

export default uploadBook;