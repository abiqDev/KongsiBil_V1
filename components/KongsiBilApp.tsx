"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { AnimatePresence, LayoutGroup, MotionConfig, motion } from "motion/react";
import { createClient } from "@/lib/supabase/client";
import { formatRM, Locale, tr } from "@/lib/i18n";

type Screen = "dashboard" | "rooms" | "bills" | "members" | "add" | "profile";
type Category = "utility" | "groceries" | "other";

interface Profile {
  id: string;
  display_name: string;
  bank_account_hint: string | null;
  duitnow_qr_path: string | null;
}

interface RoomSummary {
  id: string;
  code: string;
  name: string;
  room_members?: { role: string }[];
}

interface MemberBalance {
  user_id: string;
  display_name: string;
  role: string;
  duitnow_qr_path: string | null;
  bank_account_hint: string | null;
  net_cents: number;
}

interface Bill {
  id: string;
  title: string;
  category: Category;
  total_cents: number;
  paid_by: string;
  bill_date: string;
  receipt_path: string | null;
  bill_splits: { user_id: string; share_cents: number }[];
}

function LanguageSwitcher({
  locale,
  onChange,
}: {
  locale: Locale;
  onChange: (locale: Locale) => void;
}) {
  const id = useId();

  return (
    <MotionConfig reducedMotion="user">
      <LayoutGroup id={id}>
        <div className="language-switch" role="radiogroup" aria-label="Language">
          {(["en", "ms"] as const).map((code) => (
            <button
              key={code}
              type="button"
              role="radio"
              aria-checked={locale === code}
              onClick={() => onChange(code)}
            >
              {locale === code && (
                <motion.span
                  layoutId="language-indicator"
                  className="language-switch-indicator"
                  aria-hidden="true"
                  transition={{ type: "spring", bounce: 0.16, duration: 0.34 }}
                />
              )}
              <span className="language-switch-label">{code.toUpperCase()}</span>
            </button>
          ))}
        </div>
      </LayoutGroup>
    </MotionConfig>
  );
}

const AVATAR_CLASSES = ["avatar-aina", "avatar-ali", "avatar-abu", "avatar-siti"];

function avatarClass(index: number) {
  return AVATAR_CLASSES[index % AVATAR_CLASSES.length];
}

function categoryMeta(category: Category, t: (s: string) => string) {
  if (category === "utility") return { label: t("Utiliti"), cls: "category-utility", iconCls: "utility-icon" };
  if (category === "groceries") return { label: t("Barang kongsi"), cls: "category-grocery", iconCls: "grocery-icon" };
  return { label: t("Lain-lain"), cls: "category-other", iconCls: "wifi-icon" };
}

