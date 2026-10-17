import React, { useState } from 'react';
import { Toaster, toast } from 'react-hot-toast';
import { Mail, Lock, LogIn, AlertCircle, Eye, EyeOff, CheckCircle2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  OAuthProvider,
  sendEmailVerification,
  signOut,
  sendPasswordResetEmail
} from 'firebase/auth';
import { auth } from '../services/firebase';
import { createUserProfile } from '../services/userService';

// Set language for verification emails
auth.languageCode = 'en';

const Login: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [unverifiedUser, setUnverifiedUser] = useState<any>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resetEmailSent, setResetEmailSent] = useState(false);

  React.useEffect(() => {
    let timer: NodeJS.Timeout;
    if (resendCooldown > 0) {
      timer = setInterval(() => {
        setResendCooldown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      
      // The createUserProfile function will now handle checking if the user is authorized
      await createUserProfile(
        result.user.uid, 
        result.user.displayName || 'User', 
        result.user.email || ''
      );
    } catch (err: any) {
      console.error('Google login error:', err);
      let errorMessage = err.message || 'Google sign-in failed';
      if (err.message?.includes('Missing or insufficient permissions')) {
        errorMessage = 'You are not authorized to access this system. Please contact your administrator to ensure you are pre-registered.';
      }
      setError(errorMessage);
      await signOut(auth);
    } finally {
      setLoading(false);
    }
  };

  const handleOutlookLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      const provider = new OAuthProvider('microsoft.com');
      // Force prompt for account selection
      provider.setCustomParameters({
        prompt: 'select_account'
      });
      const result = await signInWithPopup(auth, provider);
      
      await createUserProfile(
        result.user.uid, 
        result.user.displayName || 'User', 
        result.user.email || ''
      );
    } catch (err: any) {
      console.error('Outlook login error:', err);
      let errorMessage = err.message || 'Outlook sign-in failed';
      
      if (err.code === 'auth/operation-not-allowed') {
        errorMessage = 'Microsoft/Outlook login is not enabled in the Firebase Console. Please ask your administrator to enable it.';
      } else if (err.message?.includes('Missing or insufficient permissions')) {
        errorMessage = 'You are not authorized to access this system. Please contact your administrator to ensure you are pre-registered.';
      }
      setError(errorMessage);
      await signOut(auth);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const actionCodeSettings = {
      url: window.location.origin,
      handleCodeInApp: true,
    };

    try {
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      
      // Check if email is verified
      if (!userCredential.user.emailVerified) {
        setUnverifiedUser(userCredential.user);
        setError('Please verify your email address before logging in.');
        setVerificationSent(true);
        return;
      }

      // Check if user is authorized in Firestore
      await createUserProfile(userCredential.user.uid, '', userCredential.user.email || '');
      
    } catch (err: any) {
      console.error('Auth error:', err);
      let errorMessage = err.message || 'Invalid email or password';
      
      if (err.code === 'auth/operation-not-allowed') {
        errorMessage = 'Email/Password login is not enabled in the Firebase Console. Please ask your administrator to enable it.';
      } else if (err.code === 'auth/user-not-found') {
        errorMessage = 'Account not found. Please contact your administrator to be registered.';
      } else if (err.code === 'auth/invalid-credential') {
        errorMessage = 'Invalid email or password. Please try again.';
      } else if (err.code === 'auth/too-many-requests') {
        errorMessage = 'Too many failed attempts. Please try again later.';
      } else if (err.message?.includes('Missing or insufficient permissions')) {
        errorMessage = 'You are not authorized to access this system. Please contact your administrator to ensure you are pre-registered.';
      }
      
      setError(errorMessage);
      await signOut(auth);
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!unverifiedUser || resendCooldown > 0) return;
    setLoading(true);
    
    const actionCodeSettings = {
      url: window.location.origin,
      handleCodeInApp: true,
    };

    try {
      await sendEmailVerification(unverifiedUser, actionCodeSettings);
      toast.success('Verification email resent!');
      setError('Verification email resent. Please check your inbox.');
      setResendCooldown(60); // 60 seconds cooldown
    } catch (err: any) {
      console.error('Error resending verification email:', err);
      if (err.code === 'auth/too-many-requests') {
        setError('Too many requests. Please wait a minute before trying again.');
        setResendCooldown(60);
      } else {
        setError(err.message || 'Failed to resend verification email');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCancelVerification = async () => {
    await signOut(auth);
    setUnverifiedUser(null);
    setVerificationSent(false);
    setError(null);
  };

  const handleForgotPassword = async () => {
    if (!email) {
      setError('Please enter your email address first.');
      return;
    }
    
    setLoading(true);
    setError(null);
    try {
      await sendPasswordResetEmail(auth, email, {
        url: window.location.origin,
      });
      setResetEmailSent(true);
      toast.success('Password reset email sent!');
      setError('Password reset link sent to your email. Please check your inbox.');
    } catch (err: any) {
      console.error('Password reset error:', err);
      if (err.code === 'auth/user-not-found') {
        setError('No account found with this email. If you were recently pre-registered, please contact your administrator to ensure your authentication account is active.');
      } else {
        setError(err.message || 'Failed to send password reset email');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-screen overflow-hidden flex items-center justify-center bg-[#F3F4F6] font-sans p-4">
      {/* Login Form */}
      <div className="flex items-center justify-center relative w-full overflow-hidden">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4 }}
          className="w-full max-w-[420px] flex flex-col items-center"
        >
          <div className="text-center mb-4">
            <img 
              src="https://glowpetroleum.com/wp-content/uploads/2023/04/Glow-Logo-1-scaled.jpg" 
              alt="Glow Logo" 
              className="h-[100px] w-auto rounded-xl bg-white p-1 mb-3 shadow-md mx-auto"
            />
            <p className="text-[#8f8f8f] text-[10px] mt-0.5 uppercase tracking-[0.3em] font-black">Asset Management Portal</p>
          </div>

          <div 
            className="bg-white rounded-[24px] shadow-[0_20px_50px_rgba(0,0,0,0.1)] overflow-hidden border border-gray-100 w-full"
            style={{ 
              maxWidth: '380px', 
            }}
          >
            {/* Top Accent Bar */}
            <div className="bg-[#EF1C25] h-2 w-full"></div>

            <div className="p-6">
              <div className="mb-4 text-center">
                <h2 className="text-xl font-bold text-gray-900">Welcome Back</h2>
                <p className="text-gray-500 text-xs mt-0.5">Please enter your details to sign in.</p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-[#6B7280] uppercase tracking-wider ml-1">Email Address</label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="input-field pl-10 !h-11 text-sm"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-[#6B7280] uppercase tracking-wider ml-1">Password</label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="input-field pl-10 pr-10 !h-11 text-sm"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between px-0.5">
                  <label className="flex items-center gap-1.5 cursor-pointer group">
                    <div 
                      onClick={() => setRememberMe(!rememberMe)}
                      className={`w-4 h-4 rounded border transition-all flex items-center justify-center ${
                        rememberMe ? 'bg-[#EF1C25] border-[#EF1C25]' : 'bg-white border-gray-300 group-hover:border-gray-400'
                      }`}
                    >
                      {rememberMe && <CheckCircle2 size={12} className="text-white" />}
                    </div>
                    <span className="text-[12px] text-[#6B7280] font-medium select-none">Remember me</span>
                  </label>
                  <button 
                    type="button" 
                    onClick={handleForgotPassword}
                    className="text-[12px] text-[#1E3A8A] font-semibold hover:underline"
                  >
                    Forgot Password?
                  </button>
                </div>

                {error && (
                  <motion.div 
                     initial={{ opacity: 0, y: -5 }}
                     animate={{ opacity: 1, y: 0 }}
                     className={`flex flex-col gap-1.5 text-[12px] p-3 rounded-xl border ${
                       verificationSent ? 'bg-blue-50 text-blue-700 border-blue-100' : 'bg-red-50 text-red-700 border-red-100'
                     }`}
                  >
                    <div className="flex items-center gap-2">
                      <AlertCircle size={14} />
                      <span className="font-semibold">{error}</span>
                    </div>
                    {verificationSent && (
                      <div className="flex gap-3 mt-0.5">
                        <button 
                          type="button"
                          onClick={handleResendVerification}
                          disabled={resendCooldown > 0}
                          className={`font-bold underline text-left ${resendCooldown > 0 ? 'opacity-50 cursor-not-allowed' : ''}`}
                        >
                          {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Email'}
                        </button>
                        <button 
                          type="button"
                          onClick={handleCancelVerification}
                          className="font-bold underline text-left opacity-70"
                        >
                          Back to Login
                        </button>
                      </div>
                    )}
                  </motion.div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-primary w-full h-11 text-base active:scale-[0.98] transition-all"
                >
                  {loading ? (
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                      <span>Processing...</span>
                    </div>
                  ) : (
                    <>
                      <span>LOGIN</span>
                      <LogIn size={18} />
                    </>
                  )}
                </button>

                <div className="relative my-3">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-[#E5E7EB]"></div>
                  </div>
                  <div className="relative flex justify-center text-[9px] uppercase tracking-[0.2em] font-bold">
                    <span className="bg-white px-3 text-[#6B7280]">Or continue with</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={loading}
                    className="btn-secondary h-10 text-[11px] font-bold"
                  >
                    <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" className="w-4 h-4" />
                    GOOGLE
                  </button>
                  <button
                    type="button"
                    onClick={handleOutlookLogin}
                    disabled={loading}
                    className="btn-secondary h-10 text-[11px] font-bold"
                  >
                    <img src="https://upload.wikimedia.org/wikipedia/commons/4/44/Microsoft_logo.svg" alt="Outlook" className="w-4 h-4" />
                    OUTLOOK
                  </button>
                </div>
              </form>

              <div className="mt-6 text-center">
                <p className="text-[10px] font-bold text-[#6B7280] uppercase tracking-[0.1em] leading-relaxed">
                  Access restricted to authorized personnel only. 
                  <br />
                  Contact IT Support for registration.
                </p>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
};

export default Login;
