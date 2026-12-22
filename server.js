const express = require("express");
const { Pool } = require("pg");
const cors = require("cors");

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static("public"));

const PORT = process.env.PORT || 3000;
const DATABASE_URL = process.env.DATABASE_URL;

const pool = new Pool({
connectionString: DATABASE_URL,
ssl: DATABASE_URL
? { rejectUnauthorized: false }
: false
});

app.get("/api/health", (req, res) => {
res.json({ status: "Salon Booking API is running" });
});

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

app.get("/api/appointments", async (req, res) => {
try {
const result = await pool.query(
"SELECT * FROM appointments ORDER BY appointment_date, appointment_time"
);
res.json(result.rows);
} catch (error) {
res.status(500).json({ error: "Database error" });
}
});

app.post("/api/appointments", async (req, res) => {
try {
const { customer_name, phone, service_id, appointment_date, appointment_time } = req.body;

if (!customer_name || !phone || !service_id || !appointment_date || !appointment_time) {
  return res.status(400).json({ error: "All fields are required" });
}

const result = await pool.query(
  `INSERT INTO appointments
   (customer_name, phone, service_id, appointment_date, appointment_time)
   VALUES ($1, $2, $3, $4, $5)
   RETURNING *`,
  [customer_name, phone, service_id, appointment_date, appointment_time]
);

res.status(201).json({
  message: "Appointment booked successfully",
  appointment: result.rows[0]
});

} catch (error) {
res.status(500).json({ error: "Could not book appointment" });
}
});

app.listen(PORT, () => {
console.log("Salon Booking API running on port ${PORT}");
});
