# MediSmart AI - Clinic Management SaaS

An AI-powered clinic management system with smart diagnosis, appointment tracking, and automated prescriptions.

## Prerequisites

Before running the application, ensure you have the following installed on your system:
- [Node.js](https://nodejs.org/) (v18 or higher)
- [npm](https://www.npmjs.com/) (comes with Node.js)

## Getting Started

Follow these steps to set up and run the project locally:

### 1. Install Dependencies
Open your terminal in the project root directory and run:
```bash
npm install
```

### 2. Configure Environment Variables
Create a `.env` file in the root directory and add your Gemini API key:
```env
GEMINI_API_KEY=your_gemini_api_key_here
JWT_SECRET=your_jwt_secret_here
```
*Note: You can get a Gemini API key for free from [Google AI Studio](https://aistudio.google.com/).*

### 3. Run the Application
Start the development server (which runs both the Express backend and the Vite frontend):
```bash
npm run dev
```

The application will be available at `http://localhost:3000`.

## Default Accounts

You can use these pre-configured accounts to explore the different roles:

| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@medismart.ai` | `admin123` |
| **Doctor** | `doctor@medismart.ai` | `doctor123` |
| **Receptionist** | `reception@medismart.ai` | `reception123` |
| **Patient** | `patient@medismart.ai` | `patient123` |

## Project Structure

- `server.ts`: Express server entry point with Vite middleware.
- `src/db.ts`: SQLite database initialization and sample data.
- `src/App.tsx`: Main React application with routing.
- `src/pages/`: Individual dashboard pages for each role.
- `src/components/`: Reusable UI components and layouts.
- `src/context/`: Authentication state management.

## Tech Stack
- **MERN-ish:** Node.js, Express, React, SQLite (via better-sqlite3).
- **Styling:** Tailwind CSS 4.
- **AI:** Google Gemini API.
- **Charts:** Recharts.
- **PDFs:** jsPDF.
