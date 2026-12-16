"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const json = await res
      .json()
      .catch(() => ({ error: "เข้าสู่ระบบไม่สำเร็จ" }));
    if (!res.ok) {
      setError(json.error ?? "เข้าสู่ระบบไม่สำเร็จ");
      setBusy(false);
      return;
    }
    router.replace("/runs");
    router.refresh();
  }

  return (
    <main className="mx-auto mt-24 max-w-sm rounded-lg bg-surface p-8">
      <h1 className="text-xl font-bold">เข้าสู่ระบบ KSMapping</h1>
      <form onSubmit={signIn} className="mt-6 flex flex-col gap-3">
        <label htmlFor="email" className="text-sm">
          อีเมล
        </label>
        <input
          id="email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="rounded-md border border-line px-3 py-2"
        />
        <label htmlFor="password" className="text-sm">
          รหัสผ่าน
        </label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="rounded-md border border-line px-3 py-2"
        />
        {error && (
          <p className="text-sm text-missing" role="alert">
            {error}
          </p>
        )}
        <button disabled={busy} className="btn-primary mt-2">
          {busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
        </button>
      </form>
    </main>
  );
}
