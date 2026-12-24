"use client";

import { useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  CloudUpload,
  LogOut,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserCheck,
  X,
} from "lucide-react";
import {
  ARCADE_GAME_SLUGS,
  type ArcadeGameSlug,
  type PlayerGameProgressDTO,
  type PlayerProfileDTO,
} from "@/backend/domain/arcade";
import {
  applySyncedStoreCloudProgress,
  buildProgressSyncPayload,
  type ArcadeProgressStore,
} from "@/frontend/lib/arcade-progress";
import { createSupabaseBrowserClient } from "@/frontend/lib/supabase/client";

export const GAMER_AVATARS = ["⚡", "🔥", "👑", "🦊", "🐉", "🎯", "🚀", "💎"] as const;

interface GamerAccountModalProps {
  arcadeStore: ArcadeProgressStore;
  profile: PlayerProfileDTO | null;
  accessToken: string | null;
  userEmail: string | null;
  onClose: () => void;
  onAuthSynced: (payload: {
    accessToken: string;
    email: string | null;
    profile: PlayerProfileDTO;
    progressRows: PlayerGameProgressDTO[];
  }) => void;
  onSignedOut: () => void;
}

type AuthMode = "signin" | "signup";

export function GamerAccountModal({
  arcadeStore,
  profile,
  accessToken,
  userEmail,
  onClose,
  onAuthSynced,
  onSignedOut,
}: GamerAccountModalProps) {
  const [mode, setMode] = useState<AuthMode>("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [gamerTag, setGamerTag] = useState(profile?.gamer_tag ?? "");
  const [avatarEmoji, setAvatarEmoji] = useState(
    profile?.avatar_emoji ?? GAMER_AVATARS[0],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isSignedIn = Boolean(accessToken);

  async function syncProfileAndProgress(
    token: string,
    emailAddr: string | null,
    desiredTag: string,
    desiredAvatar: string,
    forceUpsertProfile: boolean,
  ) {
    let resolvedProfile: PlayerProfileDTO | null = null;
    let existingCloudRows: PlayerGameProgressDTO[] = [];

    if (forceUpsertProfile) {
      const profRes = await fetch("/api/arcade/profile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          gamerTag: desiredTag.trim(),
          avatarEmoji: desiredAvatar,
        }),
      });
      const profJson = (await profRes.json().catch(() => ({}))) as {
        profile?: PlayerProfileDTO;
        error?: string;
      };
      if (!profRes.ok || !profJson.profile) {
        throw new Error(profJson.error ?? "Could not save Gamer Profile.");
      }
      resolvedProfile = profJson.profile;
    } else {
      const getRes = await fetch("/api/arcade/profile", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const getJson = (await getRes.json().catch(() => ({}))) as {
        profile?: PlayerProfileDTO | null;
        progress?: PlayerGameProgressDTO[];
        error?: string;
      };
      if (!getRes.ok) {
        throw new Error(getJson.error ?? "Could not load Gamer Profile.");
      }
      resolvedProfile = getJson.profile ?? null;
      existingCloudRows = getJson.progress ?? [];
    }

    if (!resolvedProfile) {
      return null;
    }

    let runningStore = arcadeStore;
    let latestProfile = resolvedProfile;
    const syncedBySlug = new Map<ArcadeGameSlug, PlayerGameProgressDTO>();
    for (const row of existingCloudRows) {
      syncedBySlug.set(row.game_slug, row);
    }

    for (const slug of ARCADE_GAME_SLUGS) {
      const gameState = runningStore.games[slug];
      const hasActivity =
        slug === "tic-tac-toe-bolt" ||
        gameState.pendingXp > 0 ||
        gameState.pendingWins > 0 ||
        gameState.wins > 0 ||
        gameState.bestScore > 0;
      if (!hasActivity) continue;

      const syncRes = await fetch("/api/arcade/progress", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(buildProgressSyncPayload(runningStore, slug)),
      });

      const syncJson = (await syncRes.json().catch(() => ({}))) as {
        profile?: PlayerProfileDTO;
        progress?: PlayerGameProgressDTO;
        error?: string;
      };

      if (!syncRes.ok || !syncJson.profile) {
        throw new Error(syncJson.error ?? "Could not sync game progress.");
      }

      latestProfile = syncJson.profile;
      if (syncJson.progress) {
        syncedBySlug.set(slug, syncJson.progress);
      }
      runningStore = applySyncedStoreCloudProgress(
        runningStore,
        slug,
        syncJson.profile,
        syncJson.progress ?? null,
      );
    }

    onAuthSynced({
      accessToken: token,
      email: emailAddr,
      profile: latestProfile,
      progressRows: Array.from(syncedBySlug.values()),
    });
    return latestProfile;
  }

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("Cloud save is unavailable offline or without Supabase config.");
      return;
    }

    setBusy(true);
    try {
      if (mode === "signup") {
        const cleanTag = gamerTag.trim();
        if (cleanTag.length < 2) {
          setError("Choose a Gamer Tag with at least 2 characters.");
          return;
        }
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              gamer_tag: cleanTag,
              avatar_emoji: avatarEmoji,
            },
          },
        });
        if (signUpErr) {
          setError(signUpErr.message);
          return;
        }
        if (!data.session?.access_token) {
          setNotice(
            "Account created! Check your email to confirm, then sign in to sync your Arcade progress.",
          );
          setMode("signin");
          return;
        }

        await syncProfileAndProgress(
          data.session.access_token,
          data.user?.email ?? email.trim(),
          cleanTag,
          avatarEmoji,
          true,
        );
        setNotice("Gamer Profile created and local XP synced!");
        return;
      }

      // Sign in flow
      const { data, error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInErr || !data.session?.access_token) {
        setError(signInErr?.message ?? "Invalid email or password.");
        return;
      }

      const metaTag =
        typeof data.user?.user_metadata?.gamer_tag === "string"
          ? data.user.user_metadata.gamer_tag
          : "";
      const metaAvatar =
        typeof data.user?.user_metadata?.avatar_emoji === "string"
          ? data.user.user_metadata.avatar_emoji
          : GAMER_AVATARS[0];

      const existingOrSynced = await syncProfileAndProgress(
        data.session.access_token,
        data.user?.email ?? email.trim(),
        metaTag,
        metaAvatar,
        false,
      );

      if (!existingOrSynced) {
        if (metaTag.trim().length >= 2) {
          await syncProfileAndProgress(
            data.session.access_token,
            data.user?.email ?? email.trim(),
            metaTag,
            metaAvatar,
            true,
          );
          setNotice("Gamer Profile initialized & progress synced!");
        } else {
          onAuthSynced({
            accessToken: data.session.access_token,
            email: data.user?.email ?? email.trim(),
            profile: {
              id: data.user.id,
              gamer_tag: "",
              avatar_emoji: GAMER_AVATARS[0],
              total_xp: arcadeStore.totalXp,
            },
            progressRows: [],
          });
          setNotice("Signed in! Pick a Gamer Tag below to finish setup.");
        }
      } else {
        setNotice("Signed in & progress merged to cloud!");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete request.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateProfile(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await syncProfileAndProgress(
        accessToken,
        userEmail,
        gamerTag,
        avatarEmoji,
        true,
      );
      setNotice("Gamer Profile & XP synced!");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update profile.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    const supabase = createSupabaseBrowserClient();
    setBusy(true);
    try {
      await supabase?.auth.signOut();
      onSignedOut();
    } finally {
      setBusy(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-[#1E1E1E]/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Gamer Profile"
    >
      <motion.div
        initial={{ y: 28, opacity: 0, scale: 0.98 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 28, opacity: 0, scale: 0.98 }}
        transition={{ type: "spring", stiffness: 420, damping: 32 }}
        className="w-full max-w-md overflow-y-auto rounded-t-[30px] border border-[#EFEFEF] bg-white p-5 text-[#1E1E1E] shadow-2xl max-h-[90dvh] sm:rounded-[30px]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FFF2EA] text-[#F55905] ring-1 ring-[#F55905]/20">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-[16px] font-bold tracking-tight text-[#1E1E1E]">
                {isSignedIn ? "Gamer Profile" : "Save Your Arcade Progress"}
              </h4>
              <p className="text-[11px] text-[#7A7A7A]">
                Optional cloud sync for XP, levels &amp; boss badges
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close gamer profile"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#F7F7F7] text-[#5A5A5A] transition hover:bg-[#EFEFEF] hover:text-[#1E1E1E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[11px] leading-relaxed text-emerald-800">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>
            Ordering food never requires an account. Gamer Accounts save only
            game XP, campaign levels, and boss badges (never tied to food
            discounts or coupons).
          </span>
        </div>

        {error && (
          <p className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12px] font-medium text-rose-700">
            {error}
          </p>
        )}
        {notice && (
          <p className="mt-3 flex items-center gap-2 rounded-2xl border border-[#F55905]/25 bg-[#FFF2EA] px-3.5 py-2.5 text-[12px] font-medium text-[#8A2F07]">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#F55905]" />
            <span>{notice}</span>
          </p>
        )}

        {isSignedIn ? (
          <form onSubmit={handleUpdateProfile} className="mt-4 space-y-4">
            <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-3 text-center">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8C8C8C]">
                  Total XP
                </p>
                <p className="tabular-nums mt-0.5 text-[16px] font-bold text-[#F55905]">
                  {arcadeStore.totalXp}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8C8C8C]">
                  Total Wins
                </p>
                <p className="tabular-nums mt-0.5 text-[16px] font-bold text-[#1E1E1E]">
                  {Object.values(arcadeStore.games).reduce((s, g) => s + g.wins, 0)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8C8C8C]">
                  Bosses
                </p>
                <p className="tabular-nums mt-0.5 text-[16px] font-bold text-amber-600">
                  {Object.values(arcadeStore.games).reduce(
                    (s, g) => s + g.bossesDefeated,
                    0,
                  )}
                </p>
              </div>
            </div>

            {userEmail && (
              <p className="text-[11px] text-[#7A7A7A]">
                Signed in as{" "}
                <span className="font-semibold text-[#1E1E1E]">{userEmail}</span>
              </p>
            )}

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#7A7A7A]">
                Avatar
              </label>
              <div className="mt-1.5 grid grid-cols-8 gap-1.5">
                {GAMER_AVATARS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => setAvatarEmoji(emoji)}
                    className={`flex h-10 cursor-pointer items-center justify-center rounded-xl border text-lg transition ${
                      avatarEmoji === emoji
                        ? "border-[#F55905] bg-[#FFF2EA] shadow-xs"
                        : "border-[#EBEBEB] bg-[#F7F7F7] hover:bg-[#EFEFEF]"
                    }`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="gamer-tag-edit"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#7A7A7A]"
              >
                Gamer Tag
              </label>
              <input
                id="gamer-tag-edit"
                type="text"
                required
                minLength={2}
                maxLength={24}
                value={gamerTag}
                onChange={(e) => setGamerTag(e.target.value)}
                placeholder="e.g. BoltMaster"
                className="mt-1.5 min-h-11 w-full rounded-2xl border border-[#E5E5E5] bg-[#F7F7F7] px-3.5 text-[14px] text-[#1E1E1E] placeholder:text-[#9A9A9A] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex gap-2.5">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1E1E1E] px-4 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#2B2B2B] disabled:opacity-60"
              >
                <CloudUpload className="h-4 w-4 text-[#F55905]" />
                <span>{busy ? "Syncing..." : "Save & Sync XP"}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleSignOut}
                className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#E5E5E5] bg-[#F7F7F7] px-4 text-[12px] font-semibold text-[#5A5A5A] transition hover:bg-[#EFEFEF] hover:text-[#1E1E1E]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-4">
            <div className="grid grid-cols-2 gap-1.5 rounded-full border border-[#EBEBEB] bg-[#F7F7F7] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError(null);
                }}
                className={`min-h-9 cursor-pointer rounded-full text-[12px] font-semibold transition ${
                  mode === "signup"
                    ? "bg-[#1E1E1E] text-white shadow-xs"
                    : "text-[#5A5A5A] hover:text-[#1E1E1E]"
                }`}
              >
                Create Profile
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setError(null);
                }}
                className={`min-h-9 cursor-pointer rounded-full text-[12px] font-semibold transition ${
                  mode === "signin"
                    ? "bg-[#1E1E1E] text-white shadow-xs"
                    : "text-[#5A5A5A] hover:text-[#1E1E1E]"
                }`}
              >
                Sign In
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="mt-4 space-y-3.5">
              {mode === "signup" && (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#7A7A7A]">
                      Pick Avatar
                    </label>
                    <div className="mt-1.5 grid grid-cols-8 gap-1.5">
                      {GAMER_AVATARS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => setAvatarEmoji(emoji)}
                          className={`flex h-9 cursor-pointer items-center justify-center rounded-xl border text-base transition ${
                            avatarEmoji === emoji
                              ? "border-[#F55905] bg-[#FFF2EA]"
                              : "border-[#EBEBEB] bg-[#F7F7F7] hover:bg-[#EFEFEF]"
                          }`}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="gamer-tag-signup"
                      className="block text-[11px] font-semibold uppercase tracking-wider text-[#7A7A7A]"
                    >
                      Gamer Tag
                    </label>
                    <input
                      id="gamer-tag-signup"
                      type="text"
                      required
                      minLength={2}
                      maxLength={24}
                      value={gamerTag}
                      onChange={(e) => setGamerTag(e.target.value)}
                      placeholder="e.g. JaipurAce"
                      className="mt-1 min-h-11 w-full rounded-2xl border border-[#E5E5E5] bg-[#F7F7F7] px-3.5 text-[14px] text-[#1E1E1E] placeholder:text-[#9A9A9A] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="gamer-email"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[#7A7A7A]"
                >
                  Email
                </label>
                <input
                  id="gamer-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 min-h-11 w-full rounded-2xl border border-[#E5E5E5] bg-[#F7F7F7] px-3.5 text-[14px] text-[#1E1E1E] placeholder:text-[#9A9A9A] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="gamer-password"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[#7A7A7A]"
                >
                  Password
                </label>
                <input
                  id="gamer-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete={
                    mode === "signup" ? "new-password" : "current-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="mt-1 min-h-11 w-full rounded-2xl border border-[#E5E5E5] bg-[#F7F7F7] px-3.5 text-[14px] text-[#1E1E1E] placeholder:text-[#9A9A9A] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 py-2.5 text-[11px] text-[#5A5A5A]">
                <span className="flex items-center gap-1.5">
                  <Trophy className="h-3.5 w-3.5 text-[#F55905]" />
                  Ready to sync:
                </span>
                <span className="tabular-nums font-semibold text-[#1E1E1E]">
                  {arcadeStore.totalXp} XP ·{" "}
                  {Object.values(arcadeStore.games).reduce((s, g) => s + g.wins, 0)} wins
                </span>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1E1E1E] px-5 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#2B2B2B] disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4 text-[#F55905]" />
                <span>
                  {busy
                    ? "Connecting..."
                    : mode === "signup"
                      ? "Create Gamer Account & Sync"
                      : "Sign In & Merge Progress"}
                </span>
              </button>
            </form>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
