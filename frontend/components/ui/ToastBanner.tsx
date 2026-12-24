"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2 } from "lucide-react";

interface ToastBannerProps {
  message: string | null;
  position?: "top" | "bottom";
}

export function ToastBanner({
  message,
  position = "bottom",
}: ToastBannerProps) {
  return (
    <AnimatePresence>
      {message && (
        <motion.div
          initial={{ opacity: 0, y: position === "top" ? -14 : 18, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: position === "top" ? -10 : 12, scale: 0.96 }}
          transition={{ type: "spring", stiffness: 460, damping: 30 }}
          className={`fixed left-1/2 z-50 flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-2 rounded-full border border-white/10 bg-[#1E1E1E] px-4 py-2.5 text-[12px] font-medium text-white shadow-[0_14px_34px_rgba(30,30,30,0.28)] print:hidden ${
            position === "top" ? "top-5" : "bottom-22"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#F55905]" />
          <span className="truncate">{message}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
