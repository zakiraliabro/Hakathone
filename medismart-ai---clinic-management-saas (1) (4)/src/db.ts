import Database from 'better-sqlite3';
import path from 'path';

const db = new Database('clinic.db');

// Initialize tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT CHECK(role IN ('admin', 'doctor', 'receptionist', 'patient')) NOT NULL,
    subscription_plan TEXT DEFAULT 'free',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS patients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    age INTEGER NOT NULL,
    gender TEXT NOT NULL,
    contact TEXT NOT NULL,
    user_id INTEGER UNIQUE, -- Link to user if patient registers
    created_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id),
    FOREIGN KEY(created_by) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL,
    doctor_id INTEGER NOT NULL,
    date DATETIME NOT NULL,
    status TEXT CHECK(status IN ('pending', 'confirmed', 'completed', 'cancelled')) DEFAULT 'pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(patient_id) REFERENCES patients(id),
    FOREIGN KEY(doctor_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS prescriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    appointment_id INTEGER NOT NULL,
    patient_id INTEGER NOT NULL,
    doctor_id INTEGER NOT NULL,
    medicines TEXT NOT NULL, -- JSON string
    instructions TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(appointment_id) REFERENCES appointments(id),
    FOREIGN KEY(patient_id) REFERENCES patients(id),
    FOREIGN KEY(doctor_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS diagnosis_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL,
    doctor_id INTEGER NOT NULL,
    symptoms TEXT NOT NULL,
    ai_response TEXT,
    risk_level TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(patient_id) REFERENCES patients(id),
    FOREIGN KEY(doctor_id) REFERENCES users(id)
  );
`);

// Create default users if not exists
const usersToCreate = [
  { name: 'System Admin', email: 'admin@medismart.ai', password: 'admin123', role: 'admin', plan: 'pro' },
  { name: 'Dr. Smith', email: 'doctor@medismart.ai', password: 'doctor123', role: 'doctor', plan: 'pro' },
  { name: 'Sarah Reception', email: 'reception@medismart.ai', password: 'reception123', role: 'receptionist', plan: 'free' },
  { name: 'John Patient', email: 'patient@medismart.ai', password: 'patient123', role: 'patient', plan: 'free' }
];

const bcrypt = await import('bcryptjs');

for (const user of usersToCreate) {
  const exists = db.prepare("SELECT * FROM users WHERE email = ?").get(user.email);
  if (!exists) {
    const hashedPassword = await bcrypt.hash(user.password, 10);
    db.prepare("INSERT INTO users (name, email, password, role, subscription_plan) VALUES (?, ?, ?, ?, ?)")
      .run(user.name, user.email, hashedPassword, user.role, user.plan);
  }
}

export default db;
