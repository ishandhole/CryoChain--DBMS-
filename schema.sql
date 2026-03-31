-- ============================================================
--  CRYOCHAIN v2 — Complete MySQL Schema
--  Includes ALL tables from gap analysis:
--    + procurement_requests
--    + material_certifications
--    + Modified shipment_orders (procurement_request_id FK)
-- ============================================================

CREATE DATABASE IF NOT EXISTS cryochain;
USE cryochain;

-- ============================================================
-- 1. TENANTS
-- ============================================================
CREATE TABLE tenants (
    tenant_id       INT AUTO_INCREMENT PRIMARY KEY,
    company_name    VARCHAR(150) NOT NULL,
    country         VARCHAR(100),
    plan_type       ENUM('Standard','Enterprise') DEFAULT 'Standard',
    status          ENUM('ACTIVE','SUSPENDED','INACTIVE') DEFAULT 'ACTIVE',
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- 2. USERS & ROLES
-- ============================================================
CREATE TABLE users (
    user_id         INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id       INT,
    email           VARCHAR(200) NOT NULL UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    full_name       VARCHAR(150),
    role            ENUM('ops_admin','ops_staff','client_admin','client_user') NOT NULL,
    is_active       BOOLEAN DEFAULT TRUE,
    last_login      TIMESTAMP NULL,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id) ON DELETE SET NULL
);

