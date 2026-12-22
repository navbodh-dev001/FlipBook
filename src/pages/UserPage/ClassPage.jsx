import API_BASE_URL from "../../config/api";
import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import api from "../../config/axios";
import {
  getOfflineCatalog,
  getOfflineBook,
} from "../../utils/offlineStorage";

import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

// =====================
// PDF COVER GENERATOR
// =====================
const getPdfCover = async (pdfSource, isOffline = false) => {
  try {
    const pdf = await pdfjsLib.getDocument(
      isOffline
        ? { data: new Uint8Array(await pdfSource.arrayBuffer()) }
        : {
            url: pdfSource,
            withCredentials: true,
          }
    ).promise;

    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 0.7 });

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    canvas.width = viewport.width;
    canvas.height = viewport.height;

    await page.render({
      canvasContext: ctx,
      viewport,
    }).promise;

    const cover = canvas.toDataURL("image/jpeg");
    await pdf.destroy();

    return cover;
  } catch (err) {
    console.log("PDF cover error:", err);
    return "/default.jpg";
  }
};

const ClassPage = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const { className, category, bookTitle } = location.state || {};

  const [mongoBooks, setMongoBooks] = useState([]);
  const [covers, setCovers] = useState({});
  const [loading, setLoading] = useState(true);

 
useEffect(() => {
  let cancelled = false;

  const fetchBooks = async () => {
    try {
      setLoading(true);

      let books = [];

      try {
        if (!navigator.onLine) {
          throw new Error("Offline mode");
        }

        const res = await api.get("/api/books");
        books = res.data.data;

        if (!Array.isArray(books)) {
          throw new Error("Invalid books response");
        }
      } catch (onlineError) {
        console.log("Loading books from offline storage");

        books = await getOfflineCatalog();
      }

      const filtered = books.filter(
  (item) =>
    item.category?.trim() === category?.trim() &&
    item.className?.trim() === className?.trim() &&
    item.title?.trim().toLowerCase() ===
      bookTitle?.trim().toLowerCase()
);

      if (cancelled) return;

      setMongoBooks(filtered);
      setLoading(false);

      for (const book of filtered) {
        if (cancelled) return;

        if (book.coverImage) {
          setCovers((prev) => ({
            ...prev,
            [book._id]: book.coverImage,
          }));
          continue;
        }

        let cover;

        if (!navigator.onLine) {
          const savedBook = await getOfflineBook(book._id);

          if (savedBook?.pdf) {
            cover = await getPdfCover(savedBook.pdf, true);
          } else {
            cover = "/default.jpg";
          }
        } else {
          const pdfUrl = `${API_BASE_URL}/api/books/${book._id}/pdf`;
          cover = await getPdfCover(pdfUrl);
        }

        if (cancelled) return;

        setCovers((prev) => ({
          ...prev,
          [book._id]: cover,
        }));
      }
    } catch (error) {
      console.log("ClassPage loading error:", error);
    } finally {
      if (!cancelled) {
        setLoading(false);
      }
    }
  };

  if (category && className) {
    fetchBooks();
  }

  return () => {
    cancelled = true;
  };
}, [category, className, bookTitle]);


  return (
 <div className="min-h-screen lg:ml-[35px] rounded-xl bg-gradient-to-br from-[#fff7f0] via-[#fffaf5] to-[#f7efe7] px-4 py-10">
      {/* HEADER */}
      <div className="text-center mb-12">
        <h1 className="text-4xl font-extrabold text-[#3b2414]">
          📚 {className}
        </h1>
        <p className="text-[#7a4a2a] font-semibold mt-2">
          {category}
        </p>
      </div>

      {/* LOADER */}
      {loading ? (
        <div className="flex justify-center py-20">
          <div className="text-[#7a4a2a] font-semibold">
            Loading Books...
          </div>
        </div>
      ) : (
        <>
          {/* GRID CENTER WRAPPER */}
          <div className="flex justify-center">
            <div className="w-full max-w-7xl">

              {/* BOOK GRID */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-10">

                {mongoBooks.map((item) => (
                  <div
                    key={item._id}
                   onClick={() => {
  console.log("BOOK CLICKED:", item);

 navigate("/FlipPage", {
  state: {
    book: item,
  },
});
}}
                    className="
                      bg-white
                      rounded-3xl
                      overflow-hidden
                      shadow-lg
                      hover:shadow-2xl
                      cursor-pointer
                      transition-all duration-300
                      hover:-translate-y-2
                    "
                  >

                    {/* COVER IMAGE BIGGER */}
                    <div className="relative w-full h-[400px] overflow-hidden">
                      <img
                        src={covers[item._id] || "/default.jpg"}
                        alt={item.title}
                        className="w-full h-full object-cover transform hover:scale-110 transition duration-500"
                      />
                    </div>

                   {/* CONTENT */}
<div className="p-5 space-y-4">

  
  <div className="grid grid-cols-2 gap-2">

   

    {/* SUBJECT BOX */}
    <div className="bg-[#eaf4ff] border border-[#cfe3ff] rounded-xl px-2 py-2 text-center">
     
      <p className="text-xl font-bold text-blue-700 truncate">
        {item.subject}
      </p>
    </div>

    {/* TYPE BOX */}
    <div
      className={`rounded-xl px-2 py-2 text-center border ${
        item.type === "Semester"
          ? "bg-blue-100 border-blue-200 text-blue-700"
          : item.type === "Yearly"
          ? "bg-purple-100 border-purple-200 text-purple-700"
          : "bg-green-100 border-green-200 text-green-700"
      }`}
    >
     
      <p className="text-xl font-bold truncate">{item.type}</p>
    </div>

  </div>

  {/* DESCRIPTION */}
  <div className="bg-gradient-to-r from-[#fff7f0] to-[#fff1e6] border border-[#f3d5c0] rounded-xl p-3">
    <p className="text-xl font-bold text-[#572C10] leading-relaxed line-clamp-3">
      {item.description || "No description available"}
    </p>
  </div>

</div>
                  </div>
                ))}

              </div>

            </div>
          </div>

          {/* NO DATA */}
          {mongoBooks.length === 0 && (
            <p className="text-center text-red-500 mt-10 font-semibold">
              No Books Found
            </p>
          )}
        </>
      )}

      {/* BACK BUTTON */}
      <div className="flex justify-center mt-12">
        <button
          onClick={() => navigate(-1)}
          className="bg-[#99582A] hover:bg-[#7a421f] text-white px-10 py-3 rounded-2xl font-semibold shadow-lg transition"
        >
          Back
        </button>
      </div>

    </div>
  );
};

export default ClassPage;