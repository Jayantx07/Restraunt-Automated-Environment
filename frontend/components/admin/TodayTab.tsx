"use client";

import { useRef } from "react";
import { Award, Percent, ShoppingBag, Star, TrendingUp } from "lucide-react";
import { formatRupeesFromPaise } from "@/backend/domain/money";
import { useGsapStagger } from "@/frontend/lib/animations";
import type { AdminTodayStatsDTO } from "@/backend/lib/admin-types";

interface TodayTabProps {
  today: AdminTodayStatsDTO;
}

export function TodayTab({ today }: TodayTabProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  useGsapStagger(containerRef, ".kpi-bento", today.totalOrders);

  return (
    <div ref={containerRef} className="space-y-5">
      {/* KPI Bento Cards inspired by Image 5 Visual Language */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        {/* Highlight Orange Card */}
        <div className="kpi-bento bg-brand-gradient col-span-2 flex flex-col justify-between rounded-[28px] p-5 text-white shadow-[0_14px_34px_rgba(245,89,5,0.24)] sm:col-span-1">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/85">
              Total Sales (Paid)
            </p>
            <TrendingUp className="h-4 w-4 text-white/90" />
          </div>
          <div className="mt-4">
            <p className="tabular-nums text-[28px] font-bold leading-none tracking-[-0.025em]">
              {formatRupeesFromPaise(today.totalSalesPaise)}
            </p>
            <p className="mt-2 text-[12px] text-white/85">
              {today.paidTablesCount} paid table
              {today.paidTablesCount === 1 ? "" : "s"}
            </p>
          </div>
        </div>

        {/* Obsidian Dark Card */}
        <div className="kpi-bento flex flex-col justify-between rounded-[28px] bg-[#1E1E1E] p-5 text-white shadow-[0_14px_32px_rgba(30,30,30,0.16)]">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/70">
              Total Orders
            </p>
            <ShoppingBag className="h-4 w-4 text-[#F55905]" />
          </div>
          <div className="mt-4">
            <p className="tabular-nums text-[28px] font-bold leading-none tracking-[-0.025em]">
              {today.totalOrders}
            </p>
            <p className="mt-2 text-[12px] text-white/65">
              Confirmed kitchen rounds
            </p>
          </div>
        </div>

        {/* Clean White Card 1 */}
        <div className="kpi-bento shadow-card flex flex-col justify-between rounded-[28px] border border-[#EFEFEF] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
              Offers Used
            </p>
            <Percent className="h-4 w-4 text-[#F55905]" />
          </div>
          <div className="mt-4">
            <p className="tabular-nums text-[28px] font-bold leading-none tracking-[-0.025em] text-[#1E1E1E]">
              {today.offersUsed.reduce((sum, o) => sum + o.timesApplied, 0)}
            </p>
            <p className="mt-2 text-[12px] text-[#8C8C8C]">
              {formatRupeesFromPaise(
                today.offersUsed.reduce(
                  (sum, o) => sum + o.totalDiscountPaise,
                  0,
                ),
              )}{" "}
              saved
            </p>
          </div>
        </div>

        {/* Clean White Card 2 */}
        <div className="kpi-bento shadow-card flex flex-col justify-between rounded-[28px] border border-[#EFEFEF] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
              Average Rating
            </p>
            <Star className="h-4 w-4 fill-[#F55905] text-[#F55905]" />
          </div>
          <div className="mt-4">
            <p className="tabular-nums text-[28px] font-bold leading-none tracking-[-0.025em] text-[#1E1E1E]">
              {today.averageRating !== null ? `${today.averageRating} ★` : "—"}
            </p>
            <p className="mt-2 text-[12px] text-[#8C8C8C]">
              {today.ratingCount} rating{today.ratingCount === 1 ? "" : "s"}{" "}
              today
            </p>
          </div>
        </div>
      </div>

      {/* Top Dishes & Offers Breakdown */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="shadow-card rounded-[28px] border border-[#EFEFEF] bg-white p-5">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[#F55905]" />
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
              Top Dishes Today
            </h2>
          </div>

          {today.topDishes.length === 0 ? (
            <p className="mt-4 text-[13px] text-[#8C8C8C]">
              No confirmed orders yet today.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[#F2F2F2]">
              {today.topDishes.map((dish, idx) => (
                <li
                  key={dish.menuItemId}
                  className="flex items-center justify-between py-3 text-[13px]"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold ${
                        idx === 0
                          ? "bg-[#F55905] text-white"
                          : "bg-[#F7F7F7] text-[#1E1E1E]"
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div>
                      <p className="font-semibold text-[#1E1E1E]">
                        {dish.name}
                      </p>
                      <p className="text-[11px] text-[#8C8C8C]">
                        {dish.qty} ordered
                      </p>
                    </div>
                  </div>
                  <span className="tabular-nums rounded-full bg-[#F7F7F7] px-3 py-1 text-[12px] font-semibold text-[#1E1E1E]">
                    {formatRupeesFromPaise(dish.revenuePaise)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="shadow-card rounded-[28px] border border-[#EFEFEF] bg-white p-5">
          <div className="flex items-center gap-2">
            <Percent className="h-4 w-4 text-[#F55905]" />
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
              Offers Used Today
            </h2>
          </div>

          {today.offersUsed.length === 0 ? (
            <p className="mt-4 text-[13px] text-[#8C8C8C]">
              No offers applied on paid tables yet today.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[#F2F2F2]">
              {today.offersUsed.map((offer) => (
                <li
                  key={offer.offerId}
                  className="flex items-center justify-between py-3 text-[13px]"
                >
                  <div>
                    <p className="font-semibold text-[#1E1E1E]">
                      {offer.offerName}
                    </p>
                    <p className="text-[11px] text-[#8C8C8C]">
                      Applied {offer.timesApplied} time
                      {offer.timesApplied === 1 ? "" : "s"}
                    </p>
                  </div>
                  <span className="tabular-nums rounded-full bg-emerald-50 px-3 py-1 text-[12px] font-semibold text-emerald-700">
                    -{formatRupeesFromPaise(offer.totalDiscountPaise)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
