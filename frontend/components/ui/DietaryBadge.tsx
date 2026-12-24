"use client";

interface DietaryBadgeProps {
  veg: boolean;
  size?: "xs" | "sm";
}

export function DietaryBadge({ veg, size = "sm" }: DietaryBadgeProps) {
  const outer = size === "xs" ? "h-3.5 w-3.5" : "h-4 w-4";
  const inner = size === "xs" ? "h-1.5 w-1.5" : "h-2 w-2";

  return (
    <span
      title={veg ? "Vegetarian" : "Non-Vegetarian"}
      aria-label={veg ? "Vegetarian" : "Non-Vegetarian"}
      className={`inline-flex shrink-0 items-center justify-center rounded-[4px] border ${outer} ${
        veg ? "border-emerald-600 bg-emerald-50/70" : "border-[#CF4409] bg-[#FFF2EA]"
      }`}
    >
      <span
        className={`rounded-full ${inner} ${
          veg ? "bg-emerald-600" : "bg-[#CF4409]"
        }`}
      />
    </span>
  );
}
