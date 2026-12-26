import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router";
import { Loader2 } from "lucide-react";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { ChatProvider } from "./chat/ChatContext";
import { ConfirmProvider } from "./components/Confirm";
import { ToastProvider } from "./components/Toast";
import { ThemeProvider } from "./theme/ThemeContext";
import LoginPage from "./pages/LoginPage";

const ChatPage = lazy(() => import("./pages/ChatPage"));
const MemoriesPage = lazy(() => import("./pages/MemoriesPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));

function Splash() {
  return (
    <div className="flex h-full items-center justify-center bg-bg text-muted">
      <Loader2 className="animate-spin" size={22} aria-label="Loading" />
    </div>
  );
}

/** Signed-in area: one shared live subscription for chat, memories and settings. */
function Private() {
  const { me, ready } = useAuth();
  if (!ready) return <Splash />;
  if (!me) return <Navigate to="/" replace />;
  return (
    <ChatProvider key={me.uid} me={me}>
      <Suspense fallback={<Splash />}><Outlet /></Suspense>
    </ChatProvider>
  );
}

function Routed() {
  const { ready } = useAuth();
  if (!ready) return <Splash />;
  return (
    <Routes>
      <Route path="/" element={<LoginPage />} />
      <Route element={<Private />}>
        <Route path="/chat" element={<ChatPage />} />
        <Route path="/memories" element={<MemoriesPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <ConfirmProvider>
          <AuthProvider>
            <BrowserRouter>
              <Routed />
            </BrowserRouter>
          </AuthProvider>
        </ConfirmProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
