import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Plus, 
  Trash2, 
  Save, 
  FileText, 
  Package, 
  Monitor, 
  Search, 
  X, 
  Calendar, 
  User, 
  MapPin, 
  Hash, 
  PenTool, 
  Check, 
  Loader2, 
  Lock,
  Printer, 
  Download,
  Filter,
  FileSpreadsheet,
  ChevronDown,
  RotateCcw,
  CheckCircle2,
  Clock,
  Layers,
  FileCheck
} from 'lucide-react';
import { 
  createGRN, 
  subscribeToGRNs, 
  subscribeToDeliveryNotes,
  signGRNDocument, 
  softDeleteGRN 
} from '../services/documentService';
import { UserProfile, GRN as GRNType, DeliveryNote as DNType, CustomDepartment, CustomDeviceType } from '../types';
import { REGIONS, SITES, Region, AssetCategory, CATEGORIES, CATEGORY_MAP, DEPARTMENTS } from '../constants';
import { subscribeToCustomDepartments, subscribeToCustomDeviceTypes } from '../services/assetService';
import { subscribeToUserSignature, ESignature, subscribeToAllUsers } from '../services/userService';
import { toast } from 'react-hot-toast';
import { format } from 'date-fns';
import { formatDate, getCompanyLogoDataUrl } from '../lib/utils';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { 
  exportGRNReportToExcel,
  exportGRNReportToPDF,
  exportCombinedGRNAndDNToExcel,
  exportCombinedGRNAndDNToPDF,
  exportSingleGRNToPDF,
  exportSingleGRNToExcel,
  StockExportFilterSummary
} from '../services/stockExportService';

const MONTHS = [
  { value: 0, label: 'January' },
  { value: 1, label: 'February' },
  { value: 2, label: 'March' },
  { value: 3, label: 'April' },
  { value: 4, label: 'May' },
  { value: 5, label: 'June' },
  { value: 6, label: 'July' },
  { value: 7, label: 'August' },
  { value: 8, label: 'September' },
  { value: 9, label: 'October' },
  { value: 10, label: 'November' },
  { value: 11, label: 'December' }
];

const getGRNDate = (grn: GRNType): Date | null => {
  if (grn.receivedDate) {
    const d = new Date(grn.receivedDate);
    if (!isNaN(d.getTime())) return d;
  }
  if (grn.timestamp?.seconds) {
    return new Date(grn.timestamp.seconds * 1000);
  }
  if (grn.timestamp) {
    const d = new Date(grn.timestamp);
    if (!isNaN(d.getTime())) return d;
  }
  return null;
};

interface GRNProps {
  userProfile: UserProfile | null;
}

