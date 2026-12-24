
import React, { useEffect, useRef } from "react";
import { Routes, Route, Navigate, Outlet } from "react-router-dom";

import Layout from "./layout/Layout";
import AgentLayout from "./layout/AgentLayout";

import Dashboard from "./Component/Dashboard";
import AgentDashboard from "./Component/AgentDashboard";
import Loginform from "./Component/Loginform";
import Agentlogin from "./Component/Agentlogin";

import { syncOfflineBooks } from "./utils/offlineSync";

// USER PAGES
import UserBooks from "./pages/UserPage/books";
import UserCategory from "./pages/UserPage/Category";
import UserTicket from "./pages/UserPage/UserTicket";
import UserClassPage from "./pages/UserPage/ClassPage";
import UserFlipPage from "./pages/UserPage/FlipPage";
import UserViewMoreBooks from "./pages/UserPage/ViewMoreBooks";
import UserFollowUp from "./pages/UserPage/FollowUp";
import UploadBooks from "./pages/UserPage/UploadBooks";

// AGENT PAGES
import AgentBooks from "./pages/AgentPage/books";
import AgentCategory from "./pages/AgentPage/Category";
import AgentTicket from "./pages/AgentPage/AgentTicket";
import AgentClassPage from "./pages/AgentPage/ClassPage";
import AgentFlipPage from "./pages/AgentPage/FlipPage";
import AgentViewMoreBooks from "./pages/AgentPage/ViewMoreBooks";
import AgentFollowUp from "./pages/AgentPage/FollowUp";
import VisitForm from "./pages/AgentPage/VisitForm";

// ==========================
// OFFLINE SYNC
// ==========================


function OfflineSyncRunner() {
  const syncRunning = useRef(false);
  const hideTimeout = useRef(null);

  const [syncStatus, setSyncStatus] = React.useState({
    visible: false,
    current: 0,
    total: 0,
    downloaded: 0,
    skipped: 0,
    failed: 0,
    title: "",
    status: "syncing",
  });

  useEffect(() => {
    const startSync = async () => {
      if (!navigator.onLine || syncRunning.current) return;

      // Clear previous hide timer
      if (hideTimeout.current) {
        clearTimeout(hideTimeout.current);
        hideTimeout.current = null;
      }

      syncRunning.current = true;

      setSyncStatus({
        visible: true,
        current: 0,
        total: 0,
        downloaded: 0,
        skipped: 0,
        failed: 0,
        title: "Checking for new books...",
        status: "syncing",
      });

      try {
        const result = await syncOfflineBooks((progress) => {
          setSyncStatus({
            visible: true,
            ...progress,
            status: "syncing",
          });
        });

        // Show completed status
        setSyncStatus({
          visible: true,
          current: result.total,
          total: result.total,
          downloaded: result.downloaded,
          skipped: result.skipped,
          failed: result.failed,
          title: "Synchronization completed",
          status: "completed",
        });

        // Hide popup after 3 seconds
        hideTimeout.current = setTimeout(() => {
          setSyncStatus((previous) => ({
            ...previous,
            visible: false,
          }));

          hideTimeout.current = null;
        }, 3000);

      } catch (error) {
        console.error("Offline sync error:", error);

        setSyncStatus((previous) => ({
          ...previous,
          visible: true,
          title: error.message || "Synchronization failed",
          status: "error",
        }));

      } finally {
        syncRunning.current = false;
      }
    };

    // App open hone par first sync
    startSync();

    // Internet reconnect hone par sync
    window.addEventListener("online", startSync);

    // Har 1 minute mein new books check
    const syncInterval = setInterval(startSync, 1 * 60 * 1000);

    return () => {
      window.removeEventListener("online", startSync);
      clearInterval(syncInterval);

      if (hideTimeout.current) {
        clearTimeout(hideTimeout.current);
        hideTimeout.current = null;
      }
    };
  }, []);

  if (!syncStatus.visible) {
    return null;
  }

  const percentage = syncStatus.total
    ? Math.round(
        (syncStatus.current / syncStatus.total) * 100
      )
    : 0;

  return (
    <div className="fixed bottom-4 right-4 z-[9999] w-[320px] max-w-[calc(100vw-32px)] rounded-xl border border-gray-200 bg-white p-4 shadow-xl">

      <div className="mb-2 flex items-center justify-between">
        <h3 className="font-semibold text-gray-800">
          Offline Book Sync
        </h3>

        <span className="text-sm text-gray-500">
          {percentage}%
        </span>
      </div>

      <div className="mb-3 h-2 overflow-hidden rounded-full bg-gray-200">
        <div
          className="h-full rounded-full bg-green-600 transition-all duration-300"
          style={{ width: `${percentage}%` }}
        />
      </div>

      <p className="mb-2 text-sm text-gray-600">
        {syncStatus.title}
      </p>

      <div className="flex justify-between text-xs text-gray-600">
        <span>Downloaded: {syncStatus.downloaded}</span>
        <span>Skipped: {syncStatus.skipped}</span>
        <span>Failed: {syncStatus.failed}</span>
      </div>

      {syncStatus.status === "completed" && (
        <p className="mt-3 text-sm font-medium text-green-700">
          Sync completed successfully.
        </p>
      )}

      {syncStatus.status === "error" && (
        <p className="mt-3 text-sm font-medium text-red-600">
          Sync stopped. Please reconnect and try again.
        </p>
      )}

    </div>
  );
}



