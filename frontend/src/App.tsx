import { useState } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppProvider } from "./AppContext";
import Layout from "./components/Layout";
import Activity from "./pages/Activity";
import Approvals from "./pages/Approvals";
import Architecture from "./pages/Architecture";
import Board from "./pages/Board";
import InboxPage from "./pages/Inbox";
import Landing from "./pages/Landing";
import Overview from "./pages/Overview";
import Projects from "./pages/Projects";
import Risks from "./pages/Risks";

function hasSession(): boolean {
  try {
    return Boolean(window.localStorage.getItem("tf.user"));
  } catch {
    return false;
  }
}

export default function App() {
  const [logged, setLogged] = useState(hasSession);

  if (!logged) return <Landing onLogin={() => setLogged(true)} />;

  return (
    <AppProvider onLogout={() => setLogged(false)}>
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Overview />} />
            <Route path="inbox" element={<InboxPage />} />
            <Route path="projects" element={<Projects />} />
            <Route path="approvals" element={<Approvals />} />
            <Route path="board" element={<Board />} />
            <Route path="risks" element={<Risks />} />
            <Route path="activity" element={<Activity />} />
            <Route path="architecture" element={<Architecture />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Route>
        </Routes>
      </HashRouter>
    </AppProvider>
  );
}
