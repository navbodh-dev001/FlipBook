
const DB_NAME = "FlipBookOfflineDB";
const DB_VERSION = 4                                                                                                                     ;

const BOOKS_STORE = "books";
const CATALOG_STORE = "catalog";
const AUTH_STORE = "offlineAuth";

const OFFLINE_VALIDITY_DAYS = 7;
const PBKDF2_ITERATIONS = 310000;

// ===============================
// OPEN INDEXED DB
// ===============================
const openDB = () => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains(BOOKS_STORE)) {
        db.createObjectStore(BOOKS_STORE, { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains(CATALOG_STORE)) {
        db.createObjectStore(CATALOG_STORE, { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains(AUTH_STORE)) {
        db.createObjectStore(AUTH_STORE, { keyPath: "id" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

   
const derivePasswordHash = async (password, salt) => {
  if (!window.crypto?.subtle) {
    throw new Error("Secure browser connection required for offline login.");
  }

  const encoder = new TextEncoder();

  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: new Uint8Array(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );

  return Array.from(new Uint8Array(derivedBits));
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
      reject(transaction.error || new Error("Offline catalog save aborted."));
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
      db.close();
      reject(transaction.error);
    };

    transaction.onabort = () => {
      db.close();
      reject(transaction.error || new Error("Offline PDF save aborted."));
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
export const saveOfflineAuth = async ({ role, username, password }) => {
  if (!role || !username || !password) {
    throw new Error("Offline login details are incomplete.");
  }

  const normalizedUsername = username.trim().toLowerCase();

  const salt = crypto.getRandomValues(new Uint8Array(16));

  const passwordHash = await derivePasswordHash(password, salt);

  const activatedAt = new Date();
  const expiresAt = new Date(
    activatedAt.getTime() +
    OFFLINE_VALIDITY_DAYS * 24 * 60 * 60 * 1000
  );

  const authData = {
    id: `${role}_${normalizedUsername}`,
    role,
    username: normalizedUsername,
    salt: Array.from(salt),
    passwordHash,
    activatedAt: activatedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
  };

  const db = await openDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(AUTH_STORE, "readwrite");

    transaction.objectStore(AUTH_STORE).put(authData);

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
      reject(transaction.error || new Error("Offline authorization save failed."));
    };
  });
};

// ===============================
// GET OFFLINE AUTHORIZATION
// ===============================
export const getOfflineAuth = async (role, username) => {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const id = `${role}_${username.trim().toLowerCase()}`;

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

// ===============================
// VERIFY OFFLINE LOGIN
// ===============================
export const verifyOfflineAuth = async (role, username, password) => {
  try {
    const auth = await getOfflineAuth(role, username);

    if (!auth) {
      return {
        success: false,
        message: "No previous online login found on this device.",
      };
    }

    if (new Date(auth.expiresAt).getTime() <= Date.now()) {
      return {
        success: false,
        message: "Offline login expired. Please connect to internet and login again.",
      };
    }

    const enteredHash = await derivePasswordHash(
      password,
      auth.salt
    );

    if (enteredHash.length !== auth.passwordHash.length) {
      return {
        success: false,
        message: "Invalid username or password.",
      };
    }

    let difference = 0;

    for (let i = 0; i < enteredHash.length; i++) {
      difference |= enteredHash[i] ^ auth.passwordHash[i];
    }

    if (difference !== 0) {
      return {
        success: false,
        message: "Invalid username or password.",
      };
    }

    return {
      success: true,
      role: auth.role,
      username: auth.username,
    };
  } catch (error) {
    console.error("Offline login verification error:", error);

    return {
      success: false,
      message: "Offline login could not be verified.",
    };
  }
};
