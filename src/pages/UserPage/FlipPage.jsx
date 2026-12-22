
import React, { useEffect, useState, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import HTMLFlipBook from "react-pageflip";
import * as pdfjsLib from "pdfjs-dist";
import PdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?worker";

import API_BASE_URL from "../../config/api";
import { getOfflineBook } from "../../utils/offlineStorage";

pdfjsLib.GlobalWorkerOptions.workerPort = new PdfWorker();

function FlipPage() {
  const location = useLocation();
  const navigate = useNavigate();

  const selectedBook = location.state?.book;

  const pdf = selectedBook?._id
    ? `${API_BASE_URL}/api/books/${selectedBook._id}/pdf`
    : null;

  const [pages, setPages] = useState([]);
  const [currentPage, setCurrentPage] = useState(0);
  const [totalPageCount, setTotalPageCount] = useState(0);
  const [pdfLoading, setPdfLoading] = useState(true);
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(1);

  const bookRef = useRef(null);
  const containerRef = useRef(null);
  const flipSoundRef = useRef(null);

  const pdfTaskRef = useRef(null);
  const pdfDestroyPromiseRef = useRef(Promise.resolve());
  const activeRenderTaskRef = useRef(null);

  // Lazy rendering references
  const pdfDocRef = useRef(null);
  const maxPagesRef = useRef(0);
  const renderedPagesRef = useRef(new Set());
  const renderingPagesRef = useRef(new Set());
  const renderQueueRef = useRef(Promise.resolve());

  // =========================
  // ZOOM + TOUCH HANDLING
  // =========================
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let lastDistance = null;

    const handleWheel = (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();

        setZoom((z) =>
          e.deltaY < 0
            ? Math.min(z + 0.1, 2)
            : Math.max(z - 0.1, 0.8)
        );
      }
    };

    const getDistance = (t1, t2) => {
      const dx = t1.clientX - t2.clientX;
      const dy = t1.clientY - t2.clientY;
      return Math.sqrt(dx * dx + dy * dy);
    };

    const handleTouchStart = (e) => {
      if (e.touches.length === 2) {
        lastDistance = getDistance(e.touches[0], e.touches[1]);
      }
    };

    const handleTouchMove = (e) => {
      if (e.touches.length === 2 && lastDistance !== null) {
        const newDistance = getDistance(e.touches[0], e.touches[1]);
        const diff = newDistance - lastDistance;

        if (Math.abs(diff) > 5) {
          setZoom((z) => {
            const next = diff > 0 ? z + 0.03 : z - 0.03;
            return Math.min(2, Math.max(0.8, next));
          });

          lastDistance = newDistance;
        }

        e.preventDefault();
      }
    };

    const handleTouchEnd = () => {
      lastDistance = null;
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    el.addEventListener("touchstart", handleTouchStart, { passive: false });
    el.addEventListener("touchmove", handleTouchMove, { passive: false });
    el.addEventListener("touchend", handleTouchEnd);

    return () => {
      el.removeEventListener("wheel", handleWheel);
      el.removeEventListener("touchstart", handleTouchStart);
      el.removeEventListener("touchmove", handleTouchMove);
      el.removeEventListener("touchend", handleTouchEnd);
    };
  }, []);

  // =========================
  // RENDER ONE PDF PAGE
  // =========================
  const renderPDFPage = async (pdfDoc, pageNumber, isCancelled) => {
    const page = await pdfDoc.getPage(pageNumber);

    if (isCancelled()) {
      page.cleanup();
      throw new DOMException("PDF loading cancelled", "AbortError");
    }

    const viewport = page.getViewport({ scale: 1.1 });
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");

    if (!context) {
      page.cleanup();
      throw new Error("Unable to create canvas context");
    }

    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);

    const renderTask = page.render({
      canvasContext: context,
      viewport,
    });

    activeRenderTaskRef.current = renderTask;

    try {
      await renderTask.promise;

      if (isCancelled()) {
        throw new DOMException("PDF loading cancelled", "AbortError");
      }

      return canvas.toDataURL("image/webp", 0.82);
    } finally {
      if (activeRenderTaskRef.current === renderTask) {
        activeRenderTaskRef.current = null;
      }

      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();
    }
  };

  // =========================
  // LAZY PAGE RENDER QUEUE
  // =========================
  const queuePageRender = (pageNumber, isCancelled) => {
    const pdfDoc = pdfDocRef.current;

    if (
      !pdfDoc ||
      pageNumber < 1 ||
      pageNumber > maxPagesRef.current ||
      renderedPagesRef.current.has(pageNumber) ||
      renderingPagesRef.current.has(pageNumber)
    ) {
      return;
    }

    renderingPagesRef.current.add(pageNumber);

    renderQueueRef.current = renderQueueRef.current
      .then(async () => {
        if (isCancelled() || !pdfDocRef.current) return;

        const pageImage = await renderPDFPage(
          pdfDoc,
          pageNumber,
          isCancelled
        );

        if (isCancelled()) return;

        renderedPagesRef.current.add(pageNumber);

        setPages((prev) => {
          const updated = [...prev];
          updated[pageNumber - 1] = pageImage;
          return updated;
        });
      })
      .catch((err) => {
        if (err.name !== "AbortError" && !isCancelled()) {
          console.error(`Page ${pageNumber} rendering error:`, err);
        }
      })
      .finally(() => {
        renderingPagesRef.current.delete(pageNumber);
      });
  };

  // =========================
  // LOAD PDF
  // =========================
  const loadPDF = async (isCancelled) => {
    try {
      if (!selectedBook?._id) {
        throw new Error("Book not found");
      }

      setPdfLoading(true);
      setError("");
      setPages([]);
      setCurrentPage(0);
      setTotalPageCount(0);

      pdfDocRef.current = null;
      maxPagesRef.current = 0;
      renderedPagesRef.current.clear();
      renderingPagesRef.current.clear();
      renderQueueRef.current = Promise.resolve();

      let pdfSource;

      // OFFLINE PDF
      if (!navigator.onLine) {
        const savedBook = await getOfflineBook(selectedBook._id);

        if (!savedBook?.pdf) {
          throw new Error(
            "This book is not saved offline. Please connect to internet and sync."
          );
        }

        pdfSource = {
          data: new Uint8Array(await savedBook.pdf.arrayBuffer()),
        };
      } else {
        // ONLINE PDF
        pdfSource = {
          url: pdf,
          withCredentials: true,
          rangeChunkSize: 65536,
          disableStream: true,
          disableAutoFetch: true,
        };
      }

      if (isCancelled()) return;

      const loadingTask = pdfjsLib.getDocument(pdfSource);
      pdfTaskRef.current = loadingTask;

      const pdfDoc = await loadingTask.promise;

      if (isCancelled()) return;

      const total = Math.min(pdfDoc.numPages, 30);

      if (total < 2) {
        throw new Error("PDF must have at least 2 pages");
      }

      pdfDocRef.current = pdfDoc;
      maxPagesRef.current = total;

      setTotalPageCount(total);
      setPages(Array(total).fill(null));

      // First page (cover)
      const firstPage = await renderPDFPage(
        pdfDoc,
        1,
        isCancelled
      );

      if (isCancelled()) return;

      renderedPagesRef.current.add(1);

      setPages((prev) => {
        const updated = [...prev];
        updated[0] = firstPage;
        return updated;
      });

      // Render second page for the initial spread
      const secondPage = await renderPDFPage(
        pdfDoc,
        2,
        isCancelled
      );

      if (isCancelled()) return;

      renderedPagesRef.current.add(2);

      setPages((prev) => {
        const updated = [...prev];
        updated[1] = secondPage;
        return updated;
      });

      // Show book after first two pages are ready
      setPdfLoading(false);
    } catch (err) {
      if (isCancelled() || err.name === "AbortError") return;

      console.error("PDF Loading Error:", err);
      setError(err.message || "Unable to load PDF");
      setPdfLoading(false);
    }
  };

  // =========================
  // LOAD PDF + SAFE CLEANUP
  // =========================
  useEffect(() => {
    let cancelled = false;

    const isCancelled = () => cancelled;

    flipSoundRef.current = new Audio(
      "/oxidvideos-page-flip-1-178322.mp3"
    );

    flipSoundRef.current.volume = 0.6;

    const startLoading = async () => {
      try {
        await pdfDestroyPromiseRef.current;

        if (cancelled) return;

        await loadPDF(isCancelled);
      } catch (err) {
        if (!cancelled) {
          console.error("PDF loading error:", err);
          setError(err.message || "Unable to load PDF");
          setPdfLoading(false);
        }
      }
    };

    startLoading();

    return () => {
      cancelled = true;

      const task = pdfTaskRef.current;
      const renderTask = activeRenderTaskRef.current;

      pdfDocRef.current = null;
      maxPagesRef.current = 0;

      if (renderTask) {
        try {
          renderTask.cancel();
        } catch (err) {
          // Render task may already be completed
        }
      }

      if (pdfTaskRef.current === task) {
        pdfTaskRef.current = null;
      }

      pdfDestroyPromiseRef.current = (async () => {
        if (renderTask) {
          try {
            await renderTask.promise;
          } catch (err) {
            // Expected when rendering is cancelled
          }
        }

        if (task) {
          try {
            await task.destroy();
          } catch (err) {
            console.warn("PDF cleanup:", err);
          }
        }
      })();

      flipSoundRef.current?.pause();
      flipSoundRef.current = null;
    };
  }, [pdf]);

  // =========================
  // SOUND
  // =========================
  const playFlipSound = () => {
    if (flipSoundRef.current) {
      flipSoundRef.current.currentTime = 0;
      flipSoundRef.current.play().catch(() => {});
    }
  };

  // =========================
  // HANDLE PAGE FLIP
  // =========================
  const handlePageFlip = (e) => {
    const pageIndex = e.data;

    setCurrentPage(pageIndex);

    // Render pages ahead of the current spread.
    // Pages already rendered are skipped.
    const isCancelled = () => !pdfDocRef.current;

    for (let offset = 1; offset <= 4; offset++) {
      queuePageRender(pageIndex + offset + 1, isCancelled);
    }
  };

  // =========================
  // FLIP CONTROLS
  // =========================
  const flipPrev = () => {
    bookRef.current?.pageFlip()?.flipPrev();
  };

  const flipNext = () => {
    bookRef.current?.pageFlip()?.flipNext();
  };

  const totalPages = totalPageCount;

  const progress =
    totalPages > 1
      ? Math.round((currentPage / (totalPages - 1)) * 100)
      : 0;

  // =========================
  // FULLSCREEN
  // =========================
  const enterFullScreen = () => {
    const el = containerRef.current;

    if (!el) return;

    if (document.fullscreenElement) {
      document.exitFullscreen?.();
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  };

  // =========================
  // ZOOM CONTROLS
  // =========================
  const zoomIn = () => setZoom((z) => Math.min(z + 0.1, 2));
  const zoomOut = () => setZoom((z) => Math.max(z - 0.1, 0.8));
  const resetZoom = () => setZoom(1);

  return (
    <div
      ref={containerRef}
      className="lg:h-[82.5vh] sm:h-[75vh] h-[75vh] flex flex-col lg:ml-[30px] rounded-xl overflow-hidden bg-gradient-to-br from-[#fff7f0] via-[#fffaf5] to-[#f7efe7]"
    >
      {pdfLoading && (
        <div className="flex justify-center lg:mt-[12%] sm:mt-[43%] mt-[37%] py-20">
          <div className="flex items-center gap-3 bg-white px-6 py-3 rounded-full shadow-md">
            <div className="w-5 h-5 border-2 border-[#572C10]/20 border-t-[#572C10] rounded-full animate-spin"></div>
            <span className="text-[#572C10] font-medium">
              Loading Book...
            </span>
          </div>
        </div>
      )}

      {error && (
        <div className="flex justify-center items-center flex-1 text-red-600">
          {error}
        </div>
      )}

      {!pdfLoading && !error && (
        <>
          {pages.length > 0 && (
            <div className="px-4 sm:px-6 pt-3">
              <div className="flex justify-between text-xs text-[#3b2414] mb-1">
                <span>
                  Page {currentPage + 1} / {totalPages}
                </span>
                <span>{progress > 100 ? 100 : progress}%</span>
              </div>

              <div className="h-2 bg-[#eadfd3] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#99582A] transition-all duration-500"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {/* ZOOM WRAPPER */}
          <div
            className="flex-1 mt-[10px] flex justify-center items-center overflow-hidden"
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: "center",
              transition: "transform 0.2s ease",
              touchAction: "pan-y",
            }}
          >
            <div style={{ touchAction: "pan-y" }}>
              {pages.length > 0 && (
                <HTMLFlipBook
                  ref={bookRef}
                  width={340}
                  height={460}
                  minWidth={280}
                  maxWidth={380}
                  minHeight={380}
                  maxHeight={520}
                  size="stretch"
                  showCover={true}
                  drawShadow={true}
                  maxShadowOpacity={0.6}
                  flippingTime={900}
                  usePortrait={false}
                  useMouseEvents={true}
                  mobileScrollSupport={false}
                  swipeDistance={25}
                  disableFlipByClick={false}
                  clickEventForward={false}
                  startPage={0}
                  onChangeState={(e) => {
                    if (e.data === "flipping") {
                      playFlipSound();
                    }
                  }}
                  onFlip={handlePageFlip}
                >
                  {Array.from({ length: totalPageCount }, (_, index) => (
                    <div
                      key={index}
                      className="bg-white flex items-center justify-center border border-[#eadfd3] overflow-hidden"
                    >
                      {pages[index] ? (
                        <img
                          src={pages[index]}
                          alt={`Page ${index + 1}`}
                          draggable={false}
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "contain",
                            pointerEvents: "none",
                          }}
                        />
                      ) : (
                        <span className="text-sm text-gray-400">
                          Loading page...
                        </span>
                      )}
                    </div>
                  ))}
                </HTMLFlipBook>
              )}
            </div>
          </div>

          {/* CONTROLS */}
          <div className="shrink-0 bg-white/90 backdrop-blur-md border-t border-[#eadfd3] py-3">
            <div className="flex justify-center items-center gap-3 flex-wrap">
              <button
                onClick={zoomOut}
                className="px-3 py-2 rounded-lg text-sm font-bold bg-gray-200 hover:bg-gray-300"
              >
                ➖
              </button>

              <button
                onClick={resetZoom}
                className="px-3 py-2 rounded-lg text-sm font-semibold bg-yellow-500 text-white"
              >
                Reset
              </button>

              <button
                onClick={zoomIn}
                className="px-3 py-2 rounded-lg text-sm font-bold bg-gray-200 hover:bg-gray-300"
              >
                ➕
              </button>

              <button
                onClick={enterFullScreen}
                className="px-5 py-2 rounded-xl text-sm font-semibold bg-black text-white hover:scale-105"
              >
                Reader
              </button>

              <button
                onClick={flipPrev}
                disabled={currentPage === 0}
                className="px-5 py-2 rounded-xl text-sm font-semibold bg-[#99582A] text-white disabled:opacity-40"
              >
                ⬅ Prev
              </button>

              <button
                onClick={() => navigate(-1)}
                className="px-5 py-2 rounded-xl text-sm font-semibold bg-blue-500 text-white"
              >
                Back
              </button>

              <button
                onClick={flipNext}
                disabled={
                  currentPage >= totalPages - 1 ||
                  !pages[currentPage + 1]
                }
                className="px-5 py-2 rounded-xl text-sm font-semibold bg-[#99582A] text-white disabled:opacity-40"
              >
                Next ➡
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default FlipPage;
