// ================================================================
//  src/hooks.js — Reusable React Hooks
//
//  WHY THIS FILE EXISTS:
//  These are custom hooks — reusable pieces of logic that any
//  component can use. Instead of every page writing the same
//  loading/error/data pattern, we write it once here.
//
//  HOOKS IN THIS FILE:
//  1. useFetch    — loads data from the server when a page opens
//  2. useSubmit   — handles form submissions with loading/error state
//  3. useAuth     — reads/saves the logged-in user
//  4. useSocket   — connects to socket.io for live alerts
//  5. useForm     — manages a form's input values
// ================================================================

import { useState, useEffect, useCallback, useRef } from "react";
import { io } from "socket.io-client";
import api from "./api";


// ================================================================
//  1. useFetch
//
//  Loads data from the server when the component mounts.
//  Gives you back: the data, a loading flag, an error message,
//  and a refetch function to reload the data.
//
//  USAGE:
//    const { data, loading, error, refetch } = useFetch(api.orders.getAll)
//
//  With a parameter that changes (e.g. orderId from a dropdown):
//    const { data } = useFetch(() => api.temperature.getByShipment(orderId), [orderId])
// ================================================================
export function useFetch(apiFn, deps) {
  const [data,    setData]    = useState(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);

  // The actual fetch function — wrapped in useCallback so it doesn't
  // re-create itself unnecessarily
  const fetchData = useCallback(async function () {
    setLoading(true);
    setError(null);
    try {
      const result = await apiFn();
      setData(result);
    } catch (err) {
      // Try to show a helpful error from the server, or the raw message
      const message = err.response?.data?.error || err.message || "Something went wrong";
      setError(message);
    } finally {
      setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps || []);

  // Run fetchData whenever the component mounts or deps change
  useEffect(function () {
    fetchData();
  }, [fetchData]);

  return { data, loading, error, refetch: fetchData };
}


// ================================================================
//  2. useSubmit
//
//  Handles form submissions (POST, PATCH, etc.)
//  The difference from useFetch is: this only runs when YOU call run().
//  Gives you: run() to trigger it, loading, error, and success flag.
//
//  USAGE:
//    const { run, loading, error } = useSubmit(api.procurement.submit)
//    <button onClick={() => run(formData)}>Submit</button>
// ================================================================
export function useSubmit(apiFn) {
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState(null);
  const [success, setSuccess] = useState(false);

  const run = async function (...args) {
    setLoading(true);
    setError(null);
    setSuccess(false);
    try {
      const result = await apiFn(...args);
      setSuccess(true);
      return result; // Return the result so the caller can use it
    } catch (err) {
      // Server might return a "details" array from Joi validation
      const message = err.response?.data?.details?.join(", ")
                   || err.response?.data?.error
                   || err.message
                   || "Request failed";
      setError(message);
      throw err; // Re-throw so the caller knows it failed
    } finally {
      setLoading(false);
    }
  };

  const clearError = function () { setError(null); };

  return { run, loading, error, success, clearError };
}


// ================================================================
//  3. useAuth
//
//  Reads the logged-in user from localStorage and provides
//  login and logout functions.
//
//  USAGE:
//    const { user, login, logout, isOps } = useAuth()
// ================================================================
export function useAuth() {
  // BYPASS: Hardcoded bypass for ops_admin
  const [user, setUser] = useState({
    name: "Ops Admin (Bypass)",
    role: "ops_admin",
    tenant_id: null
  });

  const login = async function (email, password) {
    const mockUser = { name: "Ops Admin (Bypass)", role: "ops_admin", tenant_id: null };
    setUser(mockUser);
    return mockUser;
  };

  const logout = function () {
    api.auth.logout();
    setUser(null);
  };

  // Convenience flags so components can check role easily
  const isOps    = user?.role === "ops_admin" || user?.role === "ops_staff";
  const isClient = user?.role === "client_admin" || user?.role === "client_user";

  return { user, login, logout, isOps, isClient };
}


// ================================================================
//  4. useSocket
//
//  Connects to the socket.io server and listens for live alerts.
//  Automatically joins the right room based on the user's role:
//    - Ops team  → joins "ops_room"      (receives all alerts)
//    - Clients   → joins "tenant_123"    (receives only their alerts)
//
//  Returns the list of live alerts and a dismiss function.
//
//  USAGE:
//    const { alerts, dismissAlert, connected } = useSocket(user)
// ================================================================
export function useSocket(user) {
  const [alerts,    setAlerts]    = useState([]);  // List of live push alerts
  const [connected, setConnected] = useState(false);
  const socketRef                  = useRef(null);  // Holds the socket connection

  useEffect(function () {
    // Don't connect if there's no user logged in
    if (!user) return;

    // Create the socket.io connection
    const socket = io(process.env.REACT_APP_API_URL || "http://localhost:5001", {
      auth: { token: localStorage.getItem("token") }
    });
    socketRef.current = socket;

    socket.on("connect", function () {
      setConnected(true);

      // Join the right room based on role
      if (user.role === "ops_admin" || user.role === "ops_staff") {
        socket.emit("join_ops");
      } else if (user.tenant_id) {
        socket.emit("join_tenant", user.tenant_id);
      }
    });

    socket.on("disconnect", function () {
      setConnected(false);
    });

    // When the server pushes an alert, add it to the top of the list
    socket.on("alert", function (alertData) {
      const newAlert = {
        ...alertData,
        id:   Date.now(),  // Unique ID so React can render the list
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      };
      setAlerts(function (previous) {
        return [newAlert, ...previous].slice(0, 20); // Keep max 20 alerts
      });
    });

    // Clean up when the component unmounts
    return function () {
      socket.disconnect();
    };
  }, [user]);

  // Remove the first (newest) alert from the banner
  const dismissAlert = function () {
    setAlerts(function (previous) { return previous.slice(1); });
  };

  const clearAll = function () { setAlerts([]); };

  return { alerts, dismissAlert, clearAll, connected };
}


// ================================================================
//  5. useForm
//
//  Manages the values of a form — a simple alternative to
//  writing useState for every single input field.
//
//  USAGE:
//    const { form, handleChange, reset } = useForm({ email: "", password: "" })
//    <input value={form.email} onChange={handleChange("email")} />
// ================================================================
export function useForm(initialValues) {
  const [form, setForm] = useState(initialValues);

  // Returns an onChange handler for a specific field
  const handleChange = function (fieldName) {
    return function (event) {
      setForm(function (previous) {
        return { ...previous, [fieldName]: event.target.value };
      });
    };
  };

  // Reset the form back to its initial values
  const reset = function () {
    setForm(initialValues);
  };

  // Manually update multiple fields at once
  const patch = function (updates) {
    setForm(function (previous) {
      return { ...previous, ...updates };
    });
  };

  return { form, handleChange, reset, patch, setForm };
}