-- ============================================================
-- 3. WAREHOUSES / HUBS
-- ============================================================
CREATE TABLE warehouses (
    warehouse_id    INT AUTO_INCREMENT PRIMARY KEY,
    name            VARCHAR(150) NOT NULL,
    city            VARCHAR(100),
    country         VARCHAR(100),
    iata_code       VARCHAR(5),
    latitude        DECIMAL(9,6),
    longitude       DECIMAL(9,6),
    hub_status      ENUM('OPTIMAL','STRESSED','OFFLINE') DEFAULT 'OPTIMAL',
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- 4. RAW MATERIALS (Master catalog)
-- ============================================================
CREATE TABLE raw_materials (
    material_id     INT AUTO_INCREMENT PRIMARY KEY,
    material_name   VARCHAR(200) NOT NULL,
    sku             VARCHAR(100) NOT NULL UNIQUE,
    description     TEXT,
    temp_zone       ENUM('2_8C','minus20C','minus70C') NOT NULL,
    unit_of_measure VARCHAR(50),
    is_active       BOOLEAN DEFAULT TRUE,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- 5. MATERIAL CERTIFICATIONS (Gap 4 fix — was completely missing)
--    "Certified raw materials" explicitly required by problem statement
-- ============================================================
CREATE TABLE material_certifications (
    cert_id         INT AUTO_INCREMENT PRIMARY KEY,
    material_id     INT NOT NULL,
    cert_body       VARCHAR(100) NOT NULL,  -- WHO, EMA, FDA, GMP, ICH, etc.
    cert_number     VARCHAR(100),
    cert_type       VARCHAR(100),           -- e.g. "GMP Compliance", "Cold Chain Approval"
    issued_date     DATE,
    expiry_date     DATE,
    cert_status     ENUM('VALID','EXPIRING','EXPIRED') DEFAULT 'VALID',
    document_path   VARCHAR(500),           -- path to uploaded cert PDF
    FOREIGN KEY (material_id) REFERENCES raw_materials(material_id) ON DELETE CASCADE
);

-- ============================================================
-- 6. INVENTORY (Stock per warehouse per material)
-- ============================================================
CREATE TABLE inventory (
    inventory_id        INT AUTO_INCREMENT PRIMARY KEY,
    material_id         INT NOT NULL,
    warehouse_id        INT NOT NULL,
    quantity_on_hand    DECIMAL(12,2) DEFAULT 0,
    reorder_threshold   DECIMAL(12,2) DEFAULT 0,
    last_updated        TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_material_warehouse (material_id, warehouse_id),
    FOREIGN KEY (material_id)  REFERENCES raw_materials(material_id),
    FOREIGN KEY (warehouse_id) REFERENCES warehouses(warehouse_id)
);

-- ============================================================
-- 7. CARRIERS
-- ============================================================
CREATE TABLE carriers (
    carrier_id      INT AUTO_INCREMENT PRIMARY KEY,
    carrier_name    VARCHAR(150) NOT NULL,
    transport_mode  ENUM('AIR','SEA','ROAD','RAIL') NOT NULL,
    certifications  VARCHAR(300),
    capacity_pct    INT DEFAULT 100,
    contact_email   VARCHAR(200),
    is_active       BOOLEAN DEFAULT TRUE
);

-- ============================================================
-- 8. ROUTES
-- ============================================================
CREATE TABLE routes (
    route_id            INT AUTO_INCREMENT PRIMARY KEY,
    origin_warehouse_id INT,
    origin_city         VARCHAR(100),
    dest_city           VARCHAR(100),
    carrier_id          INT,
    transport_mode      ENUM('AIR','SEA','ROAD','RAIL'),
    estimated_hours     INT,
    base_cost_usd       DECIMAL(10,2),
    risk_score          DECIMAL(3,2) DEFAULT 0.10,
    is_active           BOOLEAN DEFAULT TRUE,
    FOREIGN KEY (origin_warehouse_id) REFERENCES warehouses(warehouse_id),
    FOREIGN KEY (carrier_id) REFERENCES carriers(carrier_id)
);

-- ============================================================
-- 9. PROCUREMENT REQUESTS (Gap 1 fix — was completely missing)
--    Core flow: client requests material → ops approves → shipment auto-created
-- ============================================================
CREATE TABLE procurement_requests (
    request_id          INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id           INT NOT NULL,
    requested_by        INT NOT NULL,
    material_id         INT NOT NULL,
    quantity_requested  DECIMAL(12,2) NOT NULL,
    temp_zone           ENUM('2_8C','minus20C','minus70C'),
    urgency             ENUM('CRITICAL','STANDARD','ECONOMY') DEFAULT 'STANDARD',
    required_by_date    DATE,
    delivery_address    VARCHAR(300),
    notes               TEXT,
    status              ENUM('PENDING','UNDER_REVIEW','APPROVED','REJECTED','FULFILLED') DEFAULT 'PENDING',
    reviewed_by         INT,
    review_notes        TEXT,
    created_at          TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    reviewed_at         TIMESTAMP NULL,
    FOREIGN KEY (tenant_id)    REFERENCES tenants(tenant_id),
    FOREIGN KEY (requested_by) REFERENCES users(user_id),
    FOREIGN KEY (material_id)  REFERENCES raw_materials(material_id),
    FOREIGN KEY (reviewed_by)  REFERENCES users(user_id)
);

-- ============================================================
-- 10. SHIPMENT ORDERS (updated: added procurement_request_id FK)
-- ============================================================
CREATE TABLE shipment_orders (
    order_id                INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id               INT NOT NULL,
    created_by_user_id      INT NOT NULL,
    procurement_request_id  INT,                              -- ← new FK to procurement
    material_id             INT NOT NULL,
    quantity_ordered        DECIMAL(12,2) NOT NULL,
    origin_warehouse_id     INT,
    dest_city               VARCHAR(150),
    dest_country            VARCHAR(100),
    temp_zone               ENUM('2_8C','minus20C','minus70C') NOT NULL,
    urgency                 ENUM('CRITICAL','STANDARD','ECONOMY') DEFAULT 'STANDARD',
    required_by_date        DATE,
    status                  ENUM('PENDING','APPROVED','ALLOCATED','DISPATCHED','IN_TRANSIT','AT_RISK','DELIVERED','CANCELLED') DEFAULT 'PENDING',
    estimated_cost_usd      DECIMAL(10,2),
    risk_score              DECIMAL(3,2),
    notes                   TEXT,
    created_at              TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at              TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (tenant_id)              REFERENCES tenants(tenant_id),
    FOREIGN KEY (created_by_user_id)     REFERENCES users(user_id),
    FOREIGN KEY (procurement_request_id) REFERENCES procurement_requests(request_id),
    FOREIGN KEY (material_id)            REFERENCES raw_materials(material_id),
    FOREIGN KEY (origin_warehouse_id)    REFERENCES warehouses(warehouse_id)
);

-- ============================================================
-- 11. SHIPMENT TRACKING (Live status per checkpoint)
-- ============================================================
CREATE TABLE shipment_tracking (
    tracking_id         INT AUTO_INCREMENT PRIMARY KEY,
    order_id            INT NOT NULL,
    carrier_id          INT,
    route_id            INT,
    tracking_number     VARCHAR(100),
    current_location    VARCHAR(200),
    current_lat         DECIMAL(9,6),    -- for map view (Leaflet)
    current_lng         DECIMAL(9,6),
    status              ENUM('PENDING','IN_TRANSIT','CUSTOMS','DELIVERED','DELAYED','AT_RISK'),
    eta                 DATETIME,
    progress_pct        INT DEFAULT 0,
    last_updated        TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id)   REFERENCES shipment_orders(order_id),
    FOREIGN KEY (carrier_id) REFERENCES carriers(carrier_id),
    FOREIGN KEY (route_id)   REFERENCES routes(route_id)
);

-- ============================================================
-- 12. TEMPERATURE LOGS (IoT Telemetry)
-- ============================================================
CREATE TABLE temperature_logs (
    log_id              INT AUTO_INCREMENT PRIMARY KEY,
    order_id            INT NOT NULL,
    sensor_id           VARCHAR(50) DEFAULT 'MANUAL',
    recorded_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    temperature_celsius DECIMAL(5,2) NOT NULL,
    location            VARCHAR(200),
    is_excursion        BOOLEAN DEFAULT FALSE,
    excursion_notes     TEXT,
    INDEX idx_order_time (order_id, recorded_at),
    INDEX idx_excursions (is_excursion, recorded_at),
    FOREIGN KEY (order_id) REFERENCES shipment_orders(order_id)
);

-- ============================================================
-- 13. COMPLIANCE DOCUMENTS
-- ============================================================
CREATE TABLE compliance_documents (
    doc_id          INT AUTO_INCREMENT PRIMARY KEY,
    order_id        INT NOT NULL,
    doc_type        VARCHAR(100),
    issuing_body    VARCHAR(100),
    file_path       VARCHAR(500),
    issued_date     DATE,
    expiry_date     DATE,
    status          ENUM('VALID','EXPIRING','EXPIRED','PENDING') DEFAULT 'PENDING',
    uploaded_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES shipment_orders(order_id)
);

-- ============================================================
-- 14. ALERTS
-- ============================================================
CREATE TABLE alerts (
    alert_id        INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id       INT,
    order_id        INT,
    alert_type      ENUM('TEMP_EXCURSION','DELAY','COMPLIANCE','INVENTORY','CARRIER') NOT NULL,
    severity        ENUM('LOW','MEDIUM','HIGH','CRITICAL') DEFAULT 'MEDIUM',
    message         TEXT NOT NULL,
    is_resolved     BOOLEAN DEFAULT FALSE,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    resolved_at     TIMESTAMP NULL,
    FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id),
    FOREIGN KEY (order_id)  REFERENCES shipment_orders(order_id)
);

