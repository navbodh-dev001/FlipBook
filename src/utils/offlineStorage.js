
const DB_NAME = "FlipBookOfflineDB";
const DB_VERSION = 3;

const BOOKS_STORE = "books";
const CATALOG_STORE = "catalog";
const AUTH_STORE = "offlineAuth";

// ===============================
// OPEN INDEXED DB
// ===============================
const openDB = () => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      // Store actual PDF files
      if (!db.objectStoreNames.contains(BOOKS_STORE)) {
        db.createObjectStore(BOOKS_STORE, {
          keyPath: "id",
        });
      }

      // Store book details and categories
      if (!db.objectStoreNames.contains(CATALOG_STORE)) {
        db.createObjectStore(CATALOG_STORE, {
          keyPath: "id",
        });
      }

      // Store offline login authorization
      if (!db.objectStoreNames.contains(AUTH_STORE)) {
        db.createObjectStore(AUTH_STORE, {
          keyPath: "id",
        });
      }
    };

    request.onsuccess = () => resolve(request.result);

    request.onerror = () => reject(request.error);
  });
};

// ===============================
// SAVE OFFLINE CATALOG
// ===============================
export const saveOfflineCatalog = async (books = []) => {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(CATALOG_STORE, "readwrite");
    const store = transaction.objectStore(CATALOG_STORE);

    store.clear();

    books.forEach((book) => {
      const bookId = book._id || book.id;

      if (bookId) {
        store.put({
          ...book,
          id: String(bookId),
        });
      }
    });

    transaction.oncomplete = () => {
      db.close();
      resolve(true);
    };

    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };

    transaction.onabort = () => {
      db.close();
      reject(
        transaction.error ||
        new Error("Offline catalog save was aborted.")
      );
    };
  });
};

// ===============================
// GET OFFLINE CATALOG
// ===============================
export const getOfflineCatalog = async () => {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(CATALOG_STORE, "readonly");
    const request = transaction.objectStore(CATALOG_STORE).getAll();

    request.onsuccess = () => {
      db.close();
      resolve(request.result || []);
    };

    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
};

// ===============================
// SAVE OFFLINE PDF
// ===============================
export const saveOfflineBook = async (bookId, pdfBlob, bookInfo = {}) => {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(BOOKS_STORE, "readwrite");

    transaction.objectStore(BOOKS_STORE).put({
      ...bookInfo,
      id: String(bookId),
      pdf: pdfBlob,
      savedAt: new Date().toISOString(),
    });

    transaction.oncomplete = () => {
      db.close();
      resolve(true);
    };

    transaction.onerror = () => {
      const error = transaction.error;
      db.close();
      reject(error);
    };

    transaction.onabort = () => {
      const error = transaction.error;
      db.close();
      reject(error || new Error("Offline PDF save was aborted."));
    };
  });
};

// ===============================
// GET ONE OFFLINE PDF
// ===============================
export const getOfflineBook = async (bookId) => {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(BOOKS_STORE, "readonly");
    const request = transaction.objectStore(BOOKS_STORE).get(String(bookId));

    request.onsuccess = () => {
      db.close();
      resolve(request.result || null);
    };

    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
};

// ===============================
// GET ALL OFFLINE PDFs
// ===============================
export const getAllOfflineBooks = async () => {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(BOOKS_STORE, "readonly");
    const request = transaction.objectStore(BOOKS_STORE).getAll();

    request.onsuccess = () => {
      db.close();
      resolve(request.result || []);
    };

    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
};

// ===============================
// DELETE ONE OFFLINE PDF
// ===============================
export const deleteOfflineBook = async (bookId) => {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(BOOKS_STORE, "readwrite");

    transaction.objectStore(BOOKS_STORE).delete(String(bookId));

    transaction.oncomplete = () => {
      db.close();
      resolve(true);
    };

    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };

    transaction.onabort = () => {
      db.close();
      reject(transaction.error || new Error("Offline PDF deletion aborted."));
    };
  });
};

// ===============================
// SAVE OFFLINE AUTHORIZATION
// ===============================
export const saveOfflineAuth = async (authData) => {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(AUTH_STORE, "readwrite");

    transaction.objectStore(AUTH_STORE).put({
      ...authData,
      id: `${authData.role}_${authData.username.toLowerCase()}`,
      activatedAt: new Date().toISOString(),
    });

    transaction.oncomplete = () => {
      db.close();
      resolve(true);
    };

    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };

    transaction.onabort = () => {
      db.close();
      reject(transaction.error);
    };
  });
};

// ===============================
// GET OFFLINE AUTHORIZATION
// ===============================
export const getOfflineAuth = async (role, username) => {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const id = `${role}_${username.toLowerCase()}`;
    const transaction = db.transaction(AUTH_STORE, "readonly");
    const request = transaction.objectStore(AUTH_STORE).get(id);

    request.onsuccess = () => {
      db.close();
      resolve(request.result || null);
    };

    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
};
