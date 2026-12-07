"use client";

import { formatRupeesFromPaise } from "@/domain/money";
import type { AdminTodayStatsDTO } from "@/lib/admin-types";

interface TodayTabProps {
  today: AdminTodayStatsDTO;
}

export function TodayTab({ today }: TodayTabProps) {
  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Total Sales (Paid)
          </p>
          <p className="mt-1 text-2xl font-bold text-stone-900">
            {formatRupeesFromPaise(today.totalSalesPaise)}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {today.paidTablesCount} paid table
            {today.paidTablesCount === 1 ? "" : "s"}
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Total Orders
          </p>
          <p className="mt-1 text-2xl font-bold text-stone-900">
            {today.totalOrders}
          </p>
          <p className="mt-1 text-xs text-stone-500">Confirmed kitchen rounds</p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Offers Used
          </p>
          <p className="mt-1 text-2xl font-bold text-stone-900">
            {today.offersUsed.reduce((sum, o) => sum + o.timesApplied, 0)}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {formatRupeesFromPaise(
              today.offersUsed.reduce(
                (sum, o) => sum + o.totalDiscountPaise,
                0,
              ),
            )}{" "}
            saved
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Average Rating
          </p>
          <p className="mt-1 text-2xl font-bold text-stone-900">
            {today.averageRating !== null ? `${today.averageRating} ★` : "—"}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {today.ratingCount} rating{today.ratingCount === 1 ? "" : "s"} today
          </p>
        </div>
      </div>

      {/* Top Dishes */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
        <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
          Top Dishes Today
        </h2>
        {today.topDishes.length === 0 ? (
          <p className="mt-3 text-sm text-stone-500">
            No confirmed orders yet today.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-stone-100">
            {today.topDishes.map((dish, idx) => (
              <li
                key={dish.menuItemId}
                className="flex items-center justify-between py-2.5 text-sm"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-900">
                    {idx + 1}
                  </span>
                  <div>
                    <p className="font-semibold text-stone-900">{dish.name}</p>
                    <p className="text-xs text-stone-500">{dish.qty} ordered</p>
                  </div>
                </div>
                <span className="font-bold text-stone-900">
                  {formatRupeesFromPaise(dish.revenuePaise)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Offers Breakdown */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
        <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
          Offers Used Today
        </h2>
        {today.offersUsed.length === 0 ? (
          <p className="mt-3 text-sm text-stone-500">
            No offers applied on paid tables yet today.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-stone-100">
            {today.offersUsed.map((offer) => (
              <li
                key={offer.offerId}
                className="flex items-center justify-between py-2.5 text-sm"
              >
                <div>
                  <p className="font-semibold text-stone-900">
                    {offer.offerName}
                  </p>
                  <p className="text-xs text-stone-500">
                    Applied {offer.timesApplied} time
                    {offer.timesApplied === 1 ? "" : "s"}
                  </p>
                </div>
                <span className="font-bold text-emerald-700">
                  -{formatRupeesFromPaise(offer.totalDiscountPaise)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
