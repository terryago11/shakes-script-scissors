"use client";

import { useState } from "react";
import ThemeToggle from "@/components/ThemeToggle";
import { useProject } from "@/lib/project/ProjectStore";

/** A full load, because Next.js remembers which pages led to the login page while the login was expired. */
function openHomePage() {
  window.location.assign("/");
}

/** @param problem why nobody can sign in at the moment */
export default function LoginForm({ problem }: { problem: string | null }) {
  const { unsaved } = useProject();
  const [password, setPassword] = useState("");
  const [error, setError] = useState(problem);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "The server could not sign you in. Try again.");
        return;
      }
      const me = await fetch("/api/auth/me").then((r) => r.json());
      if (!me.isLoggedIn) {
        setError("Your browser did not keep the login. Allow cookies for this site, then try again.");
        return;
      }
      if (unsaved) setSignedIn(true);
      else openHomePage();
    } catch {
      setError("Network error — please try again");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-stone-50 dark:bg-stone-950">
      <div className="fixed top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-sm px-8 py-10 bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 shadow-sm">
        <h1 className="text-2xl font-bold text-stone-800 dark:text-stone-100 mb-1">✂ ShakesScriptScissors</h1>
        {signedIn ? (
          <>
            <p className="text-stone-500 dark:text-stone-400 text-sm mb-8">
              You are signed in. Download the backup below before you go on, because opening the home page drops the changes that are not saved.
            </p>
            <button
              onClick={openHomePage}
              className="w-full px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 dark:bg-amber-600 dark:hover:bg-amber-500 text-white font-semibold text-sm transition-colors"
            >
              Open the home page
            </button>
          </>
        ) : (
          <>
            <p className="text-stone-500 dark:text-stone-400 text-sm mb-8">Enter the team password to continue.</p>

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoFocus
                  required
                  className="w-full px-4 py-2 pr-16 border border-stone-300 dark:border-stone-600 rounded-lg text-sm bg-white dark:bg-stone-800 text-stone-800 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-stone-400 dark:text-stone-500 hover:text-stone-600 dark:hover:text-stone-300"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>

              {error && (
                <p className="text-red-600 dark:text-red-400 text-sm">{error}</p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 dark:bg-amber-600 dark:hover:bg-amber-500 text-white font-semibold text-sm transition-colors disabled:opacity-50"
              >
                {loading ? "Signing in…" : "Sign in"}
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
