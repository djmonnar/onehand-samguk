"use client";

import { useSyncExternalStore } from "react";

function subscribeToLocation(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

function debugQueryEnabled(): boolean {
  return new URLSearchParams(window.location.search).get("debug") === "1";
}

export function useDebugQuery(): boolean {
  return useSyncExternalStore(subscribeToLocation, debugQueryEnabled, () => false);
}
