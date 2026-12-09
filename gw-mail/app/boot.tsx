"use client";

import { useEffect } from "react";

declare global {
  interface Window {
    GwMailBoot?: () => void;
  }
}

export default function Boot() {
  useEffect(() => {
    let stopped = false;
    const start = () => {
      if (stopped) return;
      if (typeof window.GwMailBoot !== "function" || !document.querySelector("#file")) {
        window.setTimeout(start, 20);
        return;
      }
      window.GwMailBoot();
      window.setTimeout(() => {
        if (!stopped) window.GwMailBoot?.();
      }, 0);
    };
    window.setTimeout(start, 0);
    return () => {
      stopped = true;
    };
  }, []);
  return null;
}
