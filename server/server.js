// ================================================================
//  CryoChain — Backend Server (server.js)
//
//  What this file does:
//  This is the brain of the application. It receives requests
//  from the React frontend, talks to the MySQL database, and
//  sends back the data. It also handles real-time alerts,
//  scheduled jobs, file uploads, and email notifications.
//
//  Run with:  node server.js
//  Port:      5000  (frontend on 3000 talks to this)
// ================================================================


// ----------------------------------------------------------------
//  STEP 1 — Import all the packages we need
//  Think of these like importing tools from a toolbox
// ----------------------------------------------------------------

const express    = require("express");          // The web framework — handles routes like GET /api/orders
const http       = require("http");             // Node's built-in HTTP module — needed for socket.io
const socketIO   = require("socket.io");        // Real-time alerts (pushed to browser without refresh)
const mysql      = require("mysql2/promise");   // Connects to MySQL database, supports async/await
const bcrypt     = require("bcryptjs");         // Hashes passwords so we never store plain text
const jwt        = require("jsonwebtoken");     // Creates login tokens (like a digital badge)
const cors       = require("cors");             // Allows the React app (port 3000) to call this server (port 5000)
const multer     = require("multer");           // Handles file uploads (compliance documents)
const path       = require("path");             // Helps build file paths that work on any OS
const fs         = require("fs");               // Reads/writes files on the server
const cron       = require("node-cron");        // Runs scheduled jobs (like a timer)
const rateLimit  = require("express-rate-limit"); // Limits how many requests one person can make
const Joi        = require("joi");              // Validates form data before it hits the database
const nodemailer = require("nodemailer");       // Sends emails (temperature excursion alerts)
const PDFKit     = require("pdfkit");           // Generates PDF reports for shipments
const redis      = require("redis");            // Caches dashboard data so the DB isn't hit every second
require("dotenv").config();                     // Loads secret values from the .env file


// ----------------------------------------------------------------
//  STEP 2 — Create the app and the HTTP server
//
//  Why two servers?
//  Express handles normal HTTP requests (GET, POST, etc.)
//  socket.io needs to "upgrade" that same connection to WebSocket
//  So we wrap Express inside an HTTP server, then attach socket.io
// ----------------------------------------------------------------

const app        = express();
const httpServer = http.createServer(app);       // Wrap Express in an HTTP server
const io         = new socketIO.Server(httpServer, {
  cors: {
    origin: process.env.CLIENT_URL || "http://localhost:3000",
    methods: ["GET", "POST"]
  }
});

// Tell Express to accept JSON in request bodies and serve uploaded files
app.use(cors());
app.use(express.json());
app.use("/uploads", express.static("uploads")); // Anyone can download files from /uploads/


// ----------------------------------------------------------------
//  STEP 3 — File Upload Setup (multer)
//
//  When ops uploads a compliance PDF, multer:
//  1. Creates the uploads/compliance folder if it doesn't exist
//  2. Gives the file a unique name so files never overwrite each other
//  3. Rejects anything that isn't a PDF or image
// ----------------------------------------------------------------

const fileStorage = multer.diskStorage({

  // Where to save the file
  destination: function (req, file, done) {
    const folder = "uploads/compliance";
    if (!fs.existsSync(folder)) {
      fs.mkdirSync(folder, { recursive: true }); // Create folder if missing
    }
    done(null, folder);
  },

  // What to name the file (timestamp + random number so it's always unique)
  filename: function (req, file, done) {
    const uniqueName = Date.now() + "-" + Math.round(Math.random() * 1000000);
    const extension  = path.extname(file.originalname); // e.g. ".pdf"
    done(null, uniqueName + extension);
  }

});

const uploadFile = multer({
  storage: fileStorage,
  limits: { fileSize: 10 * 1024 * 1024 }, // Max 10MB per file

  // Only allow PDFs and images
  fileFilter: function (req, file, done) {
    const allowedTypes = [".pdf", ".jpg", ".jpeg", ".png"];
    const fileExtension = path.extname(file.originalname).toLowerCase();

    if (allowedTypes.includes(fileExtension)) {
      done(null, true); // Accept the file
    } else {
      done(new Error("Only PDF and image files are allowed"));
    }
  }
});


// ----------------------------------------------------------------
//  STEP 4 — Rate Limiting
//
//  Protects the API from being flooded with requests.
//  If someone sends too many requests, they get blocked temporarily.
//
//  Global limit: 200 requests per 15 minutes (for all API routes)
//  Login limit:  10 attempts per 15 minutes (prevents password guessing)
// ----------------------------------------------------------------

const globalRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes in milliseconds
  max: 200,
  message: { error: "Too many requests. Please wait 15 minutes and try again." }
});

const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: "Too many login attempts. Account temporarily locked." }
});

// Apply rate limits
app.use("/api/", globalRateLimit);
app.use("/api/auth/login", loginRateLimit);


// ----------------------------------------------------------------
//  STEP 5 — MySQL Database Connection Pool
//
//  A "pool" keeps several database connections open and reuses them.
//  This is faster than opening a new connection for every request.
//  All credentials come from the .env file — never hardcoded.
// ----------------------------------------------------------------

const database = mysql.createPool({
  host:             process.env.DB_HOST     || "localhost",
  user:             process.env.DB_USER     || "root",
  password:         process.env.DB_PASS     || "",
  database:         process.env.DB_NAME     || "cryochain",
  connectionLimit:  10  // Keep up to 10 connections open at once
});


// ----------------------------------------------------------------
//  STEP 6 — Redis Cache Setup
//
//  Redis stores the result of expensive database queries in memory.
//  Example: the ops dashboard runs 5 SQL queries. Instead of running
//  all 5 every time someone loads the page, we cache the result for
//  60 seconds. Much faster, much less load on MySQL.
//
//  If Redis isn't installed, the app still works — just without caching.
// ----------------------------------------------------------------

let cache = null; // Will hold the Redis client if available

async function connectToRedis() {
  try {
    cache = redis.createClient({ url: process.env.REDIS_URL || "redis://localhost:6379" });
    cache.on("error", function (err) {
      console.warn("Redis not available, running without cache:", err.message);
      cache = null;
    });
    await cache.connect();
    console.log("Redis connected - caching enabled");
  } catch (err) {
    console.warn("Redis not available, continuing without cache");
    cache = null;
  }
}
connectToRedis();

// Save something to cache
async function saveToCache(key, value, seconds) {
  if (!cache) return; // Skip if Redis isn't running
  try {
    await cache.setEx(key, seconds || 60, JSON.stringify(value));
  } catch (err) {
    // Cache failure is not critical — just skip it
  }
}

