import React, { useState, useEffect } from 'react';
import { X, User, Lock, Eye, EyeOff, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { UserProfile } from '../types';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile | null;
  onSave: (name: string, password?: string) => Promise<void>;
}

const ProfileModal: React.FC<ProfileModalProps> = ({ isOpen, onClose, userProfile, onSave }) => {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswordFields, setShowPasswordFields] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (userProfile) {
      setName(userProfile.name || '');
    }
    // Reset states on toggle
    if (isOpen) {
      setPassword('');
      setConfirmPassword('');
      setShowPasswordFields(false);
      setShowPassword(false);
    }
  }, [userProfile, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    if (showPasswordFields) {
      if (!password) return;
      if (password !== confirmPassword) return;
      if (password.length < 6) return;
    }

    setIsSaving(true);
    try {
      await onSave(name, showPasswordFields ? password : undefined);
      onClose();
    } catch (error) {
      // Error handled in parent
    } finally {
      setIsSaving(false);
    }
  };

  const isPasswordValid = !showPasswordFields || (
    password.length >= 6 && password === confirmPassword
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 20 }}
            className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden relative z-10 max-h-[90vh] flex flex-col"
          >
            <div className="bg-[#1E3A8A] p-6 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white/10 rounded-xl">
                  <User size={24} />
                </div>
                <div>
                  <h2 className="text-xl font-bold">Edit Profile</h2>
                  <p className="text-white/60 text-xs font-bold uppercase tracking-widest mt-0.5">Personal Settings</p>
                </div>
              </div>
              <button 
                onClick={onClose}
                className="p-2 hover:bg-white/10 rounded-xl transition-colors"
                id="close-profile-modal"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-8 space-y-5 overflow-y-auto flex-1">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">Display Name</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">
                    <User size={18} />
                  </span>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter your name"
                    className="w-full pl-11 pr-4 py-3 bg-gray-50 border border-gray-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all font-medium text-gray-900"
                    required
                    id="profile-name-input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">Email Address</label>
                <input
                  type="email"
                  value={userProfile?.email || ''}
                  disabled
                  className="w-full px-4 py-3 bg-gray-100 border border-gray-200 rounded-2xl text-gray-500 font-medium cursor-not-allowed"
                />
                <p className="mt-1 text-[11px] text-gray-400 italic">Email cannot be changed after registration.</p>
              </div>

              {/* Toggleable Change Password Section */}
              <div className="pt-2">
                {!showPasswordFields ? (
                  <button
                    type="button"
                    onClick={() => setShowPasswordFields(true)}
                    className="text-sm font-bold text-[#1E3A8A] hover:text-[#1e3a8a]/80 transition-colors flex items-center gap-1.5"
                  >
                    <Lock size={15} />
                    Change Account Password
                  </button>
                ) : (
                  <div className="space-y-4 border-t border-gray-100 pt-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-gray-800 flex items-center gap-1.5">
                        <Lock size={15} className="text-[#1E3A8A]" />
                        Updating Password
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowPasswordFields(false);
                          setPassword('');
                          setConfirmPassword('');
                        }}
                        className="text-xs font-bold text-red-500 hover:text-red-600"
                      >
                        Cancel
                      </button>
                    </div>

                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-bold text-gray-500 mb-1">New Password</label>
                        <div className="relative">
                          <input
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="At least 6 characters"
                            className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all text-sm font-medium text-gray-950"
                            required={showPasswordFields}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(showPassword)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-650"
                          >
                            <span onClick={() => setShowPassword(!showPassword)}>
                              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                            </span>
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-500 mb-1">Confirm New Password</label>
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter new password"
                          className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all text-sm font-medium text-gray-950"
                          required={showPasswordFields}
                        />
                      </div>

                      {password && confirmPassword && password !== confirmPassword && (
                        <p className="text-xs text-red-500 font-medium">Passwords do not match.</p>
                      )}
                      {password && password.length < 6 && (
                        <p className="text-xs text-red-500 font-medium">Password must be at least 6 characters long.</p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-4 flex gap-3 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 px-6 py-3 border border-gray-200 rounded-2xl text-gray-600 font-bold hover:bg-gray-50 transition-all text-sm"
                  id="cancel-profile-edit"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving || !name.trim() || !isPasswordValid}
                  className="flex-1 px-6 py-3 bg-[#1E3A8A] text-white rounded-2xl font-bold hover:shadow-lg hover:shadow-[#1E3A8A]/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50 text-sm"
                  id="save-profile-button"
                >
                  {isSaving ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      Saving...
                    </>
                  ) : (
                    'Save Changes'
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default ProfileModal;