-- ============================================================
-- 15. AUDIT LOG (Immutable — never UPDATE or DELETE this table)
-- ============================================================
CREATE TABLE audit_log (
    log_id          INT AUTO_INCREMENT PRIMARY KEY,
    user_id         INT,
    tenant_id       INT,
    action          VARCHAR(200) NOT NULL,
    entity_type     VARCHAR(100),
    entity_id       INT,
    old_value       JSON,
    new_value       JSON,
    ip_address      VARCHAR(45),
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id)
);

-- ============================================================
-- VIEWS
-- ============================================================

CREATE VIEW v_tenant_shipments AS
SELECT
    so.order_id, so.tenant_id, t.company_name,
    rm.material_name, rm.sku, so.quantity_ordered, so.temp_zone,
    so.status, so.urgency, so.estimated_cost_usd, so.risk_score,
    so.required_by_date, so.notes, so.created_at,
    st.current_location, st.progress_pct, st.eta,
    st.tracking_number, st.current_lat, st.current_lng,
    c.carrier_name, c.transport_mode,
    w.name AS origin_warehouse, w.city AS origin_city,
    so.dest_city
FROM shipment_orders so
JOIN tenants t        ON so.tenant_id = t.tenant_id
JOIN raw_materials rm ON so.material_id = rm.material_id
LEFT JOIN shipment_tracking st ON so.order_id = st.order_id
LEFT JOIN carriers c           ON st.carrier_id = c.carrier_id
LEFT JOIN warehouses w         ON so.origin_warehouse_id = w.warehouse_id;

