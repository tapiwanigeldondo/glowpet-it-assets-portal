import React, { useState, useEffect, useRef } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { onAuthStateChanged, updatePassword } from 'firebase/auth';
import { Toaster, toast } from 'react-hot-toast';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Package, LayoutDashboard, FileText, Loader2 } from 'lucide-react';

import { auth } from './services/firebase';
import { subscribeToAssets, addAsset, updateAsset, deleteAsset, deleteAssets } from './services/assetService';
import { subscribeToUserProfile, updateUserProfile } from './services/userService';
import { subscribeToGRNs, subscribeToDeliveryNotes } from './services/documentService';
import { Asset, UserProfile } from './types';

import Sidebar from './components/Sidebar';
import Navbar from './components/Navbar';
import ProfileModal from './components/ProfileModal';
import AssetModal from './components/AssetModal';
import AssetTable from './components/AssetTable';
import QRModal from './components/QRModal';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Reports from './pages/Reports';
import GRN from './pages/GRN';
import DeliveryNote from './pages/DeliveryNote';
import StockMovements from './pages/StockMovements';
import UserManagement from './pages/UserManagement';

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [assetsLoading, setAssetsLoading] = useState(true);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [dashboardFilters, setDashboardFilters] = useState<any>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [isQRModalOpen, setIsQRModalOpen] = useState(false);
  const [selectedAssetForQR, setSelectedAssetForQR] = useState<Asset | null>(null);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      if (user && !user.emailVerified && user.providerData.some(p => p.providerId === 'password')) {
        // If logged in with password but not verified, sign out
        await auth.signOut();
        setUser(null);
        setLoading(false);
        return;
      }
      
      setUser(user);
      if (!user) {
        setUserProfile(null);
        setLoading(false);
        setAssetsLoading(false);
      }
    });

    return () => unsubscribeAuth();
  }, []);

  useEffect(() => {
    if (!user) return;

    const unsubscribeProfile = subscribeToUserProfile(user.uid, (profile) => {
      setUserProfile(profile);
      setLoading(false);
    });

    const unsubscribeAssets = subscribeToAssets((data) => {
      setAssets(data);
      setAssetsLoading(false);
    });

    return () => {
      unsubscribeProfile();
      unsubscribeAssets();
    };
  }, [user]);

  const [pendingGRNCount, setPendingGRNCount] = useState(0);
  const [pendingDNCount, setPendingDNCount] = useState(0);
  const hasShownToastRef = useRef(false);

  useEffect(() => {
    if (!userProfile) {
      hasShownToastRef.current = false;
      setPendingGRNCount(0);
      setPendingDNCount(0);
      return;
    }

    const unsubscribeGRNs = subscribeToGRNs((grns) => {
      const pending = grns.filter(g => 
        g.deleted !== true && (
          (g.receivedBy === userProfile.uid && !g.receivedBySignature) ||
          (g.authorisedBy === userProfile.uid && !g.authorisedBySignature)
        )
      );
      setPendingGRNCount(pending.length);
    });

    const unsubscribeDNs = subscribeToDeliveryNotes((dns) => {
      const pending = dns.filter(d => 
        d.deleted !== true && (
          d.deliveredBy === userProfile.uid && !d.deliveredBySignature
        )
      );
      setPendingDNCount(pending.length);
    });

    return () => {
      unsubscribeGRNs();
      unsubscribeDNs();
    };
  }, [userProfile]);

  useEffect(() => {
    if (!userProfile) return;
    if (hasShownToastRef.current) return;

    if (pendingGRNCount > 0 || pendingDNCount > 0) {
      hasShownToastRef.current = true;
      const grnText = pendingGRNCount > 0 ? `${pendingGRNCount} Goods Received Note(s)` : '';
      const dnText = pendingDNCount > 0 ? `${pendingDNCount} Delivery Note(s)` : '';
      const combinedText = [grnText, dnText].filter(Boolean).join(' and ');

      toast.custom((t) => (
        <div className={`${t.visible ? 'animate-enter' : 'animate-leave'} max-w-md w-full bg-white shadow-lg rounded-2xl pointer-events-auto flex ring-1 ring-black/5`}>
          <div className="flex-1 w-0 p-4">
            <div className="flex items-start">
              <div className="flex-shrink-0 pt-0.5 text-xl">
                ✍️
              </div>
              <div className="ml-3 flex-1">
                <p className="text-sm font-bold text-gray-950">
                  Signature Reminder
                </p>
                <p className="mt-1 text-xs text-gray-500 font-medium">
                  You have <span className="font-bold text-blue-600">{combinedText}</span> pending your verification and signature.
                </p>
              </div>
            </div>
          </div>
          <div className="flex border-l border-gray-100">
            <button
              onClick={() => {
                toast.dismiss(t.id);
              }}
              className="w-full border border-transparent rounded-none rounded-r-2xl p-4 flex items-center justify-center text-xs font-bold text-blue-600 hover:text-blue-500 focus:outline-none"
            >
              Dismiss
            </button>
          </div>
        </div>
      ), {
        duration: 8000,
        position: 'top-right'
      });
    }
  }, [pendingGRNCount, pendingDNCount, userProfile]);

  const handleSaveAsset = async (assetData: Omit<Asset, 'id' | 'createdAt'>) => {
    try {
      if (editingAsset) {
        await updateAsset(editingAsset.id, assetData);
        toast.success('Asset updated successfully');
      } else {
        const qty = assetData.quantity || 1;
        await addAsset(assetData);
        if (qty > 1) {
          toast.success(`${qty} assets added successfully`);
        } else {
          toast.success('Asset added successfully');
        }
      }
      setIsModalOpen(false);
      setEditingAsset(null);
    } catch (error) {
      toast.error('Failed to save asset');
    }
  };

  const handleDeleteAsset = async (id: string) => {
    try {
      await deleteAsset(id);
      toast.success('Asset deleted successfully');
    } catch (error) {
      toast.error('Failed to delete asset');
    }
  };

  const handleBatchDeleteAsset = async (ids: string[]) => {
    try {
      await deleteAssets(ids);
      toast.success(`${ids.length} assets deleted successfully`);
    } catch (error) {
      toast.error('Failed to delete assets');
    }
  };

  const handleDeleteAllAssets = async () => {
    try {
      const ids = assets.map(a => a.id);
      await deleteAssets(ids);
      toast.success('All assets deleted successfully');
    } catch (error) {
      toast.error('Failed to delete all assets');
    }
  };

  const handleEditAsset = (asset: Asset) => {
    setEditingAsset(asset);
    setIsModalOpen(true);
  };

  const handleShowQR = (asset: Asset) => {
    setSelectedAssetForQR(asset);
    setIsQRModalOpen(true);
  };

  const handleSaveProfile = async (name: string, password?: string) => {
    try {
      if (!user) return;
      
      // Update name in Firestore
      await updateUserProfile(user.uid, name);

      // If password was provided, update Auth password
      if (password) {
        if (!auth.currentUser) throw new Error('No active authenticated user session.');
        await updatePassword(auth.currentUser, password);
        toast.success('Profile and password updated successfully');
      } else {
        toast.success('Profile updated successfully');
      }
    } catch (error: any) {
      console.error('Failed to update profile:', error);
      if (error && error.code === 'auth/requires-recent-login') {
        toast.error('For security, changing your password requires recent sign-in. Please log out, sign back in, and try again.');
      } else {
        toast.error(error?.message || 'Failed to update profile');
      }
      throw error;
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F7FA]">
        <motion.div 
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
          className="text-primary"
        >
          <Loader2 size={48} />
        </motion.div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <Toaster position="top-right" />
        <Login />
      </>
    );
  }

  return (
    <Router>
      <div className="flex min-h-screen bg-[#F5F7FA] relative">
        <Toaster position="top-right" />
        
        {/* Mobile Sidebar Overlay */}
        <AnimatePresence>
          {isMobileSidebarOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileSidebarOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] lg:hidden"
            />
          )}
        </AnimatePresence>

        <Sidebar 
          collapsed={sidebarCollapsed}
          setCollapsed={setSidebarCollapsed}
          isMobileOpen={isMobileSidebarOpen}
          setIsMobileOpen={setIsMobileSidebarOpen}
          userRole={userProfile?.role || 'User'}
          pendingGRNCount={pendingGRNCount}
          pendingDNCount={pendingDNCount}
        />

        <main className="flex-1 flex flex-col min-w-0">
          <Navbar 
            userProfile={userProfile} 
            onMenuClick={() => setIsMobileSidebarOpen(true)}
            onProfileClick={() => setIsProfileModalOpen(true)}
          />

          <div className="p-4 sm:p-6 lg:p-8 flex-1 overflow-y-auto">
            <Routes>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={
                <Dashboard 
                  assets={assets} 
                  loading={assetsLoading} 
                  userProfile={userProfile}
                />
              } />
              
              <Route path="/assets" element={
                <div className="space-y-8">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Asset Inventory</h1>
                      <p className="text-gray-500 mt-1">Manage and track all IT hardware across sites.</p>
                    </div>
                    {(userProfile?.role === 'Admin' || userProfile?.role === 'Superadmin') && (
                      <div className="flex items-center gap-3 self-start">
                        <button 
                          id="add-asset-button"
                          onClick={() => { setEditingAsset(null); setIsModalOpen(true); }}
                          className="bg-[#1E3A8A] hover:bg-[#162E6F] text-white font-bold py-3 px-6 rounded-xl transition-all active:scale-95 shadow-sm flex items-center justify-center gap-2"
                        >
                          <Plus size={20} />
                          Add Asset
                        </button>
                      </div>
                    )}
                  </div>

                  <AssetTable 
                    assets={assets} 
                    onEdit={handleEditAsset} 
                    onDelete={handleDeleteAsset}
                    onBatchDelete={handleBatchDeleteAsset}
                    onDeleteAll={handleDeleteAllAssets}
                    onShowQR={handleShowQR}
                    userRole={userProfile?.role || 'User'}
                    loading={assetsLoading}
                  />
                </div>
              } />

              <Route path="/grn" element={<GRN userProfile={userProfile} />} />
              <Route path="/delivery-notes" element={<DeliveryNote userProfile={userProfile} />} />
              <Route path="/movements" element={<StockMovements userProfile={userProfile} />} />
              <Route path="/reports" element={<Reports assets={assets} />} />
              <Route path="/users" element={<UserManagement currentUserProfile={userProfile} />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </div>
        </main>

        <AssetModal 
          isOpen={isModalOpen} 
          onClose={() => { setIsModalOpen(false); setEditingAsset(null); }} 
          onSave={handleSaveAsset}
          editingAsset={editingAsset}
        />

        <ProfileModal
          isOpen={isProfileModalOpen}
          onClose={() => setIsProfileModalOpen(false)}
          userProfile={userProfile}
          onSave={handleSaveProfile}
        />

        <QRModal 
          isOpen={isQRModalOpen}
          onClose={() => setIsQRModalOpen(false)}
          asset={selectedAssetForQR}
        />
      </div>
    </Router>
  );
}
