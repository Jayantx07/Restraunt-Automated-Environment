"use client";

import { useState, type FormEvent } from "react";
import { UserPlus, Users } from "lucide-react";
import type { AdminStaffDTO } from "@/backend/lib/admin-types";

interface StaffTabProps {
  staff: AdminStaffDTO[];
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function StaffTab({ staff, onRefresh, onToast }: StaffTabProps) {
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [pinResetId, setPinResetId] = useState<string | null>(null);
  const [newPin, setNewPin] = useState("");

  async function handleAddWaiter(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin)) {
      onToast("PIN must be exactly 4 digits.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), pin }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onToast(data.error ?? "Could not add waiter.");
        return;
      }
      setName("");
      setPin("");
      onToast("Waiter added.");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleActive(member: AdminStaffDTO) {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/staff/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !member.active }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onToast(data.error ?? "Could not update staff status.");
        return;
      }
      onToast(
        `${member.name} ${!member.active ? "activated" : "deactivated"}.`,
      );
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPin(memberId: string) {
    if (!/^\d{4}$/.test(newPin)) {
      onToast("New PIN must be exactly 4 digits.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/staff/${memberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: newPin }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onToast(data.error ?? "Could not reset PIN.");
        return;
      }
      setPinResetId(null);
      setNewPin("");
      onToast("PIN updated.");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="shadow-card rounded-[28px] border border-[#EFEFEF] bg-white p-5">
        <h2 className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
          <UserPlus className="h-4 w-4 text-[#F55905]" />
          Add Waiter
        </h2>
        <form
          onSubmit={handleAddWaiter}
          className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Waiter full name"
            className="min-h-11 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[13px]"
          />
          <input
            type="text"
            inputMode="numeric"
            pattern="\d{4}"
            maxLength={4}
            required
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
            placeholder="4-digit PIN (e.g. 5555)"
            className="min-h-11 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[13px]"
          />
          <button
            type="submit"
            disabled={busy}
            className="min-h-11 cursor-pointer rounded-full bg-[#1E1E1E] px-5 text-[13px] font-semibold text-white transition hover:bg-[#F55905] disabled:opacity-60"
          >
            Add Waiter
          </button>
        </form>
      </section>

      <section className="shadow-card rounded-[28px] border border-[#EFEFEF] bg-white p-5">
        <h2 className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
          <Users className="h-4 w-4 text-[#1E1E1E]" />
          Staff Directory ({staff.length})
        </h2>
        <ul className="mt-3 divide-y divide-[#F2F2F2]">
          {staff.map((member) => (
            <li key={member.id} className="py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-[14px] font-semibold text-[#1E1E1E]">
                      {member.name}
                    </p>
                    <span className="rounded-full bg-[#F3F3F3] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#5A5A5A]">
                      {member.role}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        member.active
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      {member.active ? "Active" : "Inactive"}
                    </span>
                  </div>
                  {member.email && (
                    <p className="mt-0.5 text-[12px] text-[#8C8C8C]">
                      {member.email}
                    </p>
                  )}
                </div>

                {member.role === "waiter" && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setPinResetId(
                          pinResetId === member.id ? null : member.id,
                        );
                        setNewPin("");
                      }}
                      className="min-h-9 cursor-pointer rounded-full border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[11px] font-semibold text-[#1E1E1E]"
                    >
                      Reset PIN
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleActive(member)}
                      className={`min-h-9 cursor-pointer rounded-full px-3.5 text-[11px] font-semibold ${
                        member.active
                          ? "border border-rose-200 bg-rose-50 text-rose-700"
                          : "border border-emerald-200 bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {member.active ? "Deactivate" : "Reactivate"}
                    </button>
                  </div>
                )}
              </div>

              {pinResetId === member.id && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-[#F7F7F7] p-3">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={newPin}
                    onChange={(e) =>
                      setNewPin(e.target.value.replace(/\D/g, "").slice(0, 4))
                    }
                    placeholder="New 4-digit PIN"
                    className="min-h-10 w-40 rounded-full border border-[#EBEBEB] bg-white px-3.5 text-sm"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleResetPin(member.id)}
                    className="min-h-10 cursor-pointer rounded-full bg-[#1E1E1E] px-4 text-xs font-bold text-white"
                  >
                    Save PIN
                  </button>
                  <button
                    type="button"
                    onClick={() => setPinResetId(null)}
                    className="min-h-10 cursor-pointer rounded-full px-3 text-xs font-semibold text-[#8C8C8C]"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
