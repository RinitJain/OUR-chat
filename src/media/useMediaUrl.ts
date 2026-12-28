import { useCallback, useEffect, useState } from "react";
import { getDownloadURL, ref } from "firebase/storage";
import { storage } from "../lib/firebase";

const cache = new Map<string, Promise<string>>();

function urlFor(path: string): Promise<string> {
  let p = cache.get(path);
  if (!p) {
    p = getDownloadURL(ref(storage, path));
    cache.set(path, p);
    p.catch(() => cache.delete(path));
  }
  return p;
}

/** Link to a stored file. Pass null to wait (for example until it's on screen). */
export function useMediaUrl(path: string | null) {
  const [state, setState] = useState<{ path: string | null; url: string | null; error: "gone" | "failed" | null }>({ path: null, url: null, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!path) return;
    let live = true;
    urlFor(path).then(
      (url) => live && setState({ path, url, error: null }),
      (err: { code?: string }) => live && setState({ path, url: null, error: err.code === "storage/object-not-found" ? "gone" : "failed" }),
    );
    return () => {
      live = false;
    };
  }, [path, attempt]);

  const retry = useCallback(() => {
    if (path) cache.delete(path);
    setState({ path: null, url: null, error: null });
    setAttempt((n) => n + 1);
  }, [path]);

  const current = state.path === path ? state : { url: null, error: null };
  return { url: current.url, error: current.error, retry };
}
