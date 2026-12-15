"use client";

import { useCallback } from "react";

import { markMarketingMotionReady } from "@/utils/global/marketing-motion-ready";

export default function MarketingMotionReadyMarker() {
  const markReady = useCallback(() => {
    markMarketingMotionReady();
  }, []);

  return <span ref={markReady} hidden aria-hidden="true" />;
}
