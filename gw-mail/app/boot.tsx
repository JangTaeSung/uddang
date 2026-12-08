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
      if (typeof window.GwMailBoot === "function") {
        window.GwMailBoot();
        return;
      }
      window.setTimeout(start, 20);
    };
    start();
    return () => {
      stopped = true;
    };
  }, []);
  return null;
}
