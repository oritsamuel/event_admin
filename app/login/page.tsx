"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const DEFAULT_USERNAME = "admin";
const DEFAULT_PASSWORD = "admin123";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState(DEFAULT_USERNAME);
  const [password, setPassword] = useState(DEFAULT_PASSWORD);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const storedUser = localStorage.getItem("user");
    if (storedUser) {
      router.push("/");
    }
  }, [router]);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (username.trim() === DEFAULT_USERNAME && password === DEFAULT_PASSWORD) {
      localStorage.setItem("user", username.trim());
      setError("");
      router.push("/");
      return;
    }

    setError("Invalid username or password.");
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
            <label className="login-field-label" htmlFor="username">Phone number</label>
            <input
              id="username"
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="0929437896"
            />

            <label className="login-field-label" htmlFor="password">Password</label>
            <div className="login-password-wrap">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="••••••"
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

            {error && <p className="login-error">{error}</p>}

            <button type="submit" className="login-submit-button">Sign In</button>
          </form>
        </div>
      </main>
    </div>
  );
}