export default function KongsiBilApp() {
  const supabase = useMemo(() => createClient(), []);
  const [locale, setLocale] = useState<Locale>("ms");
  const t = useCallback((text: string) => tr(locale, text), [locale]);

  const [authReady, setAuthReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [displayNameInput, setDisplayNameInput] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  const [screen, setScreen] = useState<Screen>("dashboard");
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [members, setMembers] = useState<MemberBalance[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [loadingRoom, setLoadingRoom] = useState(false);
  const [loadingBootstrap, setLoadingBootstrap] = useState(false);
  const [bootstrapFailed, setBootstrapFailed] = useState(false);
  const [deletingBillId, setDeletingBillId] = useState<string | null>(null);
  const [removingMemberId, setRemovingMemberId] = useState<string | null>(null);

  // Room forms
  const [joinCode, setJoinCode] = useState("");
  const [newRoomName, setNewRoomName] = useState("");
  const [newRoomCode, setNewRoomCode] = useState("");
  const [roomError, setRoomError] = useState("");

  // Bills filter
  const [billFilter, setBillFilter] = useState<"all" | Category>("all");

  // Add bill form
  const [addMode, setAddMode] = useState<"manual" | "scan">("manual");
  const [billTitle, setBillTitle] = useState("");
  const [billAmount, setBillAmount] = useState("");
  const [billCategory, setBillCategory] = useState<Category>("utility");
  const [billDate, setBillDate] = useState("");
  const [billPaidBy, setBillPaidBy] = useState("");
  const [splitMemberIds, setSplitMemberIds] = useState<string[]>([]);
  const [receiptPath, setReceiptPath] = useState<string | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [billBusy, setBillBusy] = useState(false);
  const [billFeedback, setBillFeedback] = useState("");

  // Payment / DuitNow QR modal
  const [payOpen, setPayOpen] = useState(false);
  const [qrSignedUrl, setQrSignedUrl] = useState<string | null>(null);
  const [settleBusy, setSettleBusy] = useState(false);

  // Profile form
  const [profName, setProfName] = useState("");
  const [profBank, setProfBank] = useState("");
  const [profBusy, setProfBusy] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const loadRoomDetail = useCallback(async (roomId: string) => {
    setLoadingRoom(true);
    try {
      const res = await fetch(`/api/rooms/${roomId}`, { cache: "no-store" });
      if (!res.ok) return false;
      const data = await res.json();
      const loadedMembers: MemberBalance[] = data.members ?? [];
      setMembers(loadedMembers);
      setBills(data.bills ?? []);
      setSplitMemberIds(loadedMembers.map((m) => m.user_id));
      return true;
    } finally {
      setLoadingRoom(false);
    }
  }, []);

  const loadBootstrap = useCallback(async () => {
    setLoadingBootstrap(true);
    try {
      const [profRes, roomsRes] = await Promise.all([fetch("/api/profile"), fetch("/api/rooms")]);
      if (!profRes.ok || !roomsRes.ok) {
        setBootstrapFailed(true);
        return;
      }
      const [{ profile: p }, { rooms: list }] = await Promise.all([profRes.json(), roomsRes.json()]);
      setProfile(p);
      setProfName(p.display_name ?? "");
      setProfBank(p.bank_account_hint ?? "");
      setRooms(list ?? []);
      if (list?.length) {
        const saved = localStorage.getItem("kongsibil-room-id");
        const chosen = list.find((r: RoomSummary) => r.id === saved)?.id ?? list[0].id;
        if (!(await loadRoomDetail(chosen))) {
          setBootstrapFailed(true);
          return;
        }
        setActiveRoomId(chosen);
      } else {
        setScreen("rooms");
      }
      setBootstrapFailed(false);
    } catch {
      setBootstrapFailed(true);
    } finally {
      setLoadingBootstrap(false);
    }
  }, [loadRoomDetail]);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      const savedLocale = localStorage.getItem("kongsibil-locale");
      if (savedLocale === "en" || savedLocale === "ms") setLocale(savedLocale);
      setBillDate(new Date().toISOString().slice(0, 10));
      setUserId(data.user?.id ?? null);
      setAuthReady(true);
      if (data.user) {
        setBillPaidBy(data.user.id);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const uid = session?.user?.id ?? null;
      setUserId(uid);
      if (uid) {
        setBillPaidBy(uid);
      } else {
        setBootstrapFailed(false);
        setProfile(null);
        setRooms([]);
        setActiveRoomId(null);
        setMembers([]);
        setBills([]);
      }
    });

    return () => sub.subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => {
    if (userId) void loadBootstrap();
  }, [userId, loadBootstrap]);

  function switchLocale(next: Locale) {
    setLocale(next);
    localStorage.setItem("kongsibil-locale", next);
  }

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    setAuthBusy(true);
    try {
      const res =
        authMode === "signin"
          ? await supabase.auth.signInWithPassword({ email, password })
          : await supabase.auth.signUp({
              email,
              password,
              options: { data: { display_name: displayNameInput.trim() || email.split("@")[0] } },
            });
      if (res.error) setAuthError(res.error.message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    setScreen("dashboard");
  }

  async function selectRoom(roomId: string) {
    setActiveRoomId(roomId);
    localStorage.setItem("kongsibil-room-id", roomId);
    setScreen("dashboard");
    await loadRoomDetail(roomId);
  }

  async function handleJoinRoom(e: React.FormEvent) {
    e.preventDefault();
    setRoomError("");
    if (!joinCode.trim()) return;
    const res = await fetch("/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "join", code: joinCode.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      setRoomError(data.error ?? "Failed to join room");
      return;
    }
    setJoinCode("");
    await loadBootstrap();
    await selectRoom(data.room.id);
    showToast(`${data.room.name} (${data.room.code})`);
  }

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    setRoomError("");
    if (!newRoomName.trim()) return;
    const res = await fetch("/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create",
        name: newRoomName.trim(),
        code: newRoomCode.trim() || undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setRoomError(data.error ?? "Failed to create room");
      return;
    }
    setNewRoomName("");
    setNewRoomCode("");
    await loadBootstrap();
    await selectRoom(data.room.id);
    showToast(`${data.room.name} (${data.room.code})`);
  }

  async function handleReceiptUpload(file: File) {
    if (!userId) return;
    setOcrBusy(true);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const path = `${userId}/${Date.now()}.${ext}`;
      const upload = await supabase.storage.from("receipts").upload(path, file);
      if (!upload.error) setReceiptPath(path);

      const form = new FormData();
      form.append("image", file);
      const res = await fetch("/api/ocr", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error ?? "OCR failed");
        return;
      }
      setBillTitle(data.title);
      setBillAmount((data.total_cents / 100).toFixed(2));
      setBillCategory(data.category);
      if (data.bill_date) setBillDate(data.bill_date);
      setAddMode("manual");
      showToast(locale === "en" ? "Receipt scanned. Review details and save." : "Resit diimbas. Semak butiran dan simpan.");
    } finally {
      setOcrBusy(false);
    }
  }

  async function handleCreateBill(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRoomId) return;
    setBillFeedback("");
    const totalCents = Math.round(Number(billAmount) * 100);
    if (!Number.isInteger(totalCents) || totalCents <= 0) {
      setBillFeedback(locale === "en" ? "Enter a valid amount." : "Masukkan jumlah yang sah.");
      return;
    }
    if (splitMemberIds.length === 0) {
      setBillFeedback(locale === "en" ? "Select at least one member." : "Pilih sekurang-kurangnya seorang ahli.");
      return;
    }
    setBillBusy(true);
    try {
      const res = await fetch("/api/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: activeRoomId,
          title: billTitle.trim(),
          category: billCategory,
          totalCents,
          paidBy: billPaidBy || userId,
          billDate: billDate || undefined,
          receiptPath: receiptPath ?? undefined,
          splitMemberIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBillFeedback(data.error ?? "Failed to save bill");
        return;
      }
      setBillTitle("");
      setBillAmount("");
      setReceiptPath(null);
      await loadRoomDetail(activeRoomId);
      setScreen("bills");
      showToast(locale === "en" ? "Bill saved." : "Bil disimpan.");
    } finally {
      setBillBusy(false);
    }
  }

  async function handleDeleteBill(billId: string) {
    if (!activeRoomId || deletingBillId) return;
    setDeletingBillId(billId);
    try {
      const res = await fetch(`/api/bills/${billId}`, { method: "DELETE" });
      if (!res.ok) {
        showToast(t("Bil tidak dapat dipadam. Sila cuba lagi."));
        return;
      }
      await loadRoomDetail(activeRoomId);
      showToast(locale === "en" ? "Bill deleted." : "Bil dipadam.");
    } catch {
      showToast(t("Bil tidak dapat dipadam. Sila cuba lagi."));
    } finally {
      setDeletingBillId(null);
    }
  }

  async function handleRemoveHousemate(member: MemberBalance) {
    if (
      !activeRoomId ||
      removingMemberId ||
      member.user_id === userId ||
      member.role !== "member" ||
      Number(member.net_cents) !== 0
    ) return;
    const message = locale === "en"
      ? `Remove ${member.display_name} from this room? Their bill history will remain.`
      : `Keluarkan ${member.display_name} daripada bilik ini? Sejarah bil mereka akan kekal.`;
    if (!window.confirm(message)) return;

    setRemovingMemberId(member.user_id);
    try {
      const res = await fetch(`/api/rooms/${activeRoomId}/members/${member.user_id}`, { method: "DELETE" });
      if (!res.ok) {
        showToast(res.status === 409 ? t("Selesaikan baki ahli ini sebelum mengeluarkannya.") : t("Ahli tidak dapat dikeluarkan. Cuba lagi."));
        return;
      }
      await loadRoomDetail(activeRoomId);
      showToast(t("Ahli berjaya dikeluarkan."));
    } catch {
      showToast(t("Ahli tidak dapat dikeluarkan. Cuba lagi."));
    } finally {
      setRemovingMemberId(null);
    }
  }

  async function openPaymentModal(creditor: MemberBalance) {
    setPayOpen(true);
    setQrSignedUrl(null);
    if (creditor.duitnow_qr_path) {
      const { data } = await supabase.storage
        .from("duitnow-qr")
        .createSignedUrl(creditor.duitnow_qr_path, 300);
      if (data?.signedUrl) setQrSignedUrl(data.signedUrl);
    }
  }

  async function handleSettle(creditor: MemberBalance, amountCents: number) {
    if (!activeRoomId || !userId || amountCents <= 0) return;
    setSettleBusy(true);
    try {
      const res = await fetch("/api/settlements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: activeRoomId,
          fromUserId: userId,
          toUserId: creditor.user_id,
          amountCents,
          note: "DuitNow QR",
        }),
      });
      if (res.ok) {
        setPayOpen(false);
        await loadRoomDetail(activeRoomId);
        showToast(locale === "en" ? "Payment recorded." : "Bayaran direkodkan.");
      }
    } finally {
      setSettleBusy(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfBusy(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: profName.trim(),
          bankAccountHint: profBank.trim() || null,
        }),
      });
      if (res.ok) {
        const { profile: updated } = await res.json();
        setProfile(updated);
        if (activeRoomId) await loadRoomDetail(activeRoomId);
        showToast(locale === "en" ? "Profile updated." : "Profil dikemas kini.");
      }
    } finally {
      setProfBusy(false);
    }
  }

  async function handleQrUpload(file: File) {
    if (!userId) return;
    const ext = file.name.split(".").pop() || "png";
    const path = `${userId}/duitnow.${ext}`;
    const { error } = await supabase.storage.from("duitnow-qr").upload(path, file, { upsert: true });
    if (error) {
      showToast(error.message);
      return;
    }
    const res = await fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ duitnowQrPath: path }),
    });
    if (res.ok) {
      const { profile: updated } = await res.json();
      setProfile(updated);
      showToast(locale === "en" ? "DuitNow QR uploaded." : "QR DuitNow dimuat naik.");
    }
  }

  const activeRoom = rooms.find((r) => r.id === activeRoomId) ?? null;
  const me = members.find((m) => m.user_id === userId) ?? null;
  const isRoomCoordinator = me?.role === "coordinator";
  const myNet = Number(me?.net_cents ?? 0);
  const topCreditor =
    members
      .filter((m) => m.user_id !== userId && Number(m.net_cents) > 0)
      .sort((a, b) => Number(b.net_cents) - Number(a.net_cents))[0] ?? null;

  const filteredBills = bills.filter((b) => billFilter === "all" || b.category === billFilter);
  const totalMonthCents = bills.reduce((sum, b) => sum + b.total_cents, 0);
  const myTotalShareCents = bills.reduce(
    (sum, b) => sum + (b.bill_splits.find((s) => s.user_id === userId)?.share_cents ?? 0),
    0
  );

  const previewCents = Math.round(Number(billAmount || 0) * 100);
  const perPersonCents =
    previewCents > 0 && splitMemberIds.length > 0 ? Math.floor(previewCents / splitMemberIds.length) : 0;

  if (!authReady) {
    return (
      <div className="app-frame" style={{ display: "grid", placeItems: "center", minHeight: "100vh" }}>
        <p className="page-subtitle">KongsiBil...</p>
      </div>
    );
  }

  if (!userId) {
    return (
      <div className="app-frame" style={{ display: "grid", placeItems: "center", minHeight: "100vh", padding: "1.5rem" }}>
        <form className="form-panel" style={{ width: "100%", maxWidth: 420 }} onSubmit={handleAuth}>
          <div className="page-heading" style={{ marginBottom: "1rem" }}>
            <div>
              <h1 style={{ fontSize: "1.75rem" }}>KongsiBil</h1>
              <p className="page-subtitle">
                {authMode === "signin" ? t("Log masuk") : t("Daftar akaun")}
              </p>
            </div>
            <LanguageSwitcher locale={locale} onChange={switchLocale} />
          </div>

          <div className="field-grid" style={{ gridTemplateColumns: "1fr" }}>
            {authMode === "signup" && (
              <label className="field">
                {t("Nama paparan")}
                <input required value={displayNameInput} onChange={(e) => setDisplayNameInput(e.target.value)} placeholder="Aina" />
              </label>
            )}
            <label className="field">
              {t("E-mel")}
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="aina@kongsibil.local" />
            </label>
            <div className="field">
              <label htmlFor="auth-password">{t("Kata laluan")}</label>
              <div className="password-input-wrap">
                <input
                  id="auth-password"
                  type={passwordVisible ? "text" : "password"}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••"
                />
                <button
                  className="password-toggle"
                  type="button"
                  aria-label={t(passwordVisible ? "Sembunyikan kata laluan" : "Lihat kata laluan")}
                  aria-pressed={passwordVisible}
                  onClick={() => setPasswordVisible((visible) => !visible)}
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24">
                    {passwordVisible ? (
                      <>
                        <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                        <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5.7 0 9 7 9 7a15 15 0 0 1-3.2 4.1M6.2 6.2C3.9 7.7 3 12 3 12s3.3 7 9 7a9 9 0 0 0 3-.5" />
                      </>
                    ) : (
                      <>
                        <path d="M2.5 12s3.4-6 9.5-6 9.5 6 9.5 6-3.4 6-9.5 6-9.5-6-9.5-6Z" />
                        <circle cx="12" cy="12" r="2.5" />
                      </>
                    )}
                  </svg>
                </button>
              </div>
            </div>
          </div>

          {authError && <p className="form-error">{authError}</p>}

          <div className="form-actions" style={{ flexDirection: "column", alignItems: "stretch", gap: "0.75rem" }}>
            <button className="button button-primary" type="submit" disabled={authBusy}>
              {authMode === "signin" ? t("Log masuk") : t("Daftar akaun")}
            </button>
            <button
              className="button button-outline"
              type="button"
              onClick={() => {
                setAuthMode("signin");
                setEmail("aina@kongsibil.local");
                setPassword("password123");
              }}
            >
              {t("Isi akaun demo (Aina)")}
            </button>
            <button
              className="text-action"
              type="button"
              style={{ justifyContent: "center" }}
              onClick={() => setAuthMode(authMode === "signin" ? "signup" : "signin")}
            >
              {authMode === "signin" ? t("Daftar akaun") : t("Log masuk")}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="app-frame">
      <header className="topbar">
        <button className="brand" type="button" onClick={() => setScreen("dashboard")} style={{ background: "none", border: 0, cursor: "pointer" }}>
          <span>Kongsi<span>Bil</span></span>
        </button>

        <button className="room-switch" type="button" onClick={() => setScreen("rooms")} aria-label={t("Tukar bilik")}>
          <span className="room-switch-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M4 20V5.8a1.8 1.8 0 0 1 1.8-1.8h12.4A1.8 1.8 0 0 1 20 5.8V20M3 20h18M9 8h.01M15 8h.01M9 12h.01M15 12h.01M10 20v-4h4v4" /></svg>
          </span>
          <span className="room-switch-copy">
            <strong>{activeRoom?.name ?? t("Pilih bilik anda")}</strong>
            <small>{activeRoom ? `${activeRoom.code} · ${members.length} ${t("Ahli").toLowerCase()}` : t("Tukar bilik")}</small>
          </span>
          <svg className="chevron" aria-hidden="true" viewBox="0 0 24 24"><path d="m8 10 4 4 4-4" /></svg>
        </button>

        <LanguageSwitcher locale={locale} onChange={switchLocale} />

        <button className="profile-button" type="button" onClick={() => setScreen("profile")}>
          <span className="avatar avatar-aina">{(profile?.display_name ?? "A")[0]}</span>
          <span className="profile-name">{profile?.display_name ?? "Ahli"}</span>
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m8 10 4 4 4-4" /></svg>
        </button>
      </header>

      <div className="app-layout">
        <aside className="sidebar" aria-label="Main navigation">
          <p className="sidebar-label">{t("Ruang anda")}</p>
          <button className={`nav-item ${screen === "dashboard" ? "is-active" : ""}`} type="button" onClick={() => setScreen("dashboard")}>
            <svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/></svg>
            <span>{t("Ringkasan")}</span>
          </button>
          <button className={`nav-item ${screen === "bills" ? "is-active" : ""}`} type="button" onClick={() => setScreen("bills")}>
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 3h8l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M15 3v5h5M9 13h6M9 17h6"/></svg>
            <span>{t("Semua bil")}</span>
          </button>
          <button className={`nav-item ${screen === "members" ? "is-active" : ""}`} type="button" onClick={() => setScreen("members")}>
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM20 8v6M23 11h-6"/></svg>
            <span>{t("Ahli rumah")}</span>
            <span className="nav-count">{members.length}</span>
          </button>
          <div className="sidebar-divider" />
          <p className="sidebar-label">{t("Pintasan")}</p>
          <button
            className="nav-item"
            type="button"
            onClick={async () => {
              if (!activeRoom) return;
              await navigator.clipboard?.writeText(activeRoom.code).catch(() => {});
              showToast(`${t("Kod bilik")}: ${activeRoom.code}`);
            }}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.4M8.7 13.3l6.6 4.4"/></svg>
            <span>{t("Kongsi bilik")}</span>
          </button>
          <button className="nav-item" type="button" onClick={handleSignOut}>
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>
            <span>{t("Log keluar")}</span>
          </button>
        </aside>

        <main id="main-content" tabIndex={-1}>
          {bootstrapFailed && (
            <section className="view form-panel">
              <p role="alert" className="page-subtitle">
                {locale === "en"
                  ? "Could not load your account and rooms. Check your connection and try again."
                  : "Akaun dan bilik anda tidak dapat dimuatkan. Semak sambungan dan cuba lagi."}
              </p>
              <button className="button button-outline" type="button" disabled={loadingBootstrap} onClick={() => void loadBootstrap()}>
                {locale === "en" ? "Try again" : "Cuba lagi"}
              </button>
            </section>
          )}
          {screen === "dashboard" && (
            <section className="view is-visible">
              <div className="page-heading">
                <div>
                  <h1>Hai, {profile?.display_name ?? "Ahli"}</h1>
                  <p className="page-subtitle">
                    {activeRoom ? `${activeRoom.name} · ${activeRoom.code}` : t("Pilih bilik anda")}
                    {loadingRoom ? " · ..." : ""}
                  </p>
                </div>
                {activeRoom && (
                  <button className="button button-dark heading-action" type="button" onClick={() => setScreen("add")}>
                    <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>
                    <span>{t("Tambah bil")}</span>
                  </button>
                )}
              </div>

              {activeRoom && (
                <>
                  <section className="balance-card">
                    <div className="balance-main">
                      <div className="balance-kicker">
                        <span className="balance-icon" aria-hidden="true">
                          <svg viewBox="0 0 24 24"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H20v14H5.5A2.5 2.5 0 0 1 3 16.5z"/><path d="M3 8h14M16 13h.01"/></svg>
                        </span>
                        <h2>{t("Baki bersih anda")}</h2>
                      </div>
                      <p className="balance-amount">
                        {myNet > 0 ? "+" : myNet < 0 ? "-" : ""}
                        {formatRM(myNet)}
                      </p>
                      <p className="balance-note">
                        {myNet < 0 && topCreditor
                          ? `${t("Anda perlu bayar")} ${topCreditor.display_name}`
                          : myNet > 0
                            ? t("Anda perlu terima")
                            : t("Baki anda selesai")}
                      </p>
                    </div>

                    {myNet < 0 && topCreditor && (
                      <div className="balance-side">
                        <div className="balance-person">
                          <span className="avatar avatar-ali">{topCreditor.display_name[0]}</span>
                          <span>
                            <strong>{topCreditor.display_name}</strong>
                            <small>{topCreditor.bank_account_hint ?? "DuitNow QR"}</small>
                          </span>
                        </div>
                        <div className="balance-divider" />
                        <div className="balance-actions">
                          <button className="button button-pay" type="button" onClick={() => openPaymentModal(topCreditor)}>
                            {t("Papar QR DuitNow")}
                          </button>
                          <button
                            className="button button-whatsapp"
                            type="button"
                            onClick={async () => {
                              const msg = `Hai ${topCreditor.display_name}, saya nak selesaikan baki bil rumah ${formatRM(Math.abs(myNet))}. — ${profile?.display_name ?? ""} · ${activeRoom.name}`;
                              await navigator.clipboard?.writeText(msg).catch(() => {});
                              showToast(msg);
                            }}
                          >
                            <span>{t("Salin nudge WhatsApp")}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </section>

                  <section className="section-block">
                    <div className="section-heading">
                      <div>
                        <h2>{t("Aktiviti terkini")}</h2>
                        <p>{t("Bil dan bayaran rumah anda")}</p>
                      </div>
                      <button className="text-action" type="button" onClick={() => setScreen("bills")}>
                        {t("Lihat semua")}
                      </button>
                    </div>
                    <div className="activity-list">
                      {bills.length === 0 && <p className="page-subtitle">{t("Tiada bil lagi. Tambah bil pertama anda!")}</p>}
                      {bills.slice(0, 3).map((bill) => {
                        const meta = categoryMeta(bill.category, t);
                        const payer = members.find((m) => m.user_id === bill.paid_by)?.display_name ?? "—";
                        const myShare = bill.bill_splits.find((s) => s.user_id === userId)?.share_cents ?? 0;
                        return (
                          <article className="activity-row" key={bill.id}>
                            <span className={`activity-icon ${meta.iconCls}`} aria-hidden="true">
                              <svg viewBox="0 0 24 24"><path d="m13 2-3 8h7l-6 12 2-9H6z"/></svg>
                            </span>
                            <div className="activity-info">
                              <strong>{bill.title}</strong>
                              <span><i className={`category ${meta.cls}`}>{meta.label}</i><span>{t("Dibayar oleh")} {payer}</span></span>
                            </div>
                            <div className="activity-amount">
                              <strong>{formatRM(bill.total_cents)}</strong>
                              <span>{t("Bahagian anda")} <b>{formatRM(myShare)}</b></span>
                            </div>
                            <time>{bill.bill_date}</time>
                          </article>
                        );
                      })}
                    </div>
                  </section>

                  <section className="section-block members-section">
                    <div className="section-heading">
                      <div>
                        <h2>{t("Ahli serumah")}</h2>
                        <p>{members.length} {t("Ahli").toLowerCase()}</p>
                      </div>
                      <button className="text-action" type="button" onClick={() => setScreen("members")}>{t("Urus ahli")}</button>
                    </div>
                    <div className="member-strip">
                      {members.map((m, idx) => {
                        const net = Number(m.net_cents);
                        return (
                          <div className="member-card" key={m.user_id}>
                            <span className={`avatar ${avatarClass(idx)}`}>{m.display_name[0]}</span>
                            <span>
                              <strong>{m.display_name}</strong>
                              <small>{m.user_id === userId ? t("Anda") : net > 0 ? t("Perlu terima") : net < 0 ? t("Perlu bayar") : t("Selesai")}</small>
                            </span>
                            <span className={`member-status ${net === 0 ? "status-settled" : "status-credit"}`}>
                              {net === 0 ? t("Lunas") : `${net > 0 ? "+" : "-"}${formatRM(net)}`}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </>
              )}
            </section>
          )}

          {screen === "rooms" && (
            <section className="view is-visible">
              <div className="page-heading">
                <div>
                  <h1>{t("Pilih bilik anda")}</h1>
                  <p className="page-subtitle">{t("Masuk ke bilik sedia ada atau mulakan yang baru.")}</p>
                </div>
              </div>
              {roomError && <p className="form-error">{roomError}</p>}
              <div className="room-page-grid">
                {rooms.map((room) => (
                  <article className={`room-card ${room.id === activeRoomId ? "current-room" : ""}`} key={room.id}>
                    <h2>{room.name}</h2>
                    <p style={{ fontFamily: "var(--font-mono)" }}>{room.code}</p>
                    <button className="button button-dark" type="button" onClick={() => selectRoom(room.id)}>
                      {t("Masuk bilik")}
                    </button>
                  </article>
                ))}

                <form className="room-card join-card" onSubmit={handleJoinRoom}>
                  <h2>{t("Masuk bilik sedia ada")}</h2>
                  <p>{t("Minta kod bilik daripada rakan serumah.")}</p>
                  <label htmlFor="join-code">{t("Kod bilik")}</label>
                  <input id="join-code" value={joinCode} onChange={(e) => setJoinCode(e.target.value)} placeholder="SISIRAN-A501" />
                  <button className="button button-dark" type="submit">{t("Masuk bilik")}</button>
                </form>

                <form className="room-card join-card" onSubmit={handleCreateRoom}>
                  <h2>{t("Cipta bilik baru")}</h2>
                  <label htmlFor="new-room-name">{t("Nama bilik")}</label>
                  <input id="new-room-name" value={newRoomName} onChange={(e) => setNewRoomName(e.target.value)} placeholder="Sisiran A501" required />
                  <label htmlFor="new-room-code">{t("Kod bilik")} (optional)</label>
                  <input id="new-room-code" value={newRoomCode} onChange={(e) => setNewRoomCode(e.target.value)} placeholder="SISIRAN-A501" />
                  <button className="button button-primary" type="submit">{t("Cipta bilik baru")}</button>
                </form>
              </div>
            </section>
          )}

          {screen === "bills" && (
            <section className="view is-visible">
              <div className="page-heading">
                <div>
                  <h1>{t("Semua bil")}</h1>
                  <p className="page-subtitle">{activeRoom?.name}</p>
                </div>
                <button className="button button-dark heading-action" type="button" onClick={() => setScreen("add")}>
                  <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>
                  <span>{t("Tambah bil")}</span>
                </button>
              </div>
              <div className="bill-summary">
                <div><span>{t("Jumlah keseluruhan")}</span><strong>{formatRM(totalMonthCents)}</strong></div>
                <div><span>{t("Rekod bil")}</span><strong>{bills.length}</strong></div>
                <div><span>{t("Bahagian anda")}</span><strong>{formatRM(myTotalShareCents)}</strong></div>
              </div>
              <div className="section-heading bill-list-heading">
                <h2>{t("Semua bil")}</h2>
                <select
                  className="filter-button"
                  value={billFilter}
                  onChange={(e) => setBillFilter(e.target.value as "all" | Category)}
                >
                  <option value="all">{t("Semua bil")}</option>
                  <option value="utility">{t("Utiliti")}</option>
                  <option value="groceries">{t("Barang kongsi")}</option>
                  <option value="other">{t("Lain-lain")}</option>
                </select>
              </div>
              <div className="activity-list full-bill-list">
                {filteredBills.map((bill) => {
                  const meta = categoryMeta(bill.category, t);
                  const payer = members.find((m) => m.user_id === bill.paid_by)?.display_name ?? "—";
                  const myShare = bill.bill_splits.find((s) => s.user_id === userId)?.share_cents ?? 0;
                  return (
                    <article className="activity-row" key={bill.id}>
                      <span className={`activity-icon ${meta.iconCls}`} aria-hidden="true">
                        <svg viewBox="0 0 24 24"><path d="m13 2-3 8h7l-6 12 2-9H6z"/></svg>
                      </span>
                      <div className="activity-info">
                        <strong>{bill.title}</strong>
                        <span><i className={`category ${meta.cls}`}>{meta.label}</i><span>{t("Dibayar oleh")} {payer}</span></span>
                      </div>
                      <div className="activity-amount">
                        <strong>{formatRM(bill.total_cents)}</strong>
                        <span>{t("Bahagian anda")} <b>{formatRM(myShare)}</b></span>
                      </div>
                      <button
                        className="text-action"
                        type="button"
                        disabled={deletingBillId !== null}
                        onClick={() => handleDeleteBill(bill.id)}
                      >
                        {t(deletingBillId === bill.id ? "Memadam..." : "Padam")}
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {screen === "members" && (
            <section className="view is-visible">
              <div className="page-heading">
                <div>
                  <h1>{t("Ahli serumah")}</h1>
                  <p className="page-subtitle">{activeRoom?.name}</p>
                </div>
                <button
                  className="button button-dark heading-action"
                  type="button"
                  onClick={async () => {
                    if (!activeRoom) return;
                    await navigator.clipboard?.writeText(activeRoom.code).catch(() => {});
                    showToast(`${t("Kod bilik")}: ${activeRoom.code}`);
                  }}
                >
                  <span>{t("Jemput ahli")}</span>
                </button>
              </div>
              <MotionConfig reducedMotion="user">
                <div className="member-page-list">
                  <AnimatePresence initial={false}>
                    {members.map((m, idx) => {
                      const net = Number(m.net_cents);
                      const canRemove = isRoomCoordinator && m.user_id !== userId && m.role === "member";
                      return (
                        <motion.article
                          className="member-detail"
                          key={m.user_id}
                          layout
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, x: -12, scale: 0.98 }}
                          transition={{ duration: 0.2, ease: "easeOut" }}
                        >
                          <span className={`avatar ${avatarClass(idx)}`}>{m.display_name[0]}</span>
                          <span className="member-detail-copy">
                            <strong>{m.display_name}</strong>
                            <small>{m.role === "coordinator" ? t("Penyelaras bilik") : t("Ahli serumah")}</small>
                          </span>
                          <span className="member-detail-balance">
                            <strong>{net === 0 ? t("Lunas") : `${net > 0 ? "+" : "-"}${formatRM(net)}`}</strong>
                            <small>{net > 0 ? t("Perlu terima") : net < 0 ? t("Perlu bayar") : t("Selesai")}</small>
                          </span>
                          {canRemove && (
                            <motion.button
                              className="member-remove"
                              type="button"
                              aria-label={`${t("Keluarkan ahli")}: ${m.display_name}`}
                              title={net !== 0 ? t("Selesaikan baki ahli ini sebelum mengeluarkannya.") : t("Keluarkan ahli")}
                              disabled={net !== 0 || removingMemberId !== null}
                              whileTap={net === 0 ? { scale: 0.9 } : undefined}
                              onClick={() => handleRemoveHousemate(m)}
                            >
                              <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 14h12l1-14M9 7V4h6v3" /></svg>
                            </motion.button>
                          )}
                        </motion.article>
                      );
                    })}
                  </AnimatePresence>
                </div>
              </MotionConfig>
              {activeRoom && (
                <aside className="room-code-panel">
                  <div>
                    <span>{t("Kod bilik anda")}</span>
                    <strong>{activeRoom.code}</strong>
                    <small>{t("Kongsi kod ini supaya rakan boleh masuk.")}</small>
                  </div>
                  <button
                    className="button button-outline"
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard?.writeText(activeRoom.code).catch(() => {});
                      showToast(`${t("Kod bilik")}: ${activeRoom.code}`);
                    }}
                  >
                    {t("Kongsi kod")}
                  </button>
                </aside>
              )}
            </section>
          )}

          {screen === "add" && (
            <section className="view is-visible add-view">
              <div className="page-heading add-heading">
                <div>
                  <button className="back-button" type="button" onClick={() => setScreen("dashboard")}>
                    <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg>
                    {t("Kembali ke ringkasan")}
                  </button>
                  <h1>{t("Tambah bil")}</h1>
                </div>
              </div>

              <div className="mode-switch">
                <button className={`mode-tab ${addMode === "manual" ? "is-selected" : ""}`} type="button" onClick={() => setAddMode("manual")}>
                  {t("Masuk manual")}
                </button>
                <button className={`mode-tab ${addMode === "scan" ? "is-selected" : ""}`} type="button" onClick={() => setAddMode("scan")}>
                  {t("Imbas resit AI")} <span className="ai-tag">AI</span>
                </button>
              </div>

              {addMode === "manual" ? (
                <form className="form-panel" onSubmit={handleCreateBill}>
                  <div className="form-section">
                    <div className="form-section-heading">
                      <span className="step-number">1</span>
                      <div><h2>{t("Maklumat bil")}</h2></div>
                    </div>
                    <div className="field-grid">
                      <label className="field field-wide">
                        {t("Nama bil")}
                        <input required value={billTitle} onChange={(e) => setBillTitle(e.target.value)} placeholder="Bil elektrik TNB" />
                      </label>
                      <label className="field">
                        {t("Jumlah (RM)")}
                        <input required type="number" min="0.01" step="0.01" value={billAmount} onChange={(e) => setBillAmount(e.target.value)} placeholder="0.00" />
                      </label>
                      <label className="field">
                        {t("Kategori")}
                        <select value={billCategory} onChange={(e) => setBillCategory(e.target.value as Category)}>
                          <option value="utility">{t("Utiliti")}</option>
                          <option value="groceries">{t("Barang kongsi")}</option>
                          <option value="other">{t("Lain-lain")}</option>
                        </select>
                      </label>
                      <label className="field">
                        {t("Tarikh")}
                        <input type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} />
                      </label>
                    </div>
                  </div>

                  <div className="form-section">
                    <div className="form-section-heading">
                      <span className="step-number">2</span>
                      <div><h2>{t("Siapa yang bayar?")}</h2></div>
                    </div>
                    <div className="payer-options">
                      {members.map((m, idx) => (
                        <button
                          key={m.user_id}
                          type="button"
                          className={`payer-option ${billPaidBy === m.user_id ? "is-selected" : ""}`}
                          onClick={() => setBillPaidBy(m.user_id)}
                        >
                          <span className={`avatar ${avatarClass(idx)}`}>{m.display_name[0]}</span>
                          <span>{m.display_name}</span>
                          <span className="radio-dot" />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="form-section">
                    <div className="form-section-heading">
                      <span className="step-number">3</span>
                      <div><h2>{t("Bahagikan bil")}</h2></div>
                    </div>
                    <div className="share-members">
                      {members.map((m, idx) => {
                        const checked = splitMemberIds.includes(m.user_id);
                        return (
                          <label key={m.user_id}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSplitMemberIds((prev) =>
                                  e.target.checked ? [...prev, m.user_id] : prev.filter((id) => id !== m.user_id)
                                )
                              }
                            />
                            <span className="check-ui" />
                            <span className={`avatar ${avatarClass(idx)}`}>{m.display_name[0]}</span>
                            <span>{m.display_name}</span>
                            <span className="share-amount">
                              {checked ? formatRM(perPersonCents) : t("Tidak berkongsi")}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {billFeedback && <p className="form-feedback">{billFeedback}</p>}
                  <div className="form-actions">
                    <button className="button button-outline" type="button" onClick={() => setScreen("dashboard")}>{t("Batal")}</button>
                    <button className="button button-primary" type="submit" disabled={billBusy}>{t("Simpan bil")}</button>
                  </div>
                </form>
              ) : (
                <div className="scan-panel">
                  <div className="scan-intro">
                    <h2>{t("Imbas resit anda")}</h2>
                    <p>{t("Muat naik gambar resit yang jelas. Item dan harga boleh disemak sebelum disimpan.")}</p>
                  </div>
                  <label className="upload-zone" htmlFor="receipt-file">
                    <input
                      id="receipt-file"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={ocrBusy}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleReceiptUpload(file);
                      }}
                    />
                    <strong>{ocrBusy ? t("Mengimbas resit dengan AI...") : t("Pilih gambar resit")}</strong>
                    <span className="button button-outline">{t("Pilih fail")}</span>
                  </label>
                  <button className="button button-outline scan-back" type="button" onClick={() => setAddMode("manual")}>
                    {t("Masuk butiran manual")}
                  </button>
                </div>
              )}
            </section>
          )}

          {screen === "profile" && (
            <section className="view is-visible">
              <div className="page-heading">
                <div>
                  <h1>{t("Profil anda")}</h1>
                </div>
              </div>
              <form className="form-panel" onSubmit={handleSaveProfile}>
                <div className="field-grid">
                  <label className="field">
                    {t("Nama paparan")}
                    <input required value={profName} onChange={(e) => setProfName(e.target.value)} />
                  </label>
                  <label className="field">
                    {t("Petunjuk akaun bank")}
                    <input value={profBank} onChange={(e) => setProfBank(e.target.value)} placeholder="Maybank •••• 6543" />
                  </label>
                  <label className="field field-wide">
                    {t("Muat naik QR DuitNow")}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleQrUpload(file);
                      }}
                    />
                  </label>
                </div>
                <div className="form-actions">
                  <button className="button button-outline" type="button" onClick={handleSignOut}>{t("Log keluar")}</button>
                  <button className="button button-primary" type="submit" disabled={profBusy}>{t("Simpan profil")}</button>
                </div>
              </form>
            </section>
          )}
        </main>
      </div>

      <MotionConfig reducedMotion="user">
        <LayoutGroup id="mobile-navigation">
          <motion.nav
            className="bottom-nav"
            aria-label="Mobile navigation"
            initial={{ y: 14, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: "spring", stiffness: 360, damping: 30 }}
          >
            <motion.button
              className={`mobile-nav-item ${screen === "dashboard" ? "is-active" : ""}`}
              type="button"
              onClick={() => setScreen("dashboard")}
              whileTap={{ scale: 0.92 }}
              aria-current={screen === "dashboard" ? "page" : undefined}
            >
              {screen === "dashboard" && <motion.span layoutId="mobile-nav-indicator" className="mobile-nav-indicator" aria-hidden="true" />}
              <span>{t("Ringkasan")}</span>
            </motion.button>
            <motion.button
              className={`mobile-nav-item ${screen === "bills" ? "is-active" : ""}`}
              type="button"
              onClick={() => setScreen("bills")}
              whileTap={{ scale: 0.92 }}
              aria-current={screen === "bills" ? "page" : undefined}
            >
              {screen === "bills" && <motion.span layoutId="mobile-nav-indicator" className="mobile-nav-indicator" aria-hidden="true" />}
              <span>{t("Bil")}</span>
            </motion.button>
            <motion.button
              className="mobile-add"
              type="button"
              onClick={() => setScreen("add")}
              aria-label={t("Tambah bil")}
              whileTap={{ scale: 0.9 }}
            >
              <motion.svg aria-hidden="true" viewBox="0 0 24 24" whileTap={{ rotate: 90 }}>
                <path d="M12 5v14M5 12h14" />
              </motion.svg>
            </motion.button>
            <motion.button
              className={`mobile-nav-item ${screen === "members" ? "is-active" : ""}`}
              type="button"
              onClick={() => setScreen("members")}
              whileTap={{ scale: 0.92 }}
              aria-current={screen === "members" ? "page" : undefined}
            >
              {screen === "members" && <motion.span layoutId="mobile-nav-indicator" className="mobile-nav-indicator" aria-hidden="true" />}
              <span>{t("Ahli")}</span>
            </motion.button>
            <motion.button
              className={`mobile-nav-item ${screen === "rooms" ? "is-active" : ""}`}
              type="button"
              onClick={() => setScreen("rooms")}
              whileTap={{ scale: 0.92 }}
              aria-current={screen === "rooms" ? "page" : undefined}
            >
              {screen === "rooms" && <motion.span layoutId="mobile-nav-indicator" className="mobile-nav-indicator" aria-hidden="true" />}
              <span>{t("Bilik")}</span>
            </motion.button>
          </motion.nav>
        </LayoutGroup>
      </MotionConfig>

      {payOpen && topCreditor && (
        <dialog className="dialog" open>
          <div className="payment-header">
            <h2>{topCreditor.display_name}</h2>
            <p>{activeRoom?.name} · DuitNow QR</p>
          </div>
          {qrSignedUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qrSignedUrl} alt="DuitNow QR" style={{ width: "100%", maxHeight: 240, objectFit: "contain", borderRadius: 12 }} />
          ) : (
            <div className="qr-placeholder">
              <span>{t("Kod QR belum dimuat naik")}</span>
            </div>
          )}
          <div className="payment-total">
            <span>{t("Jumlah untuk dibayar")}</span>
            <strong>{formatRM(Math.abs(myNet))}</strong>
          </div>
          {topCreditor.bank_account_hint && (
            <button
              className="bank-copy"
              type="button"
              onClick={async () => {
                await navigator.clipboard?.writeText(topCreditor.bank_account_hint ?? "").catch(() => {});
                showToast(topCreditor.bank_account_hint ?? "");
              }}
            >
              <span><strong>{topCreditor.bank_account_hint}</strong></span>
              <span className="copy-label">{t("Salin butiran")}</span>
            </button>
          )}
          <div className="dialog-actions">
            <button
              className="button button-primary"
              type="button"
              disabled={settleBusy}
              onClick={() => handleSettle(topCreditor, Math.abs(myNet))}
            >
              {t("Tandakan selesai bayar")}
            </button>
            <button className="button button-outline" type="button" onClick={() => setPayOpen(false)}>
              {t("Tutup")}
            </button>
          </div>
        </dialog>
      )}

      {toastMsg && (
        <div className="toast-region" aria-live="polite">
          <div className="toast">{toastMsg}</div>
        </div>
      )}
    </div>
  );
}
