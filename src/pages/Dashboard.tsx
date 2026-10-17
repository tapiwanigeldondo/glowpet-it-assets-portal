import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Laptop, 
  Printer, 
  Activity,
  AlertCircle,
  MapPin,
  Smartphone,
  Zap,
  Monitor,
  Package,
  Battery,
  Camera,
  HardDrive,
  MousePointer2,
  Keyboard,
  Router,
  Network,
  Speaker,
  Cctv,
  Shield,
  Cloud,
  PenTool
} from 'lucide-react';
import { motion } from 'framer-motion';
import StatCard from '../components/StatCard';
import DashboardCharts from '../components/DashboardCharts';
import { Asset, UserProfile, GRN } from '../types';
import { subscribeToGRNs } from '../services/documentService';
import { REGIONS, CATEGORY_COLORS, CATEGORY_MAP } from '../constants';
import { formatDate } from '../lib/utils';

interface DashboardProps {
  assets: Asset[];
  loading?: boolean;
  userProfile?: UserProfile | null;
}

const Dashboard: React.FC<DashboardProps> = ({ assets, loading = false, userProfile }) => {
  const navigate = useNavigate();
  const [selectedRegion, setSelectedRegion] = useState('All');
  const [pendingGRNs, setPendingGRNs] = useState<GRN[]>([]);

  useEffect(() => {
    if (!userProfile) return;
    const unsubscribe = subscribeToGRNs((grns) => {
      const pending = grns.filter(g => 
        g.deleted !== true && (
          (g.receivedBy === userProfile.uid && !g.receivedBySignature) ||
          (g.authorisedBy === userProfile.uid && !g.authorisedBySignature)
        )
      );
      setPendingGRNs(pending);
    });
    return unsubscribe;
  }, [userProfile]);

  const filteredAssets = useMemo(() => {
    if (selectedRegion === 'All') return assets;
    return assets.filter(a => a.region === selectedRegion);
  }, [assets, selectedRegion]);

  const totalDevices = filteredAssets.length;
  const totalComputers = filteredAssets.filter(a => a.deviceType === 'Computer').length;
  const totalPrinters = filteredAssets.filter(a => a.deviceType === 'Printer').length;
  const totalMobile = filteredAssets.filter(a => a.deviceType === 'Cellphone').length;
  
  const totalNetworking = filteredAssets.filter(a => ['Router', 'Switch'].includes(a.deviceType)).length;
  const totalAV = filteredAssets.filter(a => ['Amplifyer', 'CCTV Equipment'].includes(a.deviceType)).length;
  const totalAccessories = filteredAssets.filter(a => ['Charger', 'Powerbank', 'Mouse', 'Toner Cartridge', 'Camera', 'Harddrive', 'Keyboard'].includes(a.deviceType)).length;
  const workingDevices = filteredAssets.filter(a => a.status === 'Working').length;
  const nonWorkingDevices = filteredAssets.filter(a => a.status === 'Non-working').length;
  const esetActive = filteredAssets.filter(a => a.deviceType === 'Computer' && a.esetStatus === 'Active').length;
  const esetInactive = filteredAssets.filter(a => a.deviceType === 'Computer' && a.esetStatus === 'Inactive').length;
  const oneDriveLogged = filteredAssets.filter(a => a.deviceType === 'Computer' && a.oneDriveStatus === 'Logged In').length;
  const oneDriveNotLogged = filteredAssets.filter(a => a.deviceType === 'Computer' && a.oneDriveStatus === 'Not Logged In').length;



  const getCategoryColor = (deviceType: string) => {
    for (const [category, types] of Object.entries(CATEGORY_MAP)) {
      if ((types as string[]).includes(deviceType)) {
        return CATEGORY_COLORS[category] || '#9CA3AF';
      }
    }
    return '#9CA3AF';
  };

  const getIconForType = (type: string) => {
    switch (type) {
      case 'Computer': return Monitor;
      case 'Printer': return Printer;
      case 'Cellphone': return Smartphone;
      case 'Toner Cartridge': return Package;
      case 'Charger': return Zap;
      case 'Powerbank': return Battery;
      case 'Camera': return Camera;
      case 'Harddrive': return HardDrive;
      case 'Mouse': return MousePointer2;
      case 'Keyboard': return Keyboard;
      case 'Router': return Router;
      case 'Switch': return Network;
      case 'Amplifyer': return Speaker;
      case 'CCTV Equipment': return Cctv;
      default: return Monitor;
    }
  };

  if (loading) {
    return (
      <div className="space-y-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="h-8 w-64 skeleton" />
            <div className="h-4 w-96 skeleton" />
          </div>
          <div className="h-10 w-48 skeleton" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {[1, 2, 3, 4, 5, 6, 7].map(i => <div key={i} className="h-32 skeleton" />)}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-80 skeleton" />
          <div className="h-80 skeleton" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 tracking-tight">System Overview</h1>
          <p className="text-gray-500 mt-1 font-medium text-sm sm:text-base">Asset Management Portal</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <div className="flex items-center gap-2 px-3 sm:px-4 py-2 bg-green-50 text-green-700 rounded-full border border-green-100 text-xs sm:text-sm font-bold">
            <Activity size={16} />
            <span className="whitespace-nowrap">System Live</span>
          </div>
        </div>
      </div>





      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        <StatCard 
          icon={Monitor} 
          label="Total Assets" 
          value={totalDevices} 
          color="bg-[#1E3A8A]" 
          onClick={() => navigate('/assets', { state: { filters: { type: 'All', status: 'All' } } })}
        />
        <StatCard 
          icon={Activity} 
          label="Working Devices" 
          value={workingDevices} 
          subValue={`/ ${nonWorkingDevices} Non-working`}
          color="bg-[#16A34A]" 
          onClick={() => navigate('/assets', { state: { filters: { status: 'Working' } } })}
        />
        <StatCard 
          icon={Shield} 
          label="ESET Active" 
          value={esetActive} 
          subValue={`/ ${esetInactive} Inactive`}
          color="bg-emerald-500" 
          onClick={() => navigate('/assets')}
        />
        <StatCard 
          icon={Cloud} 
          label="OneDrive Logged In" 
          value={oneDriveLogged} 
          subValue={`/ ${oneDriveNotLogged} Logged out`}
          color="bg-sky-500" 
          onClick={() => navigate('/assets')}
        />
      </div>

      <DashboardCharts assets={filteredAssets} />

      <div className="grid grid-cols-1 gap-6">
        <div className="card">
          <h3 className="text-lg font-bold text-gray-900 mb-4">Recent Activity ({selectedRegion})</h3>
          <div className="space-y-4">
            {filteredAssets.slice(0, 5).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)).map((asset, index) => (
              <div key={asset.id || `recent-${index}`} className="flex items-center justify-between p-4 rounded-xl bg-gray-50 border border-gray-100 hover:bg-gray-100 transition-all">
                <div className="flex items-center gap-4">
                  <div 
                    className="w-10 h-10 rounded-lg border flex items-center justify-center shadow-sm"
                    style={{ 
                      backgroundColor: `${getCategoryColor(asset.deviceType)}10`,
                      borderColor: `${getCategoryColor(asset.deviceType)}30`,
                      color: getCategoryColor(asset.deviceType)
                    }}
                  >
                    {React.createElement(getIconForType(asset.deviceType), { size: 18 })}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-gray-900">{String(asset.serialNumber || 'N/A')}</p>
                    <p className="text-xs text-gray-500 font-medium">{String(asset.site || 'N/A')} • {String(asset.description || 'No description')}</p>
                  </div>
                </div>
                <div className="text-right">
                  <span className={`badge ${
                    asset.status === 'Working' 
                      ? 'badge-success' 
                      : 'badge-danger'
                  }`}>
                    {String(asset.status)}
                  </span>
                  <p className="text-[10px] text-gray-400 font-bold mt-1">
                    {formatDate(asset.createdAt)}
                  </p>
                </div>
              </div>
            ))}
            {filteredAssets.length === 0 && (
              <div className="text-center py-12 text-gray-400 italic font-medium">
                No recent activity found for this region.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
