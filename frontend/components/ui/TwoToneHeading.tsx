"use client";

import type { ReactNode } from "react";

interface TwoToneHeadingProps {
  primary: string;
  secondary?: string;
  as?: "h1" | "h2" | "h3" | "p";
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  children?: ReactNode;
}

const SIZE_CLASSES: Record<NonNullable<TwoToneHeadingProps["size"]>, string> = {
  sm: "text-[16px] leading-snug",
  md: "text-[19px] leading-snug",
  lg: "text-[24px] leading-tight",
  xl: "text-[28px] sm:text-[32px] leading-[1.15]",
};

export function TwoToneHeading({
  primary,
  secondary,
  as: Tag = "h1",
  size = "xl",
  className = "",
  children,
}: TwoToneHeadingProps) {
  return (
    <Tag
      className={`tracking-[-0.025em] ${SIZE_CLASSES[size]} ${className}`}
    >
      <span className="font-semibold text-[#1E1E1E]">{primary}</span>
      {secondary && (
        <>
          {" "}
          <span className="font-normal text-[#8E8E8E]">{secondary}</span>
        </>
      )}
      {children}
    </Tag>
  );
}
