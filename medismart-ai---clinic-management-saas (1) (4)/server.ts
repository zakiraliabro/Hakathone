import express from "express";
import path from "path";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import db from "./src/db";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const JWT_SECRET = process.env.JWT_SECRET || "super-secret-key";
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

async function startServer() {
  const app = express();
  app.use(express.json());

  const PORT = 3000;

  // --- Auth Middleware ---
  const authenticateToken = (req: any, res: any, next: any) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return res.sendStatus(401);

    jwt.verify(token, JWT_SECRET, (err: any, user: any) => {
      if (err) return res.sendStatus(403);
      req.user = user;
      next();
    });
  };

  const authorizeRoles = (...roles: string[]) => {
    return (req: any, res: any, next: any) => {
      if (!roles.includes(req.user.role)) {
        return res.status(403).json({ message: "Access denied" });
      }
      next();
    };
  };

  // --- Auth Routes ---
  app.post("/api/auth/register", async (req, res) => {
    const { name, email, password, role } = req.body;
    try {
      const hashedPassword = await bcrypt.hash(password, 10);
      const stmt = db.prepare("INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)");
      const result = stmt.run(name, email, hashedPassword, role || 'patient');
      res.status(201).json({ id: result.lastInsertRowid });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/auth/login", async (req, res) => {
    const { email, password } = req.body;
    const user: any = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: "Invalid credentials" });
    }
    const token = jwt.sign({ id: user.id, role: user.role, name: user.name }, JWT_SECRET);
    res.json({ token, user: { id: user.id, name: user.name, role: user.role, plan: user.subscription_plan } });
  });

  // --- Patient Routes ---
  app.get("/api/patients", authenticateToken, (req, res) => {
    const patients = db.prepare("SELECT * FROM patients").all();
    res.json(patients);
  });

  app.post("/api/patients", authenticateToken, authorizeRoles('admin', 'receptionist'), (req, res) => {
    const { name, age, gender, contact } = req.body;
    const stmt = db.prepare("INSERT INTO patients (name, age, gender, contact, created_by) VALUES (?, ?, ?, ?, ?)");
    const result = stmt.run(name, age, gender, contact, (req as any).user.id);
    res.status(201).json({ id: result.lastInsertRowid });
  });

  // --- Appointment Routes ---
  app.get("/api/appointments", authenticateToken, (req: any, res) => {
    let query = `
      SELECT a.*, p.name as patient_name, u.name as doctor_name 
      FROM appointments a 
      JOIN patients p ON a.patient_id = p.id 
      JOIN users u ON a.doctor_id = u.id
    `;
    const params: any[] = [];

    if (req.user.role === 'doctor') {
      query += " WHERE a.doctor_id = ?";
      params.push(req.user.id);
    } else if (req.user.role === 'patient') {
      // Find patient record linked to this user
      const patientRecord: any = db.prepare("SELECT id FROM patients WHERE user_id = ?").get(req.user.id);
      if (patientRecord) {
        query += " WHERE a.patient_id = ?";
        params.push(patientRecord.id);
      } else {
        return res.json([]);
      }
    }

    const appointments = db.prepare(query).all(...params);
    res.json(appointments);
  });

  app.post("/api/appointments", authenticateToken, authorizeRoles('admin', 'receptionist', 'patient'), (req: any, res) => {
    const { patient_id, doctor_id, date } = req.body;
    const stmt = db.prepare("INSERT INTO appointments (patient_id, doctor_id, date) VALUES (?, ?, ?)");
    const result = stmt.run(patient_id, doctor_id, date);
    res.status(201).json({ id: result.lastInsertRowid });
  });

  app.patch("/api/appointments/:id", authenticateToken, (req, res) => {
    const { status } = req.body;
    const stmt = db.prepare("UPDATE appointments SET status = ? WHERE id = ?");
    stmt.run(status, req.params.id);
    res.json({ success: true });
  });

  // --- Prescription Routes ---
  app.post("/api/prescriptions", authenticateToken, authorizeRoles('doctor'), (req: any, res) => {
    const { appointment_id, patient_id, medicines, instructions } = req.body;
    const stmt = db.prepare("INSERT INTO prescriptions (appointment_id, patient_id, doctor_id, medicines, instructions) VALUES (?, ?, ?, ?, ?)");
    const result = stmt.run(appointment_id, patient_id, req.user.id, JSON.stringify(medicines), instructions);
    
    // Auto-complete appointment
    db.prepare("UPDATE appointments SET status = 'completed' WHERE id = ?").run(appointment_id);
    
    res.status(201).json({ id: result.lastInsertRowid });
  });

  app.get("/api/patients/:id/history", authenticateToken, (req, res) => {
    const prescriptions = db.prepare("SELECT * FROM prescriptions WHERE patient_id = ?").all(req.params.id);
    const appointments = db.prepare("SELECT * FROM appointments WHERE patient_id = ?").all(req.params.id);
    const diagnosis = db.prepare("SELECT * FROM diagnosis_logs WHERE patient_id = ?").all(req.params.id);
    res.json({ prescriptions, appointments, diagnosis });
  });

  // --- AI Routes ---
  app.post("/api/ai/diagnose", authenticateToken, authorizeRoles('doctor'), async (req: any, res) => {
    const { symptoms, patient_id } = req.body;
    const patient: any = db.prepare("SELECT * FROM patients WHERE id = ?").get(patient_id);
    
    try {
      const prompt = `As a medical assistant, analyze these symptoms for a ${patient.age} year old ${patient.gender}: ${symptoms}. 
      Provide: 1. Possible conditions, 2. Risk level (Low/Medium/High), 3. Suggested tests. 
      Format as JSON with keys: conditions (array), riskLevel (string), suggestedTests (array).`;
      
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: prompt,
        config: { responseMimeType: "application/json" }
      });

      const aiData = JSON.parse(response.text || "{}");
      
      // Log diagnosis
      const stmt = db.prepare("INSERT INTO diagnosis_logs (patient_id, doctor_id, symptoms, ai_response, risk_level) VALUES (?, ?, ?, ?, ?)");
      stmt.run(patient_id, req.user.id, symptoms, response.text, aiData.riskLevel);

      res.json(aiData);
    } catch (err) {
      res.status(500).json({ error: "AI diagnosis failed", fallback: true });
    }
  });

  app.post("/api/ai/explain-prescription", authenticateToken, async (req, res) => {
    const { medicines, instructions } = req.body;
    try {
      const prompt = `Explain this prescription to a patient in simple terms: ${JSON.stringify(medicines)}. Instructions: ${instructions}. 
      Include lifestyle recommendations and preventive advice. Keep it friendly.`;
      
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: prompt,
      });

      res.json({ explanation: response.text });
    } catch (err) {
      res.status(500).json({ error: "AI explanation failed" });
    }
  });

  // --- Analytics Routes ---
  app.get("/api/analytics/admin", authenticateToken, authorizeRoles('admin'), (req, res) => {
    const totalPatients = db.prepare("SELECT COUNT(*) as count FROM patients").get();
    const totalDoctors = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'doctor'").get();
    const appointmentsByMonth = db.prepare(`
      SELECT strftime('%m', date) as month, COUNT(*) as count 
      FROM appointments 
      GROUP BY month
    `).all();
    
    res.json({ totalPatients, totalDoctors, appointmentsByMonth });
  });

  // Serve static files from 'public' directory
  app.use(express.static("public"));

  // Fallback to index.html for SPA-like behavior if needed, 
  // but for vanilla we'll mostly use direct links
  app.get("*", (req, res) => {
    if (!req.path.startsWith("/api")) {
      res.sendFile(path.resolve("public/index.html"));
    }
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
