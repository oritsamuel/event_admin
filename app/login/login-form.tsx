"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function LoginForm({ data }: { data?: string }) {
  const router = useRouter();
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [tenantMismatch, setTenantMismatch] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const tenantUrl = data ? `/?data=${encodeURIComponent(data)}` : "/";

  useEffect(() => {
    if (data) window.sessionStorage.setItem("tenant-data", data);

    const sessionUrl = data
      ? `/api/auth/session?data=${encodeURIComponent(data)}`
      : "/api/auth/session";

    fetch(sessionUrl, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return;

        const session = await response.json();
        if (session.tenantMatches === false) {
          setTenantMismatch(true);
          return;
        }

        router.replace(tenantUrl);
      })
      .catch(() => undefined);
  }, [data, router, tenantUrl]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phoneNumber: phoneNumber.trim(),
          password,
          data,
        }),
      });
      const result = await response.json();

      if (!response.ok || result.success !== true) {
        throw new Error(result.error || "Unable to sign in. Check your phone number and password.");
      }

      router.replace(tenantUrl);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to sign in. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="login-page-shell">
      <aside className="login-brand-panel">
        <div className="login-brand-inner">
          <div  aria-hidden="true">
            <Image src="/HB%20light.png" alt="Hulubeje" width={4500} height={1738} className="login-wordmark" />
          </div>
          <p>ADMIN PORTAL</p>

          <ul className="login-feature-list">
            <li>Event and ticket management</li>
            <li>QR ticket scanning and redemption</li>
            <li>Sales and transaction reporting</li>
          </ul>
        </div>
      </aside>

      <main className="login-form-panel">
        <div className="login-card">
          {data ? (
            <>
              <h2>Welcome back</h2>
              <p>Sign in to your Hulubeje account</p>
              {tenantMismatch && (
                <p className="login-error" role="status">
                  This browser is signed in to a different company. Sign in below to switch.
                </p>
              )}

              <form onSubmit={handleSubmit} className="login-form">
            <label className="login-field-label" htmlFor="phone-number">Phone number</label>
            <input
              id="phone-number"
              type="tel"
              autoComplete="tel"
              value={phoneNumber}
              onChange={(event) => setPhoneNumber(event.target.value)}
              placeholder="Enter your phone number"
              required
            />

            <label className="login-field-label" htmlFor="password">Password</label>
            <div className="login-password-wrap">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                required
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? "◉" : "◌"}
              </button>
            </div>

            {error && <p className="login-error" role="alert">{error}</p>}

            <button type="submit" className="login-submit-button" disabled={isSubmitting}>
              {isSubmitting ? "Signing in..." : "Sign In"}
            </button>
              </form>
            </>
          ) : (
            <>
              <h2>Company login link required</h2>
              <p>Open the company-specific login link provided by your administrator to sign in.</p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}