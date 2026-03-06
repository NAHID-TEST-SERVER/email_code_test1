import express from "express";
import { createServer as createViteServer } from "vite";
import { Resend } from "resend";
import bcrypt from "bcryptjs";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(cors());

// In-memory store for OTPs
// In production, use Redis or a database
interface OTPData {
  hash: string;
  expiry: number;
  attempts: number;
  lastResend: number;
  lockedUntil: number;
}
const otpStore: Record<string, OTPData> = {};

// Resend client
const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

// API Routes
app.post("/api/otp/send", async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: "Email is required" });

  const now = Date.now();
  const userData = otpStore[email];

  // Check if locked
  if (userData && userData.lockedUntil > now) {
    const remaining = Math.ceil((userData.lockedUntil - now) / 60000);
    return res.status(403).json({ error: `Account locked. Try again in ${remaining} minutes.` });
  }

  // Rate limit resend (60s)
  if (userData && now - userData.lastResend < 60000) {
    const remaining = Math.ceil((60000 - (now - userData.lastResend)) / 1000);
    return res.status(429).json({ error: `Please wait ${remaining} seconds before resending.` });
  }

  // Generate 6-digit OTP
  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const hash = await bcrypt.hash(otp, 10);
  const expiry = now + 2 * 60 * 1000; // 2 minutes

  try {
    // In a real scenario, you'd send the actual email
    // For this environment, we'll log it and simulate success if credentials are missing or fail
    let emailSent = false;
    if (resend) {
      try {
        const { data, error } = await resend.emails.send({
          from: "Auth Portal <onboarding@resend.dev>",
          to: [email],
          subject: "Your Verification Code",
          html: `<b>Your 6-digit verification code is: <span style="font-size: 24px; letter-spacing: 4px;">${otp}</span></b><p>It expires in 2 minutes.</p>`,
        });

        if (error) {
          console.error("Resend Error:", error);
          throw new Error(error.message);
        }
        
        if (data) emailSent = true;
      } catch (mailError: any) {
        console.error("Mail Send Error:", mailError.message);
        return res.status(500).json({ 
          error: "Email Delivery Failed", 
          details: mailError.message || "Failed to send email via Resend."
        });
      }
    }

    if (!emailSent) {
      console.log(`[SIMULATION MODE] OTP for ${email}: ${otp}`);
    }

    otpStore[email] = {
      hash,
      expiry,
      attempts: 0,
      lastResend: now,
      lockedUntil: userData?.lockedUntil || 0,
    };

    res.json({ 
      message: emailSent ? "OTP sent successfully" : "OTP generated (Simulation Mode)",
      simulation: !emailSent
    });
  } catch (error: any) {
    console.error("Email error:", error);
    res.status(500).json({ error: "Failed to send email", details: error.message });
  }
});

app.post("/api/otp/verify", async (req, res) => {
  const { email, otp } = req.body;
  if (!email || !otp) return res.status(400).json({ error: "Email and OTP are required" });

  const userData = otpStore[email];
  if (!userData) return res.status(404).json({ error: "No OTP found for this email" });

  const now = Date.now();

  // Check if locked
  if (userData.lockedUntil > now) {
    const remaining = Math.ceil((userData.lockedUntil - now) / 60000);
    return res.status(403).json({ error: `Account locked. Try again in ${remaining} minutes.` });
  }

  // Check expiry
  if (now > userData.expiry) {
    return res.status(400).json({ error: "OTP expired" });
  }

  // Verify OTP
  const isValid = await bcrypt.compare(otp, userData.hash);
  if (!isValid) {
    userData.attempts += 1;
    if (userData.attempts >= 5) {
      userData.lockedUntil = now + 10 * 60 * 1000; // 10 minutes lock
      return res.status(403).json({ error: "Too many attempts. Account locked for 10 minutes." });
    }
    return res.status(400).json({ error: `Invalid OTP. ${5 - userData.attempts} attempts remaining.` });
  }

  // Success
  delete otpStore[email];
  res.json({ message: "Verified", success: true });
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