// ==========================
// PUBLIC ROUTE
// ==========================
function PublicRoute() {
  const isLoggedIn = localStorage.getItem("isLoggedIn");
  const role = localStorage.getItem("role");

  if (isLoggedIn === "true") {
    return (
      <Navigate
        to={role === "agent" ? "/AgentDashboard" : "/Dashboard"}
        replace
      />
    );
  }

  return <Outlet />;
}

// ==========================
// ROLE ROUTE
// ==========================
function RoleRoute({ allowedRole }) {
  const isLoggedIn = localStorage.getItem("isLoggedIn");
  const role = localStorage.getItem("role");

  if (isLoggedIn !== "true") {
    return <Navigate to="/Loginform" replace />;
  }

  if (role !== allowedRole) {
    return (
      <Navigate
        to={role === "agent" ? "/AgentDashboard" : "/Dashboard"}
        replace
      />
    );
  }

  return (
    <>
      <OfflineSyncRunner />
      <Outlet />
    </>
  );
}

// ==========================
// APP
// ==========================
export default function App() {
  return (
    <Routes>

      {/* PUBLIC */}
      <Route element={<PublicRoute />}>
        <Route path="/" element={<Loginform />} />
      </Route>

      {/* USER PANEL - ADMIN */}
      <Route element={<RoleRoute allowedRole="admin" />}>
        <Route element={<Layout />}>

          <Route path="/Dashboard" element={<Dashboard />} />
          <Route path="/agent" element={<Agentlogin />} />
          <Route path="/UploadBooks" element={<UploadBooks />} />

          <Route path="/Category" element={<UserCategory />} />
          <Route path="/Books" element={<UserBooks />} />
          <Route path="/Ticket" element={<UserTicket />} />
          <Route path="/ClassPage" element={<UserClassPage />} />
          <Route path="/ViewMoreBooks" element={<UserViewMoreBooks />} />
          <Route path="/FollowUp" element={<UserFollowUp />} />
          <Route path="/FlipPage" element={<UserFlipPage />} />

        </Route>
      </Route>

      {/* AGENT PANEL */}
      <Route element={<RoleRoute allowedRole="agent" />}>
        <Route element={<AgentLayout />}>

          <Route
            path="/AgentDashboard"
            element={<AgentDashboard />}
          />

          <Route path="/VisitForm" element={<VisitForm />} />

          <Route path="/agent/category" element={<AgentCategory />} />
          <Route path="/agent/books" element={<AgentBooks />} />
          <Route path="/agent/ticket" element={<AgentTicket />} />
          <Route path="/agent/classpage" element={<AgentClassPage />} />

          <Route
            path="/agent/viewmorebooks"
            element={<AgentViewMoreBooks />}
          />

          <Route
            path="/agent/followup"
            element={<AgentFollowUp />}
          />

          <Route
            path="/agent/flippage"
            element={<AgentFlipPage />}
          />

        </Route>
      </Route>

      {/* INVALID URL */}
      <Route
        path="*"
        element={<Navigate to="/" replace />}
      />

    </Routes>
  );
}
