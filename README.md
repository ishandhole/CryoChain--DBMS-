# CryoChain — Cold Chain Supply & Logistics Platform

Full-stack pharmaceutical cold chain logistics system.
Node.js + Express · MySQL (hosted on Railway) · React

---

## Project File Structure

```
cryochain/
├── server/
│   ├── server.js          ← Express backend — all routes and features
│   ├── package.json       ← Backend dependencies
│   └── .env.example       ← Copy to .env and fill in your Railway values
│
├── client/
│   ├── src/
│   │   ├── index.js       ← React entry point
│   │   ├── App.jsx        ← All pages and UI components
│   │   ├── api.js         ← All Axios calls to the Express server
│   │   └── hooks.js       ← useFetch, useSubmit, useAuth, useSocket, useForm
│   ├── public/
│   │   └── index.html     ← HTML shell (Leaflet CSS + Google Fonts)
│   ├── package.json       ← Frontend dependencies
│   └── .env.example       ← Copy to .env
│
├── database/
│   └── schema.sql         ← All 15 tables + seed data — run this on Railway
│
├── .gitignore
└── README.md
```

---

## Features

| Feature | Package | What it does |
|---|---|---|
| REST API | express | All routes: GET, POST, PATCH |
| Authentication | bcryptjs + jsonwebtoken | Login, hashed passwords, JWT tokens |
| Real-time alerts | socket.io | Excursions pushed to browser instantly |
| Scheduled checks | node-cron | Compliance expiry check every day at 8 AM |
| File uploads | multer | Compliance PDFs saved to disk |
| Rate limiting | express-rate-limit | Stops abuse (200 req/15min, 10 logins/15min) |
| Form validation | joi | Validates all data before it hits the database |
| PDF reports | pdfkit | Generates shipment PDFs on demand |
| Email alerts | nodemailer | Emails client on temperature excursion |
| Dashboard cache | redis | Caches queries for 60 seconds (optional) |
| Live map | Leaflet.js | GPS coordinates from MySQL on world map |
| Multi-tenancy | JWT + middleware | Clients only see their own data |

---

## Prerequisites

Install these before starting:

- Node.js v18+  →  https://nodejs.org
- A Railway account with MySQL database created  →  https://railway.app

---

## Setup — Step by Step

### Step 1 — Load the database schema onto Railway

You need a MySQL client installed. Then run:

```bash
mysql -h MYSQLHOST -u MYSQLUSER -P MYSQLPORT -p MYSQLDATABASE < database/schema.sql
```

Replace MYSQLHOST, MYSQLUSER, MYSQLPORT, MYSQLDATABASE with your actual
values from Railway → Variables tab. It will prompt for your MYSQLPASSWORD.

This creates all 15 tables and inserts demo data.

---

### Step 2 — Configure the server

```bash
cd server
cp .env.example .env
```

Open .env and fill in your Railway values:

```
DB_HOST=    ← MYSQLHOST from Railway
DB_USER=    ← MYSQLUSER from Railway
DB_PASS=    ← MYSQLPASSWORD from Railway
DB_NAME=    ← MYSQLDATABASE from Railway
DB_PORT=    ← MYSQLPORT from Railway
JWT_SECRET= ← any long random string (min 32 chars)
PORT=5000
CLIENT_URL=http://localhost:3000
```

To generate a JWT secret, run this in your terminal:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

### Step 3 — Install server packages and start it

```bash
cd server
npm install
npm start
```

You should see:
```
CryoChain server running on port 5000
```

---

### Step 4 — Configure the client

```bash
cd client
cp .env.example .env
```

The default value is already correct for local development:
```
REACT_APP_API_URL=http://localhost:5000
```

---

### Step 5 — Install client packages and start it

```bash
cd client
npm install
npm start
```

Opens automatically at http://localhost:3000

---

## Demo Login Accounts

All passwords are: password123

| Email | Role | Access |
|---|---|---|
| ops.admin@cryochain.io | ops_admin | Full access — all clients |
| ops.staff@cryochain.io | ops_staff | Full access — all clients |
| admin@biotechpharma.com | client_admin | BioTech Pharma only |
| admin@meditranseu.com | client_admin | MediTrans EU only |
| user@meditranseu.com | client_user | MediTrans EU only |

---

## Where Data is Stored

| Data | Where |
|---|---|
| All shipments, users, orders, logs | Railway MySQL (cloud) |
| Uploaded compliance documents | uploads/ folder on your computer |
| Login token | Browser localStorage only |
| Dashboard cache | RAM (Redis, optional) |

Your MySQL database on Railway is live on the internet.
Data persists across restarts and is accessible from any machine.

---

## Running Both Server and Client

You need two terminal windows open at the same time:

Terminal 1:
```bash
cd server && npm start
```

Terminal 2:
```bash
cd client && npm start
```

---

## API Endpoints

| Method | URL | Role | What it does |
|---|---|---|---|
| POST | /api/auth/login | Anyone | Login — returns JWT token |
| GET | /api/materials | All | All certified materials |
| POST | /api/procurement | Client | Submit material request |
| GET | /api/procurement | All | List requests |
| PATCH | /api/procurement/:id/review | Ops | Approve or reject |
| GET | /api/orders | All | List shipments |
| POST | /api/orders | Ops | Create shipment |
| PATCH | /api/orders/:id/status | Ops | Update status + GPS |
| GET | /api/orders/:id/pdf | All | Download PDF report |
| POST | /api/temperature | All | Log temperature reading |
| GET | /api/temperature/:id | All | Get readings for shipment |
| GET | /api/inventory | Ops | All stock levels |
| POST | /api/inventory/adjust | Ops | Add or remove stock |
| POST | /api/compliance/upload | Ops | Upload document |
| GET | /api/compliance/:id | All | Get documents for shipment |
| POST | /api/routes/evaluate | All | Score available routes |
| GET | /api/alerts | All | Unresolved alerts |
| PATCH | /api/alerts/:id/resolve | Ops | Mark alert resolved |
| GET | /api/dashboard/ops | Ops | Ops KPIs |
| GET | /api/dashboard/client | Client | Client summary |
| GET | /api/tenants | Ops | All client companies |

---

## Troubleshooting

Problem: "Access denied for user"
Fix: Your DB_PASS in .env is wrong. Copy MYSQLPASSWORD from Railway again.

Problem: "ECONNREFUSED" or cannot connect to database
Fix: Check DB_HOST and DB_PORT match Railway exactly. Make sure DB_PORT is set.

Problem: React shows blank page
Fix: Check browser console (F12). Usually .env is missing or server is not running.

Problem: "Cannot POST /api/auth/login"
Fix: Server is not running. Run npm start in the server folder.

Problem: Redis warning in console
Fix: Normal — Redis is optional. App works fine without it.