CREATE VIEW v_low_inventory AS
SELECT
    i.inventory_id, rm.material_id, rm.material_name, rm.sku, rm.temp_zone,
    i.quantity_on_hand, i.reorder_threshold, w.name AS warehouse,
    CASE
        WHEN i.quantity_on_hand = 0                          THEN 'CRITICAL'
        WHEN i.quantity_on_hand < i.reorder_threshold        THEN 'LOW'
        WHEN i.quantity_on_hand < i.reorder_threshold * 1.5  THEN 'WATCH'
        ELSE 'OK'
    END AS stock_status
FROM inventory i
JOIN raw_materials rm ON i.material_id = rm.material_id
JOIN warehouses w     ON i.warehouse_id = w.warehouse_id;

CREATE VIEW v_expiring_compliance AS
SELECT
    cd.*, so.tenant_id, t.company_name,
    DATEDIFF(cd.expiry_date, CURDATE()) AS days_until_expiry
FROM compliance_documents cd
JOIN shipment_orders so ON cd.order_id = so.order_id
JOIN tenants t          ON so.tenant_id = t.tenant_id
WHERE cd.expiry_date IS NOT NULL
  AND cd.expiry_date > CURDATE()
  AND DATEDIFF(cd.expiry_date, CURDATE()) <= 14;  -- 14-day warning window

-- ============================================================
-- SEED DATA
-- ============================================================

INSERT INTO tenants (company_name, country, plan_type) VALUES
('PharmaCore Ltd',  'India',       'Enterprise'),
('BioMed Global',   'USA',         'Enterprise'),
('VacciTech Inc',   'Switzerland', 'Standard'),
('NovaBio SA',      'France',      'Enterprise');

INSERT INTO warehouses (name, city, country, iata_code, latitude, longitude, hub_status) VALUES
('Basel Cold Hub',      'Basel',    'Switzerland', 'BSL', 47.5596, 7.5886, 'OPTIMAL'),
('Mumbai Depot',        'Mumbai',   'India',       'BOM', 19.0760, 72.8777,'STRESSED'),
('Chicago ColdWorks',   'Chicago',  'USA',         'ORD', 41.8781, -87.6298,'OPTIMAL'),
('Seoul Cryo Center',   'Seoul',    'South Korea', 'ICN', 37.5665, 126.9780,'OFFLINE');

INSERT INTO carriers (carrier_name, transport_mode, certifications, capacity_pct, contact_email) VALUES
('DHL Cold Xpress',  'AIR',  'GDP,IATA,WHO', 78, 'coldchain@dhl.com'),
('FedEx BioPharma',  'AIR',  'GDP,IATA',     45, 'biopharma@fedex.com'),
('Kuehne+Nagel Sea', 'SEA',  'GDP,IMDG',     91, 'pharma@kn.com'),
('DB Schenker Cryo', 'ROAD', 'GDP,ADR',      62, 'cryo@dbschenker.com');

