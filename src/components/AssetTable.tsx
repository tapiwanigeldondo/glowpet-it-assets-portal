import React, { useState, useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { 
  Edit2, 
  Trash2, 
  Search, 
  Filter, 
  ChevronLeft, 
  ChevronRight,
  Laptop,
  Printer,
  QrCode,
  MoreVertical,
  Smartphone,
  Package,
  Zap,
  Battery,
  Camera,
  HardDrive,
  MousePointer2,
  Monitor,
  Keyboard,
  Router,
  Network,
  Speaker,
  Cctv,
  FileSpreadsheet,
  FileText,
  CheckSquare,
  Square,
  AlertTriangle,
  X,
  Upload
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Asset, UserRole, CustomDepartment, CustomDeviceType } from '../types';
import { REGIONS, SITES, Region, DEPARTMENTS } from '../constants';
import { subscribeToCustomDepartments, subscribeToCustomDeviceTypes } from '../services/assetService';
import { formatDate, getCompanyLogoDataUrl } from '../lib/utils';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { toast } from 'react-hot-toast';
import ExcelImportModal from './ExcelImportModal';

interface AssetTableProps {
  assets: Asset[];
  onEdit: (asset: Asset) => void;
  onDelete: (id: string) => void;
  onBatchDelete: (ids: string[]) => void;
  onDeleteAll: () => void;
  onShowQR: (asset: Asset) => void;
  userRole: UserRole;
  loading?: boolean;
}

const AssetTable: React.FC<AssetTableProps> = ({ 
  assets, 
  onEdit, 
  onDelete, 
  onBatchDelete, 
  onDeleteAll,
  onShowQR, 
  userRole, 
  loading = false
}) => {
  const location = useLocation();
  const initialFilters = location.state?.filters;
  
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState(initialFilters?.type || 'All');
  const [filterStatus, setFilterStatus] = useState(initialFilters?.status || 'All');
  const [filterDepartment, setFilterDepartment] = useState('All');
  const [filterSite, setFilterSite] = useState('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<{ isOpen: boolean; ids: string[]; isAll: boolean }>({ isOpen: false, ids: [], isAll: false });
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [customDepts, setCustomDepts] = useState<CustomDepartment[]>([]);
  const [customDeviceTypes, setCustomDeviceTypes] = useState<CustomDeviceType[]>([]);
  const itemsPerPage = 8;

  useEffect(() => {
    const unsubDepts = subscribeToCustomDepartments(setCustomDepts);
    const unsubDeviceTypes = subscribeToCustomDeviceTypes(setCustomDeviceTypes);
    return () => {
      unsubDepts();
      unsubDeviceTypes();
    };
  }, []);

  // Reset filters when initialFilters change
  useEffect(() => {
    if (initialFilters) {
      if (initialFilters.type) setFilterType(initialFilters.type);
      if (initialFilters.status) setFilterStatus(initialFilters.status);
      setCurrentPage(1);
    }
  }, [initialFilters]);

  const DEFAULT_TYPES = [
    'Computer',
    'Printer',
    'Cellphone',
    'Toner Cartridge',
    'Charger',
    'Powerbank',
    'Camera',
    'Harddrive',
    'Mouse',
    'Keyboard',
    'Router',
    'Switch',
    'Amplifyer',
    'CCTV Equipment'
  ];

  const uniqueDeviceTypes = useMemo(() => {
    const customNames = customDeviceTypes.map(t => t.name);
    const assetNames = assets.map(a => a.deviceType).filter(Boolean);
    return [...new Set([...DEFAULT_TYPES, ...customNames, ...assetNames])].sort();
  }, [customDeviceTypes, assets]);

  const availableSites = useMemo(() => {
    const allPredefinedSites = Object.values(SITES).flat();
    const assetSites = assets.map(a => a.site).filter(Boolean);
    return [...new Set([...allPredefinedSites, ...assetSites])].sort();
  }, [assets]);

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

  const filteredAssets = assets
    .filter(asset => {
      const matchesSearch = String(asset.serialNumber || '').toLowerCase().includes(search.toLowerCase()) ||
                           String(asset.imeiNumber || '').toLowerCase().includes(search.toLowerCase()) ||
                           String(asset.assignedUser || '').toLowerCase().includes(search.toLowerCase()) ||
                           String(asset.department || '').toLowerCase().includes(search.toLowerCase()) ||
                           String(asset.description || '').toLowerCase().includes(search.toLowerCase());
      const matchesType = filterType === 'All' || asset.deviceType === filterType;
      
      let matchesStatus = true;
      if (filterStatus === 'Working') matchesStatus = asset.status === 'Working';
      else if (filterStatus === 'Non-working') matchesStatus = asset.status === 'Non-working';
      else if (filterStatus === 'eset:Active') matchesStatus = asset.deviceType === 'Computer' && asset.esetStatus === 'Active';
      else if (filterStatus === 'eset:Inactive') matchesStatus = asset.deviceType === 'Computer' && asset.esetStatus === 'Inactive';
      else if (filterStatus === 'onedrive:Logged In') matchesStatus = asset.deviceType === 'Computer' && asset.oneDriveStatus === 'Logged In';
      else if (filterStatus === 'onedrive:Not Logged In') matchesStatus = asset.deviceType === 'Computer' && asset.oneDriveStatus === 'Not Logged In';

      const matchesDepartment = filterDepartment === 'All' || asset.department === filterDepartment || asset.region === filterDepartment;
      const matchesSite = filterSite === 'All' || asset.site === filterSite;
      return matchesSearch && matchesType && matchesStatus && matchesDepartment && matchesSite;
    })
    .sort((a, b) => {
      const timeA = a.createdAt?.seconds || 0;
      const timeB = b.createdAt?.seconds || 0;
      return timeB - timeA;
    });

  const totalPages = Math.ceil(filteredAssets.length / itemsPerPage);
  const paginatedAssets = filteredAssets.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const toggleSelectAll = () => {
    if (selectedIds.length === paginatedAssets.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(paginatedAssets.map(a => a.id));
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const handleDeleteClick = (id: string) => {
    setConfirmDelete({ isOpen: true, ids: [id], isAll: false });
  };

  const handleBatchDeleteClick = () => {
    setConfirmDelete({ isOpen: true, ids: selectedIds, isAll: false });
  };

  const handleDeleteAllClick = () => {
    setConfirmDelete({ isOpen: true, ids: [], isAll: true });
  };

  const confirmDeletion = () => {
    if (confirmDelete.isAll) {
      onDeleteAll();
    } else if (confirmDelete.ids.length === 1) {
      onDelete(confirmDelete.ids[0]);
    } else {
      onBatchDelete(confirmDelete.ids);
      setSelectedIds([]);
    }
    setConfirmDelete({ isOpen: false, ids: [], isAll: false });
  };

  const handleExportExcel = () => {
    try {
      const exportData = filteredAssets.map((asset, index) => ({
        '#': index + 1,
        'Device Type': asset.deviceType,
        'Category': asset.category,
        'Serial Number': asset.serialNumber || asset.imeiNumber || 'N/A',
        'Asset Number': asset.assetNumber || 'N/A',
        'Issued As': asset.issuedAs || 'N/A',
        'Issued Date': asset.issuedDate || 'N/A',
        'OneDrive Status': asset.deviceType === 'Computer' ? (asset.oneDriveStatus || 'N/A') : 'N/A',
        'ESET Status': asset.deviceType === 'Computer' ? (asset.esetStatus || 'N/A') : 'N/A',
        'Last Checked': asset.lastChecked || 'N/A',
        'Status': asset.status,
        'Condition': asset.condition || 'Good',
        'Assigned To': asset.assignedUser || 'N/A',
        'Department': asset.department || asset.region || 'N/A',
        'Description': asset.description || 'No description',
        'Created At': formatDate(asset.createdAt) || 'N/A'
      }));

      const headerRows = [
        ['GLOW PETROLEUM - ASSET INVENTORY REPORT'],
        [`Generated on: ${new Date().toLocaleString()}`],
        [] // empty spacer row
      ];

      const ws = XLSX.utils.aoa_to_sheet(headerRows);
      XLSX.utils.sheet_add_json(ws, exportData, { origin: 'A4' });

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Assets');
      XLSX.writeFile(wb, `Asset_Inventory_${new Date().toISOString().split('T')[0]}.xlsx`);
      toast.success('Excel report downloaded');
    } catch (error) {
      toast.error('Failed to generate Excel report');
    }
  };

  const handleExportPDF = () => {
    try {
      const doc = new jsPDF('l', 'mm', 'a4');
      
      const logoUrl = getCompanyLogoDataUrl();
      if (logoUrl) {
        doc.addImage(logoUrl, 'JPEG', 14, 10, 50, 15);
      }
      
      doc.setFontSize(18);
      doc.text('Asset Inventory Report', 14, 34);
      doc.setFontSize(11);
      doc.setTextColor(100);
      doc.text(`Generated on: ${new Date().toLocaleString()}`, 14, 40);
      
      const tableData = filteredAssets.map((asset, index) => [
        index + 1,
        asset.deviceType,
        asset.serialNumber || asset.imeiNumber || 'N/A',
        asset.assetNumber || 'N/A',
        asset.issuedAs || 'N/A',
        asset.issuedDate || 'N/A',
        asset.deviceType === 'Computer' ? (asset.oneDriveStatus || 'N/A') : 'N/A',
        asset.deviceType === 'Computer' ? (asset.esetStatus || 'N/A') : 'N/A',
        asset.lastChecked || 'N/A',
        asset.status,
        asset.condition || 'Good',
        asset.assignedUser || 'N/A',
        asset.department || asset.region || 'N/A'
      ]);

      autoTable(doc, {
        startY: 46,
        head: [['#', 'Type', 'Serial/ID', 'Ops #', 'Issued', 'Issued Date', 'OneDrive', 'ESET', 'Checked', 'Status', 'Condition', 'Assigned To', 'Dept/Region']],
        body: tableData,
        theme: 'striped',
        headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255] },
        styles: { fontSize: 7, cellPadding: 1.5 }
      });

      doc.save(`Asset_Inventory_${new Date().toISOString().split('T')[0]}.pdf`);
      toast.success('PDF report downloaded');
    } catch (error) {
      toast.error('Failed to generate PDF report');
    }
  };

  return (
    <div className="card !p-0 overflow-hidden">
      <div className="p-4 sm:p-6 border-b border-gray-100 flex flex-col xl:flex-row xl:items-center justify-between gap-4 bg-white">
        <div className="flex flex-col md:flex-row md:items-center gap-3 flex-1">
          <div className="relative w-full md:max-w-[300px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input
              type="text"
              placeholder="Search by serial or user..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field pl-10 !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white w-full"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="input-field text-xs sm:text-sm !w-auto !py-1.5 !bg-[#F9FAFB] border-[#E5E7EB]"
            >
              <option value="All">All Types</option>
              {uniqueDeviceTypes.map(type => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="input-field text-xs sm:text-sm !w-auto !py-1.5 !bg-[#F9FAFB] border-[#E5E7EB]"
            >
              <option value="All">All Status</option>
              <optgroup label="Device Status">
                <option value="Working">Working</option>
                <option value="Non-working">Non-working</option>
              </optgroup>
              <optgroup label="ESET Status">
                <option value="eset:Active">ESET Active</option>
                <option value="eset:Inactive">ESET Inactive</option>
              </optgroup>
              <optgroup label="OneDrive Status">
                <option value="onedrive:Logged In">Logged In</option>
                <option value="onedrive:Not Logged In">Logged Out</option>
              </optgroup>
            </select>
            <select
              value={filterDepartment}
              onChange={(e) => setFilterDepartment(e.target.value)}
              className="input-field text-xs sm:text-sm !w-auto !py-1.5 !bg-[#F9FAFB] border-[#E5E7EB]"
            >
              <option value="All">All Departments/Regions</option>
              {[...new Set([...REGIONS, ...DEPARTMENTS, ...customDepts.map(d => d.name)])].sort().map(d => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>

          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(userRole === 'Admin' || userRole === 'Superadmin') && (
            <button
              onClick={() => setIsImportModalOpen(true)}
              className="flex items-center gap-2 px-3 py-1.5 bg-[#1E3A8A]/5 text-[#1E3A8A] border border-[#1E3A8A]/10 rounded-lg text-xs font-bold hover:bg-[#1E3A8A]/10 transition-all"
              title="Import from Excel"
            >
              <Upload size={16} />
              Import
            </button>
          )}
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-2 px-3 py-1.5 bg-green-50 text-green-700 border border-green-100 rounded-lg text-xs font-bold hover:bg-green-100 transition-all"
            title="Export to Excel"
          >
            <FileSpreadsheet size={16} />
            Excel
          </button>
          <button
            onClick={handleExportPDF}
            className="flex items-center gap-2 px-3 py-1.5 bg-red-50 text-red-700 border border-red-100 rounded-lg text-xs font-bold hover:bg-red-100 transition-all"
            title="Export to PDF"
          >
            <FileText size={16} />
            PDF
          </button>
          {(userRole === 'Admin' || userRole === 'Superadmin') && assets.length > 0 && (
            <button
              onClick={handleDeleteAllClick}
              className="flex items-center gap-2 px-3 py-1.5 bg-red-600 text-white rounded-lg text-xs font-bold hover:bg-red-700 transition-all shadow-sm ml-2"
              title="Delete All Assets"
            >
              <Trash2 size={16} />
              Delete All
            </button>
          )}
        </div>
      </div>

      {selectedIds.length > 0 && (userRole === 'Admin' || userRole === 'Superadmin') && (
        <motion.div 
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="px-6 py-3 bg-blue-50 border-b border-blue-100 flex items-center justify-between"
        >
          <div className="flex items-center gap-3">
            <CheckSquare size={18} className="text-primary" />
            <span className="text-sm font-bold text-primary">{selectedIds.length} assets selected</span>
          </div>
          <button 
            onClick={handleBatchDeleteClick}
            className="flex items-center gap-2 px-4 py-1.5 bg-red-600 text-white rounded-lg text-xs font-bold hover:bg-red-700 transition-all shadow-sm"
          >
            <Trash2 size={16} />
            Delete Selected
          </button>
        </motion.div>
      )}

      <div className="overflow-x-auto hidden md:block">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr>
              <th className="table-header w-12">
                {(userRole === 'Admin' || userRole === 'Superadmin') && (
                  <button 
                    onClick={toggleSelectAll}
                    className="text-gray-400 hover:text-primary transition-colors"
                  >
                    {selectedIds.length === paginatedAssets.length && paginatedAssets.length > 0 ? (
                      <CheckSquare size={18} className="text-primary" />
                    ) : (
                      <Square size={18} />
                    )}
                  </button>
                )}
              </th>
              <th className="table-header w-12 whitespace-nowrap">#</th>
              <th className="table-header whitespace-nowrap">Device</th>
              <th className="table-header whitespace-nowrap">Description</th>
              <th className="table-header whitespace-nowrap">Asset #</th>
              <th className="table-header whitespace-nowrap">Serial Number</th>
              <th className="table-header whitespace-nowrap">Issued As</th>
              <th className="table-header whitespace-nowrap">Issued Date</th>
              <th className="table-header whitespace-nowrap">OneDrive</th>
              <th className="table-header whitespace-nowrap">ESET</th>
              <th className="table-header whitespace-nowrap">Last Checked</th>
              <th className="table-header whitespace-nowrap">Status</th>
              <th className="table-header whitespace-nowrap">Condition</th>
              <th className="table-header whitespace-nowrap">Assigned To</th>
              <th className="table-header whitespace-nowrap">Department/Region</th>
              <th className="table-header text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody>
            <AnimatePresence mode="popLayout">
              {loading ? (
                [...Array(5)].map((_, i) => (
                  <tr key={`skeleton-${i}`} className="table-row">
                    <td className="table-cell"><div className="h-4 w-4 skeleton" /></td>
                    <td className="table-cell"><div className="h-8 w-32 skeleton" /></td>
                    <td className="table-cell"><div className="h-6 w-24 skeleton" /></td>
                    <td className="table-cell"><div className="h-6 w-24 skeleton" /></td>
                    <td className="table-cell"><div className="h-6 w-20 skeleton" /></td>
                    <td className="table-cell"><div className="h-6 w-24 skeleton" /></td>
                    <td className="table-cell"><div className="h-6 w-24 skeleton" /></td>
                    <td className="table-cell"><div className="h-6 w-32 skeleton" /></td>
                    <td className="table-cell text-right"><div className="h-8 w-24 skeleton ml-auto" /></td>
                  </tr>
                ))
              ) : (
                paginatedAssets.map((asset, index) => (
                  <motion.tr
                    key={asset.id}
                    layout
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="table-row"
                  >
                    <td className="table-cell">
                      {(userRole === 'Admin' || userRole === 'Superadmin') && (
                        <button 
                          onClick={() => toggleSelect(asset.id)}
                          className="text-gray-400 hover:text-primary transition-colors"
                        >
                          {selectedIds.includes(asset.id) ? (
                            <CheckSquare size={18} className="text-primary" />
                          ) : (
                            <Square size={18} />
                          )}
                        </button>
                      )}
                    </td>
                    <td className="table-cell whitespace-nowrap">
                      <span className="text-xs font-bold text-gray-400">
                        {(currentPage - 1) * itemsPerPage + index + 1}
                      </span>
                    </td>
                    <td className="table-cell whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-primary/5 flex items-center justify-center text-primary">
                          {React.createElement(getIconForType(asset.deviceType), { size: 16 })}
                        </div>
                        <div>
                          <span className="text-xs font-bold text-gray-900 block">{asset.deviceType}</span>
                          <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">{asset.category}</span>
                        </div>
                      </div>
                    </td>
                    <td className="table-cell max-w-[200px]">
                      <span className="text-xs text-gray-500 line-clamp-1 italic" title={asset.description}>
                        {asset.description || '-'}
                      </span>
                    </td>
                    <td className="table-cell whitespace-nowrap">
                      <span className="text-xs font-semibold text-gray-600">
                        {asset.assetNumber || '-'}
                      </span>
                    </td>
                    <td className="table-cell whitespace-nowrap">
                      <span className="font-mono text-[10px] font-semibold text-gray-600 bg-gray-100 px-2 py-1 rounded">
                        {String(asset.serialNumber || asset.imeiNumber || '-')}
                      </span>
                    </td>
                    <td className="table-cell whitespace-nowrap">
                      <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                        asset.issuedAs === 'New' 
                          ? 'bg-blue-50 text-blue-700' 
                          : asset.issuedAs === 'Preowned'
                          ? 'bg-orange-50 text-orange-700'
                          : 'bg-gray-50 text-gray-700'
                      }`}>
                        {asset.issuedAs || 'N/A'}
                      </span>
                    </td>
                    <td className="table-cell text-[10px] text-gray-600 whitespace-nowrap">
                      {formatDate(asset.issuedDate)}
                    </td>
                    <td className="table-cell whitespace-nowrap">
                      {asset.deviceType === 'Computer' ? (
                        <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                          asset.oneDriveStatus === 'Logged In' ? 'bg-green-50 text-green-700' : 'bg-gray-50 text-gray-700'
                        }`}>
                          {asset.oneDriveStatus || '-'}
                        </span>
                      ) : (
                        <span className="text-[10px] text-gray-400 font-medium px-2 py-0.5">-</span>
                      )}
                    </td>
                    <td className="table-cell whitespace-nowrap">
                      {asset.deviceType === 'Computer' ? (
                        <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                          asset.esetStatus === 'Active' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
                        }`}>
                          {asset.esetStatus || '-'}
                        </span>
                      ) : (
                        <span className="text-[10px] text-gray-400 font-medium px-2 py-0.5">-</span>
                      )}
                    </td>
                    <td className="table-cell text-[10px] text-gray-600 whitespace-nowrap">
                      {formatDate(asset.lastChecked)}
                    </td>
                    <td className="table-cell whitespace-nowrap">
                      <span className={`badge !text-[10px] ${
                        asset.status === 'Working' 
                          ? 'badge-success' 
                          : 'badge-danger'
                      }`}>
                        {String(asset.status)}
                      </span>
                    </td>
                    <td className="table-cell whitespace-nowrap">
                      <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                        (asset.condition || 'Good') === 'Good' 
                          ? 'bg-green-50 text-green-700' 
                          : asset.condition === 'Fair'
                          ? 'bg-yellow-50 text-yellow-700'
                          : asset.condition === 'Bad'
                          ? 'bg-orange-50 text-orange-700'
                          : 'bg-red-50 text-red-700'
                      }`}>
                        {String(asset.condition || 'Good')}
                      </span>
                    </td>
                    <td className="table-cell whitespace-nowrap">
                      <span className="text-xs font-semibold text-gray-700">
                        {asset.assignedUser || '-'}
                      </span>
                    </td>
                    <td className="table-cell whitespace-nowrap">
                      <span className="text-xs font-semibold text-gray-700">
                        {asset.department || asset.region || '-'}
                      </span>
                    </td>
                    <td className="table-cell text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        <button 
                          onClick={() => onShowQR(asset)}
                          className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-primary transition-all"
                          title="QR Code"
                        >
                          <QrCode size={16} />
                        </button>
                        {(userRole === 'Admin' || userRole === 'Superadmin') && (
                          <>
                            <button 
                              onClick={() => onEdit(asset)}
                              className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-primary transition-all"
                              title="Edit"
                            >
                              <Edit2 size={16} />
                            </button>
                            <button 
                              onClick={() => handleDeleteClick(asset.id)}
                              className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-red-500 transition-all"
                              title="Delete"
                            >
                              <Trash2 size={16} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </motion.tr>
                ))
              )}
            </AnimatePresence>
          </tbody>
        </table>
      </div>

      {/* Mobile Card View */}
      <div className="md:hidden divide-y divide-gray-100">
        {loading ? (
          [...Array(3)].map((_, i) => (
            <div key={`skeleton-card-${i}`} className="p-4 space-y-3">
              <div className="flex justify-between items-center">
                <div className="h-6 w-32 skeleton" />
                <div className="h-6 w-16 skeleton" />
              </div>
              <div className="h-4 w-full skeleton" />
              <div className="h-4 w-2/3 skeleton" />
            </div>
          ))
        ) : (
          paginatedAssets.map((asset) => (
            <motion.div
              key={asset.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="p-4 space-y-3"
            >
              <div className="flex justify-between items-start">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-primary/5 flex items-center justify-center text-primary">
                    {React.createElement(getIconForType(asset.deviceType), { size: 16 })}
                  </div>
                  <div>
                    <p className="font-bold text-gray-900">{asset.deviceType}</p>
                    <p className="text-[10px] font-mono font-semibold text-gray-500">
                      {String(asset.serialNumber || asset.imeiNumber || '-')}
                    </p>
                  </div>
                </div>
                <span className={`badge ${
                  asset.status === 'Active' || asset.status === 'Working' 
                    ? 'badge-success' 
                    : asset.status === 'Faulty' || asset.status === 'Non-working'
                    ? 'badge-danger'
                    : asset.status === 'In Repair'
                    ? 'badge-warning'
                    : 'badge-neutral'
                }`}>
                  {String(asset.status)}
                </span>
                <span className={`text-[10px] font-bold px-2 py-1 rounded-lg ${
                  (asset.condition || 'Good') === 'Good' 
                    ? 'bg-green-50 text-green-600 border border-green-100' 
                    : asset.condition === 'Fair'
                    ? 'bg-yellow-50 text-yellow-600 border border-yellow-100'
                    : asset.condition === 'Bad'
                    ? 'bg-orange-50 text-orange-600 border border-orange-100'
                    : 'bg-red-50 text-red-600 border border-red-100'
                }`}>
                  {String(asset.condition || 'Good')}
                </span>
              </div>
              
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <p className="text-gray-400 uppercase tracking-wider font-bold text-[9px]">Assigned To</p>
                  <p className="text-gray-700 font-semibold">{asset.assignedUser || 'Unassigned'}</p>
                </div>
                <div>
                  <p className="text-gray-400 uppercase tracking-wider font-bold text-[9px]">Department/Region</p>
                  <p className="text-gray-700 font-semibold">{asset.department || asset.region || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-gray-400 uppercase tracking-wider font-bold text-[9px]">Issued As</p>
                  <p className="text-gray-700 font-semibold">{asset.issuedAs || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-gray-400 uppercase tracking-wider font-bold text-[9px]">Issued Date</p>
                  <p className="text-gray-700 font-semibold">{formatDate(asset.issuedDate)}</p>
                </div>
                <div>
                  <p className="text-gray-400 uppercase tracking-wider font-bold text-[9px]">Last Checked</p>
                  <p className="text-gray-700 font-semibold">{formatDate(asset.lastChecked)}</p>
                </div>
              </div>

              <p className="text-xs text-gray-600 line-clamp-2 italic">{asset.description || 'No description'}</p>

              <div className="flex items-center justify-between pt-2">
                <div className="flex gap-2">
                </div>
                <div className="flex gap-2">
                  <button onClick={() => onShowQR(asset)} className="p-2 hover:bg-gray-100 rounded-lg text-gray-400"><QrCode size={16} /></button>
                  {(userRole === 'Admin' || userRole === 'Superadmin') && (
                    <>
                      <button onClick={() => onEdit(asset)} className="p-2 hover:bg-gray-100 rounded-lg text-gray-400"><Edit2 size={16} /></button>
                      <button onClick={() => handleDeleteClick(asset.id)} className="p-2 hover:bg-gray-100 rounded-lg text-gray-400"><Trash2 size={16} /></button>
                    </>
                  )}
                </div>
              </div>
            </motion.div>
          ))
        )}
      </div>

      <div className="p-4 bg-gray-50 border-t border-gray-100 flex items-center justify-between">
        <p className="text-xs font-medium text-gray-500">
          Showing <span className="text-gray-900">{Math.min(filteredAssets.length, (currentPage - 1) * itemsPerPage + 1)}</span> to <span className="text-gray-900">{Math.min(filteredAssets.length, currentPage * itemsPerPage)}</span> of <span className="text-gray-900">{filteredAssets.length}</span> assets
        </p>
        <div className="flex items-center gap-2">
          <button
            disabled={currentPage === 1}
            onClick={() => setCurrentPage(p => p - 1)}
            className="p-1.5 rounded-lg hover:bg-white hover:shadow-sm text-gray-500 disabled:opacity-30 transition-all border border-transparent hover:border-gray-200"
          >
            <ChevronLeft size={18} />
          </button>
          <span className="text-xs font-bold text-gray-700 px-2">Page {currentPage} of {totalPages || 1}</span>
          <button
            disabled={currentPage === totalPages || totalPages === 0}
            onClick={() => setCurrentPage(p => p + 1)}
            className="p-1.5 rounded-lg hover:bg-white hover:shadow-sm text-gray-500 disabled:opacity-30 transition-all border border-transparent hover:border-gray-200"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      {/* Confirmation Modal */}
      <AnimatePresence>
        {confirmDelete.isOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setConfirmDelete({ isOpen: false, ids: [] })}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden"
            >
              <div className="p-8">
                <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center text-red-600 mb-6 mx-auto">
                  <AlertTriangle size={32} />
                </div>
                <h3 className="text-xl font-bold text-gray-900 text-center mb-2">
                  Confirm Deletion
                </h3>
                <p className="text-gray-500 text-center mb-8">
                  {confirmDelete.isAll
                    ? `Are you sure you want to delete ALL ${assets.length} assets? This action is permanent and cannot be undone.`
                    : confirmDelete.ids.length === 1 
                    ? "Are you sure you want to delete this asset? This action cannot be undone."
                    : `Are you sure you want to delete ${confirmDelete.ids.length} selected assets? This action cannot be undone.`}
                </p>
                <div className="flex gap-4">
                  <button
                    onClick={() => setConfirmDelete({ isOpen: false, ids: [] })}
                    className="flex-1 px-6 py-3 bg-gray-100 text-gray-700 font-bold rounded-xl hover:bg-gray-200 transition-all"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={confirmDeletion}
                    className="flex-1 px-6 py-3 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 transition-all shadow-lg shadow-red-200"
                  >
                    Delete
                  </button>
                </div>
              </div>
              <button 
                onClick={() => setConfirmDelete({ isOpen: false, ids: [], isAll: false })}
                className="absolute top-4 right-4 p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-xl transition-all"
              >
                <X size={20} />
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <ExcelImportModal 
        isOpen={isImportModalOpen} 
        onClose={() => setIsImportModalOpen(false)} 
      />
    </div>
  );
};

export default AssetTable;
