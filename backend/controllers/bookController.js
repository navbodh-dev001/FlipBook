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
    const books = await Book.find().lean();

    const formattedBooks = books.map((book) => {
      const data = { ...book };

      if (data.fileUrl?.startsWith("flipbook/")) {
        data.fileUrl = "";
      }

      if (data.coverImage?.startsWith("flipbook-covers/")) {
        data.coverImage = "";
      }

      return data;
    });

    res.status(200).json({
      success: true,
      data: formattedBooks,
    });
  } catch (err) {
    console.error("GET BOOKS ERROR:", err);

    res.status(500).json({
      success: false,
      message: "Unable to fetch books",
    });
  }
};

// =========================
// STREAM BOOK COVER FROM S3
// =========================

export const streamBookCover = async (req, res) => {
  try {
    const book = await Book.findById(req.params.id);

    if (!book) {
      return res.status(404).json({
        success: false,
        message: "Book not found",
      });
    }

    const coverKey = book.coverImage;

    if (!coverKey?.startsWith("flipbook-covers/")) {
      return res.status(404).json({
        success: false,
        message: "Book cover not found",
      });
    }

    const s3Response = await s3.send(
      new GetObjectCommand({
        Bucket: BUCKET_NAME,
        Key: coverKey,
      })
    );

    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "private, max-age=86400");

    if (s3Response.ContentLength !== undefined) {
      res.setHeader("Content-Length", s3Response.ContentLength);
    }

    s3Response.Body.on("error", (error) => {
      console.error("COVER STREAM ERROR:", error);

      if (!res.headersSent) {
        res.status(500).end("Unable to stream cover");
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
    console.error("COVER STREAM ERROR:", err);

    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        message: "Unable to load book cover",
      });
    }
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
  let uploadedCoverKey = "";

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
    const coverFile = req.files?.img?.[0];

    if (!pdfFile) {
      return res.status(400).json({
        success: false,
        message: "Please upload a PDF file",
      });
    }

    if (!coverFile) {
      return res.status(400).json({
        success: false,
        message: "PDF thumbnail is missing",
      });
    }

    const safeFileName = pdfFile.originalname.replace(
      /[^a-zA-Z0-9._-]/g,
      "-"
    );

    uploadedKey =
      `flipbook/${Date.now()}-${randomUUID()}-${safeFileName}`;

    await s3.send(
      new PutObjectCommand({
        Bucket: BUCKET_NAME,
        Key: uploadedKey,
        Body: pdfFile.buffer,
        ContentType: "application/pdf",
      })
    );

    uploadedCoverKey =
      `flipbook-covers/${Date.now()}-${randomUUID()}.jpg`;

    await s3.send(
      new PutObjectCommand({
        Bucket: BUCKET_NAME,
        Key: uploadedCoverKey,
        Body: coverFile.buffer,
        ContentType: "image/jpeg",
      })
    );

    const newBook = new Book({
      title,
      description,
      category,
      className,
      subject,
      type,
      fileUrl: uploadedKey,
      coverImage: uploadedCoverKey,
      img: "",
    });

    const saved = await newBook.save();

    const responseBook = saved.toObject();

    responseBook.fileUrl = "";
    responseBook.coverImage = "";

    return res.status(201).json({
      success: true,
      message: "Book uploaded successfully",
      data: responseBook,
    });

  } catch (err) {
    console.error("UPLOAD BOOK ERROR:", err);

    for (const key of [uploadedKey, uploadedCoverKey]) {
      if (key) {
        try {
          await s3.send(
            new DeleteObjectCommand({
              Bucket: BUCKET_NAME,
              Key: key,
            })
          );
        } catch (deleteError) {
          console.error("S3 CLEANUP ERROR:", deleteError);
        }
      }
    }

    return res.status(500).json({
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
  let newCoverKey = "";
  let databaseUpdated = false;

  try {
    const { id } = req.params;

    const existingBook = await Book.findById(id);

    if (!existingBook) {
      return res.status(404).json({
        success: false,
        message: "Book not found",
      });
    }

    const oldFileUrl = existingBook.fileUrl;
    const oldCoverImage = existingBook.coverImage;

    const updateData = {
      title: req.body.title,
      description: req.body.description,
      category: req.body.category,
      className: req.body.className,
      subject: req.body.subject,
      type: req.body.type,
    };

    const pdfFile = req.files?.file?.[0];
    const coverFile = req.files?.img?.[0];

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

    if (coverFile) {
      newCoverKey =
        `flipbook-covers/${Date.now()}-${randomUUID()}.jpg`;

      await s3.send(
        new PutObjectCommand({
          Bucket: BUCKET_NAME,
          Key: newCoverKey,
          Body: coverFile.buffer,
          ContentType: "image/jpeg",
        })
      );

      updateData.coverImage = newCoverKey;
    } else if (pdfFile) {
      // Do not keep an old cover for a newly replaced PDF
      updateData.coverImage = "";
    }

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

    // Delete old PDF only after successful database update
    if (pdfFile && oldFileUrl?.startsWith("flipbook/")) {
      try {
        await s3.send(
          new DeleteObjectCommand({
            Bucket: BUCKET_NAME,
            Key: oldFileUrl,
          })
        );
      } catch (error) {
        console.error("OLD PDF DELETE ERROR:", error);
      }
    }

    // Delete old cover only after successful database update
    if (
      (pdfFile || coverFile) &&
      oldCoverImage?.startsWith("flipbook-covers/")
    ) {
      try {
        await s3.send(
          new DeleteObjectCommand({
            Bucket: BUCKET_NAME,
            Key: oldCoverImage,
          })
        );
      } catch (error) {
        console.error("OLD COVER DELETE ERROR:", error);
      }
    }

    const responseBook = updated.toObject();

    if (responseBook.fileUrl?.startsWith("flipbook/")) {
      responseBook.fileUrl = "";
    }

    if (responseBook.coverImage?.startsWith("flipbook-covers/")) {
      responseBook.coverImage = "";
    }

    return res.status(200).json({
      success: true,
      message: "Book updated successfully",
      data: responseBook,
    });

  } catch (err) {
    console.error("UPDATE BOOK ERROR:", err);

    if (!databaseUpdated) {
      for (const key of [newUploadedKey, newCoverKey]) {
        if (key) {
          try {
            await s3.send(
              new DeleteObjectCommand({
                Bucket: BUCKET_NAME,
                Key: key,
              })
            );
          } catch (deleteError) {
            console.error("NEW FILE CLEANUP ERROR:", deleteError);
          }
        }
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

    const keys = [
      book.fileUrl?.startsWith("flipbook/")
        ? book.fileUrl
        : "",
      book.coverImage?.startsWith("flipbook-covers/")
        ? book.coverImage
        : "",
    ].filter(Boolean);

    for (const key of keys) {
      await s3.send(
        new DeleteObjectCommand({
          Bucket: BUCKET_NAME,
          Key: key,
        })
      );
    }

    await Book.findByIdAndDelete(id);

    return res.status(200).json({
      success: true,
      message: "Book deleted successfully",
    });

  } catch (err) {
    console.error("DELETE BOOK ERROR:", err);

    return res.status(500).json({
      success: false,
      message: "Unable to delete book",
    });
  }
};