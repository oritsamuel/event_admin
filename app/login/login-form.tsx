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
          <Image src="/HB%20light.png" alt="Hulubeje" width={4500} height={1738} className="login-wordmark" priority />
          <p className="login-brand-caption">ADMIN PORTAL</p>

          <ul className="login-feature-list">
            <li>Event and ticket management</li>
            <li>QR ticket scanning and redemption</li>
            <li>Sales and transaction reporting</li>
          </ul>
        </div>
      </aside>

      <main className="login-form-panel">
        <div className="login-card">
          <div className="login-lock-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <rect x="5.5" y="10" width="13" height="10" rx="2.5" />
              <path d="M8.5 10V7.5a3.5 3.5 0 0 1 7 0V10" />
              <circle cx="12" cy="15" r="1.35" />
              <path d="M12 16.35V17.8" />
            </svg>
          </div>

          {data ? (
            <>
              <h2>Welcome <span>back</span></h2>
              <p className="login-card-subtitle">Sign in to your Hulubeje account</p>
              {tenantMismatch && (
                <p className="login-error" role="status">
                  This browser is signed in to a different company. Sign in below to switch.
                </p>
              )}

              <form onSubmit={handleSubmit} className="login-form">
                <div className="login-field">
                  <label className="login-field-label" htmlFor="phone-number">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="2.5" width="11" height="19" rx="2" /><path d="M10 5h4M11 18.5h2" /></svg>
                    Phone number
                  </label>
                  <input
                    id="phone-number"
                    type="tel"
                    autoComplete="tel"
                    value={phoneNumber}
                    onChange={(event) => setPhoneNumber(event.target.value)}
                    placeholder=""
                    required
                  />
                </div>

                <div className="login-field">
                  <label className="login-field-label" htmlFor="password">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /><circle cx="12" cy="15.5" r="1" /></svg>
                    Password
                  </label>
                  <div className="login-password-wrap">
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder=""
                      required
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        {showPassword
                          ? <><path d="M2.5 12s3.5-5 9.5-5 9.5 5 9.5 5-3.5 5-9.5 5-9.5-5-9.5-5Z" /><circle cx="12" cy="12" r="2.5" /></>
                          : <><path d="M3 3l18 18M10.6 7.2A11.2 11.2 0 0 1 12 7c6 0 9.5 5 9.5 5a16 16 0 0 1-2.1 2.4M14.2 14.2a3 3 0 0 1-4.4-4" /><path d="M6.6 9.3A16 16 0 0 0 2.5 12s3.5 5 9.5 5c1.2 0 2.3-.2 3.3-.5" /></>}
                      </svg>
                    </button>
                  </div>
                </div>

                {error && <p className="login-error" role="alert">{error}</p>}

                <button type="submit" className="login-submit-button" disabled={isSubmitting}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 17l5-5-5-5M15 12H3M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" /></svg>
                  {isSubmitting ? "Signing in..." : "Sign In"}
                </button>
              </form>
            </>
          ) : (
            <>
              <h2>Company login <span>required</span></h2>
              <p className="login-card-subtitle">Open the company-specific login link provided by your administrator to sign in.</p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}