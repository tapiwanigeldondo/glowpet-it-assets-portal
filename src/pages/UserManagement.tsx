import React, { useState, useEffect } from 'react';
import { Users, Shield, User, Loader2, Search, Mail, CheckCircle2, XCircle, UserPlus, X, Trash2, AlertTriangle, ShieldAlert, Upload, Clock, UserCheck } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { UserProfile, UserRole, CustomDepartment, CustomDeviceType, AssetCategory, PreRegisteredUser } from '../types';
import { 
  subscribeToAllUsers, 
  updateUserRole, 
  adminRegisterUserFull, 
  adminDeleteUserFull, 
  subscribeToUserSignature, 
  saveUserSignature, 
  deleteUserSignature, 
  subscribeToAllSignatures, 
  ESignature,
  subscribeToPreRegistrations,
  deletePreRegistration,
  updatePreRegistrationRole
} from '../services/userService';
import { subscribeToCustomDepartments, deleteCustomDepartment, subscribeToCustomDeviceTypes, deleteCustomDeviceType, addCustomDepartment, addCustomDeviceType, getCleanErrorMessage } from '../services/assetService';
import { Folder, HardDrive, Tag, Plus } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { RecycleBinView } from '../components/RecycleBinView';
import { AuditLogsView } from '../components/AuditLogsView';
import { createAuditLog } from '../services/documentService';

interface UserManagementProps {
  currentUserProfile: UserProfile | null;
}

