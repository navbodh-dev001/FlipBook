
import API_BASE_URL from "../../config/api";
import React, { useEffect, useState, useRef } from "react";
import useApiLoader from "../../hook/useApiLoader";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

import {
  getOfflineCatalog,
  saveOfflineCatalog,
  getOfflineBook,
} from "../../utils/offlineStorage";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

// ===================== PDF COVER =====================
function PdfCover({ bookId, title }) {
  const imageRef = useRef(null);

  const [cover, setCover] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let loadingTask = null;
    let controller = null;
    let objectUrl = "";

    const loadCover = async () => {
      try {
        // OFFLINE: Render from saved PDF
        if (!navigator.onLine) {
          const savedBook = await getOfflineBook(bookId);

          if (!savedBook?.pdf || cancelled) {
            throw new Error("Offline PDF not available");
          }

          loadingTask = pdfjsLib.getDocument({
            data: new Uint8Array(
              await savedBook.pdf.arrayBuffer()
            ),
          });


          const pdf = await loadingTask.promise;

          if (cancelled) return;

          const page = await pdf.getPage(1);
          const viewport = page.getViewport({ scale: 0.5 });

          const canvas = document.createElement("canvas");
          const context = canvas.getContext("2d");

          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);

          await page.render({
            canvasContext: context,
            viewport,
          }).promise;

          if (!cancelled) {
            setCover(canvas.toDataURL("image/jpeg", 0.75));
          }

          page.cleanup();
          canvas.width = 0;
          canvas.height = 0;

          return;
        }

        // ONLINE: Only thumbnail request
        controller = new AbortController();

        const response = await fetch(
          `${API_BASE_URL}/api/books/${bookId}/cover`,
          {
            credentials: "include",
            signal: controller.signal,
          }
        );

        if (!response.ok) {
          throw new Error("Thumbnail not available");
        }

        const blob = await response.blob();

        if (cancelled) return;

        objectUrl = URL.createObjectURL(blob);
        setCover(objectUrl);

      } catch (error) {
        if (!cancelled && error.name !== "AbortError") {
          console.error("Cover loading error:", error);
          setFailed(true);
        }
      } finally {
        if (loadingTask) {
          await loadingTask.destroy();
          loadingTask = null;
        }
      }
    };

    if (!bookId) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          observer.disconnect();
          loadCover();
        }
      },
      {
        rootMargin: "300px",
      }
    );

    if (imageRef.current) {
      observer.observe(imageRef.current);
    }

    return () => {
      cancelled = true;
      observer.disconnect();

      if (controller) {
        controller.abort();
      }

      if (loadingTask) {
        loadingTask.destroy();
      }

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [bookId]);

  return (
    <img
      ref={imageRef}
      src={!failed && cover ? cover : "/book1.jpg"}
      alt={title}
      loading="lazy"
      className="w-full h-full object-cover"
    />
  );
}

