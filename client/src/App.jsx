// ================================================================
//  src/App.jsx — CryoChain Frontend
//
//  HOW THIS FILE IS ORGANISED:
//  1. Design tokens (colours)
//  2. Small reusable components (Button, Card, Table cells, etc.)
//  3. One component per page (LoginPage, ControlTower, etc.)
//  4. The root App component which handles login and navigation
//
//  DATA FLOW:
//  MySQL → Express server → api.js (Axios) → hooks.js (useFetch) → this file
//
//  No hardcoded data anywhere. Every table and card reads from MySQL.
//
//  Install: npm install axios socket.io-client
// ================================================================

import { useState, useEffect, useRef } from "react";
import api from "./api";
import { useFetch, useSubmit, useAuth, useSocket, useForm } from "./hooks";


// ================================================================
//  COLOURS — change these to restyle the whole app
// ================================================================
const COLOURS = {
  pageBg:   "#06080f",   // Main background
  cardBg:   "#0c1018",   // Card background
  border:   "#1c2638",   // Card borders
  blue:     "#38bdf8",   // Primary accent (buttons, active items)
  green:    "#10b981",   // Success / delivered / OK
  amber:    "#f59e0b",   // Warning / watch
  red:      "#f43f5e",   // Danger / excursion / critical
  purple:   "#8b5cf6",   // Secondary accent
  text:     "#dde6f5",   // Main text
  muted:    "#64748b",   // Secondary text
  dark:     "#334155",   // Disabled / very muted
};


// ================================================================
//  TEMPERATURE CONSTANTS
//  These match the MySQL ENUM values exactly
// ================================================================
const TEMP_LABEL = {
  "2_8C":     "2–8°C",
  "minus20C": "-20°C",
  "minus70C": "-70°C"
};

const TEMP_COLOUR = {
  "2_8C":     COLOURS.green,
  "minus20C": COLOURS.blue,
  "minus70C": COLOURS.purple
};

// Allowed range for each zone (used to draw the temperature gauge)
const TEMP_RANGE = {
  "2_8C":     { min: 2,   max: 8   },
  "minus20C": { min: -22, max: -18 },
  "minus70C": { min: -70, max: -65 }
};


// ================================================================
//  HELPER FUNCTIONS
// ================================================================

// Format a date string into "12 Jan 2025"
function formatDate(dateString) {
  if (!dateString) return "—";
  return new Date(dateString).toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric"
  });
}

// Pick a colour for a shipment/procurement status
function statusColour(status) {
  const map = {
    IN_TRANSIT:   COLOURS.blue,
    AT_RISK:      COLOURS.red,
    DELIVERED:    COLOURS.green,
    PENDING:      COLOURS.muted,
    APPROVED:     COLOURS.green,
    REJECTED:     COLOURS.red,
    UNDER_REVIEW: COLOURS.amber,
    ALLOCATED:    COLOURS.purple,
    DISPATCHED:   COLOURS.amber,
    FULFILLED:    COLOURS.green,
    CANCELLED:    COLOURS.dark,
  };
  return map[status] || COLOURS.muted;
}

// Pick a colour for a stock status
function stockColour(status) {
  const map = { OK: COLOURS.green, LOW: COLOURS.amber, CRITICAL: COLOURS.red, WATCH: COLOURS.amber };
  return map[status] || COLOURS.muted;
}


// ================================================================
//  SMALL REUSABLE COMPONENTS
//  These are used across many pages — define once, use everywhere
// ================================================================

// A small coloured label, e.g. "IN TRANSIT", "CRITICAL"
function Badge({ label, colour }) {
  return (
    <span style={{
      display: "inline-block",
      padding: "2px 8px",
      borderRadius: 3,
      fontSize: 9,
      fontWeight: 700,
      letterSpacing: "0.1em",
      background: (colour || COLOURS.blue) + "18",
      color: colour || COLOURS.blue,
      border: "1px solid " + (colour || COLOURS.blue) + "33"
    }}>
      {label}
    </span>
  );
}

// A white container box
function Card({ children, style }) {
  return (
    <div style={{
      background: COLOURS.cardBg,
      border: "1px solid " + COLOURS.border,
      borderRadius: 10,
      padding: 18,
      ...style
    }}>
      {children}
    </div>
  );
}

// A small section heading inside a card
function SectionLabel({ children }) {
  return (
    <div style={{
      fontSize: 9,
      color: COLOURS.muted,
      letterSpacing: "0.18em",
      textTransform: "uppercase",
      marginBottom: 12,
      paddingBottom: 7,
      borderBottom: "1px solid " + COLOURS.border
    }}>
      {children}
    </div>
  );
}

// A stat card showing a number with a label
function KPICard({ label, value, sub, colour, icon }) {
  return (
    <Card style={{ position: "relative", overflow: "hidden" }}>
      {/* Background icon for decoration */}
      <div style={{ position: "absolute", top: 10, right: 12, fontSize: 22, opacity: 0.15 }}>{icon}</div>
      <div style={{ fontSize: 9, color: COLOURS.muted, letterSpacing: "0.12em", marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 800, color: colour || COLOURS.text }}>{value ?? "—"}</div>
      <div style={{ fontSize: 10, color: COLOURS.muted, marginTop: 3 }}>{sub}</div>
    </Card>
  );
}

// A table header cell
function Th({ children }) {
  return (
    <th style={{
      padding: "7px 12px",
      borderBottom: "1px solid " + COLOURS.border,
      color: COLOURS.muted,
      fontSize: 9,
      letterSpacing: "0.1em",
      textAlign: "left",
      fontWeight: 700
    }}>
      {children}
    </th>
  );
}

// A table data cell
function Td({ children, colour, style }) {
  return (
    <td style={{
      padding: "9px 12px",
      borderBottom: "1px solid " + COLOURS.border + "18",
      color: colour || COLOURS.text,
      fontSize: 11,
      verticalAlign: "middle",
      ...style
    }}>
      {children}
    </td>
  );
}

// A button (variant controls the style)
function Button({ children, onClick, variant, disabled, style }) {
  const styles = {
    primary: { background: COLOURS.blue,   color: "#06080f", border: "none" },
    success: { background: COLOURS.green,  color: "#06080f", border: "none" },
    danger:  { background: COLOURS.red,    color: "#fff",    border: "none" },
    outline: { background: "transparent",  color: COLOURS.blue,  border: "1px solid " + COLOURS.blue  + "44" },
    amber:   { background: "transparent",  color: COLOURS.amber, border: "1px solid " + COLOURS.amber + "44" },
    ghost:   { background: "transparent",  color: COLOURS.muted, border: "1px solid " + COLOURS.dark  },
  };
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        padding: "7px 13px",
        borderRadius: 5,
        fontSize: 10,
        fontWeight: 700,
        letterSpacing: "0.08em",
        cursor: disabled ? "not-allowed" : "pointer",
        fontFamily: "inherit",
        opacity: disabled ? 0.5 : 1,
        ...styles[variant || "ghost"],
        ...style
      }}
    >
      {children}
    </button>
  );
}

// A labelled text input
function Input({ label, ...props }) {
  return (
    <div style={{ marginBottom: 13 }}>
      {label && <div style={{ fontSize: 9, color: COLOURS.muted, letterSpacing: "0.12em", marginBottom: 4 }}>{label}</div>}
      <input
        {...props}
        style={{
          background: "#080c14",
          border: "1px solid " + COLOURS.border,
          borderRadius: 5,
          padding: "8px 11px",
          color: COLOURS.text,
          fontSize: 11,
          fontFamily: "inherit",
          width: "100%",
          boxSizing: "border-box",
          outline: "none",
          ...props.style
        }}
      />
    </div>
  );
}

// A labelled dropdown
function Select({ label, children, ...props }) {
  return (
    <div style={{ marginBottom: 13 }}>
      {label && <div style={{ fontSize: 9, color: COLOURS.muted, letterSpacing: "0.12em", marginBottom: 4 }}>{label}</div>}
      <select
        {...props}
        style={{
          background: "#080c14",
          border: "1px solid " + COLOURS.border,
          borderRadius: 5,
          padding: "8px 11px",
          color: COLOURS.text,
          fontSize: 11,
          fontFamily: "inherit",
          width: "100%",
          boxSizing: "border-box"
        }}
      >
        {children}
      </select>
    </div>
  );
}

// A labelled textarea
function Textarea({ label, ...props }) {
  return (
    <div style={{ marginBottom: 13 }}>
      {label && <div style={{ fontSize: 9, color: COLOURS.muted, letterSpacing: "0.12em", marginBottom: 4 }}>{label}</div>}
      <textarea
        {...props}
        rows={3}
        style={{
          background: "#080c14",
          border: "1px solid " + COLOURS.border,
          borderRadius: 5,
          padding: "8px 11px",
          color: COLOURS.text,
          fontSize: 11,
          fontFamily: "inherit",
          width: "100%",
          boxSizing: "border-box",
          resize: "vertical"
        }}
      />
    </div>
  );
}

// A red error message box
function ErrorBox({ message }) {
  if (!message) return null;
  return (
    <div style={{
      background: COLOURS.red + "0f",
      border: "1px solid " + COLOURS.red + "33",
      borderRadius: 6,
      padding: "10px 14px",
      fontSize: 11,
      color: COLOURS.red,
      marginBottom: 14
    }}>
      ⚠ {message}
    </div>
  );
}

