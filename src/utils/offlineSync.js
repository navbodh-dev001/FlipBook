
import API_BASE_URL from "../config/api";

import {
  saveOfflineCatalog,
  getOfflineBook,
  saveOfflineBook,
} from "./offlineStorage";

// ===============================
// REQUEST PERSISTENT STORAGE
// ===============================
const requestPersistentStorage = async () => {
  try {
    if (navigator.storage?.persist) {
      const isPersistent = await navigator.storage.persist();

      console.log(
        "Persistent storage:",
        isPersistent ? "Granted" : "Not granted"
      );

      return isPersistent;
    }
  } catch (error) {
    console.warn("Persistent storage request failed:", error);
  }

  return false;
};

// ===============================
// CHECK AVAILABLE STORAGE
// ===============================
const ensureStorageSpace = async (requiredBytes) => {
  if (!navigator.storage?.estimate) {
    console.warn("Storage estimate is not supported.");
    return;
  }

  const { usage = 0, quota = 0 } =
    await navigator.storage.estimate();

  const availableSpace = Math.max(0, quota - usage);

  const safetyBuffer = 5 * 1024 * 1024;

  console.log(
    "Available storage:",
    (availableSpace / (1024 * 1024)).toFixed(2),
    "MB"
  );

  if (availableSpace < requiredBytes + safetyBuffer) {
    throw new Error(
      "Not enough device storage. Please free some space."
    );
  }
};

// ===============================
// AUTOMATIC OFFLINE BOOK SYNC
// ===============================
export const syncOfflineBooks = async (onProgress = () => {}) => {
  if (!navigator.onLine) {
    throw new Error("Internet connection is not available.");
  }

  const baseURL = API_BASE_URL.replace(/\/$/, "");

  // STEP 1: Request persistent storage
  await requestPersistentStorage();

  // STEP 2: Fetch books from backend
  const booksResponse = await fetch(`${baseURL}/api/books`, {
    method: "GET",
    credentials: "include",
  });

  if (!booksResponse.ok) {
    throw new Error(
      `Unable to fetch books: ${booksResponse.status}`
    );
  }

  const payload = await booksResponse.json();

  // Backend response: { success, count, data }
  const books = Array.isArray(payload)
    ? payload
    : payload.data;

  if (!Array.isArray(books)) {
    throw new Error("Invalid books data received from server.");
  }

  // STEP 3: Save book catalog
  await saveOfflineCatalog(books);

  let downloaded = 0;
  let skipped = 0;
  let failed = 0;

  // STEP 4: Download PDFs one by one
  for (let index = 0; index < books.length; index++) {
    const book = books[index];
    const bookId = book._id || book.id;

    if (!navigator.onLine) {
      throw new Error("Internet connection lost during sync.");
    }

    if (!bookId) {
      failed++;

      onProgress({
        current: index + 1,
        total: books.length,
        downloaded,
        skipped,
        failed,
        title: book.title || "Unknown book",
        status: "failed",
      });

      continue;
    }

    try {
      // STEP 5: Check existing offline PDF
      const savedBook = await getOfflineBook(bookId);

      const sameVersion =
        savedBook?.pdf &&
        savedBook.updatedAt &&
        book.updatedAt &&
        new Date(savedBook.updatedAt).getTime() ===
          new Date(book.updatedAt).getTime();

      // Skip unchanged PDF
      if (sameVersion) {
        skipped++;

        onProgress({
          current: index + 1,
          total: books.length,
          downloaded,
          skipped,
          failed,
          title: book.title,
          status: "skipped",
        });

        continue;
      }

      // STEP 6: Download PDF
      const pdfResponse = await fetch(
        `${baseURL}/api/books/${bookId}/pdf`,
        {
          method: "GET",
          credentials: "include",
        }
      );

      if (!pdfResponse.ok) {
        throw new Error(
          `PDF download failed: ${pdfResponse.status}`
        );
      }

      const pdfBlob = await pdfResponse.blob();

      if (!pdfBlob.size) {
        throw new Error("Downloaded PDF is empty.");
      }

      // STEP 7: Validate PDF
      const signature = await pdfBlob.slice(0, 5).text();

      if (signature !== "%PDF-") {
        throw new Error("Server response is not a valid PDF.");
      }

      if (!navigator.onLine) {
        throw new Error("Internet connection lost during download.");
      }

      // STEP 8: Check available storage
      await ensureStorageSpace(pdfBlob.size);

      // STEP 9: Save PDF in IndexedDB
      await saveOfflineBook(bookId, pdfBlob, {
        title: book.title,
        category: book.category,
        className: book.className,
        subject: book.subject,
        type: book.type,
        updatedAt: book.updatedAt,
      });

      downloaded++;

      onProgress({
        current: index + 1,
        total: books.length,
        downloaded,
        skipped,
        failed,
        title: book.title,
        status: "downloaded",
      });

    } catch (error) {
  console.error(
    `Offline sync failed for ${book.title}:`,
    error
  );

  // Stop sync if device storage is insufficient
  if (error.message?.includes("Not enough device storage")) {
    throw error;
  }

  failed++;

      onProgress({
        current: index + 1,
        total: books.length,
        downloaded,
        skipped,
        failed,
        title: book.title,
        status: "failed",
      });
    }
  }

  // STEP 10: Return sync summary
  const result = {
    total: books.length,
    downloaded,
    skipped,
    failed,
  };

  console.log("Offline sync completed:", result);

  return result;
};