// ===================== BOOKS COMPONENT =====================
const Books = () => {
  const { execute } = useApiLoader();

  const [books, setBooks] = useState([]);
  const [filteredBooks, setFilteredBooks] = useState([]);

  // FILTER STATES
  const [category, setCategory] = useState("");
  const [selectedBook, setSelectedBook] = useState("");
  const [className, setClassName] = useState("");
  const [type, setType] = useState("");
  const [subject, setSubject] = useState("");


  const getBookClasses = (book) => {
  if (Array.isArray(book.classNames) && book.classNames.length > 0) {
    return book.classNames;
  }

  if (typeof book.className === "string") {
    return book.className.split(",").map((c) => c.trim()).filter(Boolean);
  }

  return [];
};
  // SUBJECT LIST
const subjects = [
  ...new Set(
    books
      .filter((book) =>
        (category === "" ||
          book.category?.trim().toLowerCase() ===
            category.trim().toLowerCase()) &&

        (selectedBook === "" ||
          book.title?.trim().toLowerCase() ===
            selectedBook.trim().toLowerCase()) &&

        (className === "" ||
          getBookClasses(book).some(
            (c) =>
              c.trim().toLowerCase() ===
              className.trim().toLowerCase()
          )) &&

        (type === "" ||
          book.type?.trim().toLowerCase() ===
            type.trim().toLowerCase())
      )
      .map((book) => book.subject?.trim())
      .filter(Boolean)
  ),
];
  // BOOKS BY CATEGORY
  const booksByCategory = {
    Navbodh: ["Buddy", "Little Lamp"],
    Gyanbodh: ["Deep Dives", "Learning Bee"],
  };

  // ================= FETCH BOOKS =================
  useEffect(() => {
    let cancelled = false;

    const fetchBooks = async () => {
      try {
        let bookList = [];

        if (navigator.onLine) {
          const res = await execute(() =>
            fetch(`${API_BASE_URL}/api/books`, {
              credentials: "include",
            })
          );

          if (!res.ok) {
            throw new Error(`API Error: ${res.status}`);
          }

          const data = await res.json();

          bookList = Array.isArray(data.data)
            ? data.data
            : [];

          await saveOfflineCatalog(bookList);
        } else {
          bookList = await getOfflineCatalog();
        }

        if (!Array.isArray(bookList)) {
          bookList = [];
        }

        if (!cancelled) {
          setBooks(bookList);
          setFilteredBooks(bookList);
        }
      } catch (error) {
        console.error("Books loading error:", error);

        try {
          const offlineBooks = await getOfflineCatalog();

          if (!cancelled) {
            const safeBooks = Array.isArray(offlineBooks)
              ? offlineBooks
              : [];

            setBooks(safeBooks);
            setFilteredBooks(safeBooks);
          }
        } catch (offlineError) {
          console.error("Offline catalog error:", offlineError);

          if (!cancelled) {
            setBooks([]);
            setFilteredBooks([]);
          }
        }
      }
    };

    fetchBooks();

    return () => {
      cancelled = true;
    };
  }, [execute]);

  // ================= SEARCH FILTER =================
const handleSearch = () => {
  const result = books.filter((book) => {
    return (
      (category === "" ||
        book.category?.trim().toLowerCase() ===
          category.trim().toLowerCase()) &&

      (selectedBook === "" ||
        book.title?.trim().toLowerCase() ===
          selectedBook.trim().toLowerCase()) &&

      (className === "" ||
        getBookClasses(book).some(
          (c) =>
            c.trim().toLowerCase() ===
            className.trim().toLowerCase()
        )) &&

      (type === "" ||
        book.type?.trim().toLowerCase() ===
          type.trim().toLowerCase()) &&

      (subject === "" ||
        book.subject?.trim().toLowerCase() ===
          subject.trim().toLowerCase())
    );
  });

  setFilteredBooks(result);
};

  // ================= RESET FILTERS =================
  const handleReset = () => {
    setCategory("");
    setSelectedBook("");
    setClassName("");
    setType("");
    setSubject("");
    setFilteredBooks(books);
  };

  // ================= UI =================
  return (
    <div className="min-h-screen mt-[40%] lg:mt-[4%] sm:mt-[5%] bg-[#EFE6DD] px-4 py-10">

      {/* TITLE */}
      <div className="text-center mb-8">
        <h1 className="text-4xl font-bold text-[#572C10]">
          Explore Books
        </h1>
      </div>

      {/* FILTER CARD */}
      <div className="max-w-6xl mx-auto bg-white/70 backdrop-blur-xl p-6 rounded-3xl shadow-xl">

        {/* FILTER GRID */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4">

          {/* CATEGORY */}
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setSelectedBook("");
            }}
            className="border px-4 py-3 rounded-xl"
          >
            <option value="">Category</option>
            <option value="Navbodh">Navbodh</option>
            <option value="Gyanbodh">Gyanbodh</option>
          </select>

          {/* BOOK NAME */}
          <select
            value={selectedBook}
            onChange={(e) => setSelectedBook(e.target.value)}
            disabled={!category}
            className="border px-4 py-3 rounded-xl"
          >
            <option value="">Book Name</option>

            {category &&
              booksByCategory[category]?.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
          </select>

          {/* CLASS */}
          <select
            value={className}
            onChange={(e) => setClassName(e.target.value)}
            className="border px-4 py-3 rounded-xl"
          >
            <option value="">Class</option>
            <option value="Nursery">Nursery</option>
            <option value="UKG">UKG</option>
            <option value="LKG">LKG</option>
            <option value="Class 1">Class 1</option>
            <option value="Class 2">Class 2</option>
            <option value="Class 3">Class 3</option>
            <option value="Class 4">Class 4</option>
            <option value="Class 5">Class 5</option>
            <option value="Class 6">Class 6</option>
            <option value="Class 7">Class 7</option>
            <option value="Class 8">Class 8</option>
            <option value="Class 9">Class 9</option>
            <option value="Class 10">Class 10</option>
          </select>

          {/* TYPE */}
          <select
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="border px-4 py-3 rounded-xl"
          >
            <option value="">Type</option>
            <option value="Semester">Semester</option>
            <option value="Yearly">Yearly</option>
          </select>

          {/* SUBJECT */}
     <select
  value={subject}
  className="bg-white border border-[#572C10]/30 px-4 py-3 rounded-xl shadow-sm focus:ring-2 focus:ring-[#572C10] outline-none sm:col-span-2 md:col-span-1"
  onChange={(e) => setSubject(e.target.value)}
>
  <option value="">Subject</option>

  {subjects.map((s, i) => (
    <option key={i} value={s}>
      {s}
    </option>
  ))}
</select>

        </div>

        {/* BUTTONS */}
        <div className="flex justify-center gap-4 mt-6">

          <button
            onClick={handleSearch}
            className="bg-[#572C10] text-white px-10 py-3 rounded-xl font-semibold"
          >
            Search
          </button>

          <button
            onClick={handleReset}
            className="bg-gray-500 text-white px-8 py-3 rounded-xl font-semibold"
          >
            Reset
          </button>

        </div>
      </div>

      {/* BOOK GRID */}
      <div className="max-w-6xl mx-auto mt-10">

        {filteredBooks.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">

            {filteredBooks.map((book) => (
              <div
                key={book._id}
                className="bg-white rounded-3xl shadow-md overflow-hidden"
              >

                {/* COVER */}
                <div className="h-64">
                  <PdfCover
                    bookId={book._id}
                    title={book.title}
                  />
                </div>

                {/* BOOK INFORMATION */}
                <div className="p-5">

                  <h2 className="text-xl font-bold text-[#572C10]">
                    {book.title}
                  </h2>

                  <p className="text-sm mt-2">
                    {book.subject}
                  </p>

                  <div className="flex flex-wrap gap-2 mt-3">

                    <span className="text-xs bg-gray-100 px-3 py-1 rounded-full">
                      {book.category}
                    </span>

                    <span className="text-xs bg-gray-100 px-3 py-1 rounded-full">
                      {book.className}
                    </span>

                    <span className="text-xs bg-gray-100 px-3 py-1 rounded-full">
                      {book.type}
                    </span>

                  </div>

                  <p className="text-sm mt-3 line-clamp-2">
                    {book.description}
                  </p>

                </div>
              </div>
            ))}

          </div>
        ) : (
          <p className="text-center text-red-500 mt-10">
            No Books Found
          </p>
        )}

      </div>
    </div>
  );
};

export default Books;
