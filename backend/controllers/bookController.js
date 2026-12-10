import Book from "../models/Book.js";
import s3 from "../config/s3.js";

import {
  GetObjectCommand,
  PutObjectCommand,
    DeleteObjectCommand,
} from "@aws-sdk/client-s3";

import { randomUUID } from "crypto";

const BUCKET_NAME = "flipbook-storage-067510703871-ap-south-1-an";

// Generate temporary PDF URL for private S3 files

// =========================
// GET ALL BOOKS
// =========================

export const getBooks = async (req, res) => {
  try {
    const books = await Book.find();

    const formattedBooks = books.map((book) => {
      const data = book.toObject();

      // Do not expose S3 object keys in frontend
      if (data.fileUrl?.startsWith("flipbook/")) {
        data.fileUrl = "";
      }

      return data;
    });

    res.status(200).json({
      success: true,
      data: formattedBooks,
    });

  } catch (err) {
    console.error("GET BOOKS ERROR:", err.message);

    res.status(500).json({
      success: false,
      message: "Unable to fetch books",
    });
  }
};



// =========================
// STREAM PDF FROM AWS S3
// =========================
export const streamBookPdf = async (req, res) => {
  try {
    const { id } = req.params;

    const book = await Book.findById(id);

    if (!book) {
      return res.status(404).json({
        success: false,
        message: "Book not found",
      });
    }

    const fileUrl = book.fileUrl;

    if (!fileUrl || !fileUrl.startsWith("flipbook/")) {
      return res.status(404).json({
        success: false,
        message: "S3 PDF not found",
      });
    }

    const command = new GetObjectCommand({
      Bucket: BUCKET_NAME,
      Key: fileUrl,
      ...(req.headers.range
        ? { Range: req.headers.range }
        : {}),
    });

    const s3Response = await s3.send(command);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Content-Disposition", "inline");

    if (s3Response.ContentLength !== undefined) {
      res.setHeader("Content-Length", s3Response.ContentLength);
    }

    if (s3Response.ContentRange) {
      res.setHeader("Content-Range", s3Response.ContentRange);
    }

    res.status(s3Response.ContentRange ? 206 : 200);

  s3Response.Body.on("error", (error) => {
  console.error("S3 STREAM ERROR:", error);

  if (!res.headersSent) {
    res.status(500).end("Unable to stream PDF");
  } else {
    res.destroy(error);
  }
});

s3Response.Body.pipe(res);

res.on("close", () => {
  if (!res.writableEnded) {
    s3Response.Body.destroy();
  }
});

  } catch (err) {
    console.error("PDF STREAM ERROR:", err);

    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        message: "Unable to stream PDF",
      });
    }
  }
};


// =========================
// CREATE BOOK - UPLOAD PDF TO S3
// =========================

export const uploadBooks = async (req, res) => {
  let uploadedKey = "";

  try {
    const {
      title,
      description,
      category,
      className,
      subject,
      type,
    } = req.body;

    const pdfFile = req.files?.file?.[0];

    if (!pdfFile) {
      return res.status(400).json({
        success: false,
        message: "Please upload a PDF file",
      });
    }

    // Unique S3 object key
    const safeFileName = pdfFile.originalname.replace(
      /[^a-zA-Z0-9._-]/g,
      "-"
    );

    uploadedKey = `flipbook/${Date.now()}-${randomUUID()}-${safeFileName}`;

    // Upload PDF to private S3 bucket
    await s3.send(
      new PutObjectCommand({
        Bucket: BUCKET_NAME,
        Key: uploadedKey,
        Body: pdfFile.buffer,
        ContentType: "application/pdf",
      })
    );

    // Save S3 object key in MongoDB
    const newBook = new Book({
      title,
      description,
      category,
      className,
      subject,
      type,
      fileUrl: uploadedKey,
      img: "",
    });
const saved = await newBook.save();

// Hide S3 object key from frontend response
const responseBook = saved.toObject();

if (responseBook.fileUrl?.startsWith("flipbook/")) {
  responseBook.fileUrl = "";
}

return res.status(201).json({
  success: true,
  message: "Book uploaded successfully",
  data: responseBook,
});

  } catch (err) {
    console.error("UPLOAD BOOK ERROR:", err);

    // Remove uploaded S3 object if database save fails
    if (uploadedKey) {
      try {

        await s3.send(
          new DeleteObjectCommand({
            Bucket: BUCKET_NAME,
            Key: uploadedKey,
          })
        );
      } catch (deleteError) {
        console.error("S3 CLEANUP ERROR:", deleteError);
      }
    }

    res.status(500).json({
      success: false,
      message: "Unable to upload book",
    });
  }
};


