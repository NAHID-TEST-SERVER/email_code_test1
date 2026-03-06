import { useState, useEffect, useRef } from 'react';
import { 
  signInWithPopup, 
  signOut, 
  onAuthStateChanged, 
  User,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification
} from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import { motion, AnimatePresence } from 'motion/react';
import { 
  LogIn, 
  LogOut, 
  User as UserIcon, 
  Mail, 
  ShieldCheck,
  Loader2,
  LayoutDashboard,
  Phone,
  ArrowRight,
  ChevronLeft,
  CheckCircle2,
  Lock,
  UserPlus,
  KeyRound
} from 'lucide-react';

type AuthMethod = 'google' | 'phone' | 'email';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authMethod, setAuthMethod] = useState<AuthMethod | null>(null);
  
  // Phone Auth States
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [verificationId, setVerificationId] = useState<ConfirmationResult | null>(null);
  const [recaptchaVerifier, setRecaptchaVerifier] = useState<RecaptchaVerifier | null>(null);

  // Email Auth States
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [showSetupGuide, setShowSetupGuide] = useState(false);

  // Custom Email OTP States
  const [isEmailOtpSent, setIsEmailOtpSent] = useState(false);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [emailOtp, setEmailOtp] = useState('');
  const [resendTimer, setResendTimer] = useState(0);
  const [otpStatus, setOtpStatus] = useState<'idle' | 'sending' | 'verified' | 'invalid' | 'expired'>('idle');

  useEffect(() => {
    let interval: any;
    if (resendTimer > 0) {
      interval = setInterval(() => {
        setResendTimer((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [resendTimer]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const initRecaptcha = () => {
    if (recaptchaVerifier) return recaptchaVerifier;
    
    try {
      const verifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
        size: 'invisible',
        callback: () => {
          console.log('reCAPTCHA solved automatically');
        },
        'expired-callback': () => {
          setError('reCAPTCHA expired. Please try again.');
        }
      });
      setRecaptchaVerifier(verifier);
      return verifier;
    } catch (err) {
      console.error("RecaptchaVerifier init error:", err);
      return null;
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      console.error("Login Error:", err);
      setError(err.message || "Failed to sign in with Google.");
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async () => {
    if (!phoneNumber.startsWith('+')) {
      setError("Please enter phone in E.164 format (e.g., +8801XXXXXXXXX)");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      // reCAPTCHA Enterprise Execute (as requested)
      if ((window as any).grecaptcha?.enterprise) {
        await (window as any).grecaptcha.enterprise.ready(async () => {
          await (window as any).grecaptcha.enterprise.execute('6LfxNIEsAAAAADwFyOl2ZEOoBlPQjI1RTzsvCZze', {action: 'LOGIN'});
        });
      }

      const verifier = initRecaptcha();
      if (!verifier) {
        throw new Error("Failed to initialize reCAPTCHA verifier.");
      }
      const confirmation = await signInWithPhoneNumber(auth, phoneNumber, verifier);
      setVerificationId(confirmation);
    } catch (err: any) {
      console.error("Send OTP Error:", err);
      setError(err.message || "Failed to send OTP.");
      // Reset recaptcha if it fails
      if (recaptchaVerifier) {
        recaptchaVerifier.clear();
        setRecaptchaVerifier(null);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!verificationId) return;
    if (otpCode.length < 6) {
      setError("Please enter the 6-digit code.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      await verificationId.confirm(otpCode);
    } catch (err: any) {
      console.error("Verify OTP Error:", err);
      setError(err.message || "Invalid OTP code.");
    } finally {
      setLoading(false);
    }
  };

  const handleSendEmailOtp = async () => {
    if (!email) return;
    setLoading(true);
    setError(null);
    setOtpStatus('sending');
    try {
      const response = await fetch('/api/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.details || data.error || "Failed to send OTP");
      
      setIsEmailOtpSent(true);
      setOtpStatus('idle');
      setResendTimer(60);
      setSuccessMessage(data.simulation ? "OTP generated (Simulation Mode - Check Server Console)" : "OTP sent to your email!");
    } catch (err: any) {
      setError(err.message);
      setOtpStatus('idle');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEmailOtp = async () => {
    if (!emailOtp) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp: emailOtp }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (data.error.includes("expired")) setOtpStatus('expired');
        else setOtpStatus('invalid');
        throw new Error(data.error || "Invalid OTP");
      }
      
      setIsEmailVerified(true);
      setOtpStatus('verified');
      setSuccessMessage("Email verified successfully!");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async () => {
    setLoading(true);
    setError(null);
    setSuccessMessage(null);
    try {
      if (isForgotPassword) {
        await sendPasswordResetEmail(auth, email);
        setSuccessMessage("Password reset email sent! Check your inbox.");
        setIsForgotPassword(false);
      } else if (isSignUp) {
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        await sendEmailVerification(userCredential.user);
        setSuccessMessage("Account created! Please verify your email (check your inbox).");
        setIsSignUp(false);
      } else {
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        if (!userCredential.user.emailVerified) {
          setError("Please verify your email before logging in. Check your inbox.");
          await signOut(auth);
        }
      }
    } catch (err: any) {
      console.error("Email Auth Error:", err);
      let msg = "An error occurred.";
      if (err.code === 'auth/user-not-found') msg = "No user found with this email.";
      else if (err.code === 'auth/wrong-password') msg = "Incorrect password.";
      else if (err.code === 'auth/email-already-in-use') msg = "Email already in use.";
      else if (err.code === 'auth/weak-password') msg = "Password is too weak.";
      else if (err.code === 'auth/invalid-email') msg = "Invalid email address.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    setLoading(true);
    try {
      await signOut(auth);
      setVerificationId(null);
      setPhoneNumber('');
      setOtpCode('');
      setAuthMethod(null);
      setIsEmailOtpSent(false);
      setIsEmailVerified(false);
      setEmailOtp('');
      setOtpStatus('idle');
    } catch (err: any) {
      console.error("Logout Error:", err);
      setError("Failed to sign out.");
    } finally {
      setLoading(false);
    }
  };

  if (loading && !user) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="flex flex-col items-center gap-4"
        >
          <Loader2 className="w-8 h-8 text-emerald-500 animate-spin" />
          <p className="text-zinc-400 font-mono text-sm tracking-widest uppercase">Initializing Auth...</p>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-sans selection:bg-emerald-500/30">
      {/* Stable reCAPTCHA container */}
      <div id="recaptcha-container" className="opacity-0 pointer-events-none absolute"></div>
      
      <AnimatePresence mode="wait">
        {!user ? (
          <motion.div
            key="login"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="min-h-screen flex items-center justify-center p-6"
          >
            <div className="w-full max-w-md">
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 shadow-2xl relative overflow-hidden">
                <div className="absolute -top-24 -right-24 w-48 h-48 bg-emerald-500/10 blur-3xl rounded-full" />
                
                <div className="relative z-10">
                  {!authMethod ? (
                    <>
                      <div className="flex justify-center mb-8">
                        <div className="w-16 h-16 bg-emerald-500/10 rounded-2xl flex items-center justify-center border border-emerald-500/20">
                          <ShieldCheck className="w-8 h-8 text-emerald-500" />
                        </div>
                      </div>
                      <h1 className="text-3xl font-bold text-center mb-2 tracking-tight">Welcome</h1>
                      <p className="text-zinc-400 text-center mb-8">Choose your preferred sign-in method</p>

                      <div className="space-y-4">
                        <button
                          onClick={() => setAuthMethod('google')}
                          className="w-full flex items-center justify-center gap-3 bg-white text-zinc-950 font-semibold py-4 px-6 rounded-xl hover:bg-zinc-200 transition-all active:scale-[0.98]"
                        >
                          <svg className="w-5 h-5" viewBox="0 0 24 24">
                            <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                            <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                            <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
                            <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 12-4.53z" />
                          </svg>
                          Continue with Google
                        </button>

                        <button
                          onClick={() => setAuthMethod('phone')}
                          className="w-full flex items-center justify-center gap-3 bg-zinc-800 text-white font-semibold py-4 px-6 rounded-xl hover:bg-zinc-700 transition-all active:scale-[0.98]"
                        >
                          <Phone className="w-5 h-5" />
                          Continue with Phone
                        </button>

                        <button
                          onClick={() => setAuthMethod('email')}
                          className="w-full flex items-center justify-center gap-3 bg-zinc-800 text-white font-semibold py-4 px-6 rounded-xl hover:bg-zinc-700 transition-all active:scale-[0.98]"
                        >
                          <Mail className="w-5 h-5" />
                          Continue with Email
                        </button>
                      </div>
                    </>
                  ) : authMethod === 'google' ? (
                    <div className="space-y-6">
                      <button onClick={() => setAuthMethod(null)} className="text-zinc-500 hover:text-zinc-300 flex items-center gap-1 text-sm transition-colors">
                        <ChevronLeft className="w-4 h-4" /> Back
                      </button>
                      <h2 className="text-2xl font-bold tracking-tight">Google Sign-In</h2>
                      <p className="text-zinc-400 text-sm">You will be redirected to Google for authentication.</p>
                      
                      {error && (
                        <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm">
                          {error}
                        </div>
                      )}

                      <button
                        onClick={handleGoogleLogin}
                        disabled={loading}
                        className="w-full bg-white text-zinc-950 font-semibold py-4 px-6 rounded-xl hover:bg-zinc-200 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Sign in with Google"}
                      </button>
                    </div>
                  ) : authMethod === 'email' ? (
                    <div className="space-y-6">
                      <button 
                        onClick={() => { 
                          setAuthMethod(null); 
                          setError(null); 
                          setSuccessMessage(null);
                          setIsSignUp(false);
                          setIsForgotPassword(false);
                          setIsEmailOtpSent(false);
                          setIsEmailVerified(false);
                          setEmailOtp('');
                          setOtpStatus('idle');
                        }} 
                        className="text-zinc-500 hover:text-zinc-300 flex items-center gap-1 text-sm transition-colors"
                      >
                        <ChevronLeft className="w-4 h-4" /> Back
                      </button>

                      <div className="flex items-center gap-3 mb-2">
                        <div className="w-10 h-10 bg-emerald-500/10 rounded-xl flex items-center justify-center border border-emerald-500/20">
                          {isForgotPassword ? <KeyRound className="w-5 h-5 text-emerald-500" /> : isSignUp ? <UserPlus className="w-5 h-5 text-emerald-500" /> : <Mail className="w-5 h-5 text-emerald-500" />}
                        </div>
                        <h2 className="text-2xl font-bold tracking-tight">
                          {isForgotPassword ? "Reset Password" : isSignUp ? "Create Account" : "Email Sign-In"}
                        </h2>
                      </div>

                      <p className="text-zinc-400 text-sm">
                        {isForgotPassword ? "Enter your email to receive a reset link." : isSignUp ? "Join us by creating a new account." : "Sign in with your email and password."}
                      </p>

                      {error && (
                        <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm flex flex-col gap-2">
                          <div className="flex items-start gap-2">
                            <ShieldCheck className="w-4 h-4 mt-0.5 flex-shrink-0" />
                            <span>{error}</span>
                          </div>
                          {error.includes("Delivery Failed") && (
                            <button 
                              onClick={() => setShowSetupGuide(true)}
                              className="text-xs font-bold text-emerald-500 hover:underline text-left"
                            >
                              How to fix this? (Resend API Setup Guide)
                            </button>
                          )}
                        </div>
                      )}

                      <AnimatePresence>
                        {showSetupGuide && (
                          <motion.div 
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="p-4 bg-zinc-800 border border-zinc-700 rounded-xl text-xs text-zinc-300 space-y-2 overflow-hidden"
                          >
                            <p className="font-bold text-emerald-500">To fix Email Delivery:</p>
                            <ol className="list-decimal pl-4 space-y-1">
                              <li>Set your RESEND_API_KEY in the environment variables.</li>
                              <li>If using a free Resend account, you can only send to your own email address.</li>
                              <li>Ensure the sender email is verified in your Resend dashboard.</li>
                            </ol>
                            <button onClick={() => setShowSetupGuide(false)} className="text-emerald-500 font-bold">Close Guide</button>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {successMessage && (
                        <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-400 text-sm flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4" />
                          {successMessage}
                        </div>
                      )}

                      <div className="space-y-4">
                        <div>
                          <label className="block text-xs font-mono uppercase tracking-widest text-zinc-500 mb-2">Email Address</label>
                          <div className="relative flex gap-2">
                            <div className="relative flex-1">
                              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                              <input 
                                type="email"
                                placeholder="name@example.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                disabled={isEmailOtpSent || isEmailVerified}
                                className="w-full bg-zinc-800 border border-zinc-700 rounded-xl py-4 pl-12 pr-4 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50 transition-all disabled:opacity-50"
                              />
                            </div>
                            {!isEmailOtpSent && !isEmailVerified && !isForgotPassword && (
                              <button
                                onClick={handleSendEmailOtp}
                                disabled={loading || !email}
                                className="bg-emerald-500 text-zinc-950 font-bold px-4 rounded-xl hover:bg-emerald-400 disabled:opacity-50 transition-all whitespace-nowrap"
                              >
                                {otpStatus === 'sending' ? <Loader2 className="w-5 h-5 animate-spin" /> : "Send OTP"}
                              </button>
                            )}
                          </div>
                        </div>

                        {isEmailOtpSent && !isEmailVerified && !isForgotPassword && (
                          <motion.div 
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            className="space-y-4"
                          >
                            <div>
                              <div className="flex justify-between items-center mb-2">
                                <label className="block text-xs font-mono uppercase tracking-widest text-zinc-500">6-Digit OTP</label>
                                {resendTimer > 0 ? (
                                  <span className="text-[10px] text-zinc-500 font-mono">Resend in {resendTimer}s</span>
                                ) : (
                                  <button onClick={handleSendEmailOtp} className="text-[10px] text-emerald-500 font-mono hover:underline">Resend OTP</button>
                                )}
                              </div>
                              <div className="relative flex gap-2">
                                <input 
                                  type="text"
                                  placeholder="000000"
                                  maxLength={6}
                                  value={emailOtp}
                                  onChange={(e) => setEmailOtp(e.target.value)}
                                  className="w-full bg-zinc-800 border border-zinc-700 rounded-xl py-4 px-4 text-white text-center text-xl tracking-[0.5em] focus:outline-none focus:ring-2 focus:ring-emerald-500/50 transition-all"
                                />
                                <button
                                  onClick={handleVerifyEmailOtp}
                                  disabled={loading || emailOtp.length < 6}
                                  className="bg-emerald-500 text-zinc-950 font-bold px-4 rounded-xl hover:bg-emerald-400 disabled:opacity-50 transition-all"
                                >
                                  Verify
                                </button>
                              </div>
                              <div className="mt-1 flex items-center gap-1">
                                {otpStatus === 'verified' && <span className="text-[10px] text-emerald-500 flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> Verified</span>}
                                {otpStatus === 'invalid' && <span className="text-[10px] text-red-500 flex items-center gap-1">Invalid OTP</span>}
                                {otpStatus === 'expired' && <span className="text-[10px] text-amber-500 flex items-center gap-1">Expired</span>}
                              </div>
                            </div>
                          </motion.div>
                        )}

                        {!isForgotPassword && (
                          <motion.div
                            animate={{ opacity: isEmailVerified ? 1 : 0.3 }}
                          >
                            <label className="block text-xs font-mono uppercase tracking-widest text-zinc-500 mb-2">Password</label>
                            <div className="relative">
                              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                              <input 
                                type="password"
                                placeholder="••••••••"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                disabled={!isEmailVerified}
                                className="w-full bg-zinc-800 border border-zinc-700 rounded-xl py-4 pl-12 pr-4 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50 transition-all disabled:cursor-not-allowed"
                              />
                            </div>
                          </motion.div>
                        )}

                        <button
                          onClick={handleEmailAuth}
                          disabled={loading || !email || (!isForgotPassword && (!password || !isEmailVerified))}
                          className="w-full bg-emerald-500 text-zinc-950 font-semibold py-4 px-6 rounded-xl hover:bg-emerald-400 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                          {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : (
                            <>
                              {isForgotPassword ? "Send Reset Link" : isSignUp ? "Sign Up" : "Sign In"}
                              <ArrowRight className="w-4 h-4" />
                            </>
                          )}
                        </button>

                        <div className="flex flex-col gap-2 pt-2">
                          {!isForgotPassword && (
                            <button 
                              onClick={() => { setIsSignUp(!isSignUp); setError(null); setSuccessMessage(null); }}
                              className="text-sm text-zinc-400 hover:text-emerald-500 transition-colors"
                            >
                              {isSignUp ? "Already have an account? Sign In" : "Don't have an account? Sign Up"}
                            </button>
                          )}
                          
                          <button 
                            onClick={() => { setIsForgotPassword(!isForgotPassword); setIsSignUp(false); setError(null); setSuccessMessage(null); }}
                            className="text-sm text-zinc-400 hover:text-emerald-500 transition-colors"
                          >
                            {isForgotPassword ? "Back to Login" : "Forgot your password?"}
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-6">
                      <button onClick={() => { setAuthMethod(null); setVerificationId(null); setError(null); }} className="text-zinc-500 hover:text-zinc-300 flex items-center gap-1 text-sm transition-colors">
                        <ChevronLeft className="w-4 h-4" /> Back
                      </button>
                      
                      <h2 className="text-2xl font-bold tracking-tight">Phone Authentication</h2>
                      <p className="text-zinc-400 text-sm">Enter your phone number to receive a verification code.</p>

                      {error && (
                        <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm">
                          {error}
                        </div>
                      )}

                      {!verificationId ? (
                        <div className="space-y-4">
                          <div>
                            <label className="block text-xs font-mono uppercase tracking-widest text-zinc-500 mb-2">Phone Number</label>
                            <input 
                              type="tel"
                              placeholder="+8801XXXXXXXXX"
                              value={phoneNumber}
                              onChange={(e) => setPhoneNumber(e.target.value)}
                              className="w-full bg-zinc-800 border border-zinc-700 rounded-xl py-4 px-4 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50 transition-all"
                            />
                          </div>
                          
                          {/* reCAPTCHA container moved to top level for stability */}

                          <button
                            onClick={handleSendOtp}
                            disabled={loading || !phoneNumber}
                            className="w-full bg-emerald-500 text-zinc-950 font-semibold py-4 px-6 rounded-xl hover:bg-emerald-400 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                          >
                            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <>Send OTP <ArrowRight className="w-4 h-4" /></>}
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div>
                            <label className="block text-xs font-mono uppercase tracking-widest text-zinc-500 mb-2">Verification Code</label>
                            <input 
                              type="text"
                              placeholder="6-digit code"
                              maxLength={6}
                              value={otpCode}
                              onChange={(e) => {
                                setOtpCode(e.target.value);
                                if (error) setError(null);
                              }}
                              className="w-full bg-zinc-800 border border-zinc-700 rounded-xl py-4 px-4 text-white text-center text-2xl tracking-[0.5em] focus:outline-none focus:ring-2 focus:ring-emerald-500/50 transition-all"
                            />
                          </div>

                          <button
                            onClick={handleVerifyOtp}
                            disabled={loading || otpCode.length < 6}
                            className="w-full bg-emerald-500 text-zinc-950 font-semibold py-4 px-6 rounded-xl hover:bg-emerald-400 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                          >
                            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <>Verify & Sign In <CheckCircle2 className="w-4 h-4" /></>}
                          </button>
                          
                          <button 
                            onClick={() => setVerificationId(null)}
                            className="w-full text-zinc-500 text-sm hover:text-zinc-300 transition-colors"
                          >
                            Resend code or change number
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mt-8 pt-8 border-t border-zinc-800 flex items-center justify-center gap-6">
                    <div className="flex flex-col items-center gap-1 opacity-40">
                      <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center">
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                      <span className="text-[10px] uppercase tracking-widest font-mono">Secure</span>
                    </div>
                    <div className="flex flex-col items-center gap-1 opacity-40">
                      <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center">
                        <LogIn className="w-4 h-4" />
                      </div>
                      <span className="text-[10px] uppercase tracking-widest font-mono">Fast</span>
                    </div>
                  </div>
                </div>
              </div>
              <p className="mt-8 text-center text-zinc-500 text-sm">
                By signing in, you agree to our Terms of Service and Privacy Policy.
              </p>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="dashboard"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="min-h-screen flex flex-col"
          >
            {/* Navigation */}
            <nav className="border-b border-zinc-800 bg-zinc-900/50 backdrop-blur-xl sticky top-0 z-50">
              <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center">
                    <LayoutDashboard className="w-5 h-5 text-zinc-950" />
                  </div>
                  <span className="font-bold tracking-tight">Portal</span>
                </div>

                <div className="flex items-center gap-4">
                  <div className="hidden sm:flex flex-col items-end mr-2">
                    <span className="text-sm font-medium">{user.displayName || user.phoneNumber}</span>
                    <span className="text-[10px] text-zinc-500 font-mono uppercase tracking-wider">Member</span>
                  </div>
                  <button
                    onClick={handleLogout}
                    className="p-2 hover:bg-zinc-800 rounded-lg transition-colors text-zinc-400 hover:text-red-400"
                    title="Sign Out"
                  >
                    <LogOut className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </nav>

            {/* Main Content */}
            <main className="flex-1 max-w-7xl mx-auto w-full p-6 lg:p-12">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Profile Card */}
                <div className="lg:col-span-1">
                  <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 sticky top-24">
                    <div className="flex flex-col items-center text-center">
                      <div className="relative mb-6">
                        <img 
                          src={user.photoURL || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user.uid}`} 
                          alt={user.displayName || 'User'} 
                          className="w-24 h-24 rounded-full border-4 border-zinc-800 shadow-xl"
                          referrerPolicy="no-referrer"
                        />
                        <div className="absolute bottom-0 right-0 w-6 h-6 bg-emerald-500 border-4 border-zinc-900 rounded-full" />
                      </div>
                      
                      <h2 className="text-xl font-bold mb-1">{user.displayName || 'Phone User'}</h2>
                      <p className="text-zinc-400 text-sm mb-6 flex items-center gap-2">
                        {user.email ? <Mail className="w-3 h-3" /> : <Phone className="w-3 h-3" />}
                        {user.email || user.phoneNumber}
                      </p>

                      <div className="w-full space-y-3">
                        <div className="p-4 bg-zinc-800/50 rounded-xl border border-zinc-700/50 text-left">
                          <span className="text-[10px] text-zinc-500 uppercase tracking-widest font-mono block mb-1">Account ID</span>
                          <span className="text-xs font-mono truncate block">{user.uid}</span>
                        </div>
                        <div className="p-4 bg-zinc-800/50 rounded-xl border border-zinc-700/50 text-left">
                          <span className="text-[10px] text-zinc-500 uppercase tracking-widest font-mono block mb-1">Last Login</span>
                          <span className="text-xs font-mono block">{new Date(user.metadata.lastSignInTime || '').toLocaleDateString()}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Dashboard Content */}
                <div className="lg:col-span-2 space-y-8">
                  <header>
                    <h1 className="text-4xl font-bold tracking-tight mb-2">Welcome back!</h1>
                    <p className="text-zinc-400">Here's what's happening with your account today.</p>
                    
                    {user.email && !user.emailVerified && (
                      <div className="mt-4 p-4 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-center gap-3 text-amber-500">
                        <ShieldCheck className="w-5 h-5 flex-shrink-0" />
                        <div className="text-sm">
                          <p className="font-semibold">Email not verified</p>
                          <p className="opacity-80">Please check your inbox and click the verification link to secure your account.</p>
                        </div>
                      </div>
                    )}
                  </header>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[
                      { label: 'Security Status', value: 'Active', icon: ShieldCheck, color: 'text-emerald-500' },
                      { label: 'Profile Completion', value: user.displayName ? '100%' : '40%', icon: UserIcon, color: 'text-blue-500' },
                    ].map((stat, i) => (
                      <div key={i} className="bg-zinc-900 border border-zinc-800 p-6 rounded-2xl flex items-center gap-4">
                        <div className={`w-12 h-12 rounded-xl bg-zinc-800 flex items-center justify-center ${stat.color}`}>
                          <stat.icon className="w-6 h-6" />
                        </div>
                        <div>
                          <p className="text-zinc-500 text-xs uppercase tracking-widest font-mono">{stat.label}</p>
                          <p className="text-xl font-bold">{stat.value}</p>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
                    <div className="p-6 border-b border-zinc-800 flex items-center justify-between">
                      <h3 className="font-bold">Recent Activity</h3>
                      <button className="text-xs text-emerald-500 font-medium hover:underline">View All</button>
                    </div>
                    <div className="divide-y divide-zinc-800">
                      {[
                        { event: 'Successful Login', time: 'Just now', type: 'auth' },
                        { event: 'Session Started', time: '1 minute ago', type: 'session' },
                        { event: 'Security Check', time: '5 minutes ago', type: 'security' },
                      ].map((item, i) => (
                        <div key={i} className="p-6 flex items-center justify-between hover:bg-zinc-800/30 transition-colors">
                          <div className="flex items-center gap-4">
                            <div className="w-2 h-2 rounded-full bg-emerald-500" />
                            <span className="text-sm font-medium">{item.event}</span>
                          </div>
                          <span className="text-xs text-zinc-500 font-mono">{item.time}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </main>

            <footer className="border-t border-zinc-800 p-8 mt-auto">
              <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-4 text-zinc-500 text-sm">
                <p>© 2026 Firebase Auth Portal. All rights reserved.</p>
                <div className="flex gap-8">
                  <a href="#" className="hover:text-zinc-300 transition-colors">Privacy</a>
                  <a href="#" className="hover:text-zinc-300 transition-colors">Terms</a>
                  <a href="#" className="hover:text-zinc-300 transition-colors">Support</a>
                </div>
              </div>
            </footer>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
