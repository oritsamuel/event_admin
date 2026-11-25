"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function LoginPage() {
  const router = useRouter();
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/auth/session", { cache: "no-store" })
      .then((response) => {
        if (response.ok) router.replace("/");
      })
      .catch(() => undefined);
  }, [router]);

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
          companyId: companyId.trim(),
          branchId: branchId.trim(),
        }),
      });
      const result = await response.json();

      if (!response.ok || result.success !== true) {
        throw new Error(result.error || "Unable to sign in. Check your phone number and password.");
      }

      router.replace("/");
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
          <div className="login-icon-wrap" aria-hidden="true">
            <svg viewBox="0 0 64 64" className="login-icon" role="img">
              <circle cx="21" cy="24" r="8" fill="none" stroke="currentColor" strokeWidth="3" />
              <circle cx="43" cy="24" r="8" fill="none" stroke="currentColor" strokeWidth="3" />
              <path d="M13 48c2.8-7 8.6-10.5 18-10.5s15.2 3.5 18 10.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              <path d="M21 18.5c0-5.2 4.8-8.5 11-8.5s11 3.3 11 8.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
            </svg>
          </div>

          <h1>Hulubeje</h1>
          <p>ADMIN PORTAL</p>

          <ul className="login-feature-list">
            <li>Waiter tip management</li>
            <li>QR-based payments</li>
            <li>Branch-level control</li>
          </ul>
        </div>
      </aside>

      <main className="login-form-panel">
        <div className="login-card">
          <h2>Welcome back</h2>
          <p>Sign in to your Hulubeje account</p>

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

            <label className="login-field-label" htmlFor="company-id">Company ID</label>
            <input
              id="company-id"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={companyId}
              onChange={(event) => setCompanyId(event.target.value)}
              placeholder="Enter your company ID"
              required
            />

            <label className="login-field-label" htmlFor="branch-id">Branch ID</label>
            <input
              id="branch-id"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={branchId}
              onChange={(event) => setBranchId(event.target.value)}
              placeholder="Enter your branch ID"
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
        </div>
      </main>
    </div>
  );
}
