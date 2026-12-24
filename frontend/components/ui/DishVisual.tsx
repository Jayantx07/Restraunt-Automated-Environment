"use client";

import { Flame, IceCreamBowl, Soup, Utensils, Wheat } from "lucide-react";

interface DishVisualProps {
  name: string;
  photoUrl?: string | null;
  veg?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function DishVisual({
  name,
  photoUrl,
  veg = true,
  size = "md",
  className = "",
}: DishVisualProps) {
  if (photoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt={name}
        className={`h-full w-full object-cover ${className}`}
        loading="lazy"
      />
    );
  }

  const lower = name.toLowerCase();
  const iconDim =
    size === "lg" ? "h-14 w-14" : size === "sm" ? "h-5 w-5" : "h-9 w-9";

  let Icon = Utensils;
  if (
    lower.includes("naan") ||
    lower.includes("roti") ||
    lower.includes("paratha") ||
    lower.includes("rice") ||
    lower.includes("biryani")
  ) {
    Icon = Wheat;
  } else if (
    lower.includes("dal") ||
    lower.includes("paneer") ||
    lower.includes("sabzi") ||
    lower.includes("masala")
  ) {
    Icon = Soup;
  } else if (
    lower.includes("tikka") ||
    lower.includes("tandoor") ||
    lower.includes("kabab") ||
    lower.includes("chilli")
  ) {
    Icon = Flame;
  } else if (
    lower.includes("lassi") ||
    lower.includes("jamun") ||
    lower.includes("halwa") ||
    lower.includes("ghewar")
  ) {
    Icon = IceCreamBowl;
  }

  return (
    <div
      className={`flex h-full w-full items-center justify-center ${
        veg
          ? "bg-gradient-to-br from-[#F7F7F7] via-white to-[#FFF2EA]"
          : "bg-gradient-to-br from-[#F7F7F7] via-white to-[#FFEBE2]"
      } ${className}`}
    >
      <Icon
        className={`${iconDim} stroke-[1.6] ${
          veg ? "text-[#F55905]" : "text-[#CF4409]"
        }`}
      />
    </div>
  );
}