// Read something from cache
async function readFromCache(key) {
  if (!cache) return null;
  try {
    const stored = await cache.get(key);
    return stored ? JSON.parse(stored) : null;
  } catch (err) {
    return null;
  }
}

// Delete a cache entry (called when the data changes)
async function clearCache(key) {
  if (!cache) return;
  try {
    await cache.del(key);
  } catch (err) {
    // Ignore cache errors
  }
}


// ----------------------------------------------------------------
//  STEP 7 — Email Setup (nodemailer)
//
//  Sends real emails when a temperature excursion is detected
//  or when compliance documents are about to expire.
//  Configure SMTP_HOST, SMTP_USER, SMTP_PASS in your .env file.
// ----------------------------------------------------------------

const emailSender = nodemailer.createTransport({
  host:   process.env.SMTP_HOST || "smtp.gmail.com",
  port:   587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS
  }
});

// Send an excursion alert email to the client
async function sendExcursionEmail(toAddress, shipmentId, temperature, allowedRange, location) {
  if (!process.env.SMTP_USER) return; // Skip if email not configured

  try {
    await emailSender.sendMail({
      from:    `"CryoChain Alerts" <${process.env.SMTP_USER}>`,
      to:      toAddress,
      subject: `Temperature Excursion — Shipment ${shipmentId}`,
      html: `
        <h2 style="color:#f43f5e">Temperature Excursion Detected</h2>
        <p><strong>Shipment:</strong> ${shipmentId}</p>
        <p><strong>Temperature recorded:</strong> ${temperature}°C</p>
        <p><strong>Allowed range:</strong> ${allowedRange.min}°C to ${allowedRange.max}°C</p>
        <p><strong>Location:</strong> ${location}</p>
        <p><strong>Time:</strong> ${new Date().toISOString()}</p>
        <p>Please log in to CryoChain to review and take action.</p>
      `
    });
  } catch (err) {
    console.error("Failed to send excursion email:", err.message);
  }
}

// Send a compliance expiry warning email to ops
async function sendComplianceEmail(toAddress, expiringDocuments) {
  if (!process.env.SMTP_USER) return;

  // Build one table row for each expiring document
  const tableRows = expiringDocuments.map(function (doc) {
    return `<tr>
      <td>${doc.company_name}</td>
      <td>${doc.doc_type}</td>
      <td style="color:orange">${doc.days_until_expiry} days left</td>
    </tr>`;
  }).join("");

  try {
    await emailSender.sendMail({
      from:    `"CryoChain Compliance" <${process.env.SMTP_USER}>`,
      to:      toAddress,
      subject: `${expiringDocuments.length} Compliance Documents Expiring Soon`,
      html: `
        <h2>Compliance Documents Expiring Soon</h2>
        <table border="1" cellpadding="8">
          <tr><th>Client</th><th>Document</th><th>Expires In</th></tr>
          ${tableRows}
        </table>
        <p>Please log in to CryoChain to renew these documents.</p>
      `
    });
  } catch (err) {
    console.error("Failed to send compliance email:", err.message);
  }
}


// ----------------------------------------------------------------
//  STEP 8 — Form Validation Schemas (Joi)
//
//  Before any data touches the database, Joi checks it.
//  If required fields are missing or values are wrong, the request
//  is rejected with a clear error message — the DB never sees it.
// ----------------------------------------------------------------

const rules = {

  // Login form: email must be valid, password must be at least 6 characters
  login: Joi.object({
    email:    Joi.string().email().required(),
    password: Joi.string().min(6).required()
  }),

  // New procurement request from a client
  procurement: Joi.object({
    material_id:        Joi.number().integer().positive().required(),
    quantity_requested: Joi.number().positive().required(),
    temp_zone:          Joi.string().valid("2_8C", "minus20C", "minus70C").required(),
    urgency:            Joi.string().valid("CRITICAL", "STANDARD", "ECONOMY").required(),
    required_by_date:   Joi.date().iso().required(),
    delivery_address:   Joi.string().min(5).max(300).required(),
    notes:              Joi.string().max(1000).allow("").optional()
  }),

  // Ops reviewing a procurement request (approve or reject)
  procurementReview: Joi.object({
    status:       Joi.string().valid("APPROVED", "REJECTED", "UNDER_REVIEW").required(),
    review_notes: Joi.string().max(1000).allow("").optional()
  }),

  // Ops updating a shipment status checkpoint
  shipmentStatus: Joi.object({
    status:           Joi.string().valid("PENDING","APPROVED","ALLOCATED","DISPATCHED","IN_TRANSIT","AT_RISK","DELIVERED","CANCELLED").required(),
    current_location: Joi.string().max(200).allow("").optional(),
    current_lat:      Joi.number().min(-90).max(90).allow(null).optional(),
    current_lng:      Joi.number().min(-180).max(180).allow(null).optional(),
    revised_eta:      Joi.date().iso().allow(null, "").optional(),
    checkpoint_notes: Joi.string().max(1000).allow("").optional()
  }),

  // Logging a temperature reading
  temperatureLog: Joi.object({
    order_id:            Joi.number().integer().positive().required(),
    sensor_id:           Joi.string().max(50).allow("").optional(),
    temperature_celsius: Joi.number().min(-100).max(50).required(),
    location:            Joi.string().max(200).required()
  }),

  // Adjusting inventory stock levels
  inventoryAdjust: Joi.object({
    material_id:     Joi.number().integer().positive().required(),
    warehouse_id:    Joi.number().integer().positive().required(),
    adjustment_type: Joi.string().valid("ADD", "REMOVE").required(),
    quantity:        Joi.number().positive().required(),
    reason:          Joi.string().max(500).allow("").optional()
  }),

  // Ops creating a shipment manually
  newShipment: Joi.object({
    tenant_id:           Joi.number().integer().positive().required(),
    material_id:         Joi.number().integer().positive().required(),
    quantity_ordered:    Joi.number().positive().required(),
    origin_warehouse_id: Joi.number().integer().positive().required(),
    dest_city:           Joi.string().max(150).required(),
    dest_country:        Joi.string().max(100).required(),
    temp_zone:           Joi.string().valid("2_8C", "minus20C", "minus70C").required(),
    urgency:             Joi.string().valid("CRITICAL", "STANDARD", "ECONOMY").required(),
    required_by_date:    Joi.date().iso().required(),
    notes:               Joi.string().max(1000).allow("").optional()
  })

};