const UserManagement: React.FC<UserManagementProps> = ({ currentUserProfile }) => {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [preUsers, setPreUsers] = useState<PreRegisteredUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [updatingPreEmail, setUpdatingPreEmail] = useState<string | null>(null);
  const [deletingPreEmail, setDeletingPreEmail] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('User');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [userToDelete, setUserToDelete] = useState<UserProfile | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [activeTab, setActiveTab] = useState<'users' | 'departments' | 'deviceTypes' | 'signatures' | 'allSignatures' | 'bin' | 'auditLogs'>(
    currentUserProfile?.role === 'User' ? 'signatures' : 'users'
  );
  
  // E-Signature States
  const [selectedSigFile, setSelectedSigFile] = useState<string | null>(null);
  const [savingSig, setSavingSig] = useState(false);
  const [selectedAdminSigUser, setSelectedAdminSigUser] = useState<ESignature | null>(null);
  const [mySignature, setMySignature] = useState<ESignature | null>(null);
  const [loadingSig, setLoadingSig] = useState(true);
  const [allSignatures, setAllSignatures] = useState<ESignature[]>([]);
  const [customDepts, setCustomDepts] = useState<CustomDepartment[]>([]);
  const [customDeviceTypes, setCustomDeviceTypes] = useState<CustomDeviceType[]>([]);
  const [deletingDeptId, setDeletingDeptId] = useState<string | null>(null);
  const [deletingDeviceTypeId, setDeletingDeviceTypeId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [newDeptName, setNewDeptName] = useState('');
  const [isAddingDept, setIsAddingDept] = useState(false);

  const [newDeviceTypeName, setNewDeviceTypeName] = useState('');
  const [newDeviceTypeCategory, setNewDeviceTypeCategory] = useState<AssetCategory>('Computing');
  const [isAddingDeviceType, setIsAddingDeviceType] = useState(false);

  const handleCreateDept = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newDeptName.trim();
    if (!trimmed) return;

    const isDuplicate = customDepts.some(dept => dept.name.toLowerCase() === trimmed.toLowerCase());
    if (isDuplicate) {
      toast.error('Department already exists!');
      return;
    }

    setIsAddingDept(true);
    try {
      await addCustomDepartment(trimmed);
      toast.success(`Department "${trimmed}" added successfully.`);
      setNewDeptName('');
    } catch (err: any) {
      toast.error(`Failed to add department: ${getCleanErrorMessage(err)}`);
    } finally {
      setIsAddingDept(false);
    }
  };

  const handleCreateDeviceType = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newDeviceTypeName.trim();
    if (!trimmed) return;

    const isDuplicate = customDeviceTypes.some(type => type.name.toLowerCase() === trimmed.toLowerCase());
    if (isDuplicate) {
      toast.error('Device Type already exists!');
      return;
    }

    setIsAddingDeviceType(true);
    try {
      await addCustomDeviceType(trimmed, newDeviceTypeCategory);
      toast.success(`Device type "${trimmed}" added successfully.`);
      setNewDeviceTypeName('');
    } catch (err: any) {
      toast.error(`Failed to add device type: ${getCleanErrorMessage(err)}`);
    } finally {
      setIsAddingDeviceType(false);
    }
  };

  useEffect(() => {
    const unsubscribeUsers = subscribeToAllUsers((data) => {
      setUsers(data);
      setLoading(false);
    });

    const unsubscribePreUsers = subscribeToPreRegistrations((data) => {
      setPreUsers(data);
    });

    const unsubscribeDepts = subscribeToCustomDepartments((data) => {
      setCustomDepts(data);
    });

    const unsubscribeDeviceTypes = subscribeToCustomDeviceTypes((data) => {
      setCustomDeviceTypes(data);
    });

    return () => {
      unsubscribeUsers();
      unsubscribePreUsers();
      unsubscribeDepts();
      unsubscribeDeviceTypes();
    };
  }, []);

  // Subscribe to My Signature
  useEffect(() => {
    if (!currentUserProfile?.uid) return;
    const unsub = subscribeToUserSignature(currentUserProfile.uid, (sig) => {
      setMySignature(sig);
      setLoadingSig(false);
    });
    return unsub;
  }, [currentUserProfile?.uid]);

  // Subscribe to All Signatures (Superadmin only)
  useEffect(() => {
    if (currentUserProfile?.role !== 'Superadmin') return;
    const unsub = subscribeToAllSignatures((sigs) => {
      setAllSignatures(sigs);
    });
    return unsub;
  }, [currentUserProfile?.role]);

  const handleDeleteDept = async (id: string, name: string) => {
    setDeletingDeptId(id);
    try {
      await deleteCustomDepartment(id);
      toast.success(`Department "${name}" deleted successfully.`);
      setConfirmDeleteId(null);
    } catch (err: any) {
      toast.error(`Failed to delete department: ${getCleanErrorMessage(err)}`);
    } finally {
      setDeletingDeptId(null);
    }
  };

  const handleDeleteDeviceType = async (id: string, name: string) => {
    setDeletingDeviceTypeId(id);
    try {
      await deleteCustomDeviceType(id);
      toast.success(`Device type "${name}" deleted successfully.`);
      setConfirmDeleteId(null);
    } catch (err: any) {
      toast.error(`Failed to delete device type: ${getCleanErrorMessage(err)}`);
    } finally {
      setDeletingDeviceTypeId(null);
    }
  };

  const handleDeletePreRegistration = async (email: string) => {
    setDeletingPreEmail(email);
    try {
      await deletePreRegistration(email);
      toast.success(`Pending invitation for "${email}" removed.`);
    } catch (err: any) {
      toast.error(`Failed to remove pending user: ${getCleanErrorMessage(err)}`);
    } finally {
      setDeletingPreEmail(null);
    }
  };

  const handleUpdatePreRole = async (email: string, role: UserRole) => {
    setUpdatingPreEmail(email);
    try {
      await updatePreRegistrationRole(email, role);
      toast.success(`Assigned role for "${email}" updated to ${role}.`);
    } catch (err: any) {
      toast.error(`Failed to update role: ${getCleanErrorMessage(err)}`);
    } finally {
      setUpdatingPreEmail(null);
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newUserPassword.length < 6) {
      toast.error('Password must be at least 6 characters long.');
      return;
    }
    setIsAdding(true);
    try {
      const result = await adminRegisterUserFull(newUserName, newUserEmail, newUserRole, newUserPassword);
      if (result === 'pre-registered') {
        toast.success('User pre-registered! They can now log in using SSO or their email.');
      } else if (result === 'pre-registered-updated') {
        toast.success('User was already pre-registered; their role and details were updated!');
      } else if (result === 'pre-registered-sso') {
        toast.success('Email/Password provider not active in Firebase Console. User pre-registered for SSO (Google/Microsoft).');
      } else {
        toast.success('User account created successfully!');
      }
      
      if (currentUserProfile) {
        await createAuditLog(
          'Register User',
          `New user ${newUserName} (${newUserEmail}) was registered with role ${newUserRole}.`,
          { uid: currentUserProfile.uid, name: currentUserProfile.name, email: currentUserProfile.email || '' },
          '',
          'User'
        );
      }

      setIsAddModalOpen(false);
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPassword('');
      setNewUserRole('User');
    } catch (error: any) {
      if (error.code === 'auth/operation-not-allowed') {
        toast.error('Email/Password sign-in is not enabled in Firebase. Please enable it in the Firebase Console > Authentication > Sign-in method.');
      } else {
        toast.error(getCleanErrorMessage(error) || 'Failed to add user');
      }
    } finally {
      setIsAdding(false);
    }
  };

  const handleRoleChange = async (uid: string, newRole: UserRole) => {
    // Prevent changing own role
    if (uid === currentUserProfile?.uid) {
      toast.error("You cannot change your own role.");
      return;
    }

    setUpdatingUid(uid);
    try {
      await updateUserRole(uid, newRole);
      toast.success(`User role updated to ${newRole}`);
      
      if (currentUserProfile) {
        const affectedUser = users.find(u => u.uid === uid);
        await createAuditLog(
          'Update User Role',
          `User role for ${affectedUser?.name || uid} was updated to ${newRole}.`,
          { uid: currentUserProfile.uid, name: currentUserProfile.name, email: currentUserProfile.email || '' },
          uid,
          'User'
        );
      }
    } catch (error) {
      toast.error("Failed to update user role. You might not have permission.");
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleDeleteUser = async () => {
    if (!userToDelete) return;
    
    setIsDeleting(true);
    try {
      await adminDeleteUserFull(userToDelete.uid);
      toast.success('User and account deleted successfully');

      if (currentUserProfile) {
        await createAuditLog(
          'Delete User',
          `User account for ${userToDelete.name} (${userToDelete.email}) was permanently deleted from the system.`,
          { uid: currentUserProfile.uid, name: currentUserProfile.name, email: currentUserProfile.email || '' },
          userToDelete.uid,
          'User'
        );
      }

      setIsDeleteModalOpen(false);
      setUserToDelete(null);
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete user');
    } finally {
      setIsDeleting(false);
    }
  };

  // Set of emails of users who already have active accounts in the system
  const activeUserEmails = React.useMemo(() => {
    return new Set(users.map(u => String(u.email || '').trim().toLowerCase()));
  }, [users]);

  // Only consider pre-registrations for accounts that have NOT yet signed in / activated
  const pendingPreUsers = React.useMemo(() => {
    return preUsers.filter(pUser => {
      const email = String(pUser.email || '').trim().toLowerCase();
      return email && !activeUserEmails.has(email);
    });
  }, [preUsers, activeUserEmails]);

  // Auto-cleanup any stale pre-registration documents for users who are already active
  useEffect(() => {
    if (users.length === 0 || preUsers.length === 0) return;
    
    preUsers.forEach((pUser) => {
      const cleanEmail = String(pUser.email || '').trim().toLowerCase();
      if (cleanEmail && activeUserEmails.has(cleanEmail)) {
        // User has already signed in and is active in the users table!
        // Admin session cleans up the obsolete pending record from Firestore
        deletePreRegistration(pUser.id || cleanEmail).catch(() => {});
      }
    });
  }, [users, preUsers, activeUserEmails]);

  const filteredUsers = users.filter(user => 
    String(user.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    String(user.email || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredPreUsers = pendingPreUsers.filter(user => 
    String(user.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    String(user.email || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="animate-spin text-[#EF1C25]" size={32} />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 tracking-tight">System Administration</h1>
          <p className="text-gray-500 mt-1">Manage user access levels and custom system fields.</p>
        </div>
        {activeTab === 'users' && (
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center justify-center gap-2 px-6 py-3 bg-[#1E3A8A] text-white rounded-2xl font-bold shadow-lg shadow-[#1E3A8A]/20 hover:bg-[#172554] hover:scale-[1.02] active:scale-[0.98] transition-all"
          >
            <UserPlus size={20} />
            Register New User
          </button>
        )}
      </div>

      {/* Tab Switcher */}
      <div className="flex border-b border-gray-100 gap-6 overflow-x-auto scrollbar-none pb-px">
        {(currentUserProfile?.role === 'Admin' || currentUserProfile?.role === 'Superadmin') && (
          <>
            <button
              onClick={() => setActiveTab('users')}
              className={`pb-4 text-sm font-bold transition-all relative whitespace-nowrap ${
                activeTab === 'users' ? 'text-[#1E3A8A]' : 'text-gray-400 hover:text-gray-600'
              }`}
            >
              User Accounts
              {activeTab === 'users' && (
                <motion.div layoutId="activeTabUnderline" className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#1E3A8A]" />
              )}
            </button>
            <button
              onClick={() => setActiveTab('departments')}
              className={`pb-4 text-sm font-bold transition-all relative whitespace-nowrap ${
                activeTab === 'departments' ? 'text-[#1E3A8A]' : 'text-gray-400 hover:text-gray-600'
              }`}
            >
              Departments
              {activeTab === 'departments' && (
                <motion.div layoutId="activeTabUnderline" className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#1E3A8A]" />
              )}
            </button>
            <button
              onClick={() => setActiveTab('deviceTypes')}
              className={`pb-4 text-sm font-bold transition-all relative whitespace-nowrap ${
                activeTab === 'deviceTypes' ? 'text-[#1E3A8A]' : 'text-gray-400 hover:text-gray-600'
              }`}
            >
              Device Types
              {activeTab === 'deviceTypes' && (
                <motion.div layoutId="activeTabUnderline" className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#1E3A8A]" />
              )}
            </button>
            <button
              onClick={() => setActiveTab('bin')}
              className={`pb-4 text-sm font-bold transition-all relative whitespace-nowrap ${
                activeTab === 'bin' ? 'text-[#1E3A8A]' : 'text-gray-400 hover:text-gray-600'
              }`}
            >
              Recycle Bin
              {activeTab === 'bin' && (
                <motion.div layoutId="activeTabUnderline" className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#1E3A8A]" />
              )}
            </button>
            <button
              onClick={() => setActiveTab('auditLogs')}
              className={`pb-4 text-sm font-bold transition-all relative whitespace-nowrap ${
                activeTab === 'auditLogs' ? 'text-[#1E3A8A]' : 'text-gray-400 hover:text-gray-600'
              }`}
            >
              Audit Logs
              {activeTab === 'auditLogs' && (
                <motion.div layoutId="activeTabUnderline" className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#1E3A8A]" />
              )}
            </button>
          </>
        )}
        <button
          onClick={() => setActiveTab('signatures')}
          className={`pb-4 text-sm font-bold transition-all relative whitespace-nowrap ${
            activeTab === 'signatures' ? 'text-[#1E3A8A]' : 'text-gray-400 hover:text-gray-600'
          }`}
        >
          My E-Signature
          {activeTab === 'signatures' && (
            <motion.div layoutId="activeTabUnderline" className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#1E3A8A]" />
          )}
        </button>
        {currentUserProfile?.role === 'Superadmin' && (
          <button
            onClick={() => setActiveTab('allSignatures')}
            className={`pb-4 text-sm font-bold transition-all relative whitespace-nowrap ${
              activeTab === 'allSignatures' ? 'text-[#1E3A8A]' : 'text-gray-400 hover:text-gray-600'
            }`}
          >
            All E-Signatures (Admin)
            {activeTab === 'allSignatures' && (
              <motion.div layoutId="activeTabUnderline" className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#1E3A8A]" />
            )}
          </button>
        )}
      </div>

      <AnimatePresence>
        {isAddModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-[30px] shadow-2xl w-full max-w-md flex flex-col max-h-[90vh] overflow-hidden"
            >
              <div className="p-6 border-b border-gray-100 flex items-center justify-between shrink-0">
                <h3 className="text-xl font-bold text-gray-900">Register New User</h3>
                <button onClick={() => setIsAddModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                  <X size={24} />
                </button>
              </div>
              <form onSubmit={handleAddUser} className="p-6 space-y-4 overflow-y-auto flex-1">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wider ml-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    className="w-full px-4 py-3 bg-gray-50 border border-gray-100 rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#EF1C25]/20 focus:border-[#EF1C25] transition-all"
                    placeholder="Enter user's full name"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wider ml-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    className="w-full px-4 py-3 bg-gray-50 border border-gray-100 rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#EF1C25]/20 focus:border-[#EF1C25] transition-all"
                    placeholder="user@company.com"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wider ml-1">Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    className="w-full px-4 py-3 bg-gray-50 border border-gray-100 rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#EF1C25]/20 focus:border-[#EF1C25] transition-all"
                    placeholder="At least 6 characters"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wider ml-1">Initial Role</label>
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                    className="w-full px-4 py-3 bg-gray-50 border border-gray-100 rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#EF1C25]/20 focus:border-[#EF1C25] transition-all appearance-none"
                  >
                    <option value="User">User</option>
                    <option value="Admin">Admin</option>
                    {currentUserProfile?.role === 'Superadmin' && (
                      <option value="Superadmin">Superadmin</option>
                    )}
                  </select>
                </div>
                <div className="pt-4">
                  <button
                    type="submit"
                    disabled={isAdding}
                    className="w-full py-4 bg-[#EF1C25] text-white rounded-2xl font-bold shadow-lg shadow-[#EF1C25]/20 hover:bg-[#D31921] transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {isAdding ? <Loader2 size={20} className="animate-spin" /> : <UserPlus size={20} />}
                    Register User
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}

        {isDeleteModalOpen && userToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-[30px] shadow-2xl w-full max-w-md overflow-hidden"
            >
              <div className="p-8 text-center">
                <div className="w-20 h-20 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-6 text-[#EF1C25]">
                  <AlertTriangle size={40} />
                </div>
                <h3 className="text-2xl font-bold text-gray-900 mb-2">Delete User?</h3>
                <p className="text-gray-500 mb-8">
                  Are you sure you want to delete <span className="font-bold text-gray-900">{userToDelete.name}</span>? 
                  This action cannot be undone and they will lose all access.
                </p>
                <div className="flex gap-4">
                  <button
                    onClick={() => setIsDeleteModalOpen(false)}
                    className="flex-1 py-4 bg-gray-100 text-gray-700 rounded-2xl font-bold hover:bg-gray-200 transition-all"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleDeleteUser}
                    disabled={isDeleting}
                    className="flex-1 py-4 bg-[#EF1C25] text-white rounded-2xl font-bold shadow-lg shadow-[#EF1C25]/20 hover:bg-[#D31921] transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {isDeleting ? <Loader2 size={20} className="animate-spin" /> : <Trash2 size={20} />}
                    Delete User
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {activeTab === 'users' ? (
        <div className="space-y-8">
          {/* Active Users Table */}
          <div className="bg-white rounded-[30px] shadow-sm border border-gray-100 overflow-hidden">
            <div className="p-6 border-b border-gray-100 bg-gray-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="relative max-w-md w-full">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                <input
                  type="text"
                  placeholder="Search by name or email..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-12 pr-4 py-3 bg-white border border-gray-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#EF1C25]/20 focus:border-[#EF1C25] transition-all"
                />
              </div>
              <div className="flex items-center gap-2 text-xs font-bold">
                <span className="px-3.5 py-1.5 bg-blue-50 text-[#1E3A8A] rounded-xl border border-blue-100">
                  {filteredUsers.length} Active {filteredUsers.length === 1 ? 'Account' : 'Accounts'}
                </span>
                {filteredPreUsers.length > 0 && (
                  <span className="px-3.5 py-1.5 bg-amber-50 text-amber-800 rounded-xl border border-amber-200 flex items-center gap-1.5">
                    <Clock size={12} />
                    {filteredPreUsers.length} Pending First Sign-in
                  </span>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50/50">
                    <th className="px-6 py-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider">User</th>
                    <th className="px-6 py-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider">Email</th>
                    <th className="px-6 py-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider">Current Role</th>
                    <th className="px-6 py-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  <AnimatePresence mode="popLayout">
                    {filteredUsers.map((user) => (
                      <motion.tr
                        key={user.uid}
                        layout
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="hover:bg-gray-50/50 transition-colors"
                      >
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-[#1E3A8A]/10 flex items-center justify-center text-[#1E3A8A]">
                              <User size={20} />
                            </div>
                            <div>
                              <p className="font-bold text-gray-900">{user.name}</p>
                              <p className="text-xs text-gray-500">ID: {user.uid.slice(0, 8)}...</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2 text-gray-600">
                            <Mail size={16} />
                            <span className="text-sm">{user.email}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                            user.role === 'Superadmin'
                              ? 'bg-amber-50 text-amber-600 border border-amber-200'
                              : user.role === 'Admin' 
                              ? 'bg-red-50 text-[#EF1C25]' 
                              : 'bg-blue-50 text-[#1E3A8A]'
                          }`}>
                            {user.role === 'Superadmin' ? <ShieldAlert size={12} className="text-amber-500 animate-pulse" /> : user.role === 'Admin' ? <Shield size={12} /> : <User size={12} />}
                            {user.role}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {user.role === 'Superadmin' ? (
                              <span className="text-xs font-bold text-amber-600 bg-amber-50 px-3 py-1.5 rounded-xl border border-amber-200">
                                Superadmin (Protected)
                              </span>
                            ) : (
                              <>
                                {currentUserProfile?.role === 'Superadmin' ? (
                                  <select
                                    value={user.role}
                                    onChange={(e) => handleRoleChange(user.uid, e.target.value as UserRole)}
                                    disabled={updatingUid === user.uid || user.uid === currentUserProfile?.uid}
                                    className="text-xs font-bold bg-gray-50 border border-gray-200 rounded-xl px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#EF1C25]/20 focus:border-[#EF1C25]"
                                  >
                                    <option value="User">User</option>
                                    <option value="Admin">Admin</option>
                                    <option value="Superadmin">Superadmin</option>
                                  </select>
                                ) : (
                                  user.role === 'User' ? (
                                    <button
                                      onClick={() => handleRoleChange(user.uid, 'Admin')}
                                      disabled={updatingUid === user.uid || user.uid === currentUserProfile?.uid}
                                      className="px-4 py-2 text-xs font-bold bg-[#EF1C25] text-white rounded-xl hover:bg-[#D31921] transition-all disabled:opacity-50 flex items-center gap-2"
                                    >
                                      {updatingUid === user.uid ? <Loader2 size={14} className="animate-spin" /> : <Shield size={14} />}
                                      Make Admin
                                    </button>
                                  ) : (
                                    <button
                                      onClick={() => handleRoleChange(user.uid, 'User')}
                                      disabled={updatingUid === user.uid || user.uid === currentUserProfile?.uid}
                                      className="px-4 py-2 text-xs font-bold bg-gray-100 text-gray-700 rounded-xl hover:bg-gray-200 transition-all disabled:opacity-50 flex items-center gap-2"
                                    >
                                      {updatingUid === user.uid ? <Loader2 size={14} className="animate-spin" /> : <User size={14} />}
                                      Demote to User
                                    </button>
                                  )
                                )}
                                
                                <button
                                  onClick={() => {
                                    setUserToDelete(user);
                                    setIsDeleteModalOpen(true);
                                  }}
                                  disabled={user.uid === currentUserProfile?.uid || user.role === 'Superadmin'}
                                  className="p-2 text-gray-400 hover:text-[#EF1C25] hover:bg-red-50 rounded-xl transition-all disabled:opacity-50 disabled:hover:bg-transparent"
                                  title="Delete User"
                                >
                                  <Trash2 size={18} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </motion.tr>
                    ))}
                  </AnimatePresence>
                </tbody>
              </table>
            </div>

            {filteredUsers.length === 0 && (
              <div className="p-12 text-center">
                <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Search className="text-gray-300" size={32} />
                </div>
                <h3 className="text-lg font-bold text-gray-900">No active users found</h3>
                <p className="text-gray-500">Try adjusting your search query.</p>
              </div>
            )}
          </div>

          {/* Pending Invitations / Pre-registered Users Card */}
          <div className="bg-white rounded-[30px] shadow-sm border border-gray-100 overflow-hidden">
            <div className="p-6 border-b border-gray-100 bg-amber-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-100 flex items-center justify-center text-amber-700">
                  <Clock size={20} />
                </div>
                <div>
                  <h3 className="font-bold text-gray-900 text-base flex items-center gap-2">
                    Pre-registered & Pending Activations
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
                      {filteredPreUsers.length}
                    </span>
                  </h3>
                  <p className="text-xs text-gray-500">
                    Accounts that have been authorized or added by an administrator and will activate automatically when the user signs in.
                  </p>
                </div>
              </div>
            </div>

            {filteredPreUsers.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-50/50">
                      <th className="px-6 py-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider">User</th>
                      <th className="px-6 py-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider">Email</th>
                      <th className="px-6 py-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider">Assigned Role</th>
                      <th className="px-6 py-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider">Status</th>
                      <th className="px-6 py-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    <AnimatePresence mode="popLayout">
                      {filteredPreUsers.map((pUser) => (
                        <motion.tr
                          key={pUser.email}
                          layout
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          className="hover:bg-amber-50/20 transition-colors"
                        >
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center text-amber-600">
                                <User size={20} />
                              </div>
                              <div>
                                <p className="font-bold text-gray-900">{pUser.name || 'User'}</p>
                                <p className="text-xs text-gray-400">
                                  {pUser.createdAt ? `Pre-registered ${new Date(pUser.createdAt).toLocaleDateString()}` : 'Pre-registered'}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2 text-gray-600">
                              <Mail size={16} />
                              <span className="text-sm font-medium">{pUser.email}</span>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            {currentUserProfile?.role === 'Superadmin' || currentUserProfile?.role === 'Admin' ? (
                              <select
                                value={pUser.role}
                                onChange={(e) => handleUpdatePreRole(pUser.email, e.target.value as UserRole)}
                                disabled={updatingPreEmail === pUser.email}
                                className="text-xs font-bold bg-gray-50 border border-gray-200 rounded-xl px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#EF1C25]/20 focus:border-[#EF1C25]"
                              >
                                <option value="User">User</option>
                                <option value="Admin">Admin</option>
                                {currentUserProfile?.role === 'Superadmin' && (
                                  <option value="Superadmin">Superadmin</option>
                                )}
                              </select>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-50 text-[#1E3A8A]">
                                {pUser.role}
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-4">
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
                              <Clock size={12} />
                              Pending Sign-in
                            </span>
                          </td>
                          <td className="px-6 py-4 text-right">
                            <button
                              onClick={() => handleDeletePreRegistration(pUser.email)}
                              disabled={deletingPreEmail === pUser.email}
                              className="p-2 text-gray-400 hover:text-[#EF1C25] hover:bg-red-50 rounded-xl transition-all disabled:opacity-50"
                              title="Cancel / Delete Pre-registration"
                            >
                              {deletingPreEmail === pUser.email ? <Loader2 size={18} className="animate-spin text-[#EF1C25]" /> : <Trash2 size={18} />}
                            </button>
                          </td>
                        </motion.tr>
                      ))}
                    </AnimatePresence>
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-8 text-center text-gray-400 text-sm">
                No pending pre-registered users. All authorized users have active accounts.
              </div>
            )}
          </div>
        </div>
      ) : activeTab === 'departments' ? (
        <div className="max-w-4xl mx-auto bg-white rounded-[30px] shadow-sm border border-gray-100 p-8 space-y-6">
          <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
            <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center text-[#EF1C25]">
              <Folder size={20} />
            </div>
            <div>
              <h3 className="font-bold text-gray-900 text-lg">All Departments</h3>
              <p className="text-xs text-gray-500">Manage and remove departments.</p>
            </div>
          </div>

          {/* Add Custom Department Form */}
          <form onSubmit={handleCreateDept} className="flex gap-2 bg-gray-50 p-3 rounded-2xl border border-gray-100">
            <input
              type="text"
              placeholder="New department name..."
              value={newDeptName}
              onChange={(e) => setNewDeptName(e.target.value)}
              required
              className="flex-1 px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#EF1C25]/20 focus:border-[#EF1C25] transition-all"
            />
            <button
              type="submit"
              disabled={isAddingDept}
              className="flex items-center justify-center gap-1.5 px-4 py-2 bg-[#1E3A8A] text-white rounded-xl text-xs font-bold hover:bg-[#172554] transition-all disabled:opacity-50"
            >
              {isAddingDept ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
              Add
            </button>
          </form>

          <div className="space-y-2 max-h-[400px] overflow-y-auto pr-2">
            {customDepts.length === 0 ? (
              <div className="text-center py-12 text-gray-400">
                <Folder size={32} className="mx-auto mb-2 opacity-50" />
                <p className="text-sm">No departments found.</p>
              </div>
            ) : (
              customDepts.map((dept) => (
                <div 
                  key={dept.id} 
                  className="flex items-center justify-between p-4 bg-gray-50 rounded-2xl border border-gray-100 group hover:border-[#EF1C25]/20 hover:bg-[#EF1C25]/5 transition-all"
                >
                  <div className="flex items-center gap-3">
                    <Folder className="text-gray-400 group-hover:text-[#EF1C25] transition-colors" size={16} />
                    <span className="font-bold text-gray-800 text-sm">{dept.name}</span>
                  </div>
                  <div>
                    {deletingDeptId === dept.id ? (
                      <Loader2 size={16} className="animate-spin text-[#EF1C25]" />
                    ) : confirmDeleteId === dept.id ? (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleDeleteDept(dept.id, dept.name)}
                          className="px-2.5 py-1 text-xs font-bold bg-[#EF1C25] text-white rounded-lg hover:bg-[#D31921] transition-all"
                        >
                          Confirm
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1 text-xs font-bold bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-all"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteId(dept.id)}
                        className="p-2 text-gray-400 hover:text-[#EF1C25] hover:bg-white rounded-xl transition-all border border-transparent hover:border-gray-200"
                        title="Delete Department"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : activeTab === 'deviceTypes' ? (
        <div className="max-w-4xl mx-auto bg-white rounded-[30px] shadow-sm border border-gray-100 p-8 space-y-6">
          <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
            <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center text-[#EF1C25]">
              <HardDrive size={20} />
            </div>
            <div>
              <h3 className="font-bold text-gray-900 text-lg">All Device Types</h3>
              <p className="text-xs text-gray-500">Manage and remove device types.</p>
            </div>
          </div>

          {/* Add Custom Device Type Form */}
          <form onSubmit={handleCreateDeviceType} className="flex flex-col gap-2 bg-gray-50 p-3 rounded-2xl border border-gray-100">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                placeholder="New device type name..."
                value={newDeviceTypeName}
                onChange={(e) => setNewDeviceTypeName(e.target.value)}
                required
                className="flex-1 px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#EF1C25]/20 focus:border-[#EF1C25] transition-all"
              />
              <select
                value={newDeviceTypeCategory}
                onChange={(e) => setNewDeviceTypeCategory(e.target.value as AssetCategory)}
                className="px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#EF1C25]/20 focus:border-[#EF1C25] transition-all"
              >
                <option value="Computing">Computing</option>
                <option value="Printing">Printing</option>
                <option value="Consumables">Consumables</option>
                <option value="Peripherals">Peripherals</option>
                <option value="Storage Devices">Storage Devices</option>
                <option value="Power Devices">Power Devices</option>
                <option value="Networking">Networking</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={isAddingDeviceType}
              className="flex items-center justify-center gap-1.5 w-full py-2 bg-[#1E3A8A] text-white rounded-xl text-xs font-bold hover:bg-[#172554] transition-all disabled:opacity-50"
            >
              {isAddingDeviceType ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
              Add Device Type
            </button>
          </form>

          <div className="space-y-2 max-h-[400px] overflow-y-auto pr-2">
            {customDeviceTypes.length === 0 ? (
              <div className="text-center py-12 text-gray-400">
                <HardDrive size={32} className="mx-auto mb-2 opacity-50" />
                <p className="text-sm">No device types found.</p>
              </div>
            ) : (
              customDeviceTypes.map((type) => (
                <div 
                  key={type.id} 
                  className="flex items-center justify-between p-4 bg-gray-50 rounded-2xl border border-gray-100 group hover:border-[#EF1C25]/20 hover:bg-[#EF1C25]/5 transition-all"
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-3">
                      <HardDrive className="text-gray-400 group-hover:text-[#EF1C25] transition-colors" size={16} />
                      <span className="font-bold text-gray-800 text-sm">{type.name}</span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[10px] text-gray-400 ml-7">
                      <Tag size={10} />
                      Category: {type.category}
                    </span>
                  </div>
                  <div>
                    {deletingDeviceTypeId === type.id ? (
                      <Loader2 size={16} className="animate-spin text-[#EF1C25]" />
                    ) : confirmDeleteId === type.id ? (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleDeleteDeviceType(type.id, type.name)}
                          className="px-2.5 py-1 text-xs font-bold bg-[#EF1C25] text-white rounded-lg hover:bg-[#D31921] transition-all"
                        >
                          Confirm
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1 text-xs font-bold bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-all"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteId(type.id)}
                        className="p-2 text-gray-400 hover:text-[#EF1C25] hover:bg-white rounded-xl transition-all border border-transparent hover:border-gray-200"
                        title="Delete Device Type"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : activeTab === 'signatures' ? (
        <div className="max-w-xl mx-auto bg-white rounded-[30px] shadow-sm border border-gray-100 p-8 space-y-6">
          <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
            <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center text-[#1E3A8A]">
              <User size={20} />
            </div>
            <div>
              <h3 className="font-bold text-gray-900 text-lg">My Electronic Signature</h3>
              <p className="text-xs text-gray-500">Configure or upload your signature for signing documents.</p>
            </div>
          </div>

          {loadingSig ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="animate-spin text-[#1E3A8A]" size={24} />
            </div>
          ) : mySignature ? (
            <div className="space-y-6">
              <div className="p-6 bg-gray-50 rounded-2xl border border-gray-100 flex flex-col items-center justify-center relative group">
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-4">Current Signature Preview</p>
                <div className="bg-white p-4 rounded-xl border border-gray-200 max-w-xs w-full flex items-center justify-center h-40 overflow-hidden shadow-inner">
                  <img src={mySignature.signature} alt="E-Signature Preview" className="max-h-full max-w-full object-contain" />
                </div>
                <div className="mt-4 text-center">
                  <p className="text-sm font-bold text-gray-800">{mySignature.userName}</p>
                  <p className="text-xs text-gray-400">Configured: {mySignature.updatedAt ? new Date(mySignature.updatedAt).toLocaleDateString() : 'N/A'}</p>
                </div>
              </div>

              <div className="flex justify-center">
                <button
                  onClick={async () => {
                    if (window.confirm("Are you sure you want to delete your signature?")) {
                      try {
                        await deleteUserSignature(currentUserProfile!.uid);
                        toast.success("Signature deleted successfully.");
                      } catch (err: any) {
                        toast.error("Failed to delete signature.");
                      }
                    }
                  }}
                  className="flex items-center gap-2 px-6 py-3 bg-red-50 text-[#EF1C25] hover:bg-red-100 font-bold rounded-2xl transition-all"
                >
                  <Trash2 size={16} />
                  Remove E-Signature
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div 
                className="border-2 border-dashed border-gray-200 hover:border-[#1E3A8A] rounded-2xl p-8 text-center bg-gray-50/50 hover:bg-gray-50/10 transition-all cursor-pointer relative"
                onClick={() => document.getElementById('signature-upload-input')?.click()}
              >
                <input 
                  type="file" 
                  id="signature-upload-input" 
                  accept="image/png, image/jpeg, image/jpg" 
                  className="hidden" 
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      if (file.size > 500000) {
                        toast.error("File size is too large. Please select an image under 500KB.");
                        return;
                      }
                      const reader = new FileReader();
                      reader.onload = (event) => {
                        setSelectedSigFile(event.target?.result as string);
                      };
                      reader.readAsDataURL(file);
                    }
                  }}
                />
                <div className="w-12 h-12 bg-white rounded-xl border border-gray-100 flex items-center justify-center mx-auto mb-4 shadow-sm text-gray-400">
                  <Upload size={20} />
                </div>
                <p className="text-sm font-bold text-gray-700">Upload signature image</p>
                <p className="text-xs text-gray-400 mt-1">Accepts PNG or JPG/JPEG (Under 500KB)</p>
              </div>

              {selectedSigFile && (
                <div className="p-6 bg-white border border-gray-100 rounded-2xl shadow-sm space-y-4">
                  <p className="text-xs font-bold text-gray-500 uppercase tracking-wider text-center">Selected Image Preview</p>
                  <div className="bg-gray-50 p-4 rounded-xl border border-gray-200 max-w-xs w-full flex items-center justify-center h-40 overflow-hidden mx-auto">
                    <img src={selectedSigFile} alt="Selected Signature Preview" className="max-h-full max-w-full object-contain" />
                  </div>
                  <div className="flex gap-4">
                    <button
                      onClick={() => setSelectedSigFile(null)}
                      className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-bold hover:bg-gray-200 transition-all text-sm"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={async () => {
                        if (!currentUserProfile) return;
                        setSavingSig(true);
                        try {
                          await saveUserSignature(currentUserProfile.uid, currentUserProfile.name, currentUserProfile.email, selectedSigFile);
                          toast.success("Signature saved successfully!");
                          setSelectedSigFile(null);
                        } catch (err) {
                          toast.error("Failed to save signature.");
                        } finally {
                          setSavingSig(false);
                        }
                      }}
                      disabled={savingSig}
                      className="flex-1 py-3 bg-[#1E3A8A] text-white rounded-xl font-bold hover:bg-[#172554] transition-all text-sm flex items-center justify-center gap-2"
                    >
                      {savingSig ? <Loader2 size={16} className="animate-spin" /> : null}
                      Save Signature
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : activeTab === 'allSignatures' ? (
        <div className="bg-white rounded-[30px] shadow-sm border border-gray-100 overflow-hidden">
          <div className="p-6 border-b border-gray-100 bg-gray-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-bold text-gray-900 text-lg">All Registered Signatures</h3>
              <p className="text-xs text-gray-500">Superadmin view of all user signatures in the system.</p>
            </div>
            <div className="text-xs font-bold text-gray-500 uppercase tracking-widest">
              {allSignatures.length} Registered Signatures
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/50">
                  <th className="px-6 py-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider">User</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider">Email</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider">Signature Preview</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider">Last Updated</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {allSignatures.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-gray-400 italic">
                      No registered signatures found.
                    </td>
                  </tr>
                ) : (
                  allSignatures.map((sig) => (
                    <tr key={sig.userId} className="hover:bg-gray-50/50 transition-colors">
                      <td className="px-6 py-4">
                        <span className="font-bold text-gray-900">{sig.userName}</span>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-600">
                        {sig.userEmail}
                      </td>
                      <td className="px-6 py-4">
                        <div className="bg-white border border-gray-100 p-2 rounded-lg max-w-[120px] h-12 flex items-center justify-center overflow-hidden">
                          <img src={sig.signature} alt={`${sig.userName} Signature`} className="max-h-full max-w-full object-contain" />
                        </div>
                      </td>
                      <td className="px-6 py-4 text-xs text-gray-500">
                        {sig.updatedAt ? new Date(sig.updatedAt).toLocaleDateString() : 'N/A'}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => {
                              setSelectedAdminSigUser(sig);
                              document.getElementById('admin-sig-upload-input')?.click();
                            }}
                            className="px-3 py-1.5 bg-gray-50 border border-gray-200 text-gray-700 text-xs font-bold rounded-xl hover:bg-gray-100 transition-all flex items-center gap-1.5"
                          >
                            <Upload size={12} />
                            Update
                          </button>
                          <button
                            onClick={async () => {
                              if (window.confirm(`Are you sure you want to delete the signature of ${sig.userName}?`)) {
                                try {
                                  await deleteUserSignature(sig.userId);
                                  toast.success(`Signature of ${sig.userName} deleted.`);
                                } catch (err) {
                                  toast.error("Failed to delete signature.");
                                }
                              }
                            }}
                            className="p-2 text-gray-400 hover:text-[#EF1C25] hover:bg-red-50 rounded-xl transition-all"
                            title="Delete Signature"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          
          <input 
            type="file" 
            id="admin-sig-upload-input" 
            accept="image/png, image/jpeg, image/jpg" 
            className="hidden" 
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file && selectedAdminSigUser) {
                if (file.size > 500000) {
                  toast.error("File size is too large. Under 500KB required.");
                  return;
                }
                const reader = new FileReader();
                reader.onload = async (event) => {
                  try {
                    await saveUserSignature(
                      selectedAdminSigUser.userId,
                      selectedAdminSigUser.userName,
                      selectedAdminSigUser.userEmail,
                      event.target?.result as string
                    );
                    toast.success(`Signature updated for ${selectedAdminSigUser.userName}`);
                  } catch (err) {
                    toast.error("Failed to update signature.");
                  } finally {
                    setSelectedAdminSigUser(null);
                  }
                };
                reader.readAsDataURL(file);
              }
            }}
          />
        </div>
      ) : activeTab === 'bin' ? (
        <RecycleBinView currentUserProfile={currentUserProfile} />
      ) : (
        <AuditLogsView />
      )}

      <div className="bg-blue-50 border border-blue-100 rounded-[30px] p-6 flex gap-4">
        <div className="w-12 h-12 bg-blue-100 rounded-2xl flex items-center justify-center text-blue-600 shrink-0">
          <Shield size={24} />
        </div>
        <div>
          <h4 className="font-bold text-blue-900">Security Notice</h4>
          <p className="text-sm text-blue-700 mt-1">
            User roles determine access to sensitive data and administrative actions. 
            Only promote trusted users to the Admin role. Admins can manage assets, inventory, and other users.
            <br /><br />
            <strong>Note:</strong> Registering a user here automatically creates their account in Firebase Authentication. 
            They can sign in immediately using the email and password you provided.
          </p>
        </div>
      </div>
    </div>
  );
};

export default UserManagement;
