"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Renders overlays directly into document.body so parent transforms/animations
 * never hijack `position: fixed` viewport centering.
 */
export function PortalModal({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || typeof document === "undefined") return null;
  return createPortal(children, document.body);
}