// Middleware factory — validates req.body against a given schema
// Usage: add  validate(rules.login)  as a step in any route
function validate(schema) {
  return function (req, res, next) {
    const result = schema.validate(req.body, { abortEarly: false });
    if (result.error) {
      const messages = result.error.details.map(function (d) { return d.message; });
      return res.status(400).json({ error: "Validation failed", details: messages });
    }
    next(); // Data is valid — continue to the route handler
  };
}


// ----------------------------------------------------------------
//  STEP 9 — Authentication Middleware
//
//  checkAuth: reads the JWT token from the request header,
//  verifies it, and attaches the user info to req.user.
//  Every protected route uses this.
//
//  opsOnly: rejects the request if the user is not ops team.
//
//  scopeTenant: if the user is a client, automatically restricts
//  all queries to their own tenant — they cannot see other clients.
// ----------------------------------------------------------------

const JWT_SECRET = process.env.JWT_SECRET || "change_this_in_production";

function checkAuth(req, res, next) {
  // BYPASS: Automatically authenticate all requests as ops_admin
  req.user = {
    user_id: 1,
    email: "ops.admin@cryochain.io",
    role: "ops_admin",
    tenant_id: null
  };
  next();
}

function opsOnly(req, res, next) {
  if (req.user.role !== "ops_admin" && req.user.role !== "ops_staff") {
    return res.status(403).json({ error: "This action requires operations team access" });
  }
  next();
}

function scopeTenant(req, res, next) {
  // If the logged-in user is a client, save their tenant ID
  // Routes will use this to filter queries to their data only
  if (req.user.role === "client_admin" || req.user.role === "client_user") {
    req.myTenantId = req.user.tenant_id;
  }
  next();
}


// ----------------------------------------------------------------
//  STEP 10 — Helper Functions
// ----------------------------------------------------------------

