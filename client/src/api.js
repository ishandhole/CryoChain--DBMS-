// ================================================================
//  src/api.js — All API calls to the backend in one place
//
//  WHY THIS FILE EXISTS:
//  Instead of writing fetch() calls scattered across every component,
//  all communication with the server lives here.
//  Every function has ONE job: call one endpoint and return the data.
//
//  HOW IT WORKS:
//  1. We create one Axios instance pointing at the Express server
//  2. We attach the login token automatically to every request
//  3. If a token expires, we log the user out automatically
//  4. Every endpoint is a plain named function you can call anywhere
// ================================================================

import axios from "axios";

// ----------------------------------------------------------------
//  Create the Axios instance
//  Think of this as a pre-configured version of fetch()
//  baseURL comes from your .env file: REACT_APP_API_URL=http://localhost:5001
// ----------------------------------------------------------------
const server = axios.create({
  baseURL: process.env.REACT_APP_API_URL || "http://localhost:5001",
  timeout: 15000 // Give up after 15 seconds if no response
});


// ----------------------------------------------------------------
//  Attach the JWT token to every request automatically
//
//  When the user logs in, we save their token in localStorage.
//  This runs before EVERY request and adds the token to the header.
//  The Express server reads this header to know who is calling.
// ----------------------------------------------------------------
server.interceptors.request.use(function (config) {
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = "Bearer " + token;
  }
  return config;
});


// ----------------------------------------------------------------
//  Handle expired tokens automatically
//
//  If the server returns 401 (Unauthorized), the token has expired.
//  We clear saved data and redirect to the login page.
// ----------------------------------------------------------------
server.interceptors.response.use(
  function (response) {
    return response;
  },
  function (error) {
    if (error.response && error.response.status === 401) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      window.location.href = "/";
    }
    return Promise.reject(error);
  }
);


// ================================================================
//  AUTH
// ================================================================
const auth = {

  // Send email + password, get back a JWT token
  login: async function (email, password) {
    const response = await server.post("/api/auth/login", { email, password });

    // Save token and user info so they survive a page refresh
    localStorage.setItem("token", response.data.token);
    localStorage.setItem("user", JSON.stringify({
      name:      response.data.name,
      role:      response.data.role,
      tenant_id: response.data.tenant_id
    }));

    return response.data;
  },

  // Clear everything from localStorage
  logout: function () {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
  },

  // Read the saved user from localStorage
  getUser: function () {
    const saved = localStorage.getItem("user");
    return saved ? JSON.parse(saved) : null;
  }
};


// ================================================================
//  DASHBOARD
// ================================================================
const dashboard = {
  getOps: async function () {
    const response = await server.get("/api/dashboard/ops");
    return response.data;
  },
  getClient: async function () {
    const response = await server.get("/api/dashboard/client");
    return response.data;
  }
};


// ================================================================
//  RAW MATERIALS
// ================================================================
const materials = {
  getAll: async function () {
    const response = await server.get("/api/materials");
    return response.data;
  }
};


// ================================================================
//  PROCUREMENT REQUESTS
// ================================================================
const procurement = {
  getAll: async function () {
    const response = await server.get("/api/procurement");
    return response.data;
  },
  submit: async function (formData) {
    const response = await server.post("/api/procurement", formData);
    return response.data;
  },
  // status = "APPROVED", "REJECTED", or "UNDER_REVIEW"
  review: async function (requestId, status, notes) {
    const response = await server.patch("/api/procurement/" + requestId + "/review", {
      status:       status,
      review_notes: notes
    });
    return response.data;
  }
};


// ================================================================
//  SHIPMENT ORDERS
// ================================================================
const orders = {
  getAll: async function () {
    const response = await server.get("/api/orders");
    return response.data;
  },
  create: async function (formData) {
    const response = await server.post("/api/orders", formData);
    return response.data;
  },
  updateStatus: async function (orderId, updateData) {
    const response = await server.patch("/api/orders/" + orderId + "/status", updateData);
    return response.data;
  },
  // Download a PDF — opens in a new browser tab
  downloadPdf: async function (orderId) {
    const response = await server.get("/api/orders/" + orderId + "/pdf", {
      responseType: "blob" // Expect a file, not JSON
    });
    const url = URL.createObjectURL(response.data);
    window.open(url, "_blank");
  }
};


// ================================================================
//  TEMPERATURE LOGS
// ================================================================
const temperature = {
  getByShipment: async function (orderId) {
    const response = await server.get("/api/temperature/" + orderId);
    return response.data;
  },
  logReading: async function (readingData) {
    const response = await server.post("/api/temperature", readingData);
    return response.data;
  }
};


// ================================================================
//  INVENTORY
// ================================================================
const inventory = {
  getAll: async function () {
    const response = await server.get("/api/inventory");
    return response.data;
  },
  adjust: async function (adjustmentData) {
    const response = await server.post("/api/inventory/adjust", adjustmentData);
    return response.data;
  }
};


// ================================================================
//  COMPLIANCE DOCUMENTS
// ================================================================
const compliance = {
  getByShipment: async function (orderId) {
    const response = await server.get("/api/compliance/" + orderId);
    return response.data;
  },
  // formData must be a FormData object containing the file + metadata
  upload: async function (formData) {
    const response = await server.post("/api/compliance/upload", formData, {
      headers: { "Content-Type": "multipart/form-data" }
    });
    return response.data;
  }
};


// ================================================================
//  ALERTS
// ================================================================
const alerts = {
  getAll: async function () {
    const response = await server.get("/api/alerts");
    return response.data;
  },
  resolve: async function (alertId) {
    const response = await server.patch("/api/alerts/" + alertId + "/resolve");
    return response.data;
  }
};


// ================================================================
//  ROUTE PLANNER
// ================================================================
const routes = {
  evaluate: async function (tempZone, urgency) {
    const response = await server.post("/api/routes/evaluate", {
      temp_zone: tempZone,
      urgency:   urgency
    });
    return response.data;
  }
};


// ================================================================
//  TENANTS
// ================================================================
const tenants = {
  getAll: async function () {
    const response = await server.get("/api/tenants");
    return response.data;
  }
};


// ================================================================
//  Export everything as one object
//
//  Usage in any component:
//    import api from "./api"
//    const shipments = await api.orders.getAll()
// ================================================================
export default { auth, dashboard, materials, procurement, orders, temperature, inventory, compliance, alerts, routes, tenants };
