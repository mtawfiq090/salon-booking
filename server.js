const express = require("express");
const { Pool } = require("pg");
const cors = require("cors");
const crypto = require("crypto");

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static("public"));

const PORT = process.env.PORT || 3000;
const DATABASE_URL = process.env.DATABASE_URL;

const ADMIN_EMAIL = String(process.env.ADMIN_EMAIL || "")
  .trim()
  .toLowerCase();

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: DATABASE_URL
    ? { rejectUnauthorized: false }
    : false
});

// Token functions
function createToken() {
  const payload = Buffer.from(JSON.stringify({
    role: "admin",
    exp: Date.now() + 24 * 60 * 60 * 1000
  })).toString("base64url");

  const signature = crypto
    .createHmac("sha256", ADMIN_PASSWORD)
    .update(payload)
    .digest("base64url");

  return payload + "." + signature;
}

function adminAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ")
    ? header.slice(7)
    : "";

  const parts = token.split(".");

  if (parts.length !== 2 || !ADMIN_PASSWORD) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const expected = crypto
    .createHmac("sha256", ADMIN_PASSWORD)
    .update(parts[0])
    .digest();

  let received;

  try {
    received = Buffer.from(parts[1], "base64url");
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }

  if (
    expected.length !== received.length ||
    !crypto.timingSafeEqual(expected, received)
  ) {
    return res.status(401).json({ error: "Invalid token" });
  }

  try {
    const payload = JSON.parse(
      Buffer.from(parts[0], "base64url").toString()
    );

    if (payload.role !== "admin" || payload.exp < Date.now()) {
      return res.status(401).json({ error: "Token expired" });
    }

    next();
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }
}

// Health
app.get("/api/health", (req, res) => {
  res.json({ status: "Salon Booking API is running" });
});

// Services
app.get("/api/services", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM services ORDER BY id"
    );

    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: "Database error" });
  }
});

// Admin login
app.post("/api/admin/login", (req, res) => {
  const email = String(req.body.email || "")
    .trim()
    .toLowerCase();

  const password = String(req.body.password || "");

  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    return res.status(500).json({
      error: "Admin settings are missing"
    });
  }

  const emailOK = email === ADMIN_EMAIL;
  const passwordOK = password === ADMIN_PASSWORD;

  if (!emailOK || !passwordOK) {
    return res.status(401).json({
      error: "Invalid email or password"
    });
  }

  res.json({
    message: "Login successful",
    token: createToken()
  });
});

// Admin bookings
app.get("/api/admin/bookings", adminAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        a.id,
        a.customer_name,
        a.phone,
        a.appointment_date,
        a.appointment_time,
        a.status,
        s.name AS service_name,
        s.price,
        s.duration
      FROM appointments a
      LEFT JOIN services s ON s.id = a.service_id
      ORDER BY a.appointment_date DESC, a.appointment_time DESC
    `);

    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: "Database error" });
  }
});

// Approve or reject booking
app.patch("/api/admin/bookings/:id", adminAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const status = req.body.status;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Invalid booking ID" });
    }

    if (!["confirmed", "rejected"].includes(status)) {
      return res.status(400).json({ error: "Invalid status" });
    }

    const result = await pool.query(
      `UPDATE appointments
       SET status = $1
       WHERE id = $2
       RETURNING *`,
      [status, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Booking not found" });
    }

    res.json({
      message: "Booking updated successfully",
      appointment: result.rows[0]
    });

  } catch (error) {
    res.status(500).json({ error: "Database error" });
  }
});

// Create appointment
app.post("/api/appointments", async (req, res) => {
  try {
    const {
      customer_name,
      phone,
      service_id,
      appointment_date,
      appointment_time
    } = req.body;

    if (
      !customer_name ||
      !phone ||
      !service_id ||
      !appointment_date ||
      !appointment_time
    ) {
      return res.status(400).json({
        error: "All fields are required"
      });
    }

    const result = await pool.query(
      `INSERT INTO appointments
       (customer_name, phone, service_id, appointment_date, appointment_time)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [
        customer_name,
        phone,
        service_id,
        appointment_date,
        appointment_time
      ]
    );

    res.status(201).json({
      message: "Appointment booked successfully",
      appointment: result.rows[0]
    });

  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        error: "This time is already booked"
      });
    }

    res.status(500).json({
      error: "Could not book appointment"
    });
  }
});
// Customer appointment tracking
app.get("/api/appointments/track", async (req, res) => {
  try {
    const id = Number(req.query.id);
    const phone = String(req.query.phone || "").trim();

    if (!Number.isInteger(id) || id <= 0 || !phone) {
      return res.status(400).json({
        error: "Tracking code and phone are required"
      });
    }

    const result = await pool.query(
      `SELECT
        a.id,
        a.customer_name,
        a.phone,
        a.appointment_date,
        a.appointment_time,
        a.status,
        s.name AS service_name
       FROM appointments a
       LEFT JOIN services s ON s.id = a.service_id
       WHERE a.id = $1 AND a.phone = $2`,
      [id, phone]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        error: "Appointment not found"
      });
    }

    res.json(result.rows[0]);

  } catch (error) {
    res.status(500).json({
      error: "Could not track appointment"
    });
  }
});
app.listen(PORT, () => {
  console.log(`Salon Booking API running on port ${PORT}`);
});
