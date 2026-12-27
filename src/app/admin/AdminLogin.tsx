"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

const MESSAGES: Record<string, string> = {
  wrong: "Wrong password. If a password manager filled it in, it may still hold an old one: try typing it.",
  rateLimited: "Too many attempts. Try again in 15 minutes.",
  disabled: "Admin is off. Set ADMIN_PASSWORD (12+ chars) and ADMIN_SESSION_SECRET (32+ chars) on the server.",
};

export function AdminLogin() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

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
      } else {
        setError(MESSAGES[data.reason ?? ""] ?? "Sign-in failed.");
        // Clear a rejected (possibly autofilled, stale) password so the next try starts empty, with focus back on it.
        if (data.reason === "wrong") {
          setPassword("");
          inputRef.current?.focus();
        }
      }
    } catch {
      setError("Network error.");
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="mx-auto mt-24 max-w-sm space-y-4 rounded-card border border-line bg-card p-6 shadow-soft">
      <h1 className="text-xl font-bold">Pilot admin</h1>
      {/* A fixed, hidden username, so password managers save and update one "admin" entry for this site
          instead of guessing, and offer to update it when the password changes. */}
      <input type="text" name="username" autoComplete="username" value="admin" readOnly hidden aria-hidden="true" />
      <label htmlFor="admin-password" className="block text-sm font-semibold">
        Password
      </label>
      <input
        id="admin-password"
        ref={inputRef}
        type="password"
        name="password"
        autoComplete="current-password"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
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