// A popup modal dialog
function Modal({ title, onClose, children, wide }) {
  return (
    <div style={{
      position: "fixed", inset: 0,
      background: "rgba(0,0,0,0.8)",
      zIndex: 1000,
      display: "flex", alignItems: "center", justifyContent: "center"
    }}>
      <div style={{
        background: COLOURS.cardBg,
        border: "1px solid " + COLOURS.border,
        borderRadius: 12,
        padding: 24,
        width: wide ? 700 : 560,
        maxHeight: "85vh",
        overflowY: "auto"
      }}>
        {/* Modal header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: COLOURS.text }}>{title}</div>
          <Button onClick={onClose}>✕ CLOSE</Button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Skeleton loading rows for tables (shown while data is loading)
function LoadingRows({ columns, rows }) {
  return (
    <>
      {Array.from({ length: rows || 5 }).map(function (_, rowIndex) {
        return (
          <tr key={rowIndex}>
            {Array.from({ length: columns }).map(function (_, colIndex) {
              return (
                <td key={colIndex} style={{ padding: "10px 12px", borderBottom: "1px solid " + COLOURS.border + "18" }}>
                  <div style={{
                    height: 10,
                    borderRadius: 3,
                    background: "#111722",
                    width: (40 + Math.random() * 40) + "%"
                  }} />
                </td>
              );
            })}
          </tr>
        );
      })}
    </>
  );
}


// ================================================================
//  LIVE ALERT BANNER
//  Shows at the top of the screen when a socket.io alert arrives.
//  This is how real-time temperature excursions appear instantly.
// ================================================================
function LiveAlertBanner({ alerts, onDismiss }) {
  if (alerts.length === 0) return null;

  const alert = alerts[0]; // Show the most recent alert

  // Pick a colour based on the alert type
  const colour = {
    TEMP_EXCURSION:      COLOURS.red,
    COMPLIANCE:          COLOURS.amber,
    PROCUREMENT:         COLOURS.blue,
    PROCUREMENT_APPROVED: COLOURS.green,
    INVENTORY:           COLOURS.amber
  }[alert.type] || COLOURS.muted;

  return (
    <div style={{
      position: "fixed", top: 54, left: 0, right: 0,
      zIndex: 900,
      background: colour + "12",
      borderBottom: "2px solid " + colour + "55",
      padding: "8px 24px",
      display: "flex", alignItems: "center", gap: 12
    }}>
      {/* Pulsing dot */}
      <span style={{ width: 8, height: 8, borderRadius: "50%", background: colour, display: "block" }} />

      {/* Alert type */}
      <span style={{ fontSize: 9, fontWeight: 700, color: colour, letterSpacing: "0.12em" }}>
        LIVE — {alert.type?.replace(/_/g, " ")}
      </span>

      {/* Alert message */}
      <span style={{ flex: 1, fontSize: 11, color: COLOURS.text }}>{alert.message}</span>

      {/* Time */}
      <span style={{ fontSize: 9, color: COLOURS.muted }}>{alert.time}</span>

      {/* Dismiss button */}
      <button
        onClick={onDismiss}
        style={{ background: "transparent", border: "none", color: COLOURS.muted, cursor: "pointer", fontSize: 14 }}
      >
        ✕
      </button>
    </div>
  );
}