// =========================
// UPDATE BOOK
// =========================
export const updateBooks = async (req, res) => {

  let newUploadedKey = "";
  let databaseUpdated = false;

  try {
    const { id } = req.params;

    // Check existing book
    const existingBook = await Book.findById(id);

    if (!existingBook) {
      return res.status(404).json({
        success: false,
        message: "Book not found",
      });
    }

    const oldFileUrl = existingBook.fileUrl;

    const updateData = {
      title: req.body.title,
      description: req.body.description,
      category: req.body.category,
      className: req.body.className,
      subject: req.body.subject,
      type: req.body.type,
    };

    // Upload new PDF only if selected
    const pdfFile = req.files?.file?.[0];

    if (pdfFile) {
      const safeFileName = pdfFile.originalname.replace(
        /[^a-zA-Z0-9._-]/g,
        "-"
      );

      newUploadedKey =
        `flipbook/${Date.now()}-${randomUUID()}-${safeFileName}`;

      await s3.send(
        new PutObjectCommand({
          Bucket: BUCKET_NAME,
          Key: newUploadedKey,
          Body: pdfFile.buffer,
          ContentType: "application/pdf",
        })
      );

      updateData.fileUrl = newUploadedKey;
    }

    // Save changes in MongoDB
    const updated = await Book.findByIdAndUpdate(
      id,
      updateData,
      {
        new: true,
        runValidators: true,
      }
    );

    if (!updated) {
      throw new Error("Book update failed");
    }
    databaseUpdated = true;

    // Delete old S3 PDF only after database update succeeds
    if (
      newUploadedKey &&
      oldFileUrl?.startsWith("flipbook/")
    ) {
      try {
        await s3.send(
          new DeleteObjectCommand({
            Bucket: BUCKET_NAME,
            Key: oldFileUrl,
          })
        );
      } catch (deleteError) {
        console.error("OLD PDF DELETE ERROR:", deleteError);
      }
    }

    // Do not expose S3 object key in response
    const responseBook = updated.toObject();

    if (responseBook.fileUrl?.startsWith("flipbook/")) {
      responseBook.fileUrl = "";
    }

    return res.status(200).json({
      success: true,
      message: "Book updated successfully",
      data: responseBook,
    });

  } catch (err) {
    console.error("UPDATE BOOK ERROR:", err);

    // Cleanup only the newly uploaded PDF
  if (newUploadedKey && !databaseUpdated) {
      try {
        await s3.send(
          new DeleteObjectCommand({
            Bucket: BUCKET_NAME,
            Key: newUploadedKey,
          })
        );
      } catch (deleteError) {
        console.error("NEW PDF CLEANUP ERROR:", deleteError);
      }
    }

    return res.status(500).json({
      success: false,
      message: "Unable to update book",
    });
  }
};

export const deleteBooks = async (req, res) => {
  try {
    const { id } = req.params;

    const book = await Book.findById(id);

    if (!book) {
      return res.status(404).json({
        success: false,
        message: "Book not found",
      });
    }

    // Delete PDF from S3 if it is an S3 object
    if (book.fileUrl?.startsWith("flipbook/")) {
      await s3.send(
        new DeleteObjectCommand({
          Bucket: BUCKET_NAME,
          Key: book.fileUrl,
        })
      );
    }

    // Delete MongoDB record
    await Book.findByIdAndDelete(id);

    res.status(200).json({
      success: true,
      message: "Book deleted successfully",
    });

  } catch (err) {
    console.error("DELETE BOOK ERROR:", err);

    res.status(500).json({
      success: false,
      message: "Unable to delete book",
    });
  }
};