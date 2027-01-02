"use client";

// Leaves a mark in this browser that it is the photographer's, so his own
// visits stay out of the numbers even when he is signed out of the Studio.
// api/seen reads it.

import { useEffect } from "react";
import { OWNER_COOKIE } from "@/src/lib/visits";

export default function OwnBrowser() {
  useEffect(() => {
    document.cookie = `${OWNER_COOKIE}=1; path=/; max-age=${400 * 86_400}; samesite=lax${window.location.protocol === "https:" ? "; secure" : ""}`;
  }, []);
  return null;
}