// ================================================================
//  LIVE MAP PAGE
//  Uses Leaflet.js to show all active shipments on a world map.
//  The map is built as HTML and loaded in an iframe — this is
//  the simplest way to use Leaflet inside React without extra packages.
//  Lat/lng data comes from the shipment_tracking table in MySQL.
// ================================================================
function MapPage({ shipments }) {
  const blobUrlRef = useRef(null);
  const [blobUrl, setBlobUrl] = useState("");

  useEffect(function () {
    // Only show shipments that have GPS coordinates
    const activeShipments = (shipments || []).filter(function (s) {
      return s.current_lat && s.current_lng;
    });

    // Build a JavaScript array string for the map HTML
    const shipmentData = activeShipments.map(function (s) {
      const colour = { IN_TRANSIT: "#38bdf8", AT_RISK: "#f43f5e", DELIVERED: "#10b981" }[s.status] || "#64748b";
      return `{
        id: ${s.order_id},
        client: "${s.company_name || ""}",
        status: "${s.status}",
        temp: "${TEMP_LABEL[s.temp_zone] || s.temp_zone}",
        progress: ${s.progress_pct || 0},
        colour: "${colour}",
        lat: ${s.current_lat},
        lng: ${s.current_lng},
        location: "${s.current_location || "En route"}"
      }`;
    }).join(",");

    // Build the full HTML page for the iframe
    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8"/>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    body { margin: 0; background: #06080f; }
    #map { height: 100vh; }
    .info-panel {
      position: absolute; top: 16px; left: 16px; z-index: 1000;
      background: rgba(12,16,24,.95); border: 1px solid #1c2638;
      border-radius: 8px; padding: 14px; min-width: 220px; color: #dde6f5;
      font-family: monospace; font-size: 10px;
    }
    .panel-title { color: #38bdf8; font-weight: 700; letter-spacing: .1em; margin-bottom: 8px; }
    .ship-row { padding: 6px 0; border-bottom: 1px solid #1c263822; }
  </style>
</head>
<body>
  <div id="map"></div>
  <div class="info-panel">
    <div class="panel-title">◈ LIVE SHIPMENTS</div>
    <div id="list"></div>
  </div>
  <script>
    // Initialise the Leaflet map with dark CartoDB tiles
    var map = L.map('map').setView([20, 20], 2);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '© OpenStreetMap © CartoDB'
    }).addTo(map);

    // The shipment data passed in from React
    var shipments = [${shipmentData}];

    var listEl = document.getElementById('list');

    shipments.forEach(function(s) {
      // Create a coloured circle marker for each shipment
      var marker = L.divIcon({
        className: '',
        html: '<div style="width:13px;height:13px;border-radius:50%;background:' + s.colour + ';border:2px solid white;box-shadow:0 0 10px ' + s.colour + '"></div>',
        iconSize: [13, 13], iconAnchor: [6, 6]
      });

      // Add the marker and a popup with shipment details
      L.marker([s.lat, s.lng], { icon: marker }).addTo(map).bindPopup(
        '<b style="color:' + s.colour + '">SHP-' + s.id + '</b><br/>' +
        s.client + '<br/>📍 ' + s.location + '<br/>❄ ' + s.temp +
        '<br/>Status: <b>' + s.status + '</b><br/>Progress: ' + s.progress + '%'
      );

      // Add a row to the side panel
      listEl.innerHTML += '<div class="ship-row">' +
        '<span style="color:' + s.colour + ';font-weight:700">SHP-' + s.id + '</span>' +
        ' — ' + s.client + '<br/>' +
        '<span style="color:#64748b">📍 ' + s.location + ' · ' + s.progress + '%</span>' +
        '</div>';
    });

    if (shipments.length === 0) {
      listEl.innerHTML = '<div style="color:#64748b">No active shipments with GPS data</div>';
    }
  </script>
</body>
</html>`;

    // Create a Blob URL so we can load this HTML in an iframe
    const blob = new Blob([html], { type: "text/html" });
    const url  = URL.createObjectURL(blob);
    blobUrlRef.current = url;
    setBlobUrl(url);

    // Clean up the URL when the component unmounts
    return function () { URL.revokeObjectURL(url); };
  }, [shipments]);

  return (
    <div style={{ margin: "-24px", height: "calc(100vh - 54px)" }}>
      <iframe src={blobUrl} style={{ width: "100%", height: "100%", border: "none" }} title="Live Map" />
    </div>
  );
}


// ================================================================
//  PAGE: CONTROL TOWER (ops dashboard)
// ================================================================
function ControlTower() {
  const { data, loading } = useFetch(api.dashboard.getOps);

  return (
    <div>
      <div style={{ fontSize: 10, color: COLOURS.muted, letterSpacing: "0.15em", marginBottom: 4 }}>OPERATIONS</div>
      <div style={{ fontSize: 22, fontWeight: 800, color: COLOURS.text, marginBottom: 20 }}>Control Tower</div>

      {/* KPI cards — numbers come from the Redis-cached dashboard endpoint */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 14, marginBottom: 18 }}>
        <KPICard label="ACTIVE SHIPMENTS"    value={data?.active_shipments}    sub="In transit"      colour={COLOURS.blue}   icon="◈"/>
        <KPICard label="AT-RISK SHIPMENTS"   value={data?.at_risk}             sub="Excursions"      colour={COLOURS.red}    icon="⚠"/>
        <KPICard label="EXCURSIONS (24H)"    value={data?.excursions_24h}      sub="Sensor breaches" colour={COLOURS.amber}  icon="❄"/>
        <KPICard label="PENDING PROCUREMENT" value={data?.pending_procurement} sub="Awaiting review" colour={COLOURS.purple} icon="📋"/>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 300px", gap: 14 }}>

        {/* Recent shipments table */}
        <Card>
          <SectionLabel>RECENT SHIPMENTS — ALL CLIENTS</SectionLabel>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr><Th>ID</Th><Th>CLIENT</Th><Th>ROUTE</Th><Th>STATUS</Th><Th>TEMP</Th><Th>PDF</Th></tr>
            </thead>
            <tbody>
              {loading
                ? <LoadingRows columns={6} />
                : (data?.recent_shipments || []).map(function (s) {
                  return (
                    <tr key={s.order_id}>
                      <Td colour={COLOURS.blue}>SHP-{s.order_id}</Td>
                      <Td>{s.company_name}</Td>
                      <Td colour={COLOURS.muted}>{s.origin_city || "—"} → {s.dest_city}</Td>
                      <Td><Badge label={s.status?.replace("_", " ")} colour={statusColour(s.status)} /></Td>
                      <Td><Badge label={TEMP_LABEL[s.temp_zone] || s.temp_zone} colour={TEMP_COLOUR[s.temp_zone]} /></Td>
                      <Td>
                        <Button onClick={function () { api.orders.downloadPdf(s.order_id); }}>⬇ PDF</Button>
                      </Td>
                    </tr>
                  );
                })
              }
            </tbody>
          </table>
        </Card>

        {/* Low inventory alerts */}
        <Card>
          <SectionLabel>LOW INVENTORY ALERTS</SectionLabel>
          {loading && <div style={{ fontSize: 11, color: COLOURS.muted }}>Loading...</div>}
          {!loading && (data?.low_inventory || []).length === 0 && (
            <div style={{ fontSize: 11, color: COLOURS.muted }}>All stock levels are OK ✓</div>
          )}
          {(data?.low_inventory || []).map(function (item, i) {
            return (
              <div key={i} style={{ padding: "8px 0", borderBottom: "1px solid " + COLOURS.border + "18" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
                  <span style={{ fontWeight: 600 }}>{item.material_name}</span>
                  <Badge label={item.stock_status} colour={stockColour(item.stock_status)} />
                </div>
                <div style={{ fontSize: 10, color: COLOURS.muted, marginTop: 2 }}>
                  {item.quantity_on_hand} units — {item.warehouse_name}
                </div>
              </div>
            );
          })}
        </Card>

      </div>
    </div>
  );
}


// ================================================================
//  PAGE: PROCUREMENT REQUESTS
// ================================================================
function ProcurementPage({ isOps, materials }) {
  const { data, loading, error, refetch } = useFetch(api.procurement.getAll);
  const [showNewForm,  setShowNewForm]  = useState(false);
  const [reviewTarget, setReviewTarget] = useState(null); // The request being reviewed

  const { form, handleChange, reset } = useForm({
    material_id: "", quantity_requested: "", temp_zone: "2_8C",
    urgency: "STANDARD", required_by_date: "", delivery_address: "", notes: ""
  });

  const { form: reviewForm, handleChange: handleReviewChange, reset: resetReview } = useForm({
    review_notes: ""
  });

  const submitAction = useSubmit(api.procurement.submit);
  const reviewAction = useSubmit(function (id, status, notes) {
    return api.procurement.review(id, status, notes);
  });

  // Submit a new procurement request
  async function handleSubmit() {
    try {
      await submitAction.run({
        ...form,
        quantity_requested: parseFloat(form.quantity_requested),
        material_id: parseInt(form.material_id)
      });
      reset();
      setShowNewForm(false);
      refetch(); // Reload the table
    } catch (e) {
      // Error is shown by submitAction.error
    }
  }

  // Ops approves or rejects a request
  async function handleReview(status) {
    try {
      await reviewAction.run(reviewTarget.request_id, status, reviewForm.review_notes);
      resetReview();
      setReviewTarget(null);
      refetch();
    } catch (e) {}
  }

  return (
    <div>
      <div style={{ fontSize: 10, color: COLOURS.muted, letterSpacing: "0.15em", marginBottom: 4 }}>SOURCING</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <div style={{ fontSize: 22, fontWeight: 800, color: COLOURS.text }}>Procurement Requests</div>
        <Button variant="primary" onClick={function () { setShowNewForm(true); }}>+ NEW REQUEST</Button>
      </div>

      <ErrorBox message={error} />

      {/* Status summary row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 14, marginBottom: 18 }}>
        {["PENDING", "UNDER_REVIEW", "APPROVED", "REJECTED"].map(function (status) {
          const count = (data || []).filter(function (p) { return p.status === status; }).length;
          return <KPICard key={status} label={status.replace("_", " ")} value={count} sub="requests" colour={statusColour(status)} icon="📋" />;
        })}
      </div>

      {/* Requests table */}
      <Card>
        <SectionLabel>ALL PROCUREMENT REQUESTS — LIVE FROM DATABASE</SectionLabel>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <Th>ID</Th><Th>CLIENT</Th><Th>MATERIAL</Th><Th>QTY</Th>
              <Th>TEMP</Th><Th>URGENCY</Th><Th>REQUIRED BY</Th><Th>STATUS</Th>
              {isOps && <Th>ACTION</Th>}
            </tr>
          </thead>
          <tbody>
            {loading
              ? <LoadingRows columns={isOps ? 9 : 8} />
              : (data || []).map(function (p) {
                return (
                  <tr key={p.request_id}>
                    <Td colour={COLOURS.blue}>PRQ-{p.request_id}</Td>
                    <Td>{p.company_name}</Td>
                    <Td style={{ fontWeight: 600 }}>{p.material_name}</Td>
                    <Td colour={COLOURS.muted}>{p.quantity_requested}</Td>
                    <Td><Badge label={TEMP_LABEL[p.temp_zone] || p.temp_zone} colour={TEMP_COLOUR[p.temp_zone]} /></Td>
                    <Td><Badge label={p.urgency} colour={p.urgency === "CRITICAL" ? COLOURS.red : COLOURS.blue} /></Td>
                    <Td colour={COLOURS.muted}>{formatDate(p.required_by_date)}</Td>
                    <Td><Badge label={p.status?.replace("_", " ")} colour={statusColour(p.status)} /></Td>
                    {isOps && (
                      <Td>
                        {(p.status === "PENDING" || p.status === "UNDER_REVIEW") && (
                          <Button variant="outline" style={{ fontSize: 9 }} onClick={function () { setReviewTarget(p); }}>
                            REVIEW →
                          </Button>
                        )}
                      </Td>
                    )}
                  </tr>
                );
              })
            }
          </tbody>
        </table>
      </Card>

      {/* NEW REQUEST MODAL */}
      {showNewForm && (
        <Modal title="+ NEW PROCUREMENT REQUEST" onClose={function () { setShowNewForm(false); }}>
          <ErrorBox message={submitAction.error} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div style={{ gridColumn: "span 2" }}>
              <Select label="SELECT MATERIAL" value={form.material_id} onChange={handleChange("material_id")}>
                <option value="">— Choose from certified catalog —</option>
                {(materials || []).map(function (m) {
                  return (
                    <option key={m.material_id} value={m.material_id}>
                      {m.material_name} [{TEMP_LABEL[m.temp_zone]}] — {m.total_stock} {m.unit_of_measure} available
                    </option>
                  );
                })}
              </Select>
            </div>
            <Input label="QUANTITY" type="number" value={form.quantity_requested} onChange={handleChange("quantity_requested")} placeholder="e.g. 500" />
            <Select label="TEMPERATURE ZONE" value={form.temp_zone} onChange={handleChange("temp_zone")}>
              <option value="2_8C">2–8°C</option>
              <option value="minus20C">-20°C</option>
              <option value="minus70C">-70°C</option>
            </Select>
            <Select label="URGENCY" value={form.urgency} onChange={handleChange("urgency")}>
              <option value="CRITICAL">Critical — 24–48h</option>
              <option value="STANDARD">Standard — 3–5 days</option>
              <option value="ECONOMY">Economy — 7–14 days</option>
            </Select>
            <Input label="REQUIRED BY DATE" type="date" value={form.required_by_date} onChange={handleChange("required_by_date")} />
            <div style={{ gridColumn: "span 2" }}>
              <Input label="DELIVERY ADDRESS" value={form.delivery_address} onChange={handleChange("delivery_address")} placeholder="Full delivery address" />
            </div>
            <div style={{ gridColumn: "span 2" }}>
              <Textarea label="NOTES" value={form.notes} onChange={handleChange("notes")} placeholder="Special handling requirements..." />
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <Button onClick={function () { setShowNewForm(false); }}>CANCEL</Button>
            <Button variant="primary" disabled={submitAction.loading} onClick={handleSubmit}>
              {submitAction.loading ? "SUBMITTING..." : "SUBMIT REQUEST →"}
            </Button>
          </div>
        </Modal>
      )}

      {/* REVIEW MODAL (ops only) */}
      {reviewTarget && (
        <Modal title={"REVIEW — PRQ-" + reviewTarget.request_id} onClose={function () { setReviewTarget(null); }}>
          <ErrorBox message={reviewAction.error} />

          {/* Show the request details */}
          <div style={{ fontSize: 11, color: COLOURS.muted, lineHeight: 2, marginBottom: 12 }}>
            <div>Material: <span style={{ color: COLOURS.text, fontWeight: 700 }}>{reviewTarget.material_name}</span></div>
            <div>Client: <span style={{ color: COLOURS.text }}>{reviewTarget.company_name}</span></div>
            <div>Quantity: <span style={{ color: COLOURS.text }}>{reviewTarget.quantity_requested}</span></div>
            <div>Required by: <span style={{ color: COLOURS.text }}>{formatDate(reviewTarget.required_by_date)}</span></div>
          </div>

          <Textarea label="REVIEW NOTES" value={reviewForm.review_notes} onChange={handleReviewChange("review_notes")} placeholder="Approval details or reason for rejection..." />

          <div style={{ fontSize: 9, color: COLOURS.dark, marginBottom: 12 }}>
            On approval: a shipment order is auto-created in MySQL and the client is notified via socket.io.
          </div>

          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <Button onClick={function () { setReviewTarget(null); }}>CANCEL</Button>
            <Button variant="danger"  disabled={reviewAction.loading} onClick={function () { handleReview("REJECTED"); }}>✕ REJECT</Button>
            <Button variant="amber"   disabled={reviewAction.loading} onClick={function () { handleReview("UNDER_REVIEW"); }}>⟳ NEEDS INFO</Button>
            <Button variant="success" disabled={reviewAction.loading} onClick={function () { handleReview("APPROVED"); }}>
              {reviewAction.loading ? "PROCESSING..." : "✓ APPROVE"}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}


// ================================================================
//  PAGE: SHIPMENTS
// ================================================================
function ShipmentsPage({ isOps, materials }) {
  const { data, loading, error, refetch } = useFetch(api.orders.getAll);
  const { data: tenants }                  = useFetch(api.tenants.getAll);
  const [statusFilter, setStatusFilter]    = useState("ALL");
  const [updateTarget, setUpdateTarget]    = useState(null); // Shipment being updated
  const [showCreate,   setShowCreate]      = useState(false);

  const { form: updateForm, handleChange: handleUpdateChange, reset: resetUpdate } = useForm({
    status: "", current_location: "", current_lat: "", current_lng: "", revised_eta: "", checkpoint_notes: ""
  });

  const { form: createForm, handleChange: handleCreateChange, reset: resetCreate } = useForm({
    tenant_id: "", material_id: "", quantity_ordered: "", origin_warehouse_id: "",
    dest_city: "", dest_country: "", temp_zone: "2_8C", urgency: "STANDARD", required_by_date: "", notes: ""
  });

  const updateAction = useSubmit(function (id, data) { return api.orders.updateStatus(id, data); });
  const createAction = useSubmit(api.orders.create);

  // Filter the table by status
  const visibleShipments = (data || []).filter(function (s) {
    return statusFilter === "ALL" || s.status === statusFilter;
  });

  async function handleUpdate() {
    try {
      await updateAction.run(updateTarget.order_id, {
        ...updateForm,
        current_lat: updateForm.current_lat ? parseFloat(updateForm.current_lat) : null,
        current_lng: updateForm.current_lng ? parseFloat(updateForm.current_lng) : null
      });
      resetUpdate();
      setUpdateTarget(null);
      refetch();
    } catch (e) {}
  }

  async function handleCreate() {
    try {
      await createAction.run({
        ...createForm,
        tenant_id:           parseInt(createForm.tenant_id),
        material_id:         parseInt(createForm.material_id),
        quantity_ordered:    parseFloat(createForm.quantity_ordered),
        origin_warehouse_id: parseInt(createForm.origin_warehouse_id)
      });
      resetCreate();
      setShowCreate(false);
      refetch();
    } catch (e) {}
  }

  const STATUS_OPTIONS = ["ALL", "IN_TRANSIT", "AT_RISK", "PENDING", "DELIVERED", "CANCELLED"];

  return (
    <div>
      <div style={{ fontSize: 10, color: COLOURS.muted, letterSpacing: "0.15em", marginBottom: 4 }}>LOGISTICS</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
        <div style={{ fontSize: 22, fontWeight: 800, color: COLOURS.text }}>Shipment Management</div>
        {isOps && <Button variant="primary" onClick={function () { setShowCreate(true); }}>+ CREATE SHIPMENT</Button>}
      </div>

      {/* Status filter buttons */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 16 }}>
        {STATUS_OPTIONS.map(function (s) {
          return (
            <Button key={s} variant={statusFilter === s ? "outline" : "ghost"} style={{ fontSize: 9 }}
              onClick={function () { setStatusFilter(s); }}>
              {s.replace("_", " ")}
            </Button>
          );
        })}
      </div>

      {/* KPI row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 14, marginBottom: 16 }}>
        <KPICard label="IN TRANSIT" value={(data || []).filter(function (s) { return s.status === "IN_TRANSIT"; }).length} sub="Moving now"    colour={COLOURS.blue}  icon="✈" />
        <KPICard label="AT RISK"    value={(data || []).filter(function (s) { return s.status === "AT_RISK"; }).length}    sub="Need attention" colour={COLOURS.red}   icon="⚠" />
        <KPICard label="DELIVERED"  value={(data || []).filter(function (s) { return s.status === "DELIVERED"; }).length}  sub="Completed"      colour={COLOURS.green} icon="✓" />
      </div>

      <ErrorBox message={error} />

      <Card>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <Th>ID</Th><Th>CLIENT</Th><Th>ORIGIN</Th><Th>DESTINATION</Th>
              <Th>STATUS</Th><Th>TEMP</Th><Th>ETA</Th><Th>PDF</Th>
              {isOps && <Th>UPDATE</Th>}
            </tr>
          </thead>
          <tbody>
            {loading
              ? <LoadingRows columns={isOps ? 9 : 8} />
              : visibleShipments.map(function (s) {
                return (
                  <tr key={s.order_id}>
                    <Td colour={COLOURS.blue}>SHP-{s.order_id}</Td>
                    <Td>{s.company_name}</Td>
                    <Td colour={COLOURS.muted}>{s.origin_city || "—"}</Td>
                    <Td colour={COLOURS.muted}>{s.dest_city}</Td>
                    <Td><Badge label={s.status?.replace("_", " ")} colour={statusColour(s.status)} /></Td>
                    <Td><Badge label={TEMP_LABEL[s.temp_zone] || s.temp_zone} colour={TEMP_COLOUR[s.temp_zone]} /></Td>
                    <Td colour={COLOURS.muted}>{formatDate(s.eta)}</Td>
                    <Td><Button style={{ fontSize: 9 }} onClick={function () { api.orders.downloadPdf(s.order_id); }}>⬇ PDF</Button></Td>
                    {isOps && (
                      <Td>
                        <Button variant="outline" style={{ fontSize: 9 }}
                          onClick={function () { setUpdateTarget(s); }}>
                          UPDATE
                        </Button>
                      </Td>
                    )}
                  </tr>
                );
              })
            }
          </tbody>
        </table>
      </Card>

      {/* STATUS UPDATE MODAL */}
      {updateTarget && (
        <Modal title={"UPDATE — SHP-" + updateTarget.order_id} onClose={function () { setUpdateTarget(null); }}>
          <ErrorBox message={updateAction.error} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Select label="NEW STATUS" value={updateForm.status} onChange={handleUpdateChange("status")}>
              {["PENDING","APPROVED","ALLOCATED","DISPATCHED","IN_TRANSIT","AT_RISK","DELIVERED","CANCELLED"].map(function (s) {
                return <option key={s} value={s}>{s}</option>;
              })}
            </Select>
            <Input label="REVISED ETA" type="date" value={updateForm.revised_eta} onChange={handleUpdateChange("revised_eta")} />
            <div style={{ gridColumn: "span 2" }}>
              <Input label="CURRENT LOCATION" value={updateForm.current_location} onChange={handleUpdateChange("current_location")} placeholder="e.g. Dubai International Airport" />
            </div>
            {/* Lat/lng feed the Leaflet map in real time */}
            <Input label="LATITUDE (for map)" type="number" step="0.001" value={updateForm.current_lat} onChange={handleUpdateChange("current_lat")} placeholder="e.g. 25.204" />
            <Input label="LONGITUDE (for map)" type="number" step="0.001" value={updateForm.current_lng} onChange={handleUpdateChange("current_lng")} placeholder="e.g. 55.270" />
            <div style={{ gridColumn: "span 2" }}>
              <Textarea label="CHECKPOINT NOTES" value={updateForm.checkpoint_notes} onChange={handleUpdateChange("checkpoint_notes")} />
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <Button onClick={function () { setUpdateTarget(null); }}>CANCEL</Button>
            <Button variant="primary" disabled={updateAction.loading} onClick={handleUpdate}>
              {updateAction.loading ? "SAVING..." : "SAVE UPDATE →"}
            </Button>
          </div>
        </Modal>
      )}

      {/* CREATE SHIPMENT MODAL */}
      {showCreate && (
        <Modal title="+ CREATE SHIPMENT ORDER" onClose={function () { setShowCreate(false); }}>
          <ErrorBox message={createAction.error} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Select label="CLIENT" value={createForm.tenant_id} onChange={handleCreateChange("tenant_id")}>
              <option value="">— Select client —</option>
              {(tenants || []).map(function (t) {
                return <option key={t.tenant_id} value={t.tenant_id}>{t.company_name}</option>;
              })}
            </Select>
            <Select label="MATERIAL" value={createForm.material_id} onChange={handleCreateChange("material_id")}>
              <option value="">— Select material —</option>
              {(materials || []).map(function (m) {
                return <option key={m.material_id} value={m.material_id}>{m.material_name}</option>;
              })}
            </Select>
            <Input label="QUANTITY" type="number" value={createForm.quantity_ordered} onChange={handleCreateChange("quantity_ordered")} />
            <Select label="TEMPERATURE ZONE" value={createForm.temp_zone} onChange={handleCreateChange("temp_zone")}>
              <option value="2_8C">2–8°C</option><option value="minus20C">-20°C</option><option value="minus70C">-70°C</option>
            </Select>
            <Input label="DESTINATION CITY" value={createForm.dest_city} onChange={handleCreateChange("dest_city")} />
            <Input label="DESTINATION COUNTRY" value={createForm.dest_country} onChange={handleCreateChange("dest_country")} />
            <Select label="URGENCY" value={createForm.urgency} onChange={handleCreateChange("urgency")}>
              <option value="CRITICAL">Critical</option><option value="STANDARD">Standard</option><option value="ECONOMY">Economy</option>
            </Select>
            <Input label="REQUIRED BY DATE" type="date" value={createForm.required_by_date} onChange={handleCreateChange("required_by_date")} />
            <div style={{ gridColumn: "span 2" }}>
              <Textarea label="NOTES" value={createForm.notes} onChange={handleCreateChange("notes")} />
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <Button onClick={function () { setShowCreate(false); }}>CANCEL</Button>
            <Button variant="primary" disabled={createAction.loading} onClick={handleCreate}>
              {createAction.loading ? "CREATING..." : "CREATE SHIPMENT →"}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}


// ================================================================
//  PAGE: INVENTORY
// ================================================================
function InventoryPage() {
  const { data, loading, error, refetch } = useFetch(api.inventory.getAll);
  const [adjustTarget, setAdjustTarget]   = useState(null);
  const { form, handleChange, reset }      = useForm({ adjustment_type: "ADD", quantity: "", reason: "" });
  const adjustAction                       = useSubmit(api.inventory.adjust);

  async function handleAdjust() {
    try {
      await adjustAction.run({
        material_id:     adjustTarget.material_id,
        warehouse_id:    adjustTarget.warehouse_id,
        adjustment_type: form.adjustment_type,
        quantity:        parseFloat(form.quantity),
        reason:          form.reason
      });
      reset();
      setAdjustTarget(null);
      refetch();
    } catch (e) {}
  }

  return (
    <div>
      <div style={{ fontSize: 10, color: COLOURS.muted, letterSpacing: "0.15em", marginBottom: 4 }}>WAREHOUSE</div>
      <div style={{ fontSize: 22, fontWeight: 800, color: COLOURS.text, marginBottom: 20 }}>Raw Material Inventory</div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 14, marginBottom: 18 }}>
        <KPICard label="TOTAL MATERIALS" value={(data || []).length}                                           sub="Active SKUs"    icon="▦" />
        <KPICard label="LOW STOCK"        value={(data || []).filter(function (i) { return i.stock_status === "LOW"; }).length}      sub="Below threshold" colour={COLOURS.amber} icon="⬇" />
        <KPICard label="CRITICAL"         value={(data || []).filter(function (i) { return i.stock_status === "CRITICAL"; }).length} sub="Reorder now"     colour={COLOURS.red}   icon="⚠" />
        <KPICard label="WATCH"            value={(data || []).filter(function (i) { return i.stock_status === "WATCH"; }).length}    sub="Monitor closely" colour={COLOURS.purple} icon="◉" />
      </div>

      <ErrorBox message={error} />

      <Card>
        <SectionLabel>CERTIFIED MATERIAL STOCK — LIVE FROM DATABASE</SectionLabel>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr><Th>MATERIAL</Th><Th>SKU</Th><Th>TEMP ZONE</Th><Th>QUANTITY</Th><Th>THRESHOLD</Th><Th>WAREHOUSE</Th><Th>STATUS</Th><Th>ADJUST</Th></tr>
          </thead>
          <tbody>
            {loading
              ? <LoadingRows columns={8} />
              : (data || []).map(function (item, i) {
                return (
                  <tr key={i}>
                    <Td style={{ fontWeight: 600 }}>{item.material_name}</Td>
                    <Td colour={COLOURS.muted}>{item.sku}</Td>
                    <Td><Badge label={TEMP_LABEL[item.temp_zone] || item.temp_zone} colour={TEMP_COLOUR[item.temp_zone]} /></Td>
                    <Td><span style={{ fontWeight: 700 }}>{item.quantity_on_hand}</span> {item.unit_of_measure}</Td>
                    <Td colour={COLOURS.muted}>{item.reorder_threshold} {item.unit_of_measure}</Td>
                    <Td colour={COLOURS.muted}>{item.warehouse_name}, {item.city}</Td>
                    <Td><Badge label={item.stock_status} colour={stockColour(item.stock_status)} /></Td>
                    <Td>
                      <Button variant="outline" style={{ fontSize: 9 }}
                        onClick={function () { setAdjustTarget(item); reset(); }}>
                        ADJUST
                      </Button>
                    </Td>
                  </tr>
                );
              })
            }
          </tbody>
        </table>
      </Card>

      {/* STOCK ADJUSTMENT MODAL */}
      {adjustTarget && (
        <Modal title={"ADJUST STOCK — " + adjustTarget.material_name} onClose={function () { setAdjustTarget(null); }}>
          <ErrorBox message={adjustAction.error} />
          <div style={{ fontSize: 11, color: COLOURS.muted, marginBottom: 12 }}>
            Current stock: <strong style={{ color: COLOURS.text }}>{adjustTarget.quantity_on_hand} {adjustTarget.unit_of_measure}</strong> at {adjustTarget.warehouse_name}
          </div>
          <Select label="ADJUSTMENT TYPE" value={form.adjustment_type} onChange={handleChange("adjustment_type")}>
            <option value="ADD">ADD — Incoming stock received</option>
            <option value="REMOVE">REMOVE — Allocated / consumed</option>
          </Select>
          <Input label={"QUANTITY (" + adjustTarget.unit_of_measure + ")"} type="number" value={form.quantity} onChange={handleChange("quantity")} placeholder="Enter amount" />
          <Textarea label="REASON" value={form.reason} onChange={handleChange("reason")} placeholder="e.g. Received from supplier — batch REF-2024-XY" />
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <Button onClick={function () { setAdjustTarget(null); }}>CANCEL</Button>
            <Button variant="primary" disabled={adjustAction.loading} onClick={handleAdjust}>
              {adjustAction.loading ? "SAVING..." : "CONFIRM ADJUSTMENT →"}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}


// ================================================================
//  PAGE: TEMPERATURE MONITOR
// ================================================================
function TempMonitorPage({ isOps, shipments }) {
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [showLogForm,     setShowLogForm]      = useState(false);
  const { form, handleChange, reset }           = useForm({ order_id: "", sensor_id: "", temperature_celsius: "", location: "" });
  const logAction                               = useSubmit(api.temperature.logReading);

  // Load temperature logs whenever the selected shipment changes
  const { data: logs, loading, error, refetch } = useFetch(
    function () {
      if (!selectedOrderId) return Promise.resolve([]);
      return api.temperature.getByShipment(selectedOrderId);
    },
    [selectedOrderId]
  );

  const activeShipments = (shipments || []).filter(function (s) {
    return s.status === "IN_TRANSIT" || s.status === "AT_RISK";
  });

  async function handleLog() {
    try {
      await logAction.run({
        ...form,
        order_id:            parseInt(form.order_id),
        temperature_celsius: parseFloat(form.temperature_celsius)
      });
      reset();
      setShowLogForm(false);
      if (form.order_id === selectedOrderId) refetch();
    } catch (e) {}
  }

  return (
    <div>
      <div style={{ fontSize: 10, color: COLOURS.muted, letterSpacing: "0.15em", marginBottom: 4 }}>COLD CHAIN</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
        <div style={{ fontSize: 22, fontWeight: 800, color: COLOURS.text }}>Temperature Monitoring</div>
        {isOps && <Button variant="primary" onClick={function () { setShowLogForm(true); }}>+ LOG READING</Button>}
      </div>

      {/* Shipment selector */}
      <div style={{ maxWidth: 500, marginBottom: 18 }}>
        <Select label="SELECT SHIPMENT TO VIEW LOGS" value={selectedOrderId}
          onChange={function (e) { setSelectedOrderId(e.target.value); }}>
          <option value="">— Select an active shipment —</option>
          {activeShipments.map(function (s) {
            return (
              <option key={s.order_id} value={s.order_id}>
                SHP-{s.order_id} — {s.company_name} ({TEMP_LABEL[s.temp_zone] || s.temp_zone})
              </option>
            );
          })}
        </Select>
      </div>

      {/* Placeholder when nothing selected */}
      {!selectedOrderId && (
        <Card>
          <div style={{ fontSize: 11, color: COLOURS.muted, textAlign: "center", padding: "28px 0" }}>
            Select a shipment above to load its temperature readings from MySQL.
          </div>
        </Card>
      )}

      <ErrorBox message={error} />

      {/* Temperature log cards */}
      {selectedOrderId && !loading && (logs || []).map(function (log) {
        const shipment = activeShipments.find(function (s) { return String(s.order_id) === String(log.order_id); });
        const range    = shipment ? TEMP_RANGE[shipment.temp_zone] : null;
        const colour   = log.is_excursion ? COLOURS.red : COLOURS.green;

        return (
          <Card key={log.log_id} style={{ marginBottom: 12, borderColor: log.is_excursion ? COLOURS.red + "44" : COLOURS.border }}>
            {/* Header row */}
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
              <div>
                <span style={{ color: COLOURS.blue, fontWeight: 700 }}>SHP-{log.order_id}</span>
                <span style={{ color: COLOURS.muted, fontSize: 10, marginLeft: 10 }}>
                  {log.sensor_id} · {log.location} · {formatDate(log.recorded_at)}
                </span>
              </div>
              <Badge label={log.is_excursion ? "EXCURSION" : "NORMAL"} colour={colour} />
            </div>

            {/* Temperature reading and gauge */}
            <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
              <div style={{ fontSize: 30, fontWeight: 800, color: colour, minWidth: 80 }}>
                {parseFloat(log.temperature_celsius).toFixed(1)}°C
              </div>
              {range && (
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: COLOURS.muted, marginBottom: 4 }}>
                    <span>MIN {range.min}°C</span>
                    <span>ALLOWED RANGE</span>
                    <span>MAX {range.max}°C</span>
                  </div>
                  {/* Simple bar gauge showing where the reading falls */}
                  <div style={{ height: 10, borderRadius: 5, background: COLOURS.dark }}>
                    <div style={{
                      height: "100%", borderRadius: 5, background: colour,
                      width: Math.min(Math.max(((log.temperature_celsius - range.min + 4) / (range.max - range.min + 8)) * 100, 4), 94) + "%"
                    }} />
                  </div>
                </div>
              )}
            </div>

            {/* Excursion warning message */}
            {log.is_excursion && (
              <div style={{ marginTop: 10, background: COLOURS.red + "0c", border: "1px solid " + COLOURS.red + "33", borderRadius: 5, padding: "8px 12px", fontSize: 10, color: COLOURS.red }}>
                ⚠ Excursion logged — ops and client notified via socket.io and email
              </div>
            )}
          </Card>
        );
      })}

      {/* LOG READING MODAL */}
      {showLogForm && (
        <Modal title="+ LOG TEMPERATURE READING" onClose={function () { setShowLogForm(false); }}>
          <ErrorBox message={logAction.error} />
          <Select label="SHIPMENT" value={form.order_id} onChange={handleChange("order_id")}>
            <option value="">— Select active shipment —</option>
            {activeShipments.map(function (s) {
              return (
                <option key={s.order_id} value={s.order_id}>
                  SHP-{s.order_id} — {s.company_name} ({TEMP_LABEL[s.temp_zone] || s.temp_zone})
                </option>
              );
            })}
          </Select>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Input label="SENSOR ID (optional)" value={form.sensor_id} onChange={handleChange("sensor_id")} placeholder="e.g. SNS-A1" />
            <Input label="TEMPERATURE (°C)" type="number" step="0.1" value={form.temperature_celsius} onChange={handleChange("temperature_celsius")} placeholder="e.g. -19.4" />
          </div>
          <Input label="LOCATION" value={form.location} onChange={handleChange("location")} placeholder="e.g. Dubai Cargo Terminal" />
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <Button onClick={function () { setShowLogForm(false); }}>CANCEL</Button>
            <Button variant="primary" disabled={logAction.loading} onClick={handleLog}>
              {logAction.loading ? "LOGGING..." : "LOG READING →"}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}


// ================================================================
//  PAGE: COMPLIANCE DOCUMENTS
// ================================================================
function CompliancePage({ isOps, shipments }) {
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [showUploadForm,  setShowUploadForm]  = useState(false);
  const [selectedFile,    setSelectedFile]    = useState(null);
  const [dragOver,        setDragOver]        = useState(false);
  const fileInputRef                           = useRef();
  const { form, handleChange, reset }          = useForm({ order_id: "", doc_type: "", issuing_body: "", issued_date: "", expiry_date: "" });
  const uploadAction                           = useSubmit(api.compliance.upload);

  const { data: docs, loading, error, refetch } = useFetch(
    function () {
      if (!selectedOrderId) return Promise.resolve([]);
      return api.compliance.getByShipment(selectedOrderId);
    },
    [selectedOrderId]
  );

  async function handleUpload() {
    if (!selectedFile) return;

    // Build a FormData object — required for file uploads
    const formData = new FormData();
    formData.append("document",     selectedFile);
    formData.append("order_id",     form.order_id || selectedOrderId);
    formData.append("doc_type",     form.doc_type);
    formData.append("issuing_body", form.issuing_body);
    formData.append("issued_date",  form.issued_date);
    formData.append("expiry_date",  form.expiry_date);

    try {
      await uploadAction.run(formData);
      reset();
      setSelectedFile(null);
      setShowUploadForm(false);
      refetch();
    } catch (e) {}
  }

  return (
    <div>
      <div style={{ fontSize: 10, color: COLOURS.muted, letterSpacing: "0.15em", marginBottom: 4 }}>REGULATORY</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <div style={{ fontSize: 22, fontWeight: 800, color: COLOURS.text }}>Compliance & Audit Records</div>
        {isOps && <Button variant="primary" onClick={function () { setShowUploadForm(true); }}>+ UPLOAD DOCUMENT</Button>}
      </div>

      {/* Cron job info banner */}
      <div style={{ background: COLOURS.purple + "0a", border: "1px solid " + COLOURS.purple + "22", borderRadius: 7, padding: "10px 14px", marginBottom: 16, fontSize: 10, color: COLOURS.muted }}>
        <span style={{ color: COLOURS.purple, fontWeight: 700 }}>⏰ AUTOMATED CHECK (node-cron): </span>
        Runs every day at 8:00 AM — scans all documents expiring within 14 days,
        creates database alerts, pushes a socket.io notification, and emails the ops team.
      </div>

      {/* Shipment selector */}
      <div style={{ maxWidth: 500, marginBottom: 16 }}>
        <Select label="VIEW DOCUMENTS FOR SHIPMENT" value={selectedOrderId}
          onChange={function (e) { setSelectedOrderId(e.target.value); }}>
          <option value="">— Select a shipment —</option>
          {(shipments || []).map(function (s) {
            return (
              <option key={s.order_id} value={s.order_id}>
                SHP-{s.order_id} — {s.company_name} ({s.dest_city})
              </option>
            );
          })}
        </Select>
      </div>

      <ErrorBox message={error} />

      {/* Documents table */}
      {selectedOrderId && (
        <Card>
          <SectionLabel>COMPLIANCE DOCUMENTS — SHP-{selectedOrderId}</SectionLabel>
          {loading && <div style={{ fontSize: 11, color: COLOURS.muted }}>Loading documents...</div>}
          {!loading && (docs || []).length === 0 && (
            <div style={{ fontSize: 11, color: COLOURS.muted, padding: "12px 0" }}>No documents uploaded for this shipment yet.</div>
          )}
          {!loading && (docs || []).length > 0 && (
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr><Th>TYPE</Th><Th>ISSUING BODY</Th><Th>ISSUED</Th><Th>EXPIRY</Th><Th>STATUS</Th><Th>FILE</Th></tr>
              </thead>
              <tbody>
                {docs.map(function (d) {
                  const col = { VALID: COLOURS.green, EXPIRING: COLOURS.amber, EXPIRED: COLOURS.red, PENDING: COLOURS.muted }[d.status] || COLOURS.muted;
                  return (
                    <tr key={d.doc_id}>
                      <Td style={{ fontWeight: 600 }}>{d.doc_type}</Td>
                      <Td colour={COLOURS.muted}>{d.issuing_body}</Td>
                      <Td colour={COLOURS.muted}>{formatDate(d.issued_date)}</Td>
                      <Td colour={d.status === "EXPIRING" ? COLOURS.amber : COLOURS.muted}>{formatDate(d.expiry_date)}</Td>
                      <Td><Badge label={d.status} colour={col} /></Td>
                      <Td>
                        {d.file_path
                          ? <a href={"http://localhost:5001" + d.file_path} target="_blank" rel="noreferrer">
                              <Button style={{ fontSize: 9 }}>⬇ DOWNLOAD</Button>
                            </a>
                          : <span style={{ fontSize: 9, color: COLOURS.dark }}>No file</span>
                        }
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {/* UPLOAD MODAL */}
      {showUploadForm && (
        <Modal title="UPLOAD COMPLIANCE DOCUMENT" onClose={function () { setShowUploadForm(false); setSelectedFile(null); }}>
          <ErrorBox message={uploadAction.error} />

          {/* Drag and drop file zone */}
          <div
            onDragOver={function (e) { e.preventDefault(); setDragOver(true); }}
            onDragLeave={function () { setDragOver(false); }}
            onDrop={function (e) { e.preventDefault(); setDragOver(false); setSelectedFile(e.dataTransfer.files[0]); }}
            onClick={function () { fileInputRef.current.click(); }}
            style={{
              border: "2px dashed " + (selectedFile ? COLOURS.green : dragOver ? COLOURS.blue : COLOURS.border),
              borderRadius: 8, padding: "28px 20px", textAlign: "center", cursor: "pointer",
              marginBottom: 14, background: selectedFile ? COLOURS.green + "06" : "transparent"
            }}
          >
            <div style={{ fontSize: 24, marginBottom: 6 }}>{selectedFile ? "✓" : "📄"}</div>
            <div style={{ fontSize: 11, color: selectedFile ? COLOURS.green : COLOURS.muted, fontWeight: selectedFile ? 700 : 400 }}>
              {selectedFile ? selectedFile.name : "Drag & drop or click to select"}
            </div>
            <div style={{ fontSize: 9, color: COLOURS.dark, marginTop: 4 }}>PDF, JPG, PNG — max 10MB</div>
            {/* Hidden file input — triggered by clicking the div above */}
            <input ref={fileInputRef} type="file" accept=".pdf,.jpg,.jpeg,.png"
              style={{ display: "none" }} onChange={function (e) { setSelectedFile(e.target.files[0]); }} />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Select label="SHIPMENT" value={form.order_id} onChange={handleChange("order_id")}>
              <option value="">— Select shipment —</option>
              {(shipments || []).map(function (s) {
                return <option key={s.order_id} value={s.order_id}>SHP-{s.order_id} — {s.company_name}</option>;
              })}
            </Select>
            <Select label="DOCUMENT TYPE" value={form.doc_type} onChange={handleChange("doc_type")}>
              <option value="">— Select type —</option>
              {["GDP Certificate","IATA DG Declaration","Cold Chain COC","Import Permit","Export License","WHO Prequalification","EMA Approval","FDA Registration"].map(function (t) {
                return <option key={t} value={t}>{t}</option>;
              })}
            </Select>
            <Input label="ISSUING AUTHORITY" value={form.issuing_body} onChange={handleChange("issuing_body")} placeholder="e.g. WHO, EMA, FDA" />
            <div />
            <Input label="DATE ISSUED" type="date" value={form.issued_date} onChange={handleChange("issued_date")} />
            <Input label="EXPIRY DATE" type="date" value={form.expiry_date} onChange={handleChange("expiry_date")} />
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
            <Button onClick={function () { setShowUploadForm(false); setSelectedFile(null); }}>CANCEL</Button>
            <Button variant="primary" disabled={!selectedFile || uploadAction.loading} onClick={handleUpload}>
              {uploadAction.loading ? "UPLOADING..." : "⬆ UPLOAD DOCUMENT"}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}


// ================================================================
//  PAGE: ROUTE PLANNER
// ================================================================
function RoutePlannerPage() {
  const { form, handleChange } = useForm({ temp_zone: "2_8C", urgency: "STANDARD" });
  const evalAction              = useSubmit(api.routes.evaluate);
  const [results, setResults]   = useState(null);

  async function handleEvaluate() {
    try {
      const data = await evalAction.run(form.temp_zone, form.urgency);
      setResults(data.routes || []);
    } catch (e) {}
  }

  return (
    <div>
      <div style={{ fontSize: 10, color: COLOURS.muted, letterSpacing: "0.15em", marginBottom: 4 }}>LOGISTICS</div>
      <div style={{ fontSize: 22, fontWeight: 800, color: COLOURS.text, marginBottom: 20 }}>Multimodal Route Planner</div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>
        <Card>
          <SectionLabel>ROUTE PARAMETERS</SectionLabel>
          <Select label="TEMPERATURE ZONE" value={form.temp_zone} onChange={handleChange("temp_zone")}>
            <option value="2_8C">2–8°C Refrigerated</option>
            <option value="minus20C">-20°C Frozen</option>
            <option value="minus70C">-70°C Deep Frozen (air only)</option>
          </Select>
          <Select label="URGENCY" value={form.urgency} onChange={handleChange("urgency")}>
            <option value="CRITICAL">Critical — 24h</option>
            <option value="STANDARD">Standard — 3–5 days</option>
            <option value="ECONOMY">Economy — 10+ days</option>
          </Select>
          <ErrorBox message={evalAction.error} />
          <Button variant="primary" style={{ width: "100%" }} disabled={evalAction.loading} onClick={handleEvaluate}>
            {evalAction.loading ? "EVALUATING..." : "EVALUATE ROUTES →"}
          </Button>
        </Card>

        <Card>
          <SectionLabel>ROUTING RULES</SectionLabel>
          {[
            "-70°C materials require air transport only",
            "Critical urgency cannot use sea routes (too slow)",
            "GDP compliance required on all selected routes",
            "Carrier capacity > 85% adds a risk penalty",
            "All rules enforced server-side in server.js"
          ].map(function (rule, i) {
            return (
              <div key={i} style={{ display: "flex", gap: 8, padding: "7px 0", borderBottom: "1px solid " + COLOURS.border + "18", fontSize: 10, color: COLOURS.muted }}>
                <span style={{ color: COLOURS.green }}>✓</span> {rule}
              </div>
            );
          })}
        </Card>
      </div>

      {/* Results */}
      {results && (
        <Card>
          <SectionLabel>RECOMMENDED ROUTES — RANKED BY RISK SCORE (LOWEST = BEST)</SectionLabel>
          {results.length === 0
            ? <div style={{ fontSize: 11, color: COLOURS.muted }}>No valid routes for these parameters.</div>
            : results.map(function (route, i) {
              return (
                <div key={i} style={{
                  padding: "12px 14px", borderRadius: 7, marginBottom: 10,
                  border: "1px solid " + (i === 0 ? COLOURS.blue : COLOURS.border),
                  background: i === 0 ? COLOURS.blue + "05" : "transparent",
                  position: "relative"
                }}>
                  {i === 0 && (
                    <span style={{ position: "absolute", top: 10, right: 12 }}>
                      <Badge label="★ RECOMMENDED" colour={COLOURS.blue} />
                    </span>
                  )}
                  <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: i === 0 ? COLOURS.blue : COLOURS.text }}>
                      {route.transport_mode}
                    </span>
                    <span style={{ fontSize: 10, color: COLOURS.muted }}>{route.carrier_name}</span>
                    <span style={{ fontSize: 11, marginLeft: "auto", marginRight: 120 }}>
                      ⏱ <strong>{route.estimated_hours}h</strong>
                      <span style={{ color: COLOURS.green, marginLeft: 16 }}>💰 ${route.base_cost_usd}</span>
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                    <Badge label={"Risk: " + route.adjusted_score} colour={COLOURS.purple} />
                    {route.capacity_pct && (
                      <Badge label={"Capacity: " + route.capacity_pct + "%"} colour={route.capacity_pct > 85 ? COLOURS.red : COLOURS.green} />
                    )}
                  </div>
                </div>
              );
            })
          }
        </Card>
      )}
    </div>
  );
}


// ================================================================
//  PAGE: MATERIAL CATALOG (client — browse and request)
// ================================================================
function MaterialCatalogPage() {
  const { data: materials, loading, error } = useFetch(api.materials.getAll);
  const [requestTarget, setRequestTarget]   = useState(null);
  const { form, handleChange, reset }        = useForm({ quantity_requested: "", urgency: "STANDARD", required_by_date: "", delivery_address: "", notes: "" });
  const submitAction                         = useSubmit(api.procurement.submit);

  async function handleRequest() {
    try {
      await submitAction.run({
        material_id:        requestTarget.material_id,
        quantity_requested: parseFloat(form.quantity_requested),
        temp_zone:          requestTarget.temp_zone,
        urgency:            form.urgency,
        required_by_date:   form.required_by_date,
        delivery_address:   form.delivery_address,
        notes:              form.notes
      });
    } catch (e) {}
  }

  return (
    <div>
      <div style={{ fontSize: 10, color: COLOURS.muted, letterSpacing: "0.15em", marginBottom: 4 }}>CATALOG</div>
      <div style={{ fontSize: 22, fontWeight: 800, color: COLOURS.text, marginBottom: 8 }}>Certified Material Catalog</div>
      <div style={{ fontSize: 11, color: COLOURS.muted, marginBottom: 20 }}>
        Browse available certified materials. Stock levels are live from MySQL.
      </div>

      <ErrorBox message={error} />

      {loading && <div style={{ fontSize: 11, color: COLOURS.muted }}>Loading catalog from database...</div>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 14 }}>
        {(materials || []).map(function (mat) {
          const certList = mat.certifications ? mat.certifications.split(",") : [];
          const stock    = parseFloat(mat.total_stock || 0);
          const status   = stock === 0 ? "CRITICAL" : stock < 100 ? "LOW" : "OK";

          return (
            <Card key={mat.material_id} style={{ position: "relative" }}>
              {/* Stock status badge in top right */}
              <div style={{ position: "absolute", top: 12, right: 12 }}>
                <Badge label={status} colour={stockColour(status)} />
              </div>

              <div style={{ fontSize: 13, fontWeight: 700, color: COLOURS.text, marginBottom: 4, paddingRight: 70 }}>
                {mat.material_name}
              </div>
              <div style={{ fontSize: 9, color: COLOURS.muted, marginBottom: 10 }}>{mat.sku}</div>

              <Badge label={TEMP_LABEL[mat.temp_zone] || mat.temp_zone} colour={TEMP_COLOUR[mat.temp_zone]} />

              {/* Certification badges */}
              <div style={{ fontSize: 10, color: COLOURS.muted, marginTop: 10, marginBottom: 4 }}>CERTIFICATIONS</div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 12 }}>
                {certList.map(function (cert) {
                  return <Badge key={cert} label={cert.trim()} colour={COLOURS.purple} />;
                })}
              </div>

              <div style={{ fontSize: 10, color: COLOURS.muted, marginBottom: 2 }}>AVAILABLE STOCK</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: COLOURS.text, marginBottom: 12 }}>
                {mat.total_stock} {mat.unit_of_measure}
                <span style={{ fontSize: 9, color: COLOURS.muted }}> at {mat.primary_warehouse || "—"}</span>
              </div>

              <Button
                variant={status === "CRITICAL" ? "ghost" : "primary"}
                style={{ width: "100%", textAlign: "center", opacity: status === "CRITICAL" ? 0.5 : 1 }}
                onClick={function () { if (status !== "CRITICAL") setRequestTarget(mat); }}
              >
                {status === "CRITICAL" ? "OUT OF STOCK" : "REQUEST MATERIAL →"}
              </Button>
            </Card>
          );
        })}
      </div>

      {/* REQUEST MODAL */}
      {requestTarget && (
        <Modal title={"REQUEST — " + requestTarget.material_name} onClose={function () { setRequestTarget(null); reset(); }}>
          <ErrorBox message={submitAction.error} />

          {/* Success state */}
          {submitAction.success ? (
            <div style={{ textAlign: "center", padding: "28px 0", color: COLOURS.green }}>
              <div style={{ fontSize: 32 }}>✓</div>
              <div style={{ fontSize: 13, fontWeight: 700, marginTop: 8 }}>Request Submitted!</div>
              <div style={{ fontSize: 10, color: COLOURS.muted, marginTop: 4 }}>The ops team has been notified and will review shortly.</div>
            </div>
          ) : (
            <>
              <div style={{ marginBottom: 12 }}>
                <Badge label={TEMP_LABEL[requestTarget.temp_zone] || requestTarget.temp_zone} colour={TEMP_COLOUR[requestTarget.temp_zone]} />
                <span style={{ fontSize: 10, color: COLOURS.muted, marginLeft: 8 }}>{requestTarget.total_stock} {requestTarget.unit_of_measure} available</span>
              </div>
              <Input label={"QUANTITY (" + requestTarget.unit_of_measure + ")"} type="number" value={form.quantity_requested} onChange={handleChange("quantity_requested")} placeholder="Enter amount" />
              <Select label="URGENCY" value={form.urgency} onChange={handleChange("urgency")}>
                <option value="CRITICAL">Critical — 24–48h</option>
                <option value="STANDARD">Standard — 3–5 days</option>
                <option value="ECONOMY">Economy — 7–14 days</option>
              </Select>
              <Input label="REQUIRED BY DATE" type="date" value={form.required_by_date} onChange={handleChange("required_by_date")} />
              <Input label="DELIVERY ADDRESS" value={form.delivery_address} onChange={handleChange("delivery_address")} placeholder="Full delivery address" />
              <Textarea label="SPECIAL NOTES" value={form.notes} onChange={handleChange("notes")} />
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <Button onClick={function () { setRequestTarget(null); reset(); }}>CANCEL</Button>
                <Button variant="primary" disabled={submitAction.loading} onClick={handleRequest}>
                  {submitAction.loading ? "SUBMITTING..." : "SUBMIT REQUEST →"}
                </Button>
              </div>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}


// ================================================================
//  PAGE: CLIENT DASHBOARD
// ================================================================
function ClientDashboard({ user }) {
  const { data: dashData, loading } = useFetch(api.dashboard.getClient);
  const { data: myShipments }        = useFetch(api.orders.getAll);

  return (
    <div>
      {/* Tenant isolation notice */}
      <div style={{ background: COLOURS.blue + "0a", border: "1px solid " + COLOURS.blue + "22", borderRadius: 7, padding: "8px 14px", marginBottom: 16, fontSize: 10 }}>
        <span style={{ color: COLOURS.blue, fontWeight: 700 }}>YOUR DATA ONLY — </span>
        <span style={{ color: COLOURS.muted }}>
          Your JWT token contains your tenant_id. The server filters all database queries to your company only.
        </span>
      </div>

      <div style={{ fontSize: 22, fontWeight: 800, color: COLOURS.text, marginBottom: 18 }}>
        Welcome, {user?.name}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 14, marginBottom: 18 }}>
        <KPICard label="MY SHIPMENTS" value={dashData?.shipment_count} sub="Total orders"  colour={COLOURS.blue}  icon="◈" />
        <KPICard label="IN TRANSIT"   value={dashData?.in_transit}     sub="Moving now"    colour={COLOURS.green} icon="✈" />
        <KPICard label="OPEN ALERTS"  value={dashData?.alert_count}    sub="Unresolved"    colour={dashData?.alert_count > 0 ? COLOURS.amber : COLOURS.green} icon="⚠" />
        <KPICard label="MY REQUESTS"  value={(dashData?.alerts || []).length} sub="Procurement" colour={COLOURS.purple} icon="📋" />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 14 }}>

        {/* My shipments table */}
        <Card>
          <SectionLabel>MY SHIPMENTS — LIVE FROM DATABASE</SectionLabel>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr><Th>ID</Th><Th>ROUTE</Th><Th>STATUS</Th><Th>TEMP</Th><Th>ETA</Th><Th>PDF</Th></tr>
            </thead>
            <tbody>
              {loading
                ? <LoadingRows columns={6} />
                : (myShipments || []).slice(0, 6).map(function (s) {
                  return (
                    <tr key={s.order_id}>
                      <Td colour={COLOURS.blue}>SHP-{s.order_id}</Td>
                      <Td colour={COLOURS.muted}>{s.origin_city || "—"} → {s.dest_city}</Td>
                      <Td><Badge label={s.status?.replace("_", " ")} colour={statusColour(s.status)} /></Td>
                      <Td><Badge label={TEMP_LABEL[s.temp_zone] || s.temp_zone} colour={TEMP_COLOUR[s.temp_zone]} /></Td>
                      <Td colour={COLOURS.muted}>{formatDate(s.eta)}</Td>
                      <Td><Button style={{ fontSize: 9 }} onClick={function () { api.orders.downloadPdf(s.order_id); }}>⬇ PDF</Button></Td>
                    </tr>
                  );
                })
              }
            </tbody>
          </table>
        </Card>

        {/* My alerts */}
        <Card>
          <SectionLabel>MY ACTIVE ALERTS</SectionLabel>
          {loading && <div style={{ fontSize: 11, color: COLOURS.muted }}>Loading...</div>}
          {!loading && (dashData?.alerts || []).length === 0 && (
            <div style={{ fontSize: 11, color: COLOURS.muted }}>No active alerts ✓</div>
          )}
          {(dashData?.alerts || []).map(function (a) {
            return (
              <div key={a.alert_id} style={{ padding: "7px 0", borderBottom: "1px solid " + COLOURS.border + "18", fontSize: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: a.severity === "CRITICAL" ? COLOURS.red : COLOURS.amber }}>
                    ⚠ {a.alert_type?.replace("_", " ")}
                  </span>
                  <Badge label={a.severity} colour={a.severity === "CRITICAL" ? COLOURS.red : COLOURS.amber} />
                </div>
                <div style={{ color: COLOURS.muted, fontSize: 9, marginTop: 2 }}>{a.message}</div>
              </div>
            );
          })}
        </Card>

      </div>
    </div>
  );
}


// ================================================================
//  LOGIN PAGE
// ================================================================
function LoginPage({ onLogin }) {
  const { form, handleChange } = useForm({ email: "", password: "" });
  const [error,   setError]   = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit() {
    setError("");
    setLoading(true);
    try {
      await onLogin(form.email, form.password);
    } catch (err) {
      setError(err.response?.data?.error || "Login failed — check your email and password");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: COLOURS.pageBg, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column" }}>
      {/* Logo */}
      <div style={{ textAlign: "center", marginBottom: 28 }}>
        <div style={{ width: 52, height: 52, background: "linear-gradient(135deg," + COLOURS.blue + "," + COLOURS.green + ")", borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 26, margin: "0 auto 12px" }}>
          ❄
        </div>
        <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: "0.2em", color: COLOURS.text }}>CRYOCHAIN</div>
        <div style={{ fontSize: 9, color: COLOURS.muted, letterSpacing: "0.25em" }}>COLD CHAIN SUPPLY & LOGISTICS PLATFORM</div>
      </div>

      {/* Login card */}
      <Card style={{ width: 400 }}>
        <SectionLabel>SECURE LOGIN</SectionLabel>
        <ErrorBox message={error} />
        <Input
          label="EMAIL" type="email"
          value={form.email} onChange={handleChange("email")}
          placeholder="ops@cryochain.io"
          onKeyDown={function (e) { if (e.key === "Enter") handleSubmit(); }}
        />
        <Input
          label="PASSWORD" type="password"
          value={form.password} onChange={handleChange("password")}
          placeholder="••••••••"
          onKeyDown={function (e) { if (e.key === "Enter") handleSubmit(); }}
        />
        <Button variant="primary" disabled={loading} onClick={handleSubmit} style={{ width: "100%", padding: "9px 0", marginTop: 4 }}>
          {loading ? "LOGGING IN..." : "LOG IN →"}
        </Button>
        <div style={{ marginTop: 14, fontSize: 9, color: COLOURS.dark, lineHeight: 1.8, textAlign: "center" }}>
          Passwords verified against MySQL via bcrypt.<br />
          JWT token expires after 8 hours.<br />
          Login limited to 10 attempts per 15 minutes.
        </div>
      </Card>
    </div>
  );
}


// ================================================================
//  NAVIGATION CONFIG
//  Separate nav items for ops and client roles
// ================================================================
const OPS_PAGES = [
  { id: "tower",       label: "CONTROL TOWER",    icon: "⬡" },
  { id: "procurement", label: "PROCUREMENT",       icon: "📋" },
  { id: "shipments",   label: "SHIPMENTS",         icon: "◈" },
  { id: "inventory",   label: "INVENTORY",         icon: "▦" },
  { id: "map",         label: "LIVE MAP",          icon: "🗺" },
  { id: "routes",      label: "ROUTE PLANNER",     icon: "◎" },
  { id: "temperature", label: "TEMP MONITOR",      icon: "❄" },
  { id: "compliance",  label: "COMPLIANCE",        icon: "◫" },
];

const CLIENT_PAGES = [
  { id: "dashboard",   label: "MY DASHBOARD",      icon: "◑" },
  { id: "catalog",     label: "REQUEST MATERIALS",  icon: "🧪" },
  { id: "shipments",   label: "MY SHIPMENTS",       icon: "◈" },
  { id: "routes",      label: "ROUTE PLANNER",      icon: "◎" },
  { id: "temperature", label: "TEMP LOGS",           icon: "❄" },
  { id: "compliance",  label: "MY DOCUMENTS",        icon: "◫" },
];


// ================================================================
//  ROOT APP COMPONENT
//  Handles: login state, navigation, shared data, socket connection
// ================================================================
export default function App() {
  const { user, login, logout, isOps } = useAuth();
  const [currentPage, setCurrentPage]  = useState("tower");

  // Load shared data once — passed down to pages that need it
  // (avoids every page making the same API calls)
  const { data: allShipments } = useFetch(
    function () { return user ? api.orders.getAll()    : Promise.resolve([]); },
    [!!user]
  );
  const { data: allMaterials } = useFetch(
    function () { return user ? api.materials.getAll() : Promise.resolve([]); },
    [!!user]
  );

  // Connect to socket.io for live alerts
  const { alerts, dismissAlert, connected } = useSocket(user);

  // Handle login — redirect to correct default page based on role
  async function handleLogin(email, password) {
    const result = await login(email, password);
    setCurrentPage(result.role?.startsWith("ops") ? "tower" : "dashboard");
  }

  function handleLogout() {
    logout();
    setCurrentPage("tower");
  }

  // Show login page if not logged in
  if (!user) {
    return <LoginPage onLogin={handleLogin} />;
  }

  const navItems = isOps ? OPS_PAGES : CLIENT_PAGES;

  // Map page IDs to the actual components
  const pages = {
    tower:       <ControlTower />,
    procurement: <ProcurementPage  isOps={isOps} materials={allMaterials} />,
    shipments:   <ShipmentsPage    isOps={isOps} materials={allMaterials} />,
    inventory:   <InventoryPage />,
    map:         <MapPage shipments={allShipments} />,
    routes:      <RoutePlannerPage />,
    temperature: <TempMonitorPage  isOps={isOps} shipments={allShipments} />,
    compliance:  <CompliancePage   isOps={isOps} shipments={allShipments} />,
    dashboard:   <ClientDashboard  user={user} />,
    catalog:     <MaterialCatalogPage />,
  };

  // If there's a live alert, push the content down 38px to make room
  const alertBannerHeight = alerts.length > 0 ? 38 : 0;

  return (
    <div style={{ fontFamily: "'IBM Plex Mono', monospace", background: COLOURS.pageBg, minHeight: "100vh", color: COLOURS.text }}>

      {/* Google Fonts */}
      <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600;700&display=swap" rel="stylesheet" />

      {/* Live alert banner — appears when socket.io pushes an event */}
      <LiveAlertBanner alerts={alerts} onDismiss={dismissAlert} />

      {/* Top navigation bar */}
      <div style={{
        background: COLOURS.cardBg,
        borderBottom: "1px solid " + COLOURS.border,
        height: 54,
        display: "flex", alignItems: "center",
        padding: "0 22px", gap: 20,
        position: "sticky", top: 0, zIndex: 800
      }}>
        {/* Logo */}
        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <div style={{ width: 30, height: 30, background: "linear-gradient(135deg," + COLOURS.blue + "," + COLOURS.green + ")", borderRadius: 6, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15 }}>❄</div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: "0.12em" }}>CRYOCHAIN</div>
            <div style={{ fontSize: 8, color: COLOURS.muted, letterSpacing: "0.2em" }}>COLD CHAIN SUPPLY & LOGISTICS</div>
          </div>
        </div>

        <div style={{ flex: 1 }} />

        {/* Socket.io connection status + user info */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 10 }}>
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: connected ? COLOURS.green : COLOURS.dark, display: "inline-block" }} />
          <span style={{ color: COLOURS.muted, fontSize: 9 }}>{connected ? "LIVE" : "OFFLINE"}</span>
          <span style={{ color: COLOURS.muted }}>|</span>
          <span style={{ color: COLOURS.text }}>{user.name}</span>
          <span style={{ color: COLOURS.muted, fontSize: 9 }}>({user.role})</span>
          <Button style={{ fontSize: 9 }} onClick={handleLogout}>LOGOUT</Button>
        </div>
      </div>

      <div style={{ display: "flex", marginTop: alertBannerHeight }}>

        {/* Sidebar navigation */}
        <div style={{
          width: 210,
          background: COLOURS.cardBg,
          borderRight: "1px solid " + COLOURS.border,
          padding: "14px 0",
          display: "flex", flexDirection: "column",
          position: "sticky",
          top: 54 + alertBannerHeight,
          height: "calc(100vh - " + (54 + alertBannerHeight) + "px)",
          overflowY: "auto"
        }}>
          <div style={{ padding: "0 18px 10px", fontSize: 8, color: COLOURS.muted, letterSpacing: "0.18em" }}>
            {isOps ? "OPERATIONS CENTER" : "CLIENT PORTAL"}
          </div>

          {/* Nav items */}
          {navItems.map(function (item) {
            const isActive = currentPage === item.id;
            return (
              <div
                key={item.id}
                onClick={function () { setCurrentPage(item.id); }}
                style={{
                  padding: "9px 18px",
                  display: "flex", alignItems: "center", gap: 9,
                  cursor: "pointer",
                  fontSize: 10,
                  fontWeight: isActive ? 700 : 400,
                  color: isActive ? COLOURS.blue : COLOURS.muted,
                  background: isActive ? COLOURS.blue + "08" : "transparent",
                  borderLeft: "2px solid " + (isActive ? COLOURS.blue : "transparent"),
                  letterSpacing: "0.06em"
                }}
              >
                <span style={{ fontSize: 12 }}>{item.icon}</span>
                {item.label}
              </div>
            );
          })}

          {/* Footer showing which features are active */}
          <div style={{ flex: 1 }} />
          <div style={{ padding: "12px 18px", borderTop: "1px solid " + COLOURS.border, fontSize: 8, color: COLOURS.dark, lineHeight: 1.8 }}>
            <div>socket.io: {connected ? "✅ connected" : "⚠ disconnected"}</div>
            <div>redis · node-cron · multer</div>
            <div>joi · pdfkit · nodemailer</div>
          </div>
        </div>

        {/* Main content area */}
        <div style={{
          flex: 1,
          padding: currentPage === "map" ? 0 : 24, // Map fills the full area
          overflowY: "auto"
        }}>
          {pages[currentPage] || <div style={{ color: COLOURS.muted, padding: 24 }}>Page not found</div>}
        </div>

      </div>
    </div>
  );
}