INSERT INTO raw_materials (material_name, sku, temp_zone, unit_of_measure) VALUES
('mRNA Lipid Nanoparticles', 'LNP-mRNA-04', 'minus70C', 'vials'),
('Monoclonal Antibodies',    'MAB-IgG-12',  '2_8C',     'kg'),
('Adjuvant Emulsion',        'ADJ-AS03-07', '2_8C',     'liters'),
('Lyophilized Enzymes',      'ENZ-LYO-22',  'minus20C', 'kg'),
('Plasma Derived Proteins',  'PDP-F8-19',   '2_8C',     'units');

INSERT INTO material_certifications (material_id, cert_body, cert_type, cert_number, issued_date, expiry_date, cert_status) VALUES
(1, 'WHO',  'Cold Chain Approval',  'WHO-CC-2024-001', '2024-01-15', '2026-01-15', 'VALID'),
(1, 'EMA',  'GMP Compliance',       'EMA-GMP-2024-22', '2024-03-01', '2026-03-01', 'VALID'),
(2, 'EMA',  'Biologic Approval',    'EMA-BIO-2023-88', '2023-06-01', '2025-06-01', 'EXPIRING'),
(2, 'GMP',  'Manufacturing Cert',   'GMP-2024-114',    '2024-01-01', '2026-01-01', 'VALID'),
(3, 'WHO',  'Adjuvant Safety',      'WHO-ADJ-2023-09', '2023-09-01', '2025-09-01', 'VALID'),
(4, 'FDA',  'Enzyme Registration',  'FDA-ENZ-2024-77', '2024-02-01', '2026-02-01', 'VALID'),
(5, 'WHO',  'Plasma Safety',        'WHO-PDP-2024-33', '2024-04-01', '2026-04-01', 'VALID'),
(5, 'GMP',  'GMP Compliance',       'GMP-2024-205',    '2024-04-01', '2026-04-01', 'VALID');

INSERT INTO inventory (material_id, warehouse_id, quantity_on_hand, reorder_threshold) VALUES
(1, 1, 2400, 500),   -- mRNA LNP at Basel
(2, 2, 340,  400),   -- MAB at Mumbai   → LOW
(3, 3, 1800, 300),   -- Adjuvant at Chicago
(4, 4, 90,   100),   -- Enzymes at Seoul → CRITICAL
(5, 1, 720,  200);   -- Plasma at Basel

-- Demo users (passwords are bcrypt of "password123")
INSERT INTO users (tenant_id, email, password_hash, full_name, role) VALUES
(NULL, 'ops@cryochain.io',        '$2b$10$rBnTGLZFpBaRqFJzKJaVi.Fw3nD6mQzJz1aX8mMlbR1nYMzC0DPJK', 'Mysha (Ops Admin)',    'ops_admin'),
(NULL, 'staff@cryochain.io',      '$2b$10$rBnTGLZFpBaRqFJzKJaVi.Fw3nD6mQzJz1aX8mMlbR1nYMzC0DPJK', 'Ops Staff Member',    'ops_staff'),
(1,    'admin@pharmacore.com',    '$2b$10$rBnTGLZFpBaRqFJzKJaVi.Fw3nD6mQzJz1aX8mMlbR1nYMzC0DPJK', 'PharmaCore Admin',    'client_admin'),
(2,    'admin@biomedglobal.com',  '$2b$10$rBnTGLZFpBaRqFJzKJaVi.Fw3nD6mQzJz1aX8mMlbR1nYMzC0DPJK', 'BioMed Admin',        'client_admin'),
(3,    'admin@vaccitech.ch',      '$2b$10$rBnTGLZFpBaRqFJzKJaVi.Fw3nD6mQzJz1aX8mMlbR1nYMzC0DPJK', 'VacciTech Admin',     'client_admin');

-- NOTE: To regenerate password hash for "password123":
-- node -e "const b=require('bcryptjs'); console.log(b.hashSync('password123',10))"
