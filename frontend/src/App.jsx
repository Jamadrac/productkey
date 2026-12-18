import React, { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import Login from "./Components/Login";
import DashboardSketch from "./Components/DashboardSketch";
import Marketplace from "./Components/Marketplace";
import { apiRequest } from "./api";

const isSuperuser = (user) => String(user?.role || "").trim().toUpperCase() === "SUPERUSER";

const LandingPage = ({ showLogin, setShowLogin, onLogin, onCancel, initialVerifyEmail, initialVerifyToken }) => (
  <div className="min-h-screen bg-gray-50">
    <Marketplace onShowLogin={() => setShowLogin(true)} />
    {showLogin && (
      <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center">
        <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md">
          <Login
            onLogin={onLogin}
            onCancel={onCancel}
            initialVerifyEmail={initialVerifyEmail}
            initialVerifyToken={initialVerifyToken}
          />
        </div>
      </div>
    )}
  </div>
);

const App = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const verificationParams = new URLSearchParams(location.search);
  const initialVerifyEmail = location.pathname === "/verify-email" ? verificationParams.get("email") || "" : "";
  const initialVerifyToken = location.pathname === "/verify-email" ? verificationParams.get("token") || "" : "";
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [showLogin, setShowLogin] = useState(Boolean(initialVerifyEmail || initialVerifyToken));

  useEffect(() => {
    try {
      const token = localStorage.getItem("token");
      const userJson = localStorage.getItem("user");
      if (token && userJson) {
        const cachedUser = JSON.parse(userJson);
        setUser(cachedUser);
        setIsLoggedIn(true);
        apiRequest("/api/user/me")
          .then(({ user: currentUser, token: refreshedToken }) => {
            setUser(currentUser);
            localStorage.setItem("user", JSON.stringify(currentUser));
            if (refreshedToken) localStorage.setItem("token", refreshedToken);
          })
          .catch((err) => {
            console.warn("Could not refresh account role", err);
            setIsLoggedIn(false);
            setUser(null);
            localStorage.removeItem("token");
            localStorage.removeItem("user");
          })
          .finally(() => setAuthReady(true));
        return;
      }
    } catch (err) {
      console.warn("Error reading auth from localStorage", err);
    }
    setAuthReady(true);
  }, []);

  useEffect(() => {
    if (location.state?.openLogin || initialVerifyEmail || initialVerifyToken) {
      setShowLogin(true);
    }
  }, [location.key, location.state, initialVerifyEmail, initialVerifyToken]);

  const handleLogin = ({ user: userObj, token }) => {
    setUser(userObj);
    setIsLoggedIn(true);
    setShowLogin(false);
    // token & user persisted in Login component already but ensure consistency
    try {
      if (token) localStorage.setItem("token", token);
      if (userObj) localStorage.setItem("user", JSON.stringify(userObj));
    } catch (err) {
      console.warn("Failed to persist auth to localStorage", err);
    }
    navigate(isSuperuser(userObj) ? "/admin" : "/dashboard", { replace: true });
  };

  const handleLogout = () => {
    setIsLoggedIn(false);
    setUser(null);
    try {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
    } catch (err) {
      console.warn("Failed to clear localStorage on logout", err);
    }
    navigate("/", { replace: true });
  };

  const landingPage = (
    <LandingPage
      showLogin={showLogin}
      setShowLogin={setShowLogin}
      onLogin={handleLogin}
      onCancel={() => setShowLogin(false)}
      initialVerifyEmail={initialVerifyEmail}
      initialVerifyToken={initialVerifyToken}
    />
  );
  const loadingPage = <div className="min-h-screen bg-slate-50 p-8 text-slate-600">Checking your account…</div>;
  const dashboard = <DashboardSketch user={user} onLogout={handleLogout} />;

  return (
    <Routes>
      <Route path="/" element={authReady && isLoggedIn ? <Navigate to={isSuperuser(user) ? "/admin" : "/dashboard"} replace /> : landingPage} />
      <Route path="/verify-email" element={landingPage} />
      <Route
        path="/admin"
        element={!authReady ? loadingPage : isLoggedIn && isSuperuser(user) ? dashboard : <Navigate to="/" state={{ openLogin: true }} replace />}
      />
      <Route
        path="/dashboard"
        element={!authReady ? loadingPage : isLoggedIn ? dashboard : <Navigate to="/" state={{ openLogin: true }} replace />}
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export default App;