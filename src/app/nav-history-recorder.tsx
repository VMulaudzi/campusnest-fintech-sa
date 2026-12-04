"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { recordVisit } from "@/lib/nav-history";

/** Records each page visit so "Go back" works after a refresh or in a new tab. */
export function NavHistoryRecorder() {
  const pathname = usePathname();
  useEffect(() => {
    recordVisit(pathname);
  }, [pathname]);
  return null;
}
