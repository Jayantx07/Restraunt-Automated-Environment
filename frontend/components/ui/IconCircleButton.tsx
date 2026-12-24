"use client";

import { motion } from "framer-motion";
import type { ButtonHTMLAttributes, ReactNode } from "react";

interface IconCircleButtonProps
  extends Omit<
    ButtonHTMLAttributes<HTMLButtonElement>,
    "onAnimationStart" | "onDrag" | "onDragStart" | "onDragEnd"
  > {
  children: ReactNode;
  badgeCount?: number;
  variant?: "light" | "dark" | "muted" | "orange";
  size?: "sm" | "md";
}

const VARIANT_CLASSES: Record<
  NonNullable<IconCircleButtonProps["variant"]>,
  string
> = {
  light:
    "bg-white text-[#1E1E1E] border border-[#EBEBEB] shadow-[0_4px_16px_rgba(30,30,30,0.04)] hover:border-[#D8D8D8]",
  muted:
    "bg-[#F3F3F3] text-[#1E1E1E] border border-transparent hover:bg-[#EAEAEA]",
  dark: "bg-[#1E1E1E] text-white border border-[#1E1E1E] shadow-[0_8px_20px_rgba(30,30,30,0.18)] hover:bg-[#2B2B2B]",
  orange:
    "bg-[#F55905] text-white border border-[#F55905] shadow-[0_8px_20px_rgba(245,89,5,0.28)] hover:bg-[#CF4409]",
};

export function IconCircleButton({
  children,
  badgeCount,
  variant = "light",
  size = "md",
  className = "",
  type = "button",
  ...rest
}: IconCircleButtonProps) {
  const sizeClass = size === "sm" ? "h-10 w-10" : "h-11 w-11";

  return (
    <motion.button
      type={type}
      whileHover={{ scale: 1.04 }}
      whileTap={{ scale: 0.93 }}
      transition={{ type: "spring", stiffness: 500, damping: 28 }}
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-50 ${sizeClass} ${VARIANT_CLASSES[variant]} ${className}`}
      {...rest}
    >
      {children}
      {typeof badgeCount === "number" && badgeCount > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#F55905] px-1 text-[10px] font-bold leading-none text-white ring-2 ring-[#F7F7F7]">
          {badgeCount > 99 ? "99+" : badgeCount}
        </span>
      )}
    </motion.button>
  );
}