export default function GRN({ userProfile }: GRNProps) {
  const [grns, setGrns] = useState<GRNType[]>([]);
  const [dns, setDns] = useState<DNType[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'create' | 'history' | 'pending'>('create');
  const [selectedGrn, setSelectedGrn] = useState<GRNType | null>(null);

  // Filters State (matching Stock Movements)
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'fully-signed' | 'pending' | 'pending-receiver' | 'pending-checker'>('all');
  const [filterRegion, setFilterRegion] = useState<string>('all');
  const [filterPeriod, setFilterPeriod] = useState<'all' | 'today' | 'thisWeek' | 'thisMonth' | 'lastMonth' | 'thisYear' | 'monthYear' | 'custom'>('all');
  const [filterMonth, setFilterMonth] = useState<number | 'all'>('all');
  const [filterYear, setFilterYear] = useState<number | 'all'>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  // Export State
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [exportingType, setExportingType] = useState<string | null>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  // Signature States
  const [currentUserSignature, setCurrentUserSignature] = useState<ESignature | null>(null);
  const [isSigning, setIsSigning] = useState(false);

  useEffect(() => {
    if (!userProfile?.uid) return;
    const unsub = subscribeToUserSignature(userProfile.uid, (sig) => {
      setCurrentUserSignature(sig);
    });
    return unsub;
  }, [userProfile?.uid]);

  // Close export menu on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setShowExportMenu(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const downloadPDF = (grn: GRNType) => {
    const doc = new jsPDF();
    
    const logoUrl = getCompanyLogoDataUrl();
    if (logoUrl) {
      doc.addImage(logoUrl, 'JPEG', 14, 10, 50, 15);
    }
    
    // Header
    doc.setFontSize(18);
    doc.setTextColor(30, 58, 138); // #1E3A8A
    doc.text('GOODS RECEIVED NOTE', 196, 20, { align: 'right' });
    
    doc.setFontSize(10);
    doc.setTextColor(107, 114, 128);
    doc.text(`Reference: ${grn.id.toUpperCase()}`, 196, 28, { align: 'right' });
    
    // Info Grid
    autoTable(doc, {
      startY: 40,
      head: [['Supplier', 'Order Number', 'Date Received', 'Delivery Location']],
      body: [[
        grn.supplier,
        grn.orderNumber || 'N/A',
        grn.receivedDate,
        grn.department
      ]],
      theme: 'grid',
      headStyles: { fillColor: [249, 250, 251], textColor: [107, 114, 128], fontStyle: 'bold' },
    });
    
    // Items Table
    const finalY = (doc as any).lastAutoTable.finalY;
    autoTable(doc, {
      startY: finalY + 10,
      head: [['#', 'Item Name / Description', 'Device Type', 'Order Qty', 'Delivered Qty', 'Received By', 'Checked By']],
      body: grn.items.map((item, index) => [
        index + 1,
        item.itemName + ((item.serialNumbers || [item.serialNumber]).filter(Boolean).length > 0 
          ? `\nS/N: ${(item.serialNumbers || [item.serialNumber]).filter(Boolean).join(', ')}` 
          : ''),
        item.deviceType,
        item.orderQuantity || item.quantity,
        item.deliveredQuantity || item.quantity,
        item.receivedBy || grn.receivedByName,
        item.checkedBy || '-'
      ]),
      theme: 'striped',
      headStyles: { fillColor: [30, 58, 138], textColor: 255 },
      styles: { fontSize: 8, cellPadding: 2 }
    });
    
    const itemsFinalY = (doc as any).lastAutoTable.finalY;
    if (grn.notes) {
      doc.setFontSize(10);
      doc.setTextColor(107, 114, 128);
      doc.text('Notes:', 14, itemsFinalY + 10);
      doc.setFontSize(9);
      doc.setTextColor(17, 24, 39);
      doc.text(grn.notes, 14, itemsFinalY + 15, { maxWidth: 180 });
    }

    // Signature Space
    const signatureY = Math.max(itemsFinalY + 40, 250);
    doc.setFontSize(10);
    doc.setTextColor(17, 24, 39);
    
    const receiverSig = grn.receivedBySignature || (!grn.authorisedBySignature ? grn.signatureBase64 : undefined);
    if (receiverSig) {
      try {
        doc.addImage(receiverSig, 'PNG', 14, signatureY - 25, 45, 20);
        doc.setFontSize(8);
        doc.setTextColor(16, 185, 129); // Emerald-600
        doc.text('Digitally Signed', 14, signatureY - 2);
        doc.setFontSize(10);
        doc.setTextColor(17, 24, 39);
      } catch (err) {
        console.error("Error drawing receiver signature on PDF:", err);
      }
    }

    doc.line(14, signatureY, 80, signatureY);
    doc.text('Received By / Signature', 14, signatureY + 5);
    doc.text(grn.receivedByName, 14, signatureY + 10);

    const checkerSig = grn.authorisedBySignature;
    if (checkerSig) {
      try {
        doc.addImage(checkerSig, 'PNG', 120, signatureY - 25, 45, 20);
        doc.setFontSize(8);
        doc.setTextColor(16, 185, 129); // Emerald-600
        doc.text('Digitally Signed', 120, signatureY - 2);
        doc.setFontSize(10);
        doc.setTextColor(17, 24, 39);
      } catch (err) {
        console.error("Error drawing checker signature on PDF:", err);
      }
    }

    doc.line(120, signatureY, 190, signatureY);
    doc.text('Checked By / Signature', 120, signatureY + 5);
    doc.text(grn.authorisedByName || 'Date: ________________', 120, signatureY + 10);
    
    doc.save(`GRN_${grn.id.substring(0, 8).toUpperCase()}.pdf`);
  };
  
  const [grnData, setGrnData] = useState({
    supplier: '',
    orderNumber: '',
    department: 'Head Office',
    receivedDate: format(new Date(), 'yyyy-MM-dd'),
    notes: '',
    items: [] as any[],
    authorisedBy: '',
    authorisedByName: ''
  });

  const [customDepts, setCustomDepts] = useState<CustomDepartment[]>([]);
  const [customDeviceTypes, setCustomDeviceTypes] = useState<CustomDeviceType[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);

  useEffect(() => {
    if (!userProfile) return;
    const unsubGrns = subscribeToGRNs((data) => {
      setGrns(data);
      setLoading(false);
    });
    const unsubDns = subscribeToDeliveryNotes(setDns);
    const unsubDepts = subscribeToCustomDepartments(setCustomDepts);
    const unsubDeviceTypes = subscribeToCustomDeviceTypes(setCustomDeviceTypes);
    const unsubUsers = subscribeToAllUsers(setUsers);
    return () => {
      unsubGrns();
      unsubDns();
      unsubDepts();
      unsubDeviceTypes();
      unsubUsers();
    };
  }, [userProfile]);

  const pendingGRNs = useMemo(() => {
    return grns.filter(g => 
      g.deleted !== true && (
        (g.receivedBy === userProfile?.uid && !g.receivedBySignature) ||
        (g.authorisedBy === userProfile?.uid && !g.authorisedBySignature)
      )
    );
  }, [grns, userProfile?.uid]);

  const activeGrns = useMemo(() => {
    return grns.filter(g => g.deleted !== true);
  }, [grns]);

  const availableYears = useMemo(() => {
    const years = new Set<number>();
    activeGrns.forEach(g => {
      const d = getGRNDate(g);
      if (d) years.add(d.getFullYear());
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [activeGrns]);

  const availableRegions = useMemo(() => {
    const regions = new Set<string>(REGIONS);
    activeGrns.forEach(g => {
      if (g.department) regions.add(g.department);
      if (g.deliveryRegion) regions.add(g.deliveryRegion);
    });
    return Array.from(regions).sort();
  }, [activeGrns]);

  const filteredGRNs = useMemo(() => {
    const base = activeTab === 'pending' ? pendingGRNs : activeGrns;

    return base.filter(g => {
      // 1. Search Query
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchSearch =
          String(g.supplier || '').toLowerCase().includes(q) ||
          String(g.orderNumber || '').toLowerCase().includes(q) ||
          String(g.id || '').toLowerCase().includes(q) ||
          String(g.department || '').toLowerCase().includes(q) ||
          String(g.deliveryRegion || '').toLowerCase().includes(q) ||
          String(g.receivedByName || '').toLowerCase().includes(q) ||
          String(g.authorisedByName || '').toLowerCase().includes(q) ||
          String(g.notes || '').toLowerCase().includes(q) ||
          (g.items || []).some(item => 
            String(item.itemName || '').toLowerCase().includes(q) ||
            String(item.deviceType || '').toLowerCase().includes(q) ||
            (item.serialNumbers || [item.serialNumber]).some(sn => String(sn || '').toLowerCase().includes(q))
          );
        if (!matchSearch) return false;
      }

      // 2. Status Filter
      const isReceiverSigned = !!(g.receivedBySignature || g.signatureBase64);
      const isCheckerSigned = !!g.authorisedBySignature;
      const isFullySigned = isReceiverSigned && isCheckerSigned;

      if (filterStatus === 'fully-signed' && !isFullySigned) return false;
      if (filterStatus === 'pending' && isFullySigned) return false;
      if (filterStatus === 'pending-receiver' && isReceiverSigned) return false;
      if (filterStatus === 'pending-checker' && isCheckerSigned) return false;

      // 3. Region / Dept Filter
      if (filterRegion !== 'all') {
        if (g.department !== filterRegion && g.deliveryRegion !== filterRegion) {
          return false;
        }
      }

      // 4. Date / Period Filter
      const gDate = getGRNDate(g);
      if (!gDate && filterPeriod !== 'all') {
        return false;
      }

      if (gDate) {
        const now = new Date();
        if (filterPeriod === 'today') {
          if (format(now, 'yyyy-MM-dd') !== format(gDate, 'yyyy-MM-dd')) return false;
        } else if (filterPeriod === 'thisWeek') {
          const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
          if (gDate < sevenDaysAgo || gDate > now) return false;
        } else if (filterPeriod === 'thisMonth') {
          if (gDate.getFullYear() !== now.getFullYear() || gDate.getMonth() !== now.getMonth()) return false;
        } else if (filterPeriod === 'lastMonth') {
          const prevMonth = now.getMonth() === 0 ? 11 : now.getMonth() - 1;
          const prevYear = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
          if (gDate.getFullYear() !== prevYear || gDate.getMonth() !== prevMonth) return false;
        } else if (filterPeriod === 'thisYear') {
          if (gDate.getFullYear() !== now.getFullYear()) return false;
        } else if (filterPeriod === 'monthYear') {
          if (filterYear !== 'all' && gDate.getFullYear() !== Number(filterYear)) return false;
          if (filterMonth !== 'all' && gDate.getMonth() !== Number(filterMonth)) return false;
        } else if (filterPeriod === 'custom') {
          if (startDate) {
            const s = new Date(startDate);
            s.setHours(0, 0, 0, 0);
            if (gDate < s) return false;
          }
          if (endDate) {
            const e = new Date(endDate);
            e.setHours(23, 59, 59, 999);
            if (gDate > e) return false;
          }
        }
      }

      return true;
    }).sort((a, b) => {
      const timeA = a.timestamp?.seconds ? a.timestamp.seconds * 1000 : (getGRNDate(a)?.getTime() || 0);
      const timeB = b.timestamp?.seconds ? b.timestamp.seconds * 1000 : (getGRNDate(b)?.getTime() || 0);
      return timeB - timeA;
    });
  }, [activeTab, pendingGRNs, activeGrns, searchTerm, filterStatus, filterRegion, filterPeriod, filterMonth, filterYear, startDate, endDate]);

  const isFiltered = 
    searchTerm !== '' || 
    filterStatus !== 'all' || 
    filterRegion !== 'all' || 
    filterPeriod !== 'all' || 
    startDate !== '' || 
    endDate !== '';

  const resetFilters = () => {
    setSearchTerm('');
    setFilterStatus('all');
    setFilterRegion('all');
    setFilterPeriod('all');
    setFilterMonth('all');
    setFilterYear('all');
    setStartDate('');
    setEndDate('');
  };

  const getFilterSummary = (): StockExportFilterSummary => {
    let periodLabel = 'All Time';
    if (filterPeriod === 'today') periodLabel = 'Today (' + format(new Date(), 'PP') + ')';
    else if (filterPeriod === 'thisWeek') periodLabel = 'Last 7 Days';
    else if (filterPeriod === 'thisMonth') periodLabel = 'This Month (' + format(new Date(), 'MMMM yyyy') + ')';
    else if (filterPeriod === 'lastMonth') periodLabel = 'Last Month';
    else if (filterPeriod === 'thisYear') periodLabel = 'Year ' + format(new Date(), 'yyyy');
    else if (filterPeriod === 'monthYear') {
      const mName = filterMonth === 'all' ? 'All Months' : MONTHS[Number(filterMonth)]?.label;
      periodLabel = `${mName} ${filterYear === 'all' ? '' : filterYear}`;
    } else if (filterPeriod === 'custom') {
      periodLabel = `${startDate || 'Start'} to ${endDate || 'End'}`;
    }

    const regionLabel = filterRegion === 'all' ? 'All Regions / Depts' : filterRegion;
    const statusLabel = 
      filterStatus === 'all' ? 'All Statuses' :
      filterStatus === 'fully-signed' ? 'Fully Signed' :
      filterStatus === 'pending' ? 'Pending Signatures' :
      filterStatus === 'pending-receiver' ? 'Pending Receiver Signature' :
      'Pending Checker Signature';

    return {
      periodLabel,
      regionLabel,
      statusLabel,
      searchTerm: searchTerm || undefined,
      totalRecords: filteredGRNs.length
    };
  };

  const handleExportGRNExcel = () => {
    if (filteredGRNs.length === 0) {
      toast.error('No Goods Received Notes match current filters');
      return;
    }
    setExportingType('grn-excel');
    try {
      exportGRNReportToExcel(filteredGRNs, getFilterSummary());
      toast.success(`Exported ${filteredGRNs.length} GRNs to Excel`);
    } catch (err) {
      toast.error('Failed to export GRN report');
    } finally {
      setExportingType(null);
      setShowExportMenu(false);
    }
  };

  const handleExportGRNPDF = () => {
    if (filteredGRNs.length === 0) {
      toast.error('No Goods Received Notes match current filters');
      return;
    }
    setExportingType('grn-pdf');
    try {
      exportGRNReportToPDF(filteredGRNs, getFilterSummary());
      toast.success(`Exported ${filteredGRNs.length} GRNs to PDF with digital signatures`);
    } catch (err) {
      toast.error('Failed to export GRN report');
    } finally {
      setExportingType(null);
      setShowExportMenu(false);
    }
  };

  const handleExportConsolidatedDossier = (exportFormat: 'excel' | 'pdf') => {
    const activeDns = dns.filter(d => d.deleted !== true);
    if (filteredGRNs.length === 0 && activeDns.length === 0) {
      toast.error('No document records available to build dossier');
      return;
    }
    setExportingType(`dossier-${exportFormat}`);
    try {
      const summary = getFilterSummary();
      if (exportFormat === 'excel') {
        exportCombinedGRNAndDNToExcel(filteredGRNs, activeDns, summary);
        toast.success(`Exported Consolidated Dossier Excel (${filteredGRNs.length} GRNs, ${activeDns.length} Delivery Notes)`);
      } else {
        exportCombinedGRNAndDNToPDF(filteredGRNs, activeDns, summary);
        toast.success(`Exported Consolidated Dossier PDF with Digital Signatures`);
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to generate consolidated dossier');
    } finally {
      setExportingType(null);
      setShowExportMenu(false);
    }
  };

  const addItem = () => {
    const newItem = { 
      type: 'asset', 
      itemName: '', 
      category: 'Computing', 
      deviceType: 'Computer', 
      serialNumber: '', 
      serialNumbers: [''], // Array for multiple serial numbers
      model: '', 
      quantity: 1,
      orderQuantity: 1,
      deliveredQuantity: 1,
      receivedBy: userProfile?.name || '',
      checkedBy: grnData.authorisedByName || ''
    };
    
    setGrnData(prev => ({ ...prev, items: [...prev.items, newItem] }));
  };

  const removeItem = (index: number) => {
    setGrnData(prev => ({ ...prev, items: prev.items.filter((_, i) => i !== index) }));
  };

  const updateItem = (index: number, updates: Record<string, any>) => {
    setGrnData(prev => {
      const newItems = [...prev.items];
      newItems[index] = { ...newItems[index], ...updates };
      
      // If deviceType changed, update category
      if (updates.deviceType) {
        let foundCat = '';
        for (const [cat, types] of Object.entries(CATEGORY_MAP)) {
          if (types.includes(updates.deviceType)) {
            foundCat = cat;
            break;
          }
        }
        if (!foundCat) {
          const customType = customDeviceTypes.find(ct => ct.name === updates.deviceType);
          if (customType) {
            foundCat = customType.category;
          }
        }
        if (foundCat) {
          newItems[index].category = foundCat as any;
        }
      }
      
      return { ...prev, items: newItems };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    if (grnData.items.length === 0) {
      toast.error('Please add at least one item');
      return;
    }

    try {
      await createGRN(grnData, { uid: userProfile.uid, name: userProfile.name, email: userProfile.email });
      toast.success('Goods Received Note recorded successfully');
      setGrnData({
        supplier: '',
        orderNumber: '',
        department: 'Head Office',
        receivedDate: format(new Date(), 'yyyy-MM-dd'),
        notes: '',
        items: [],
        authorisedBy: '',
        authorisedByName: ''
      });
    } catch (error: any) {
      toast.error(error.message || 'Failed to record GRN');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl font-bold text-[#111827] tracking-tight">Goods Received Note (GRN)</h1>
          <p className="text-[#6B7280] mt-1 text-base font-medium">Record incoming assets and inventory stock from suppliers.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex bg-white p-1 rounded-2xl border border-[#E5E7EB] shadow-sm self-start">
            <button
              onClick={() => setActiveTab('create')}
              className={`px-6 py-2.5 rounded-xl text-sm font-bold transition-all ${
                activeTab === 'create' 
                  ? 'bg-[#1E3A8A] text-white shadow-md' 
                  : 'text-[#6B7280] hover:bg-gray-50'
              }`}
            >
              Record New
            </button>
            <button
              onClick={() => setActiveTab('history')}
              className={`px-6 py-2.5 rounded-xl text-sm font-bold transition-all ${
                activeTab === 'history' 
                  ? 'bg-[#1E3A8A] text-white shadow-md' 
                  : 'text-[#6B7280] hover:bg-gray-50'
              }`}
            >
              History
            </button>
            <button
              onClick={() => setActiveTab('pending')}
              className={`px-6 py-2.5 rounded-xl text-sm font-bold transition-all relative ${
                activeTab === 'pending' 
                  ? 'bg-[#1E3A8A] text-white shadow-md' 
                  : 'text-[#6B7280] hover:bg-gray-50'
              }`}
            >
              Pending {pendingGRNs.length > 0 && (
                <span className="absolute -top-1.5 -right-1.5 px-2 py-0.5 bg-red-500 text-white text-[10px] font-extrabold rounded-full animate-bounce">
                  {pendingGRNs.length}
                </span>
              )}
            </button>
          </div>

          {/* Export & Downloads Toolbar */}
          <div className="relative" ref={exportMenuRef}>
            <button
              onClick={() => setShowExportMenu(!showExportMenu)}
              disabled={exportingType !== null}
              className="flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-gray-50 text-[#1E3A8A] border border-[#E5E7EB] rounded-2xl text-xs font-bold shadow-sm transition-all hover:border-[#1E3A8A]/30 active:scale-95 disabled:opacity-50"
            >
              {exportingType ? (
                <Loader2 size={16} className="animate-spin text-[#1E3A8A]" />
              ) : (
                <Download size={16} className="text-[#1E3A8A]" />
              )}
              <span>Export & Reports</span>
              <ChevronDown size={14} className={`transition-transform duration-200 ${showExportMenu ? 'rotate-180' : ''}`} />
            </button>

            <AnimatePresence>
              {showExportMenu && (
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.95 }}
                  className="absolute right-0 top-full mt-2 w-80 bg-white rounded-2xl shadow-2xl border border-gray-100 z-50 p-2 overflow-hidden"
                >
                  <div className="px-3 py-2 border-b border-gray-100 mb-1">
                    <p className="text-xs font-bold text-gray-900">Download Reports</p>
                    <p className="text-[11px] text-gray-500">Filtered GRNs ({filteredGRNs.length} records)</p>
                  </div>

                  {/* GRN Reports */}
                  <div className="space-y-1">
                    <button
                      onClick={handleExportGRNExcel}
                      className="w-full flex items-center justify-between px-3 py-2 text-left text-xs font-bold text-gray-700 hover:bg-emerald-50 hover:text-emerald-700 rounded-xl transition-colors group"
                    >
                      <div className="flex items-center gap-2.5">
                        <FileSpreadsheet size={16} className="text-emerald-600" />
                        <span>Goods Received Notes (Excel)</span>
                      </div>
                      <span className="text-[10px] text-gray-400 font-mono">.xlsx</span>
                    </button>

                    <button
                      onClick={handleExportGRNPDF}
                      className="w-full flex items-center justify-between px-3 py-2 text-left text-xs font-bold text-gray-700 hover:bg-rose-50 hover:text-rose-700 rounded-xl transition-colors group"
                    >
                      <div className="flex items-center gap-2.5">
                        <FileText size={16} className="text-rose-600" />
                        <div>
                          <span>GRN Audit Report (PDF)</span>
                          <span className="block text-[10px] text-gray-400 font-normal">With Digital Signatures</span>
                        </div>
                      </div>
                      <span className="text-[10px] text-gray-400 font-mono">.pdf</span>
                    </button>
                  </div>

                  {/* Consolidated Single Document Dossier */}
                  <div className="mt-2 pt-2 border-t border-gray-100 space-y-1">
                    <div className="px-3 py-1">
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1">
                        <Layers size={11} className="text-[#1E3A8A]" />
                        Single Consolidated Document
                      </span>
                    </div>

                    <button
                      onClick={() => handleExportConsolidatedDossier('excel')}
                      className="w-full flex items-center justify-between px-3 py-2 text-left text-xs font-bold text-gray-800 hover:bg-blue-50 hover:text-[#1E3A8A] rounded-xl transition-colors group"
                    >
                      <div className="flex items-center gap-2.5">
                        <FileSpreadsheet size={16} className="text-emerald-600" />
                        <div>
                          <p>Consolidated Dossier (Excel)</p>
                          <p className="text-[10px] text-gray-400 font-normal">Single sheet with GRNs & DNotes</p>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-md text-[9px] font-bold bg-blue-100 text-[#1E3A8A]">Multi-Sheet</span>
                    </button>

                    <button
                      onClick={() => handleExportConsolidatedDossier('pdf')}
                      className="w-full flex items-center justify-between px-3 py-2 text-left text-xs font-bold text-gray-800 hover:bg-blue-50 hover:text-[#1E3A8A] rounded-xl transition-colors group"
                    >
                      <div className="flex items-center gap-2.5">
                        <FileCheck size={16} className="text-rose-600" />
                        <div>
                          <p>Consolidated Dossier (PDF)</p>
                          <p className="text-[10px] text-gray-400 font-normal">Single document with signatures</p>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-md text-[9px] font-bold bg-emerald-100 text-emerald-800">Signed</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>



      {activeTab === 'create' ? (
        <form onSubmit={handleSubmit} className="space-y-8">
          <div className="bg-white rounded-[24px] shadow-sm border border-[#E5E7EB] p-8">
            <h2 className="text-lg font-bold text-[#111827] mb-6 flex items-center gap-2">
              <FileText size={20} className="text-[#1E3A8A]" />
              GRN Header Information
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
              <div>
                <label className="block text-[11px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Supplier Name</label>
                <input
                  type="text"
                  required
                  className="w-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-3 px-4 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all"
                  placeholder="e.g. HP Zimbabwe"
                  value={grnData.supplier}
                  onChange={(e) => setGrnData({ ...grnData, supplier: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Order Number</label>
                <div className="relative">
                  <Hash size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#6B7280]" />
                  <input
                    type="text"
                    className="w-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-3 pl-11 pr-4 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all"
                    placeholder="PO-12345"
                    value={grnData.orderNumber}
                    onChange={(e) => setGrnData({ ...grnData, orderNumber: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Received Date</label>
                <input
                  type="date"
                  required
                  className="w-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-3 px-4 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all"
                  value={grnData.receivedDate}
                  onChange={(e) => setGrnData({ ...grnData, receivedDate: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Delivery Location</label>
                <select
                  required
                  className="w-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-3 px-4 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all"
                  value={grnData.department}
                  onChange={(e) => setGrnData({ ...grnData, department: e.target.value })}
                >
                  {[...new Set([...REGIONS, ...DEPARTMENTS, ...customDepts.map(d => d.name)])].sort().map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Checked By</label>
                <select
                  required
                  className="w-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-3 px-4 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all font-bold text-[#1E3A8A]"
                  value={grnData.authorisedBy}
                  onChange={(e) => {
                    const selectedUid = e.target.value;
                    const selectedUser = users.find(u => u.uid === selectedUid);
                    const checkerName = selectedUser ? selectedUser.name : '';
                    setGrnData(prev => {
                      const updatedItems = prev.items.map(item => ({
                        ...item,
                        checkedBy: item.checkedBy === prev.authorisedByName || item.checkedBy === '' ? checkerName : item.checkedBy
                      }));
                      return {
                        ...prev,
                        authorisedBy: selectedUid,
                        authorisedByName: checkerName,
                        items: updatedItems
                      };
                    });
                  }}
                >
                  <option value="">Select User...</option>
                  {users.map(u => (
                    <option key={u.uid} value={u.uid}>{u.name} ({u.email})</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mt-6">
              <label className="block text-[11px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Notes / Reference</label>
              <textarea
                className="w-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-3 px-4 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all min-h-[80px] resize-none"
                placeholder="Reference number, delivery person details, etc."
                value={grnData.notes}
                onChange={(e) => setGrnData({ ...grnData, notes: e.target.value })}
              />
            </div>
          </div>

          <div className="bg-white rounded-[24px] shadow-sm border border-[#E5E7EB] overflow-hidden">
            <div className="p-6 border-b border-[#E5E7EB] bg-[#F9FAFB] flex justify-between items-center">
              <h2 className="text-lg font-bold text-[#111827] flex items-center gap-2">
                <Package size={20} className="text-[#1E3A8A]" />
                Line Items
              </h2>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => addItem()}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-50 text-blue-600 border border-blue-100 rounded-xl text-sm font-bold hover:bg-blue-100 transition-all"
                >
                  <Plus size={18} />
                  Add Asset
                </button>
              </div>
            </div>

            <div className="p-6 space-y-6">
              <AnimatePresence>
                {grnData.items.length === 0 ? (
                  <div className="text-center py-12 text-[#6B7280] italic font-medium">
                    No items added yet. Click the buttons above to add items to this GRN.
                  </div>
                ) : (
                  grnData.items.map((item, index) => (
                    <motion.div
                      key={index}
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 20 }}
                      className="p-6 rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] relative group"
                    >
                      <button
                        type="button"
                        onClick={() => removeItem(index)}
                        className="absolute top-4 right-4 p-2 text-[#6B7280] hover:text-rose-500 hover:bg-rose-50 rounded-lg transition-all opacity-0 group-hover:opacity-100"
                      >
                        <Trash2 size={18} />
                      </button>

                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        <div className="md:col-span-2 lg:col-span-1">
                          <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Asset Name / Description</label>
                          <input
                            type="text"
                            required
                            className="w-full bg-white border border-[#E5E7EB] rounded-xl py-2.5 px-4 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all"
                            placeholder="e.g. Dell Latitude 5420"
                            value={item.itemName}
                            onChange={(e) => updateItem(index, { itemName: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Device Type</label>
                          <select
                            className="w-full bg-white border border-[#E5E7EB] rounded-xl py-2.5 px-4 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none appearance-none transition-all"
                            value={item.deviceType}
                            onChange={(e) => updateItem(index, { deviceType: e.target.value })}
                          >
                            {[...new Set([...Object.values(CATEGORY_MAP).flat(), ...customDeviceTypes.map(ct => ct.name)])].map(type => <option key={type} value={type}>{type}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">
                            Serial Number(s) {item.deliveredQuantity > 1 && <span className="text-[#1E3A8A] font-black">(Input {item.deliveredQuantity})</span>}
                          </label>
                          <div className="space-y-2">
                            {(item.serialNumbers || [item.serialNumber]).map((sn: string, snIndex: number) => (
                              <div key={snIndex} className="relative">
                                <input
                                  type="text"
                                  required
                                  className="w-full bg-white border border-[#E5E7EB] rounded-xl py-2.5 px-4 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all"
                                  placeholder={`S/N ${snIndex + 1}`}
                                  value={sn}
                                  onChange={(e) => {
                                    const newSNs = [...(item.serialNumbers || [item.serialNumber])];
                                    newSNs[snIndex] = e.target.value;
                                    updateItem(index, { 
                                      serialNumbers: newSNs,
                                      serialNumber: newSNs[0] // Keep first for backward compatibility
                                    });
                                  }}
                                />
                                {item.deliveredQuantity > 1 && (
                                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-gray-300">#{snIndex + 1}</span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Order Qty</label>
                            <input
                              type="number"
                              required
                              min="1"
                              className="w-full bg-white border border-[#E5E7EB] rounded-xl py-2.5 px-4 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all"
                              value={item.orderQuantity}
                              onChange={(e) => updateItem(index, { orderQuantity: parseInt(e.target.value) || 0 })}
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Delivered Qty</label>
                            <input
                              type="number"
                              required
                              min="1"
                              className="w-full bg-white border border-[#E5E7EB] rounded-xl py-2.5 px-4 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all"
                              value={item.deliveredQuantity}
                              onChange={(e) => {
                                const val = parseInt(e.target.value) || 0;
                                const currentSNs = item.serialNumbers || [item.serialNumber];
                                let newSNs = [...currentSNs];
                                
                                if (val > currentSNs.length) {
                                  // Add more empty serial number slots
                                  newSNs = [...currentSNs, ...Array(val - currentSNs.length).fill('')];
                                } else if (val < currentSNs.length) {
                                  // Remove extra slots
                                  newSNs = currentSNs.slice(0, val);
                                }

                                updateItem(index, { 
                                  deliveredQuantity: val,
                                  quantity: val,
                                  serialNumbers: newSNs,
                                  serialNumber: newSNs[0] || ''
                                });
                              }}
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Received By</label>
                          <input
                            type="text"
                            required
                            className="w-full bg-white border border-[#E5E7EB] rounded-xl py-2.5 px-4 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all"
                            placeholder="Name"
                            value={item.receivedBy}
                            onChange={(e) => updateItem(index, { receivedBy: e.target.value })}
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Checked By</label>
                          <input
                            type="text"
                            readOnly
                            required
                            className="w-full bg-gray-50 border border-[#E5E7EB] rounded-xl py-2.5 px-4 text-sm font-medium text-[#6B7280] outline-none cursor-not-allowed"
                            placeholder="Select in Header"
                            value={item.checkedBy || grnData.authorisedByName}
                          />
                        </div>
                      </div>
                    </motion.div>
                  ))
                )}
              </AnimatePresence>
            </div>
          </div>

          <div className="flex justify-end gap-4">
            <button
              type="button"
              onClick={() => setGrnData({ supplier: '', orderNumber: '', department: 'Head Office', receivedDate: format(new Date(), 'yyyy-MM-dd'), notes: '', items: [], authorisedBy: '', authorisedByName: '' })}
              className="px-8 py-4 border border-[#E5E7EB] text-[#6B7280] font-bold rounded-2xl hover:bg-white transition-all"
            >
              Reset Form
            </button>
            <button
              type="submit"
              disabled={grnData.items.length === 0}
              className="btn-primary py-4 px-12 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Save size={20} />
              Record GRN
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-6">
          {/* Control Panel: Filters & Search */}
          <div className="bg-white rounded-[24px] shadow-sm border border-[#E5E7EB] p-5 space-y-4">
            {/* Top Filter Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Search Input */}
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                <input
                  type="text"
                  placeholder="Search supplier, order #, item, serial..."
                  className="w-full pl-10 pr-8 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A] outline-none transition-all"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
                {searchTerm && (
                  <button 
                    onClick={() => setSearchTerm('')} 
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Status Filter */}
              <div className="relative">
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 focus:bg-white focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A] outline-none transition-all appearance-none"
                >
                  <option value="all">All Verification Statuses</option>
                  <option value="fully-signed">Fully Signed (Approved)</option>
                  <option value="pending">Pending Signatures (Any)</option>
                  <option value="pending-receiver">Pending Receiver Signature</option>
                  <option value="pending-checker">Pending Checker / Authoriser</option>
                </select>
                <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={14} />
              </div>

              {/* Region / Department Filter */}
              <div className="relative">
                <select
                  value={filterRegion}
                  onChange={(e) => setFilterRegion(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 focus:bg-white focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A] outline-none transition-all appearance-none"
                >
                  <option value="all">All Regions & Departments</option>
                  {availableRegions.map((region) => (
                    <option key={region} value={region}>{region}</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={14} />
              </div>

              {/* Period Filter */}
              <div className="relative">
                <select
                  value={filterPeriod}
                  onChange={(e) => setFilterPeriod(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 focus:bg-white focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A] outline-none transition-all appearance-none"
                >
                  <option value="all">Period: All Time</option>
                  <option value="today">Period: Today</option>
                  <option value="thisWeek">Period: Last 7 Days</option>
                  <option value="thisMonth">Period: This Month</option>
                  <option value="lastMonth">Period: Last Month</option>
                  <option value="thisYear">Period: This Year</option>
                  <option value="monthYear">Period: Specific Month / Year</option>
                  <option value="custom">Period: Custom Date Range</option>
                </select>
                <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={14} />
              </div>
            </div>

            {/* Secondary Dynamic Filter Row */}
            {(filterPeriod === 'monthYear' || filterPeriod === 'custom') && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="pt-3 border-t border-gray-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-center"
              >
                {filterPeriod === 'monthYear' && (
                  <>
                    <div className="relative">
                      <select
                        value={filterMonth}
                        onChange={(e) => setFilterMonth(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                        className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 focus:bg-white outline-none"
                      >
                        <option value="all">All Months</option>
                        {MONTHS.map(m => (
                          <option key={m.value} value={m.value}>{m.label}</option>
                        ))}
                      </select>
                      <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={14} />
                    </div>

                    <div className="relative">
                      <select
                        value={filterYear}
                        onChange={(e) => setFilterYear(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                        className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 focus:bg-white outline-none"
                      >
                        <option value="all">All Years</option>
                        {availableYears.map(yr => (
                          <option key={yr} value={yr}>{yr}</option>
                        ))}
                      </select>
                      <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={14} />
                    </div>
                  </>
                )}

                {filterPeriod === 'custom' && (
                  <>
                    <div>
                      <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium text-gray-700 focus:bg-white outline-none"
                        placeholder="Start Date"
                      />
                    </div>
                    <div>
                      <input
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium text-gray-700 focus:bg-white outline-none"
                        placeholder="End Date"
                      />
                    </div>
                  </>
                )}
              </motion.div>
            )}

            {/* Filter State Bar & Reset Button */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 text-xs">
              <div className="flex items-center gap-2 text-gray-500 font-medium">
                <span>
                  Showing <strong className="text-gray-900">{filteredGRNs.length}</strong> of{' '}
                  <strong className="text-gray-900">{activeTab === 'pending' ? pendingGRNs.length : activeGrns.length}</strong> Goods Received Notes
                </span>
                {isFiltered && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-[#1E3A8A] font-bold rounded-md text-[11px]">
                    <Filter size={10} /> Active Filters
                  </span>
                )}
              </div>

              {isFiltered && (
                <button
                  onClick={resetFilters}
                  className="flex items-center gap-1.5 text-xs font-bold text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-2.5 py-1 rounded-lg transition-colors"
                >
                  <RotateCcw size={13} />
                  <span>Reset All Filters</span>
                </button>
              )}
            </div>
          </div>

          {/* Table Container */}
          <div className="bg-white rounded-[24px] shadow-sm border border-[#E5E7EB] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB]">
                    <th className="px-6 py-5 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest w-12 text-center">#</th>
                    <th className="px-6 py-5 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest">Date</th>
                    <th className="px-6 py-5 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest">Supplier / Order</th>
                    <th className="px-6 py-5 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest">Department / Region</th>
                    <th className="px-6 py-5 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest">Items</th>
                    <th className="px-6 py-5 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest text-center">Status</th>
                    <th className="px-6 py-5 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest text-right">Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {filteredGRNs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-8 py-20 text-center text-[#6B7280] font-medium italic">
                        {isFiltered ? (
                          <div className="space-y-3">
                            <p>No Goods Received Notes match your filter criteria.</p>
                            <button
                              onClick={resetFilters}
                              className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold rounded-xl transition-all"
                            >
                              Clear Filters
                            </button>
                          </div>
                        ) : activeTab === 'pending' ? (
                          'No pending Goods Received Notes to sign.'
                        ) : (
                          'No GRNs recorded yet.'
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredGRNs.map((grn, index) => {
                      const isReceiverSigned = !!(grn.receivedBySignature || grn.signatureBase64);
                      const isCheckerSigned = !!grn.authorisedBySignature;
                      const isFullySigned = isReceiverSigned && isCheckerSigned;

                      return (
                        <tr key={grn.id} className="hover:bg-[#F9FAFB] transition-colors">
                          <td className="px-6 py-5 text-center text-xs font-bold text-[#6B7280]">
                            {index + 1}
                          </td>
                          <td className="px-6 py-5">
                            <div className="flex items-center gap-2 text-sm font-medium text-[#6B7280]">
                              <Calendar size={14} className="text-[#1E3A8A]" />
                              {formatDate(grn.receivedDate || grn.timestamp)}
                            </div>
                          </td>
                          <td className="px-6 py-5">
                            <div className="font-bold text-[#111827]">{grn.supplier}</div>
                            <div className="text-xs text-[#6B7280] font-bold">{grn.orderNumber || 'No Order #'}</div>
                          </td>
                          <td className="px-6 py-5">
                            <div className="flex items-center gap-2 text-sm font-bold text-[#111827]">
                              <MapPin size={14} className="text-[#1E3A8A]" />
                              {grn.department || grn.deliveryRegion || '-'}
                            </div>
                          </td>
                          <td className="px-6 py-5">
                            <div className="flex flex-wrap gap-1">
                              {(grn.items || []).slice(0, 2).map((item, i) => (
                                <span key={i} className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded-md text-[10px] font-bold">
                                  {item.itemName} ({item.deliveredQuantity || item.quantity}/{item.orderQuantity || item.quantity})
                                </span>
                              ))}
                              {(grn.items || []).length > 2 && (
                                <span className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded-md text-[10px] font-bold">
                                  +{grn.items.length - 2} more
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-5 text-center">
                            {isFullySigned ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded-lg text-[11px] font-bold border border-emerald-200">
                                <CheckCircle2 size={12} className="text-emerald-600" />
                                Signed
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-100 text-amber-800 rounded-lg text-[11px] font-bold border border-amber-200">
                                <Clock size={12} className="text-amber-600" />
                                Pending Sig
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-5 text-right">
                            <div className="flex items-center justify-end gap-3">
                              <button
                                onClick={() => setSelectedGrn(grn)}
                                className="p-2 text-[#1E3A8A] hover:bg-[#1E3A8A]/5 rounded-lg transition-all"
                                title="View Details"
                              >
                                <FileText size={18} />
                              </button>
                              {(userProfile?.role === 'Admin' || userProfile?.role === 'Superadmin') && (
                                <button
                                  onClick={async () => {
                                    if (window.confirm("Are you sure you want to delete this Goods Received Note? It will be moved to the Recycle Bin.")) {
                                      try {
                                        await softDeleteGRN(grn.id, {
                                          uid: userProfile.uid,
                                          name: userProfile.name,
                                          email: userProfile.email
                                        });
                                        toast.success("GRN moved to Recycle Bin.");
                                      } catch (err) {
                                        toast.error("Failed to delete GRN.");
                                      }
                                    }
                                  }}
                                  className="p-2 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
                                  title="Delete GRN"
                                >
                                  <Trash2 size={18} />
                                </button>
                              )}
                              <span className="text-xs font-mono font-bold text-[#1E3A8A] bg-[#1E3A8A]/5 px-2 py-1 rounded-lg">
                                {grn.id.substring(0, 8).toUpperCase()}
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      {/* GRN Details Modal */}
      <AnimatePresence>
        {selectedGrn && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedGrn(null)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-[30px] shadow-2xl w-full max-w-5xl relative z-10 border-t-[6px] border-[#1E3A8A] flex flex-col max-h-[90vh] overflow-hidden"
            >
              <div className="p-8 overflow-y-auto flex-1">
                <div className="flex items-center justify-between mb-8">
                  <div>
                    <h2 className="text-2xl font-bold text-[#111827]">GRN Details</h2>
                    <p className="text-sm text-[#6B7280] mt-1">Reference: {selectedGrn.id.toUpperCase()}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => exportSingleGRNToExcel(selectedGrn)}
                      className="flex items-center gap-2 px-3.5 py-2 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 rounded-xl text-xs font-bold transition-all shadow-sm"
                      title="Export GRN to Excel"
                    >
                      <FileSpreadsheet size={16} className="text-emerald-600" />
                      Excel
                    </button>
                    <button
                      onClick={() => downloadPDF(selectedGrn)}
                      className="flex items-center gap-2 px-3.5 py-2 bg-[#1E3A8A] text-white rounded-xl text-xs font-bold hover:bg-[#1E3A8A]/90 transition-all shadow-sm"
                    >
                      <Download size={16} />
                      PDF
                    </button>
                    <button onClick={() => setSelectedGrn(null)} className="p-2 hover:bg-gray-100 rounded-full text-gray-400 transition-colors">
                      <X size={20} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-8 mb-8 p-6 bg-[#F9FAFB] rounded-2xl border border-[#E5E7EB]">
                  <div>
                    <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-1">Supplier</label>
                    <div className="text-sm font-bold text-[#111827]">{selectedGrn.supplier}</div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-1">Order Number</label>
                    <div className="text-sm font-bold text-[#111827]">{selectedGrn.orderNumber || 'N/A'}</div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-1">Date Received</label>
                    <div className="text-sm font-bold text-[#111827]">{formatDate(selectedGrn.receivedDate)}</div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-1">Department</label>
                    <div className="text-sm font-bold text-[#111827]">{selectedGrn.department}</div>
                  </div>
                </div>

                <div className="overflow-x-auto border border-[#E5E7EB] rounded-2xl">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB]">
                        <th className="px-4 py-4 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest w-10 text-center">#</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest">Item Name / Description</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest">Device Type</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest">Order Qty</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest">Delivered Qty</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest">Received By</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest">Checked By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E7EB]">
                      {selectedGrn.items.map((item, i) => (
                        <tr key={i} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-4 text-center text-xs font-bold text-[#6B7280]">
                            {i + 1}
                          </td>
                          <td className="px-6 py-4">
                            <div className="text-sm font-bold text-[#111827]">{item.itemName}</div>
                            {(item.serialNumbers || [item.serialNumber]).filter(Boolean).map((sn: string, snIdx: number) => (
                              <div key={snIdx} className="text-[10px] font-mono text-[#6B7280]">
                                S/N {snIdx + 1}: {sn}
                              </div>
                            ))}
                          </td>
                          <td className="px-6 py-4 text-sm text-[#6B7280] font-medium">{item.deviceType}</td>
                          <td className="px-6 py-4 text-sm font-bold text-[#111827]">{item.orderQuantity || item.quantity}</td>
                          <td className="px-6 py-4 text-sm font-bold text-emerald-600">{item.deliveredQuantity || item.quantity}</td>
                          <td className="px-6 py-4 text-sm text-[#6B7280] font-medium">{item.receivedBy || selectedGrn.receivedByName}</td>
                          <td className="px-6 py-4 text-sm text-[#6B7280] font-medium">{item.checkedBy || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {selectedGrn.notes && (
                  <div className="mt-8">
                    <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Notes</label>
                    <div className="p-4 bg-[#F9FAFB] rounded-xl border border-[#E5E7EB] text-sm text-[#111827] italic">
                      {selectedGrn.notes}
                    </div>
                  </div>
                )}

                {/* E-Signature Section */}
                <div className="mt-8 pt-8 border-t border-[#E5E7EB]">
                   <h3 className="text-sm font-bold text-[#111827] uppercase tracking-wider mb-6">E-Signature Verification</h3>
                   
                   {/* Differentiate Receiver vs Checker */}
                   {(() => {
                     const receiverSig = selectedGrn.receivedBySignature || (!selectedGrn.authorisedBySignature ? selectedGrn.signatureBase64 : undefined);
                     const checkerSig = selectedGrn.authorisedBySignature;
                     const isReceiverEligible = userProfile?.uid === selectedGrn.receivedBy || userProfile?.name === selectedGrn.receivedByName || userProfile?.role === 'Admin';
                     const isCheckerEligible = userProfile?.uid === selectedGrn.authorisedBy || userProfile?.name === selectedGrn.authorisedByName || userProfile?.role === 'Admin' || userProfile?.uid === selectedGrn.receivedBy || userProfile?.name === selectedGrn.receivedByName;
 
                     return (
                       <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                         {/* 1. Receiver Signature Slot */}
                         <div className="p-6 rounded-2xl border border-gray-200 bg-gray-50/50 flex flex-col justify-between">
                           <div className="space-y-2 mb-4">
                             <div className="flex items-center justify-between">
                               <span className="text-xs font-bold text-[#6B7280] uppercase tracking-widest">Receiver Signature</span>
                               {receiverSig ? (
                                 <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded-full">
                                   <Check size={10} /> Signed
                                 </span>
                               ) : (
                                 <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-bold rounded-full">
                                   Pending
                                 </span>
                               )}
                             </div>
                             <p className="text-sm font-bold text-[#111827]">{selectedGrn.receivedByName}</p>
                           </div>
 
                           {receiverSig ? (
                             <div className="bg-white p-3 rounded-xl border border-emerald-100 h-24 flex flex-col items-center justify-center overflow-hidden">
                               <img src={receiverSig} alt="Receiver E-Signature" className="max-h-12 object-contain" />
                               <p className="text-[9px] text-[#9CA3AF] mt-1">
                                 {selectedGrn.signedAt ? `Signed on: ${new Date(selectedGrn.signedAt).toLocaleDateString()}` : 'Verified Signer'}
                               </p>
                             </div>
                           ) : (
                             <div className="h-24 flex items-center justify-center">
                               {isReceiverEligible ? (
                                 currentUserSignature ? (
                                   <button
                                     onClick={async () => {
                                       setIsSigning(true);
                                       try {
                                         await signGRNDocument(
                                           selectedGrn.id,
                                           currentUserSignature.signature,
                                           userProfile!.name,
                                           userProfile!.email,
                                           'receiver',
                                           userProfile!.uid
                                         );
                                         setSelectedGrn(prev => prev ? {
                                           ...prev,
                                           receivedBySignature: currentUserSignature.signature,
                                           signatureBase64: currentUserSignature.signature,
                                           signedByName: userProfile!.name,
                                           signedByEmail: userProfile!.email,
                                           signedAt: new Date().toISOString()
                                         } : null);
                                         toast.success("Signed as Receiver successfully!");
                                       } catch (err) {
                                         toast.error("Failed to sign document.");
                                       } finally {
                                         setIsSigning(false);
                                       }
                                     }}
                                     disabled={isSigning}
                                     className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#1E3A8A] text-white font-bold rounded-xl text-xs hover:bg-[#172554] transition-all disabled:opacity-50 shadow-sm"
                                   >
                                     {isSigning ? <Loader2 size={12} className="animate-spin" /> : <PenTool size={12} />}
                                     Sign as Receiver
                                   </button>
                                 ) : (
                                   <span className="text-xs font-bold text-gray-400 bg-gray-100 px-4 py-2.5 rounded-xl border border-gray-200 block text-center w-full">
                                     Signature Setup Required
                                   </span>
                                 )
                               ) : (
                                 <span className="text-xs font-medium text-gray-400 italic flex items-center gap-1">
                                   <Lock size={12} /> Pending receiver signature
                                 </span>
                               )}
                             </div>
                           )}
                         </div>
 
                         {/* 2. Checker Signature Slot */}
                         <div className="p-6 rounded-2xl border border-gray-200 bg-gray-50/50 flex flex-col justify-between">
                           <div className="space-y-2 mb-4">
                             <div className="flex items-center justify-between">
                               <span className="text-xs font-bold text-[#6B7280] uppercase tracking-widest">Checker Signature</span>
                               {checkerSig ? (
                                 <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded-full">
                                   <Check size={10} /> Signed
                                 </span>
                               ) : (
                                 <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-bold rounded-full">
                                   Pending
                                 </span>
                               )}
                             </div>
                             <p className="text-sm font-bold text-[#111827]">{selectedGrn.authorisedByName || 'Receiver Self-Check'}</p>
                           </div>
 
                           {checkerSig ? (
                             <div className="bg-white p-3 rounded-xl border border-emerald-100 h-24 flex flex-col items-center justify-center overflow-hidden">
                               <img src={checkerSig} alt="Checker E-Signature" className="max-h-12 object-contain" />
                               <p className="text-[9px] text-[#9CA3AF] mt-1">
                                 {selectedGrn.signedAt ? `Signed on: ${new Date(selectedGrn.signedAt).toLocaleDateString()}` : 'Verified Checker'}
                               </p>
                             </div>
                           ) : (
                             <div className="h-24 flex items-center justify-center">
                               {isCheckerEligible ? (
                                 (selectedGrn.authorisedBy || isReceiverEligible) ? (
                                   currentUserSignature ? (
                                     <button
                                       onClick={async () => {
                                         setIsSigning(true);
                                         try {
                                           await signGRNDocument(
                                             selectedGrn.id,
                                             currentUserSignature.signature,
                                             userProfile!.name,
                                             userProfile!.email,
                                             'checker',
                                             userProfile!.uid
                                           );
                                           setSelectedGrn(prev => prev ? {
                                             ...prev,
                                             authorisedBySignature: currentUserSignature.signature,
                                             authorisedBy: userProfile!.uid,
                                             authorisedByName: userProfile!.name,
                                             signatureBase64: currentUserSignature.signature,
                                             signedByName: userProfile!.name,
                                             signedByEmail: userProfile!.email,
                                             signedAt: new Date().toISOString()
                                           } : null);
                                           toast.success("Signed as Checker successfully!");
                                         } catch (err) {
                                           toast.error("Failed to sign document.");
                                         } finally {
                                           setIsSigning(false);
                                         }
                                       }}
                                       disabled={isSigning}
                                       className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#1E3A8A] text-white font-bold rounded-xl text-xs hover:bg-[#172554] transition-all disabled:opacity-50 shadow-sm"
                                     >
                                       {isSigning ? <Loader2 size={12} className="animate-spin" /> : <PenTool size={12} />}
                                       Sign as Checker
                                     </button>
                                   ) : (
                                     <span className="text-xs font-bold text-gray-400 bg-gray-100 px-4 py-2.5 rounded-xl border border-gray-200 block text-center w-full">
                                       Signature Setup Required
                                     </span>
                                   )
                                 ) : (
                                   <span className="text-xs font-medium text-gray-400 italic">
                                     No checker assigned to this GRN
                                   </span>
                                 )
                               ) : (
                                 <span className="text-xs font-medium text-gray-400 italic flex items-center gap-1">
                                   <Lock size={12} /> Pending checker signature
                                 </span>
                               )}
                             </div>
                           )}
                         </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