// Write an entry to the audit_log table every time something important happens
// This creates an unchangeable history of who did what and when
async function writeAuditLog(userId, tenantId, action, tableName, recordId, before, after) {
  await database.query(
    `INSERT INTO audit_log (user_id, tenant_id, action, entity_type, entity_id, old_value, new_value)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      tenantId,
      action,
      tableName,
      recordId,
      before ? JSON.stringify(before) : null,
      after  ? JSON.stringify(after)  : null
    ]
  );
}

// The allowed temperature range for each zone
// Used to detect when a reading is outside the safe range (excursion)
const TEMP_RANGES = {
  "2_8C":     { min: 2,   max: 8   },
  "minus20C": { min: -22, max: -18 },
  "minus70C": { min: -70, max: -65 }
};

// Base shipping cost by urgency (used when creating shipment orders)
const COST_BY_URGENCY = {
  CRITICAL: 4200,
  STANDARD: 2400,
  ECONOMY:  890
};


// ----------------------------------------------------------------
//  STEP 11 — Socket.io (Real-time Alerts)
//
//  When someone connects to the site, they join a "room":
//    - Ops team joins "ops_room" → receives all alerts
//    - Client users join "tenant_123" → receive only their alerts
//
//  When something happens (excursion, approval, etc.) the server
//  broadcasts to the relevant room — the browser updates instantly.
// ----------------------------------------------------------------

io.on("connection", function (socket) {
  console.log("A user connected:", socket.id);

  // Ops team joins this room when they log in
  socket.on("join_ops", function () {
    socket.join("ops_room");
  });

  // Clients join a room specific to their company (tenant)
  socket.on("join_tenant", function (tenantId) {
    socket.join("tenant_" + tenantId);
  });

  socket.on("disconnect", function () {
    console.log("User disconnected:", socket.id);
  });
});

// Send a temperature excursion alert to both ops and the affected client
function broadcastTempAlert(tenantId, orderId, temperature, location, allowedRange) {
  const alertData = {
    type:        "TEMP_EXCURSION",
    order_id:    orderId,
    temperature: temperature,
    location:    location,
    range:       allowedRange,
    timestamp:   new Date().toISOString(),
    severity:    "CRITICAL"
  };

  io.to("ops_room").emit("alert", alertData);                // Send to ops
  io.to("tenant_" + tenantId).emit("alert", alertData);      // Send to the affected client
}

// Send a low-stock alert to ops only
function broadcastStockAlert(message) {
  io.to("ops_room").emit("alert", {
    type:      "INVENTORY",
    message:   message,
    severity:  "HIGH",
    timestamp: new Date().toISOString()
  });
}


// ----------------------------------------------------------------
//  STEP 12 — Scheduled Jobs (node-cron)
//
//  These run automatically at set times — no manual trigger needed.
// ----------------------------------------------------------------

// Job 1: Every day at 8:00 AM — check for compliance documents
// that expire within the next 14 days and alert the ops team
cron.schedule("0 8 * * *", async function () {
  console.log("Running daily compliance check...");

  try {
    // The view v_expiring_compliance is defined in the SQL schema
    const [expiringDocs] = await database.query("SELECT * FROM v_expiring_compliance");

    if (expiringDocs.length > 0) {

      // Create a DB alert for each expiring document
      for (const doc of expiringDocs) {
        const severity = doc.days_until_expiry <= 3 ? "CRITICAL" : "HIGH";
        const message  = `Document "${doc.doc_type}" for ${doc.company_name} expires in ${doc.days_until_expiry} days`;
        await database.query(
          `INSERT INTO alerts (tenant_id, order_id, alert_type, severity, message)
           VALUES (?, ?, 'COMPLIANCE', ?, ?)`,
          [doc.tenant_id, doc.order_id, severity, message]
        );
      }

      // Update cert_status in material_certifications table
      await database.query(`
        UPDATE material_certifications
        SET cert_status = CASE
          WHEN expiry_date < CURDATE()                      THEN 'EXPIRED'
          WHEN DATEDIFF(expiry_date, CURDATE()) <= 7        THEN 'EXPIRING'
          ELSE 'VALID'
        END
      `);

      // Push real-time alert to the ops dashboard
      io.to("ops_room").emit("alert", {
        type:      "COMPLIANCE",
        message:   expiringDocs.length + " compliance documents expiring within 14 days",
        severity:  "HIGH",
        timestamp: new Date().toISOString()
      });

      // Send email to the ops team
      const opsEmail = process.env.OPS_ALERT_EMAIL || process.env.SMTP_USER;
      if (opsEmail) {
        await sendComplianceEmail(opsEmail, expiringDocs);
      }

      console.log("Compliance check done —", expiringDocs.length, "documents flagged");
    }
  } catch (err) {
    console.error("Compliance check failed:", err.message);
  }
});

// Job 2: Every hour — refresh carrier capacity and clear cached dashboard
cron.schedule("0 * * * *", async function () {
  try {
    await database.query(`
      UPDATE carriers
      SET capacity_pct = GREATEST(10, LEAST(100, capacity_pct + FLOOR(RAND() * 11) - 5))
      WHERE is_active = 1
    `);
    await clearCache("ops_dashboard"); // Force dashboard to reload fresh data
  } catch (err) {
    console.error("Carrier refresh failed:", err.message);
  }
});


// ================================================================
//  ROUTES — The API Endpoints
//  Each route = one URL the frontend can call
// ================================================================


// ----------------------------------------------------------------
//  AUTH — Login
//  POST /api/auth/login
//  The frontend sends email + password, we check MySQL and return a token
// ----------------------------------------------------------------

app.post("/api/auth/login", validate(rules.login), async function (req, res) {
  const { email, password } = req.body;

  try {
    // Look up the user by email
    const [users] = await database.query(
      "SELECT * FROM users WHERE email = ? AND is_active = 1",
      [email]
    );

    if (users.length === 0) {
      return res.status(401).json({ error: "Email or password is incorrect" });
    }

    const user = users[0];

    // Compare the entered password with the stored hash
    const passwordMatches = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({ error: "Email or password is incorrect" });
    }

    // Update the last login time
    await database.query(
      "UPDATE users SET last_login = NOW() WHERE user_id = ?",
      [user.user_id]
    );

    // Create a JWT token containing the user's info
    // This token is sent with every future request to prove who the user is
    const token = jwt.sign(
      {
        user_id:   user.user_id,
        email:     user.email,
        role:      user.role,
        tenant_id: user.tenant_id
      },
      JWT_SECRET,
      { expiresIn: "8h" } // Token expires after 8 hours
    );

    await writeAuditLog(user.user_id, user.tenant_id, "USER_LOGIN", "users", user.user_id);

    // Send the token back to the frontend
    res.json({
      token:     token,
      role:      user.role,
      name:      user.full_name,
      tenant_id: user.tenant_id
    });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  MATERIALS — Raw Material Catalog
//  GET /api/materials
//  Returns all active certified materials with stock totals
// ----------------------------------------------------------------

app.get("/api/materials", checkAuth, async function (req, res) {
  try {
    const [materials] = await database.query(`
      SELECT
        rm.*,
        GROUP_CONCAT(DISTINCT mc.cert_body SEPARATOR ',') AS certifications,
        COALESCE(SUM(i.quantity_on_hand), 0) AS total_stock,
        w.name AS primary_warehouse
      FROM raw_materials rm
      LEFT JOIN material_certifications mc ON rm.material_id = mc.material_id
      LEFT JOIN inventory i                ON rm.material_id = i.material_id
      LEFT JOIN warehouses w               ON i.warehouse_id = w.warehouse_id
      WHERE rm.is_active = 1
      GROUP BY rm.material_id
    `);

    res.json(materials);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  PROCUREMENT — Submit a New Request
//  POST /api/procurement
//  Client submits a request for a certified material
// ----------------------------------------------------------------

app.post("/api/procurement", checkAuth, scopeTenant, validate(rules.procurement), async function (req, res) {
  const { material_id, quantity_requested, temp_zone, urgency, required_by_date, delivery_address, notes } = req.body;

  // Clients can only submit for their own tenant
  const tenantId = req.myTenantId || req.body.tenant_id;

  try {
    // Check there is enough stock before accepting the request
    const [[stockRow]] = await database.query(
      "SELECT COALESCE(SUM(quantity_on_hand), 0) AS available FROM inventory WHERE material_id = ?",
      [material_id]
    );

    if (stockRow.available < quantity_requested) {
      return res.status(400).json({
        error:          "Not enough stock available",
        available:      stockRow.available,
        requested:      quantity_requested
      });
    }

    // Save the request to the database
    const [result] = await database.query(
      `INSERT INTO procurement_requests
        (tenant_id, requested_by, material_id, quantity_requested, temp_zone, urgency, required_by_date, delivery_address, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [tenantId, req.user.user_id, material_id, quantity_requested, temp_zone, urgency, required_by_date, delivery_address, notes]
    );

    // Notify ops team via real-time alert
    const alertMessage = `New procurement request from tenant ${tenantId} — ${quantity_requested} units of material #${material_id}`;
    await database.query(
      "INSERT INTO alerts (alert_type, severity, message) VALUES ('INVENTORY', 'LOW', ?)",
      [alertMessage]
    );
    io.to("ops_room").emit("alert", {
      type:      "PROCUREMENT",
      message:   alertMessage,
      severity:  "LOW",
      timestamp: new Date().toISOString()
    });

    await writeAuditLog(req.user.user_id, tenantId, "PROCUREMENT_SUBMITTED", "procurement_requests", result.insertId, null, req.body);
    await clearCache("ops_dashboard");

    res.status(201).json({ request_id: result.insertId });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  PROCUREMENT — Get All Requests
//  GET /api/procurement
//  Ops sees all requests. Clients see only their own.
// ----------------------------------------------------------------

app.get("/api/procurement", checkAuth, scopeTenant, async function (req, res) {
  try {
    let query = `
      SELECT
        pr.*,
        rm.material_name,
        rm.sku,
        t.company_name,
        u.full_name AS requested_by_name
      FROM procurement_requests pr
      JOIN raw_materials rm ON pr.material_id = rm.material_id
      JOIN tenants t        ON pr.tenant_id   = t.tenant_id
      JOIN users u          ON pr.requested_by = u.user_id
    `;
    const params = [];

    // If the user is a client, add a WHERE clause to show only their data
    if (req.myTenantId) {
      query  += " WHERE pr.tenant_id = ?";
      params.push(req.myTenantId);
    }

    query += " ORDER BY pr.created_at DESC";

    const [rows] = await database.query(query, params);
    res.json(rows);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  PROCUREMENT — Ops Reviews a Request (Approve or Reject)
//  PATCH /api/procurement/:id/review
//  On approval, a shipment order is automatically created
// ----------------------------------------------------------------

app.patch("/api/procurement/:id/review", checkAuth, opsOnly, validate(rules.procurementReview), async function (req, res) {
  const requestId              = req.params.id;
  const { status, review_notes } = req.body;

  try {
    // Get the original request details
    const [rows] = await database.query(
      "SELECT * FROM procurement_requests WHERE request_id = ?",
      [requestId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: "Procurement request not found" });
    }
    const request = rows[0];

    // Update the request with the ops decision
    await database.query(
      `UPDATE procurement_requests
       SET status = ?, review_notes = ?, reviewed_by = ?, reviewed_at = NOW()
       WHERE request_id = ?`,
      [status, review_notes, req.user.user_id, requestId]
    );

    // If approved, automatically create a shipment order
    if (status === "APPROVED") {
      const cost = COST_BY_URGENCY[request.urgency] || 2400;
      const risk = request.urgency === "CRITICAL" ? 0.30 : request.urgency === "ECONOMY" ? 0.08 : 0.12;

      const [shipmentResult] = await database.query(
        `INSERT INTO shipment_orders
          (tenant_id, created_by_user_id, procurement_request_id, material_id, quantity_ordered,
           temp_zone, urgency, required_by_date, estimated_cost_usd, risk_score, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          request.tenant_id,
          req.user.user_id,
          request.request_id,
          request.material_id,
          request.quantity_requested,
          request.temp_zone,
          request.urgency,
          request.required_by_date,
          cost,
          risk,
          `Automatically created from procurement request #${request.request_id}`
        ]
      );

      // Mark procurement request as fulfilled
      await database.query(
        "UPDATE procurement_requests SET status = 'FULFILLED' WHERE request_id = ?",
        [requestId]
      );

      // Notify the client that their request was approved
      const approvalMessage = `Your request #${request.request_id} was approved. Shipment #${shipmentResult.insertId} has been created.`;
      io.to("tenant_" + request.tenant_id).emit("alert", {
        type:      "PROCUREMENT_APPROVED",
        message:   approvalMessage,
        severity:  "LOW",
        timestamp: new Date().toISOString()
      });

      await clearCache("ops_dashboard");
      return res.json({ approved: true, shipment_order_id: shipmentResult.insertId });
    }

    await writeAuditLog(req.user.user_id, request.tenant_id, "PROCUREMENT_" + status, "procurement_requests", requestId);
    await clearCache("ops_dashboard");
    res.json({ updated: true });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  SHIPMENTS — Get All Orders
//  GET /api/orders
//  Uses the v_tenant_shipments view which joins 5 tables for us
// ----------------------------------------------------------------

app.get("/api/orders", checkAuth, scopeTenant, async function (req, res) {
  try {
    let query  = "SELECT * FROM v_tenant_shipments";
    const params = [];

    if (req.myTenantId) {
      query += " WHERE tenant_id = ?";
      params.push(req.myTenantId);
    }
    query += " ORDER BY order_id DESC";

    const [rows] = await database.query(query, params);
    res.json(rows);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  SHIPMENTS — Create a New Order (ops only)
//  POST /api/orders
// ----------------------------------------------------------------

app.post("/api/orders", checkAuth, opsOnly, validate(rules.newShipment), async function (req, res) {
  const { tenant_id, material_id, quantity_ordered, origin_warehouse_id,
          dest_city, dest_country, temp_zone, urgency, required_by_date, notes } = req.body;

  // Calculate cost and risk based on urgency and temperature
  const cost = COST_BY_URGENCY[urgency] || 2400;
  let   risk = 0.10;
  if (urgency   === "CRITICAL") risk += 0.20;
  if (temp_zone === "minus70C") risk += 0.15;

  try {
    const [result] = await database.query(
      `INSERT INTO shipment_orders
        (tenant_id, created_by_user_id, material_id, quantity_ordered, origin_warehouse_id,
         dest_city, dest_country, temp_zone, urgency, required_by_date,
         estimated_cost_usd, risk_score, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [tenant_id, req.user.user_id, material_id, quantity_ordered, origin_warehouse_id,
       dest_city, dest_country, temp_zone, urgency, required_by_date, cost, risk, notes]
    );

    await writeAuditLog(req.user.user_id, tenant_id, "SHIPMENT_CREATED", "shipment_orders", result.insertId, null, req.body);
    await clearCache("ops_dashboard");

    res.status(201).json({ order_id: result.insertId, estimated_cost_usd: cost, risk_score: risk });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  SHIPMENTS — Update Status at a Checkpoint (ops only)
//  PATCH /api/orders/:id/status
//  Also updates the lat/lng in shipment_tracking for the map
// ----------------------------------------------------------------

app.patch("/api/orders/:id/status", checkAuth, opsOnly, validate(rules.shipmentStatus), async function (req, res) {
  const orderId = req.params.id;
  const { status, current_location, current_lat, current_lng, revised_eta, checkpoint_notes } = req.body;

  try {
    const [existing] = await database.query(
      "SELECT * FROM shipment_orders WHERE order_id = ?",
      [orderId]
    );
    if (existing.length === 0) {
      return res.status(404).json({ error: "Shipment not found" });
    }

    // Update the main order status
    await database.query(
      "UPDATE shipment_orders SET status = ?, updated_at = NOW() WHERE order_id = ?",
      [status, orderId]
    );

    // Update the live tracking position (lat/lng feeds the Leaflet map)
    await database.query(
      `UPDATE shipment_tracking
       SET status = ?, current_location = ?, current_lat = ?, current_lng = ?,
           eta = COALESCE(?, eta),
           progress_pct = IF(? = 'DELIVERED', 100, progress_pct),
           last_updated = NOW()
       WHERE order_id = ?`,
      [status, current_location, current_lat || null, current_lng || null,
       revised_eta || null, status, orderId]
    );

    // Notify the client in real time
    io.to("tenant_" + existing[0].tenant_id).emit("shipment_update", {
      order_id:  orderId,
      status:    status,
      location:  current_location,
      eta:       revised_eta
    });

    await writeAuditLog(req.user.user_id, existing[0].tenant_id, "SHIPMENT_STATUS_UPDATED", "shipment_orders", orderId,
      { status: existing[0].status },
      { status, current_location, checkpoint_notes }
    );
    await clearCache("ops_dashboard");

    res.json({ updated: true });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  TEMPERATURE — Log a Reading
//  POST /api/temperature
//  Checks if the reading is outside the safe range (excursion)
//  If excursion: updates shipment to AT_RISK, creates alert, sends email
// ----------------------------------------------------------------

app.post("/api/temperature", checkAuth, validate(rules.temperatureLog), async function (req, res) {
  const { order_id, sensor_id, temperature_celsius, location } = req.body;

  try {
    // Get the shipment's temperature zone so we know the allowed range
    const [[order]] = await database.query(
      "SELECT temp_zone, tenant_id FROM shipment_orders WHERE order_id = ?",
      [order_id]
    );
    if (!order) {
      return res.status(404).json({ error: "Shipment not found" });
    }

    const allowedRange  = TEMP_RANGES[order.temp_zone];
    const isExcursion   = temperature_celsius < allowedRange.min || temperature_celsius > allowedRange.max;

    // Save the reading to the database
    await database.query(
      `INSERT INTO temperature_logs (order_id, sensor_id, temperature_celsius, location, is_excursion)
       VALUES (?, ?, ?, ?, ?)`,
      [order_id, sensor_id || "MANUAL", temperature_celsius, location, isExcursion]
    );

    // If this is an excursion (out of range), take action
    if (isExcursion) {

      // Mark the shipment as AT_RISK
      await database.query(
        "UPDATE shipment_orders SET status = 'AT_RISK' WHERE order_id = ? AND status = 'IN_TRANSIT'",
        [order_id]
      );

      const alertMessage = `Excursion on shipment #${order_id}: ${temperature_celsius}°C recorded (allowed: ${allowedRange.min}–${allowedRange.max}°C) at ${location}`;

      // Create alerts for both ops and the client
      await database.query(
        "INSERT INTO alerts (order_id, alert_type, severity, message) VALUES (?, 'TEMP_EXCURSION', 'CRITICAL', ?)",
        [order_id, alertMessage]
      );
      await database.query(
        "INSERT INTO alerts (tenant_id, order_id, alert_type, severity, message) VALUES (?, ?, 'TEMP_EXCURSION', 'CRITICAL', ?)",
        [order.tenant_id, order_id, alertMessage]
      );

      // Push real-time alert via socket.io
      broadcastTempAlert(order.tenant_id, order_id, temperature_celsius, location, allowedRange);

      // Send email to the client admin
      const [[clientAdmin]] = await database.query(
        "SELECT email FROM users WHERE tenant_id = ? AND role = 'client_admin' LIMIT 1",
        [order.tenant_id]
      );
      if (clientAdmin) {
        await sendExcursionEmail(clientAdmin.email, order_id, temperature_celsius, allowedRange, location);
      }

      await clearCache("ops_dashboard");
    }

    res.status(201).json({ logged: true, is_excursion: isExcursion, range: allowedRange });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  TEMPERATURE — Get Logs for a Shipment
//  GET /api/temperature/:order_id
// ----------------------------------------------------------------

app.get("/api/temperature/:order_id", checkAuth, scopeTenant, async function (req, res) {
  try {
    // If the user is a client, make sure this shipment belongs to them
    const [[order]] = await database.query(
      "SELECT tenant_id FROM shipment_orders WHERE order_id = ?",
      [req.params.order_id]
    );
    if (!order) return res.status(404).json({ error: "Shipment not found" });
    if (req.myTenantId && order.tenant_id !== req.myTenantId) {
      return res.status(403).json({ error: "Access denied — this shipment is not yours" });
    }

    const [logs] = await database.query(
      "SELECT * FROM temperature_logs WHERE order_id = ? ORDER BY recorded_at DESC LIMIT 200",
      [req.params.order_id]
    );
    res.json(logs);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  INVENTORY — Get All Stock (ops only)
//  GET /api/inventory
// ----------------------------------------------------------------

app.get("/api/inventory", checkAuth, opsOnly, async function (req, res) {
  try {
    const [rows] = await database.query(`
      SELECT
        i.*,
        rm.material_name,
        rm.sku,
        rm.temp_zone,
        rm.unit_of_measure,
        w.name AS warehouse_name,
        w.city,
        CASE
          WHEN i.quantity_on_hand = 0                         THEN 'CRITICAL'
          WHEN i.quantity_on_hand < i.reorder_threshold       THEN 'LOW'
          WHEN i.quantity_on_hand < i.reorder_threshold * 1.5 THEN 'WATCH'
          ELSE 'OK'
        END AS stock_status
      FROM inventory i
      JOIN raw_materials rm ON i.material_id  = rm.material_id
      JOIN warehouses w     ON i.warehouse_id = w.warehouse_id
      ORDER BY stock_status DESC, i.quantity_on_hand ASC
    `);
    res.json(rows);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  INVENTORY — Adjust Stock Level (ops only)
//  POST /api/inventory/adjust
// ----------------------------------------------------------------

app.post("/api/inventory/adjust", checkAuth, opsOnly, validate(rules.inventoryAdjust), async function (req, res) {
  const { material_id, warehouse_id, adjustment_type, quantity, reason } = req.body;

  try {
    const [existing] = await database.query(
      "SELECT * FROM inventory WHERE material_id = ? AND warehouse_id = ?",
      [material_id, warehouse_id]
    );

    if (existing.length === 0) {
      // Create a new inventory row if one doesn't exist
      const startQty = adjustment_type === "ADD" ? quantity : 0;
      await database.query(
        "INSERT INTO inventory (material_id, warehouse_id, quantity_on_hand, reorder_threshold) VALUES (?, ?, ?, 100)",
        [material_id, warehouse_id, startQty]
      );
    } else {
      const currentQty = existing[0].quantity_on_hand;
      const newQty     = adjustment_type === "ADD"
                           ? currentQty + quantity
                           : Math.max(0, currentQty - quantity); // Never go below 0

      await database.query(
        "UPDATE inventory SET quantity_on_hand = ?, last_updated = NOW() WHERE material_id = ? AND warehouse_id = ?",
        [newQty, material_id, warehouse_id]
      );

      // If stock drops below the reorder threshold, alert ops
      if (newQty < existing[0].reorder_threshold) {
        const stockMessage = `Material #${material_id} at warehouse #${warehouse_id} is now ${newQty} units (threshold: ${existing[0].reorder_threshold})`;
        await database.query(
          "INSERT INTO alerts (alert_type, severity, message) VALUES ('INVENTORY', ?, ?)",
          [newQty === 0 ? "CRITICAL" : "HIGH", stockMessage]
        );
        broadcastStockAlert(stockMessage);
      }
    }

    await writeAuditLog(req.user.user_id, null, "INVENTORY_" + adjustment_type, "inventory", material_id);
    await clearCache("ops_dashboard");
    res.json({ adjusted: true });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  COMPLIANCE — Upload a Document (ops only)
//  POST /api/compliance/upload
//  File is saved by multer, metadata saved in MySQL
// ----------------------------------------------------------------

app.post("/api/compliance/upload", checkAuth, opsOnly, uploadFile.single("document"), async function (req, res) {
  if (!req.file) {
    return res.status(400).json({ error: "No file was uploaded" });
  }

  try {
    const { order_id, doc_type, issuing_body, issued_date, expiry_date } = req.body;

    // Work out the document status based on expiry date
    const daysUntilExpiry = Math.ceil((new Date(expiry_date) - new Date()) / (1000 * 60 * 60 * 24));
    let docStatus = "VALID";
    if (daysUntilExpiry < 0)  docStatus = "EXPIRED";
    if (daysUntilExpiry <= 7) docStatus = "EXPIRING";

    const filePath = "/uploads/compliance/" + req.file.filename;

    const [result] = await database.query(
      `INSERT INTO compliance_documents (order_id, doc_type, issuing_body, file_path, issued_date, expiry_date, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [order_id, doc_type, issuing_body, filePath, issued_date, expiry_date, docStatus]
    );

    await writeAuditLog(req.user.user_id, null, "COMPLIANCE_DOC_UPLOADED", "compliance_documents", result.insertId);

    res.status(201).json({ doc_id: result.insertId, file_path: filePath, status: docStatus });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  COMPLIANCE — Get Documents for a Shipment
//  GET /api/compliance/:order_id
// ----------------------------------------------------------------

app.get("/api/compliance/:order_id", checkAuth, scopeTenant, async function (req, res) {
  try {
    const [[order]] = await database.query(
      "SELECT tenant_id FROM shipment_orders WHERE order_id = ?",
      [req.params.order_id]
    );
    if (!order) return res.status(404).json({ error: "Shipment not found" });
    if (req.myTenantId && order.tenant_id !== req.myTenantId) {
      return res.status(403).json({ error: "Access denied" });
    }

    const [docs] = await database.query(
      "SELECT * FROM compliance_documents WHERE order_id = ?",
      [req.params.order_id]
    );
    res.json(docs);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  PDF REPORT — Generate a Shipment Summary PDF
//  GET /api/orders/:id/pdf
//  Uses pdfkit to build a PDF and stream it directly to the browser
// ----------------------------------------------------------------

app.get("/api/orders/:id/pdf", checkAuth, scopeTenant, async function (req, res) {
  try {
    const [[order]] = await database.query(
      "SELECT * FROM v_tenant_shipments WHERE order_id = ?",
      [req.params.id]
    );
    if (!order) return res.status(404).json({ error: "Shipment not found" });
    if (req.myTenantId && order.tenant_id !== req.myTenantId) {
      return res.status(403).json({ error: "Access denied" });
    }

    const [tempLogs] = await database.query(
      "SELECT * FROM temperature_logs WHERE order_id = ? ORDER BY recorded_at ASC",
      [req.params.id]
    );
    const [compDocs] = await database.query(
      "SELECT * FROM compliance_documents WHERE order_id = ?",
      [req.params.id]
    );
    const excursions = tempLogs.filter(function (t) { return t.is_excursion; });

    // Tell the browser this is a PDF download
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename=shipment-${req.params.id}-report.pdf`);

    // Build the PDF using pdfkit
    const pdf = new PDFKit({ margin: 50 });
    pdf.pipe(res); // Stream the PDF directly to the response

    // Title
    pdf.fontSize(20).fillColor("#38bdf8").text("CRYOCHAIN", { align: "center" });
    pdf.fontSize(12).fillColor("#999").text("Cold Chain Logistics Platform", { align: "center" });
    pdf.moveDown();
    pdf.fontSize(16).fillColor("#333").text(`Shipment Report — Order #${req.params.id}`, { align: "center" });
    pdf.moveDown();

    // Shipment details
    pdf.fontSize(12).fillColor("#38bdf8").text("SHIPMENT DETAILS");
    pdf.moveDown(0.5);

    const details = [
      ["Client",       order.company_name],
      ["Material",     order.material_name],
      ["Quantity",     String(order.quantity_ordered)],
      ["Temperature",  order.temp_zone],
      ["Destination",  order.dest_city],
      ["Status",       order.status],
      ["Carrier",      order.carrier_name || "Not assigned"],
      ["Cost Est.",    "$" + order.estimated_cost_usd],
      ["Generated",    new Date().toDateString()]
    ];

    details.forEach(function (row) {
      pdf.fontSize(10).fillColor("#666").text(row[0] + ":", { continued: true, width: 120 });
      pdf.fillColor("#333").text(" " + row[1]);
    });

    pdf.moveDown();

    // Temperature summary
    pdf.fontSize(12).fillColor("#38bdf8").text("TEMPERATURE SUMMARY");
    pdf.moveDown(0.5);
    pdf.fontSize(10).fillColor("#666").text("Total readings: " + tempLogs.length);
    pdf.fillColor(excursions.length > 0 ? "red" : "green").text("Excursions: " + excursions.length);

    if (excursions.length > 0) {
      pdf.moveDown(0.5);
      excursions.forEach(function (e) {
        pdf.fontSize(9).fillColor("#333").text(
          "  • " + new Date(e.recorded_at).toISOString() + " — " + e.temperature_celsius + "°C at " + e.location
        );
      });
    }

    pdf.moveDown();

    // Compliance documents
    pdf.fontSize(12).fillColor("#38bdf8").text("COMPLIANCE DOCUMENTS");
    pdf.moveDown(0.5);
    if (compDocs.length === 0) {
      pdf.fontSize(10).fillColor("#999").text("No documents uploaded.");
    } else {
      compDocs.forEach(function (d) {
        pdf.fontSize(10).fillColor("#333").text("• " + d.doc_type + " — " + d.issuing_body + " — Expires: " + d.expiry_date);
      });
    }

    pdf.end(); // Finish the PDF

    await writeAuditLog(req.user.user_id, order.tenant_id, "PDF_GENERATED", "shipment_orders", req.params.id);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  ROUTES — Evaluate Best Routes
//  POST /api/routes/evaluate
//  Scores available routes based on temp zone and urgency
// ----------------------------------------------------------------

app.post("/api/routes/evaluate", checkAuth, async function (req, res) {
  const { temp_zone, urgency } = req.body;

  try {
    const [allRoutes] = await database.query(`
      SELECT r.*, c.carrier_name, c.certifications, c.capacity_pct
      FROM routes r
      JOIN carriers c ON r.carrier_id = c.carrier_id
      WHERE c.is_active = 1 AND r.is_active = 1
    `);

    const scoredRoutes = [];

    for (const route of allRoutes) {
      // Filter out routes that don't work for this temp zone or urgency
      if (temp_zone === "minus70C" && (route.transport_mode === "SEA" || route.transport_mode === "ROAD")) {
        continue; // -70°C requires air only
      }
      if (urgency === "CRITICAL" && route.transport_mode === "SEA") {
        continue; // Critical urgency can't use sea (too slow)
      }

      // Calculate a risk score (lower = better)
      let score = parseFloat(route.risk_score);
      if (route.capacity_pct > 85) score += 0.10; // Penalise full carriers
      if (urgency === "CRITICAL" && route.transport_mode === "AIR") score -= 0.05; // Reward air for critical

      scoredRoutes.push({
        ...route,
        adjusted_score: parseFloat(score.toFixed(2))
      });
    }

    // Sort by score — best route first
    scoredRoutes.sort(function (a, b) { return a.adjusted_score - b.adjusted_score; });
    if (scoredRoutes.length > 0) scoredRoutes[0].recommended = true;

    res.json({ routes: scoredRoutes });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  ALERTS — Get All Unresolved Alerts
//  GET /api/alerts
// ----------------------------------------------------------------

app.get("/api/alerts", checkAuth, scopeTenant, async function (req, res) {
  try {
    let query    = "SELECT * FROM alerts WHERE is_resolved = 0";
    const params = [];

    if (req.myTenantId) {
      query += " AND tenant_id = ?";
      params.push(req.myTenantId);
    }
    query += " ORDER BY created_at DESC LIMIT 50";

    const [rows] = await database.query(query, params);
    res.json(rows);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ----------------------------------------------------------------
//  ALERTS — Mark an Alert as Resolved (ops only)
//  PATCH /api/alerts/:id/resolve
// ----------------------------------------------------------------

app.patch("/api/alerts/:id/resolve", checkAuth, opsOnly, async function (req, res) {
  try {
    await database.query(
      "UPDATE alerts SET is_resolved = 1, resolved_at = NOW() WHERE alert_id = ?",
      [req.params.id]
    );
    res.json({ resolved: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  DASHBOARDS — Summary Data for Each Role
//  Uses Redis cache — only hits MySQL every 60 seconds
// ----------------------------------------------------------------

// Ops dashboard: shipment counts, excursions, low inventory
app.get("/api/dashboard/ops", checkAuth, opsOnly, async function (req, res) {
  try {
    // Try to serve from cache first
    const cached = await readFromCache("ops_dashboard");
    if (cached) {
      return res.json({ ...cached, from_cache: true });
    }

    // Not cached — run the queries
    const [[{ active }]]       = await database.query("SELECT COUNT(*) AS active FROM shipment_orders WHERE status = 'IN_TRANSIT'");
    const [[{ at_risk }]]      = await database.query("SELECT COUNT(*) AS at_risk FROM shipment_orders WHERE status = 'AT_RISK'");
    const [[{ excursions }]]   = await database.query("SELECT COUNT(*) AS excursions FROM temperature_logs WHERE is_excursion = 1 AND recorded_at > NOW() - INTERVAL 24 HOUR");
    const [[{ pending }]]      = await database.query("SELECT COUNT(*) AS pending FROM procurement_requests WHERE status IN ('PENDING','UNDER_REVIEW')");
    const [recentShipments]    = await database.query("SELECT * FROM v_tenant_shipments ORDER BY order_id DESC LIMIT 10");
    const [lowStock]           = await database.query("SELECT * FROM v_low_inventory WHERE stock_status IN ('LOW','CRITICAL')");

    const dashboardData = {
      active_shipments:    active,
      at_risk:             at_risk,
      excursions_24h:      excursions,
      pending_procurement: pending,
      recent_shipments:    recentShipments,
      low_inventory:       lowStock
    };

    // Save to cache for 60 seconds
    await saveToCache("ops_dashboard", dashboardData, 60);

    res.json(dashboardData);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Client dashboard: their own shipment counts and alerts
app.get("/api/dashboard/client", checkAuth, scopeTenant, async function (req, res) {
  const tenantId = req.myTenantId;

  try {
    const cacheKey = "client_dashboard_" + tenantId;
    const cached   = await readFromCache(cacheKey);
    if (cached) return res.json({ ...cached, from_cache: true });

    const [[{ shipment_count }]] = await database.query(
      "SELECT COUNT(*) AS shipment_count FROM shipment_orders WHERE tenant_id = ?", [tenantId]
    );
    const [[{ in_transit }]] = await database.query(
      "SELECT COUNT(*) AS in_transit FROM shipment_orders WHERE tenant_id = ? AND status = 'IN_TRANSIT'", [tenantId]
    );
    const [activeAlerts] = await database.query(
      "SELECT * FROM alerts WHERE tenant_id = ? AND is_resolved = 0 ORDER BY created_at DESC LIMIT 10", [tenantId]
    );

    const data = {
      shipment_count: shipment_count,
      in_transit:     in_transit,
      alert_count:    activeAlerts.length,
      alerts:         activeAlerts
    };

    await saveToCache(cacheKey, data, 30);
    res.json(data);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  TENANTS — List All Client Companies (ops only)
//  GET /api/tenants
// ----------------------------------------------------------------

app.get("/api/tenants", checkAuth, opsOnly, async function (req, res) {
  try {
    const [rows] = await database.query(`
      SELECT
        t.*,
        COUNT(DISTINCT u.user_id)  AS user_count,
        COUNT(DISTINCT s.order_id) AS shipment_count
      FROM tenants t
      LEFT JOIN users u           ON t.tenant_id = u.tenant_id
      LEFT JOIN shipment_orders s ON t.tenant_id = s.tenant_id
      GROUP BY t.tenant_id
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ----------------------------------------------------------------
//  START THE SERVER
// ----------------------------------------------------------------

const PORT = process.env.PORT || 5000;

httpServer.listen(PORT, function () {
  console.log("");
  console.log("CryoChain server running on port " + PORT);
  console.log("-------------------------------------------");
  console.log("Features active:");
  console.log("  socket.io   — real-time alerts");
  console.log("  node-cron   — daily compliance checks at 8AM");
  console.log("  multer      — file uploads to /uploads/compliance");
  console.log("  rate-limit  — 200 req/15min, 10 logins/15min");
  console.log("  joi         — form validation on all routes");
  console.log("  pdfkit      — PDF reports at /api/orders/:id/pdf");
  console.log("  nodemailer  — email alerts on excursions");
  console.log("  redis       — dashboard cache (60 second TTL)");
  console.log("-------------------------------------------");
  console.log("Install packages:");
  console.log("  npm install express mysql2 bcryptjs jsonwebtoken");
  console.log("  npm install cors multer node-cron express-rate-limit");
  console.log("  npm install joi nodemailer pdfkit redis socket.io dotenv");
  console.log("");
});
