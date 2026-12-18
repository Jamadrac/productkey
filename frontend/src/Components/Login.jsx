import React, { useState } from "react";

function LoginForm({ onLogin, onCancel, initialVerifyEmail = "", initialVerifyToken = "" }) {
  const [isLoginMode, setIsLoginMode] = useState(true);
  const [isVerificationMode, setIsVerificationMode] = useState(Boolean(initialVerifyEmail || initialVerifyToken));
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const [verificationCode, setVerificationCode] = useState(initialVerifyToken);

  // Derive API base from VITE_API_URL or from current frontend origin.
  // If VITE_API_URL is not set, we assume backend runs on the same host and uses port 5000.
  const API_BASE = (() => {
    // Derive backend API base from the current frontend origin.
    // We intentionally avoid using import.meta.env here and rely on window.location.origin.
    try {
      const frontendOrigin = window.location.origin;
      const url = new URL(frontendOrigin);
      const hostname = url.hostname;
      // If running in production (https) and not localhost, assume same origin for API
      if (url.protocol === "https:" && hostname !== "localhost") {
        return `${url.protocol}//${url.host}`; // same origin
      }
      // For localhost or http dev, point to port 5000 on same host
      return `${url.protocol}//${hostname}:5000`;
    } catch (e) {
      // Fallback to relative API path
      return "";
    }
  })();

  React.useEffect(() => {
    if (initialVerifyEmail) setFormData((previous) => ({ ...previous, email: initialVerifyEmail }));
    if (initialVerifyEmail || initialVerifyToken) setIsVerificationMode(true);
  }, [initialVerifyEmail, initialVerifyToken]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setNotice("");

    if (!formData.email || !formData.password) {
      setError("Please fill in all required fields");
      return;
    }

    if (!isLoginMode && formData.password !== formData.confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    setLoading(true);

    try {
      if (isLoginMode) {
        const resp = await fetch(`${API_BASE}/api/user/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: formData.email, password: formData.password }),
        });

        const data = await resp.json();

        if (!resp.ok) {
          // Handle known verification case
          if (resp.status === 403 && data?.needsVerification) {
            setError("Email not verified. Please check your email for a verification code.");
            setIsVerificationMode(true);
          } else {
            setError(data?.message || "Failed to login");
          }
          setLoading(false);
          return;
        }

        // Expecting { user, token }
        const { user, token } = data;
        // Persist token and user
        try {
          localStorage.setItem("token", token);
          localStorage.setItem("user", JSON.stringify(user));
        } catch (storageErr) {
          console.warn("Unable to save token to localStorage", storageErr);
        }

        onLogin({ user, token });
      } else {
        // Signup flow
        const resp = await fetch(`${API_BASE}/api/user/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: formData.name || formData.email.split("@")[0],
            email: formData.email,
            password: formData.password,
            frontendUrl: window.location.origin,
          }),
        });

        const data = await resp.json();

        if (!resp.ok) {
          setError(data?.message || "Failed to register");
          setLoading(false);
          return;
        }

        setNotice(data?.message || "Account created. Enter the verification code sent to your email.");
        setIsVerificationMode(true);
      }
    } catch (err) {
      console.error(err);
      setError("Network error. Please try again later.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEmail = async (e) => {
    e.preventDefault();
    setError(null);
    setNotice("");
    setLoading(true);
    try {
      const resp = await fetch(`${API_BASE}/api/user/verify-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: formData.email, token: verificationCode.trim(), frontendUrl: window.location.origin }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.message || data || "Could not verify email");
      setIsVerificationMode(false);
      setIsLoginMode(true);
      setNotice("Email verified successfully. You can now sign in.");
      setVerificationCode("");
    } catch (err) {
      setError(typeof err.message === "string" ? err.message : "Could not verify email");
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setError(null);
    setNotice("");
    setLoading(true);
    try {
      const resp = await fetch(`${API_BASE}/api/user/resend-verification`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: formData.email, frontendUrl: window.location.origin }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.message || data || "Could not resend verification email");
      setNotice("A new verification code has been sent to your email.");
    } catch (err) {
      setError(typeof err.message === "string" ? err.message : "Could not resend verification email");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-[430px] rounded-2xl bg-white p-8 shadow-lg">
      {isVerificationMode ? (
        <>
          <div className="mb-6 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-cyan-50 text-2xl text-cyan-700" aria-hidden="true">✉</div>
            <h2 className="text-2xl font-semibold">Verify your email</h2>
            <p className="mt-2 text-sm text-gray-600">Enter the 6-digit code sent to <strong>{formData.email || "your email"}</strong>.</p>
          </div>
          <form className="space-y-4" onSubmit={handleVerifyEmail}>
            {!formData.email && <input type="email" name="email" value={formData.email} onChange={handleInputChange} placeholder="Email address" required className="w-full rounded-lg border border-gray-300 p-3 outline-none focus:border-cyan-500" />}
            <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" value={verificationCode} onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ""))} placeholder="6-digit verification code" required className="w-full rounded-lg border border-gray-300 p-3 text-center text-xl tracking-[0.4em] outline-none focus:border-cyan-500" />
            {error && <div role="alert" className="text-sm text-red-600">{error}</div>}
            {notice && <div role="status" className="text-sm text-emerald-700">{notice}</div>}
            <button type="submit" disabled={loading || verificationCode.length !== 6} className="w-full rounded-full bg-gradient-to-r from-blue-700 via-cyan-600 to-cyan-400 p-3 text-lg font-medium text-white hover:opacity-90 disabled:opacity-60">{loading ? "Verifying…" : "Verify email"}</button>
            <button type="button" disabled={loading || !formData.email} onClick={handleResendVerification} className="w-full p-2 text-sm font-medium text-cyan-700 hover:underline disabled:opacity-50">{loading ? "Please wait…" : "Resend code"}</button>
            <button type="button" onClick={() => { setIsVerificationMode(false); setIsLoginMode(true); setError(null); setNotice(""); }} className="w-full p-2 text-sm text-gray-500 hover:underline">Back to sign in</button>
            <div className="text-center"><button type="button" onClick={onCancel} className="mt-1 text-sm text-gray-500 underline">Cancel</button></div>
          </form>
        </>
      ) : (
        <>
      {/* Header Titles */}
      <div className="flex justify-center mb-4">
        <h2 className="text-3xl font-semibold text-center">
          {isLoginMode ? "Login" : "Sign Up"}
        </h2>
      </div>

      {/* Tab Controls */}
      <div className="relative flex h-12 mb-6 border border-gray-300 rounded-full overflow-hidden">
        <button
          type="button"
          className={`w-1/2 text-lg font-medium transition-all z-10 ${
            isLoginMode ? "text-white" : "text-black"
          }`}
          onClick={() => setIsLoginMode(true)}
        >
          Login
        </button>
        <button
          type="button"
          className={`w-1/2 text-lg font-medium transition-all z-10 ${
            !isLoginMode ? "text-white" : "text-black"
          }`}
          onClick={() => setIsLoginMode(false)}
        >
          Signup
        </button>
        <div
          className={`absolute top-0 h-full w-1/2 rounded-full bg-gradient-to-r from-blue-700 via-cyan-600 to-cyan-200 transition-all ${
            isLoginMode ? "left-0" : "left-1/2"
          }`}
        ></div>
      </div>

      {/* Form Section */}
      <form className="space-y-4" onSubmit={handleSubmit}>
        {/* Signup-only Field */}
        {!isLoginMode && (
          <input
            type="text"
            name="name"
            value={formData.name}
            onChange={handleInputChange}
            placeholder="Name"
            required={!isLoginMode}
            className="w-full p-3 border-b-2 border-gray-300 outline-none focus:border-cyan-500 placeholder-gray-400"
          />
        )}

        {/* Shared Fields */}
        <input
          type="email"
          name="email"
          value={formData.email}
          onChange={handleInputChange}
          placeholder="Email Address"
          required
          className="w-full p-3 border-b-2 border-gray-300 outline-none focus:border-cyan-500 placeholder-gray-400"
        />
        <input
          type="password"
          name="password"
          value={formData.password}
          onChange={handleInputChange}
          placeholder="Password"
          required
          className="w-full p-3 border-b-2 border-gray-300 outline-none focus:border-cyan-500 placeholder-gray-400"
        />

        {/* Signup-only Field */}
        {!isLoginMode && (
          <input
            type="password"
            name="confirmPassword"
            value={formData.confirmPassword}
            onChange={handleInputChange}
            placeholder="Confirm Password"
            required={!isLoginMode}
            className="w-full p-3 border-b-2 border-gray-300 outline-none focus:border-cyan-500 placeholder-gray-400"
          />
        )}

        {/* Forgot Password (Only for Login) */}
        {isLoginMode && (
          <div className="text-right">
            <a
              href="#"
              onClick={(e) => {
                e.preventDefault();
                // Open forgot password page in a new tab or navigate as needed
                const forgotUrl = `${window.location.origin}/forgot-password`;
                window.open(forgotUrl, "_blank");
              }}
              className="text-cyan-600 hover:underline"
            >
              Forgot password?
            </a>
          </div>
        )}

        {error && <div role="alert" className="text-sm text-red-600">{error}</div>}
        {notice && <div role="status" className="text-sm text-emerald-700">{notice}</div>}

        {isLoginMode && <button type="button" onClick={() => { setIsVerificationMode(true); setError(null); setNotice(""); }} className="w-full text-sm text-cyan-700 hover:underline">Need to verify your email?</button>}

        {/* Submit Button */}
        <button
          type="submit"
          disabled={loading}
          className="w-full p-3 bg-gradient-to-r from-blue-700 via-cyan-600 to-cyan-200 text-white rounded-full text-lg font-medium hover:opacity-90 transition disabled:opacity-60"
        >
          {loading ? (isLoginMode ? "Logging in..." : "Signing up...") : isLoginMode ? "Login" : "Signup"}
        </button>

        {/* Switch Mode Link */}
        <p className="text-center text-gray-600">
          {isLoginMode ? "Don't have an account?" : "Already have an account?"} {" "}
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault();
              setIsLoginMode(!isLoginMode);
            }}
            className="text-cyan-600 hover:underline"
          >
            {isLoginMode ? "Signup now" : "Login"}
          </a>
        </p>

        <div className="text-center">
          <button
            onClick={(e) => {
              e.preventDefault();
              onCancel && onCancel();
            }}
            className="text-sm text-gray-500 mt-2 underline"
          >
            Cancel
          </button>
        </div>
      </form>
        </>
      )}
    </div>
  );
}

export default LoginForm;
