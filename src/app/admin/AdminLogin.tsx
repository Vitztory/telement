"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

const MESSAGES: Record<string, string> = {
  wrong: "Wrong password.",
  rateLimited: "Too many attempts. Try again in 15 minutes.",
  disabled: "Admin is off. Set ADMIN_PASSWORD (12+ chars) and ADMIN_SESSION_SECRET (32+ chars) on the server.",
};

export function AdminLogin() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }) });
      const data = (await res.json().catch(() => ({}))) as { reason?: string };
      if (res.ok) {
        setPassword("");
        router.refresh();
      } else setError(MESSAGES[data.reason ?? ""] ?? "Sign-in failed.");
    } catch {
      setError("Network error.");
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="mx-auto mt-24 max-w-sm space-y-4 rounded-card border border-line bg-card p-6 shadow-soft">
      <h1 className="text-xl font-bold">Pilot admin</h1>
      <label htmlFor="admin-password" className="block text-sm font-semibold">
        Password
      </label>
      <input
        id="admin-password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="min-h-11 w-full rounded-xl border border-line bg-paper px-4"
      />
      <button type="submit" disabled={busy || !password} className="min-h-11 w-full rounded-full bg-brand font-semibold text-on-brand disabled:opacity-40">
        Sign in
      </button>
      <p role="status" className="min-h-5 text-sm text-danger">
        {error}
      </p>
    </form>
  );
}

export function AdminLogout() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="min-h-9 rounded-full border border-line px-4 text-sm font-semibold hover:bg-sunken"
      onClick={async () => {
        await fetch("/api/admin/login", { method: "DELETE" });
        router.refresh();
      }}
    >
      Sign out
    </button>
  );
}
