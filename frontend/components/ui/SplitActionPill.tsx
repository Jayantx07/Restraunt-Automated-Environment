"use client";

import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import gsap from "gsap";
import { motion } from "framer-motion";
import { ChevronRight, ShoppingBag } from "lucide-react";
import { prefersReducedMotion } from "@/frontend/lib/animations";

interface SplitActionPillProps
  extends Omit<
    ButtonHTMLAttributes<HTMLButtonElement>,
    "onAnimationStart" | "onDrag" | "onDragStart" | "onDragEnd"
  > {
  label: string;
  sublabel?: string;
  variant?: "dark" | "orange" | "outline";
  rightIcon?: "chevrons" | "basket" | "custom";
  customRightNode?: ReactNode;
  fullWidth?: boolean;
}

export function SplitActionPill({
  label,
  sublabel,
  variant = "dark",
  rightIcon = "chevrons",
  customRightNode,
  fullWidth = true,
  className = "",
  type = "button",
  disabled,
  ...rest
}: SplitActionPillProps) {
  const chevronsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = chevronsRef.current;
    if (!el || rightIcon !== "chevrons" || disabled || prefersReducedMotion()) {
      return;
    }

    const ctx = gsap.context(() => {
      const arrows = el.querySelectorAll(".split-chevron");
      if (arrows.length === 0) return;

      gsap.to(arrows, {
        x: 3,
        opacity: 1,
        duration: 0.45,
        stagger: { each: 0.12, repeat: -1, yoyo: true },
        ease: "sine.inOut",
      });
    }, el);

    return () => ctx.revert();
  }, [rightIcon, disabled]);

  const containerStyle =
    variant === "orange"
      ? "bg-[#F55905] text-white shadow-[0_12px_28px_rgba(245,89,5,0.28)] hover:bg-[#CF4409]"
      : variant === "outline"
        ? "bg-white text-[#1E1E1E] border border-[#E6E6E6] shadow-[0_6px_20px_rgba(30,30,30,0.05)] hover:border-[#D0D0D0]"
        : "bg-[#1E1E1E] text-white shadow-[0_12px_28px_rgba(30,30,30,0.2)] hover:bg-[#2A2A2A]";

  const badgeStyle =
    variant === "outline"
      ? "bg-[#F5F5F5] text-[#1E1E1E]"
      : "bg-white text-[#1E1E1E]";

  return (
    <motion.button
      type={type}
      disabled={disabled}
      whileHover={disabled ? undefined : { scale: 1.01 }}
      whileTap={disabled ? undefined : { scale: 0.985 }}
      transition={{ type: "spring", stiffness: 500, damping: 32 }}
      className={`group flex min-h-[58px] cursor-pointer items-center justify-between gap-3 rounded-full p-1.5 pl-6 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
        fullWidth ? "w-full" : "w-auto"
      } ${containerStyle} ${className}`}
      {...rest}
    >
      <div className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold tracking-[-0.01em]">
          {label}
        </span>
        {sublabel && (
          <span
            className={`block truncate text-[11px] font-normal ${
              variant === "outline" ? "text-[#8C8C8C]" : "text-white/70"
            }`}
          >
            {sublabel}
          </span>
        )}
      </div>

      <span
        className={`flex h-[46px] min-w-[68px] shrink-0 items-center justify-center rounded-full px-4 transition-transform duration-200 group-hover:translate-x-0.5 ${badgeStyle}`}
      >
        {rightIcon === "custom" && customRightNode ? (
          customRightNode
        ) : rightIcon === "basket" ? (
          <ShoppingBag className="h-5 w-5 stroke-[1.9]" />
        ) : (
          <div ref={chevronsRef} className="flex items-center -space-x-2">
            <ChevronRight className="split-chevron h-4 w-4 stroke-[2.2] opacity-40" />
            <ChevronRight className="split-chevron h-4 w-4 stroke-[2.2] opacity-70" />
            <ChevronRight className="split-chevron h-4 w-4 stroke-[2.2] opacity-100" />
          </div>
        )}
      </span>
    </motion.button>
  );
}
