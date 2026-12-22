CREATE TABLE IF NOT EXISTS services (
id SERIAL PRIMARY KEY,
name VARCHAR(100) NOT NULL,
price NUMERIC(12,2) NOT NULL,
duration INTEGER NOT NULL DEFAULT 30
);

CREATE TABLE IF NOT EXISTS appointments (
id SERIAL PRIMARY KEY,
customer_name VARCHAR(150) NOT NULL,
phone VARCHAR(30) NOT NULL,
service_id INTEGER REFERENCES services(id),
appointment_date DATE NOT NULL,
appointment_time TIME NOT NULL,
status VARCHAR(30) DEFAULT 'pending',
created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
UNIQUE (appointment_date, appointment_time)
);

INSERT INTO services (name, price, duration)
VALUES
('Haircut', 200000, 30),
('Beard Trim', 100000, 20),
('Haircut + Beard', 250000, 45)
ON CONFLICT DO NOTHING;
