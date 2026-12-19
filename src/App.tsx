import { lazy, Suspense, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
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
function Private({ children }: { children: ReactNode }) {
  const { me, ready } = useAuth();
  if (!ready) return <Splash />;
  if (!me) return <Navigate to="/" replace />;
  return (
    <ChatProvider me={me}>
      <Suspense fallback={<Splash />}>{children}</Suspense>
    </ChatProvider>
  );
}

function Routed() {
  const { ready } = useAuth();
  if (!ready) return <Splash />;
  return (
    <Routes>
      <Route path="/" element={<LoginPage />} />
      <Route path="/chat" element={<Private><ChatPage /></Private>} />
      <Route path="/memories" element={<Private><MemoriesPage /></Private>} />
      <Route path="/settings" element={<Private><SettingsPage /></Private>} />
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
