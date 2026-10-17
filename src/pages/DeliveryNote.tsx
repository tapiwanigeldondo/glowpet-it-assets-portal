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
  ArrowRight, 
  Hash, 
  Download, 
  PenTool, 
  Check, 
  Loader2, 
  Lock,
  Filter,
  FileSpreadsheet,
  ChevronDown,
  RotateCcw,
  CheckCircle2,
  Clock,
  Layers,
  FileCheck
} from 'lucide-react';
import { subscribeToAssets, subscribeToCustomDepartments } from '../services/assetService';
import { 
  createDeliveryNote, 
  subscribeToDeliveryNotes, 
  subscribeToGRNs,
  signDeliveryNoteDocument, 
  softDeleteDeliveryNote 
} from '../services/documentService';
import { UserProfile, Asset, DeliveryNote as DNType, GRN as GRNType, CustomDepartment } from '../types';
import { REGIONS, SITES, Region, DEPARTMENTS } from '../constants';
import { subscribeToUserSignature, ESignature } from '../services/userService';
import { SignaturePad } from '../components/SignaturePad';
import { toast } from 'react-hot-toast';
import { format } from 'date-fns';
import { formatDate, getCompanyLogoDataUrl } from '../lib/utils';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { 
  exportDNReportToExcel,
  exportDNReportToPDF,
  exportCombinedGRNAndDNToExcel,
  exportCombinedGRNAndDNToPDF,
  exportSingleDNToPDF,
  exportSingleDNToExcel,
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

const getDNDate = (dn: DNType): Date | null => {
  if (dn.deliveryDate) {
    const d = new Date(dn.deliveryDate);
    if (!isNaN(d.getTime())) return d;
  }
  if (dn.timestamp?.seconds) {
    return new Date(dn.timestamp.seconds * 1000);
  }
  if (dn.timestamp) {
    const d = new Date(dn.timestamp);
    if (!isNaN(d.getTime())) return d;
  }
  return null;
};

interface DeliveryNoteProps {
  userProfile: UserProfile | null;
}

export default function DeliveryNote({ userProfile }: DeliveryNoteProps) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [dns, setDns] = useState<DNType[]>([]);
  const [grns, setGrns] = useState<GRNType[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'create' | 'history' | 'pending'>('create');
  const [selectedDn, setSelectedDn] = useState<DNType | null>(null);
  const [isAssetSelectorOpen, setIsAssetSelectorOpen] = useState(false);
  const [assetSearchTerm, setAssetSearchTerm] = useState('');

  // Filter States
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'fully-signed' | 'pending' | 'pending-deliverer' | 'pending-recipient'>('all');
  const [filterRegion, setFilterRegion] = useState<string>('all');
  const [filterRouteRole, setFilterRouteRole] = useState<'any' | 'origin' | 'destination'>('any');
  const [filterPeriod, setFilterPeriod] = useState<'all' | 'today' | 'thisWeek' | 'thisMonth' | 'lastMonth' | 'thisYear' | 'monthYear' | 'custom'>('all');
  const [filterMonth, setFilterMonth] = useState<number | 'all'>('all');
  const [filterYear, setFilterYear] = useState<number | 'all'>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  // Export State
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [exportingType, setExportingType] = useState<string | null>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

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

  // Signature States
  const [currentUserSignature, setCurrentUserSignature] = useState<ESignature | null>(null);
  const [isSigning, setIsSigning] = useState(false);
  const [isSigPadOpen, setIsSigPadOpen] = useState(false);

  useEffect(() => {
    if (!userProfile?.uid) return;
    const unsub = subscribeToUserSignature(userProfile.uid, (sig) => {
      setCurrentUserSignature(sig);
    });
    return unsub;
  }, [userProfile?.uid]);

  const handleSaveCustomerSignature = async (signatureBase64: string, signerName: string) => {
    if (!selectedDn) return;
    setIsSigPadOpen(false);
    setIsSigning(true);
    try {
      await signDeliveryNoteDocument(
        selectedDn.id,
        signatureBase64,
        signerName || selectedDn.recipient,
        'customer@unassigned.com',
        'recipient',
        userProfile?.uid
      );
      setSelectedDn(prev => prev ? {
        ...prev,
        recipientSignature: signatureBase64,
        recipientSignedByName: signerName || selectedDn.recipient,
        recipientSignedDate: new Date().toISOString()
      } : null);
      toast.success("Customer signature recorded successfully!");
    } catch (err) {
      toast.error("Failed to sign delivery note.");
    } finally {
      setIsSigning(false);
    }
  };

  const downloadPDF = (dn: DNType) => {
    const doc = new jsPDF();
    
    const logoUrl = getCompanyLogoDataUrl();
    if (logoUrl) {
      doc.addImage(logoUrl, 'JPEG', 14, 10, 50, 15);
    }
    
    // Header
    doc.setFontSize(18);
    doc.setTextColor(30, 58, 138); // #1E3A8A
    doc.text('DELIVERY NOTE', 196, 20, { align: 'right' });
    
    doc.setFontSize(10);
    doc.setTextColor(107, 114, 128);
    doc.text(`Reference: ${dn.id.toUpperCase()}`, 196, 28, { align: 'right' });
    
    // Info Grid
    autoTable(doc, {
      startY: 40,
      head: [['Recipient', 'Date', 'From Dept / Region', 'To Dept / Region', 'Reg Number']],
      body: [[
        dn.recipient,
        dn.deliveryDate,
        dn.fromDepartment,
        dn.toDepartment,
        dn.regNumber || '_______________________'
      ]],
      theme: 'grid',
      headStyles: { fillColor: [249, 250, 251], textColor: [107, 114, 128], fontStyle: 'bold' },
    });
    
    // Items Table
    const finalY = (doc as any).lastAutoTable.finalY;
    autoTable(doc, {
      startY: finalY + 10,
      head: [['#', 'Item Name / Asset Details', 'Quantity', 'Status']],
      body: dn.items.map((item, index) => [
        index + 1,
        item.itemName,
        item.quantity,
        'Delivered'
      ]),
      theme: 'striped',
      headStyles: { fillColor: [30, 58, 138], textColor: 255 },
      styles: { fontSize: 8, cellPadding: 2 }
    });
    
    const itemsFinalY = (doc as any).lastAutoTable.finalY;
    if (dn.notes) {
      doc.setFontSize(10);
      doc.setTextColor(107, 114, 128);
      doc.text('Notes:', 14, itemsFinalY + 10);
      doc.setFontSize(9);
      doc.setTextColor(17, 24, 39);
      doc.text(dn.notes, 14, itemsFinalY + 15, { maxWidth: 180 });
    }

    // Footer / Signatures
    const footerY = Math.max(itemsFinalY + 45, 245);

    // 1. Representative Column (Col 1: X = 14 to X = 68)
    const delivererSig = dn.deliveredBySignature || (!dn.recipientSignature ? dn.signatureBase64 : undefined);
    if (delivererSig) {
      try {
        doc.addImage(delivererSig, 'PNG', 14, footerY - 22, 45, 18);
        doc.setFontSize(8);
        doc.setTextColor(16, 185, 129); // Emerald-600
        doc.text('Digitally Signed', 14, footerY - 2);
        doc.setFontSize(10);
        doc.setTextColor(17, 24, 39);
      } catch (err) {
        console.error("Error drawing representative signature on PDF:", err);
      }
    }

    doc.setFontSize(10);
    doc.setTextColor(17, 24, 39);
    doc.line(14, footerY, 68, footerY);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text('Representative Signature', 14, footerY + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(107, 114, 128);
    doc.text(`Name: ${dn.deliveredByName || ''}`, 14, footerY + 10);

    // 2. Driver Column (Col 2: X = 78 to X = 132)
    doc.setFontSize(10);
    doc.setTextColor(17, 24, 39);
    doc.line(78, footerY, 132, footerY);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text('Driver Signature', 78, footerY + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(107, 114, 128);
    doc.text('Name: _______________________', 78, footerY + 10);
    doc.text('Date: ________________________', 78, footerY + 14);

    // 3. Customer Column (Col 3: X = 142 to X = 196)
    if (dn.recipientSignature) {
      try {
        doc.addImage(dn.recipientSignature, 'PNG', 142, footerY - 22, 45, 18);
        doc.setFontSize(8);
        doc.setTextColor(16, 185, 129); // Emerald-600
        doc.text('Digitally Signed', 142, footerY - 2);
        doc.setFontSize(10);
        doc.setTextColor(17, 24, 39);
      } catch (err) {
        console.error("Error drawing customer signature on PDF:", err);
      }
    }

    doc.setFontSize(10);
    doc.setTextColor(17, 24, 39);
    doc.line(142, footerY, 196, footerY);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text('Customer Signature', 142, footerY + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(107, 114, 128);
    doc.text(`Name: ${dn.recipientSignedByName || dn.recipient || '_______________________'}`, 142, footerY + 10);
    doc.text(dn.recipientSignedDate ? `Date: ${new Date(dn.recipientSignedDate).toLocaleDateString()}` : 'Date: ________________________', 142, footerY + 14);
    
    doc.save(`DN_${dn.id.substring(0, 8).toUpperCase()}.pdf`);
  };
  
  const [dnData, setDnData] = useState({
    recipient: '',
    fromDepartment: 'Head Office',
    toDepartment: 'Head Office',
    deliveryDate: format(new Date(), 'yyyy-MM-dd'),
    notes: '',
    regNumber: '',
    items: [] as any[]
  });

  const [customDepts, setCustomDepts] = useState<CustomDepartment[]>([]);

  useEffect(() => {
    if (!userProfile) return;
    const unsubAssets = subscribeToAssets(setAssets);
    const unsubDns = subscribeToDeliveryNotes((data) => {
      setDns(data);
      setLoading(false);
    });
    const unsubGrns = subscribeToGRNs(setGrns);
    const unsubDepts = subscribeToCustomDepartments(setCustomDepts);
    return () => {
      unsubAssets();
      unsubDns();
      unsubGrns();
      unsubDepts();
    };
  }, [userProfile]);

  const pendingDns = useMemo(() => {
    return dns.filter(d => 
      d.deleted !== true && (
        (d.deliveredBy === userProfile?.uid && !d.deliveredBySignature) ||
        !d.recipientSignature
      )
    );
  }, [dns, userProfile?.uid]);

  const activeDns = useMemo(() => {
    return dns.filter(d => d.deleted !== true);
  }, [dns]);

  const availableYears = useMemo(() => {
    const years = new Set<number>();
    activeDns.forEach(d => {
      const dt = getDNDate(d);
      if (dt) years.add(dt.getFullYear());
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [activeDns]);

  const availableRegions = useMemo(() => {
    const regions = new Set<string>(REGIONS);
    activeDns.forEach(d => {
      if (d.fromDepartment) regions.add(d.fromDepartment);
      if (d.toDepartment) regions.add(d.toDepartment);
    });
    return Array.from(regions).sort();
  }, [activeDns]);

  const filteredDns = useMemo(() => {
    const base = activeTab === 'pending' ? pendingDns : activeDns;

    return base.filter(d => {
      // 1. Search Query
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchSearch =
          String(d.recipient || '').toLowerCase().includes(q) ||
          String(d.fromDepartment || '').toLowerCase().includes(q) ||
          String(d.toDepartment || '').toLowerCase().includes(q) ||
          String(d.regNumber || '').toLowerCase().includes(q) ||
          String(d.deliveredByName || '').toLowerCase().includes(q) ||
          String(d.recipientSignedByName || '').toLowerCase().includes(q) ||
          String(d.notes || '').toLowerCase().includes(q) ||
          String(d.id || '').toLowerCase().includes(q) ||
          (d.items || []).some(item => String(item.itemName || '').toLowerCase().includes(q));
        if (!matchSearch) return false;
      }

      // 2. Status Filter
      const isDelivererSigned = !!(d.deliveredBySignature || d.signatureBase64);
      const isRecipientSigned = !!d.recipientSignature;
      const isFullySigned = isDelivererSigned && isRecipientSigned;

      if (filterStatus === 'fully-signed' && !isFullySigned) return false;
      if (filterStatus === 'pending' && isFullySigned) return false;
      if (filterStatus === 'pending-deliverer' && isDelivererSigned) return false;
      if (filterStatus === 'pending-recipient' && isRecipientSigned) return false;

      // 3. Region / Route Filter
      if (filterRegion !== 'all') {
        if (filterRouteRole === 'origin') {
          if (d.fromDepartment !== filterRegion) return false;
        } else if (filterRouteRole === 'destination') {
          if (d.toDepartment !== filterRegion) return false;
        } else {
          // 'any'
          if (d.fromDepartment !== filterRegion && d.toDepartment !== filterRegion) return false;
        }
      }

      // 4. Date / Period Filter
      const dDate = getDNDate(d);
      if (!dDate && filterPeriod !== 'all') {
        return false;
      }

      if (dDate) {
        const now = new Date();
        if (filterPeriod === 'today') {
          if (format(now, 'yyyy-MM-dd') !== format(dDate, 'yyyy-MM-dd')) return false;
        } else if (filterPeriod === 'thisWeek') {
          const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
          if (dDate < sevenDaysAgo || dDate > now) return false;
        } else if (filterPeriod === 'thisMonth') {
          if (dDate.getFullYear() !== now.getFullYear() || dDate.getMonth() !== now.getMonth()) return false;
        } else if (filterPeriod === 'lastMonth') {
          const prevMonth = now.getMonth() === 0 ? 11 : now.getMonth() - 1;
          const prevYear = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
          if (dDate.getFullYear() !== prevYear || dDate.getMonth() !== prevMonth) return false;
        } else if (filterPeriod === 'thisYear') {
          if (dDate.getFullYear() !== now.getFullYear()) return false;
        } else if (filterPeriod === 'monthYear') {
          if (filterYear !== 'all' && dDate.getFullYear() !== Number(filterYear)) return false;
          if (filterMonth !== 'all' && dDate.getMonth() !== Number(filterMonth)) return false;
        } else if (filterPeriod === 'custom') {
          if (startDate) {
            const s = new Date(startDate);
            s.setHours(0, 0, 0, 0);
            if (dDate < s) return false;
          }
          if (endDate) {
            const e = new Date(endDate);
            e.setHours(23, 59, 59, 999);
            if (dDate > e) return false;
          }
        }
      }

      return true;
    }).sort((a, b) => {
      const timeA = a.timestamp?.seconds ? a.timestamp.seconds * 1000 : (getDNDate(a)?.getTime() || 0);
      const timeB = b.timestamp?.seconds ? b.timestamp.seconds * 1000 : (getDNDate(b)?.getTime() || 0);
      return timeB - timeA;
    });
  }, [activeTab, pendingDns, activeDns, searchTerm, filterStatus, filterRegion, filterRouteRole, filterPeriod, filterMonth, filterYear, startDate, endDate]);

  const isFiltered = 
    searchTerm !== '' || 
    filterStatus !== 'all' || 
    filterRegion !== 'all' || 
    filterRouteRole !== 'any' || 
    filterPeriod !== 'all' || 
    startDate !== '' || 
    endDate !== '';

  const resetFilters = () => {
    setSearchTerm('');
    setFilterStatus('all');
    setFilterRegion('all');
    setFilterRouteRole('any');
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

    let regionLabel = filterRegion === 'all' ? 'All Regions / Routes' : filterRegion;
    if (filterRegion !== 'all' && filterRouteRole !== 'any') {
      regionLabel += ` (${filterRouteRole === 'origin' ? 'Origin' : 'Destination'})`;
    }

    const statusLabel = 
      filterStatus === 'all' ? 'All Statuses' :
      filterStatus === 'fully-signed' ? 'Fully Signed & Received' :
      filterStatus === 'pending' ? 'Pending Signatures' :
      filterStatus === 'pending-deliverer' ? 'Pending Deliverer / Driver' :
      'Pending Recipient Signature';

    return {
      periodLabel,
      regionLabel,
      statusLabel,
      searchTerm: searchTerm || undefined,
      totalRecords: filteredDns.length
    };
  };

  const handleExportDNExcel = () => {
    if (filteredDns.length === 0) {
      toast.error('No Delivery Notes match current filters');
      return;
    }
    setExportingType('dn-excel');
    try {
      exportDNReportToExcel(filteredDns, getFilterSummary());
      toast.success(`Exported ${filteredDns.length} Delivery Notes to Excel`);
    } catch (err) {
      toast.error('Failed to export Delivery Notes report');
    } finally {
      setExportingType(null);
      setShowExportMenu(false);
    }
  };

  const handleExportDNPDF = () => {
    if (filteredDns.length === 0) {
      toast.error('No Delivery Notes match current filters');
      return;
    }
    setExportingType('dn-pdf');
    try {
      exportDNReportToPDF(filteredDns, getFilterSummary());
      toast.success(`Exported ${filteredDns.length} Delivery Notes to PDF with digital signatures`);
    } catch (err) {
      toast.error('Failed to export Delivery Notes report');
    } finally {
      setExportingType(null);
      setShowExportMenu(false);
    }
  };

  const handleExportConsolidatedDossier = (exportFormat: 'excel' | 'pdf') => {
    const activeGrns = grns.filter(g => g.deleted !== true);
    if (filteredDns.length === 0 && activeGrns.length === 0) {
      toast.error('No document records available to build dossier');
      return;
    }
    setExportingType(`dossier-${exportFormat}`);
    try {
      const summary = getFilterSummary();
      if (exportFormat === 'excel') {
        exportCombinedGRNAndDNToExcel(activeGrns, filteredDns, summary);
        toast.success(`Exported Consolidated Dossier Excel (${activeGrns.length} GRNs, ${filteredDns.length} Delivery Notes)`);
      } else {
        exportCombinedGRNAndDNToPDF(activeGrns, filteredDns, summary);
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
    const newItem = { type: 'asset', assetId: '', itemName: '', quantity: 1 };
    
    setDnData(prev => ({ ...prev, items: [...prev.items, newItem] }));
  };

  const addSelectedAssets = (selectedAssets: Asset[]) => {
    const newItems = selectedAssets.map(asset => ({
      type: 'asset',
      assetId: asset.id,
      itemName: `${asset.deviceType} - ${asset.serialNumber}`,
      quantity: 1
    }));

    // Filter out assets that are already in the list
    const existingAssetIds = new Set(dnData.items.map(item => item.assetId));
    const uniqueNewItems = newItems.filter(item => !existingAssetIds.has(item.assetId));

    setDnData(prev => ({ ...prev, items: [...prev.items, ...uniqueNewItems] }));
    setIsAssetSelectorOpen(false);
    setAssetSearchTerm('');
  };

  const removeItem = (index: number) => {
    setDnData(prev => ({ ...prev, items: prev.items.filter((_, i) => i !== index) }));
  };

  const updateItem = (index: number, field: string, value: any) => {
    const newItems = [...dnData.items];
    const currentItem = newItems[index];

    if (field === 'assetId' && currentItem.type === 'asset') {
      const selected = assets.find(a => a.id === value);
      if (selected) {
        currentItem.itemName = `${selected.deviceType} - ${selected.serialNumber}`;
      }
    }

    newItems[index] = { ...currentItem, [field]: value };
    setDnData(prev => ({ ...prev, items: newItems }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    if (dnData.items.length === 0) {
      toast.error('Please add at least one item');
      return;
    }

    try {
      await createDeliveryNote(dnData, { uid: userProfile.uid, name: userProfile.name, email: userProfile.email });
      toast.success('Delivery Note recorded successfully');
      setDnData({
        recipient: '',
        fromDepartment: 'Head Office',
        toDepartment: 'Head Office',
        deliveryDate: format(new Date(), 'yyyy-MM-dd'),
        notes: '',
        regNumber: '',
        items: []
      });
    } catch (error: any) {
      toast.error(error.message || 'Failed to record Delivery Note');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl font-bold text-[#111827] tracking-tight">Delivery Note (DN)</h1>
          <p className="text-[#6B7280] mt-1 text-base font-medium">Record outgoing assets and inventory stock to sites or recipients.</p>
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
              Pending {pendingDns.length > 0 && (
                <span className="absolute -top-1.5 -right-1.5 px-2 py-0.5 bg-red-500 text-white text-[10px] font-extrabold rounded-full animate-bounce">
                  {pendingDns.length}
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
                    <p className="text-[11px] text-gray-500">Filtered Delivery Notes ({filteredDns.length} records)</p>
                  </div>

                  {/* Delivery Notes Reports */}
                  <div className="space-y-1">
                    <button
                      onClick={handleExportDNExcel}
                      className="w-full flex items-center justify-between px-3 py-2 text-left text-xs font-bold text-gray-700 hover:bg-emerald-50 hover:text-emerald-700 rounded-xl transition-colors group"
                    >
                      <div className="flex items-center gap-2.5">
                        <FileSpreadsheet size={16} className="text-emerald-600" />
                        <span>Delivery Notes (Excel)</span>
                      </div>
                      <span className="text-[10px] text-gray-400 font-mono">.xlsx</span>
                    </button>

                    <button
                      onClick={handleExportDNPDF}
                      className="w-full flex items-center justify-between px-3 py-2 text-left text-xs font-bold text-gray-700 hover:bg-rose-50 hover:text-rose-700 rounded-xl transition-colors group"
                    >
                      <div className="flex items-center gap-2.5">
                        <FileText size={16} className="text-rose-600" />
                        <div>
                          <span>Delivery Notes Report (PDF)</span>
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
                          <p className="text-[10px] text-gray-400 font-normal">Single sheet with DNotes & GRNs</p>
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
              DN Header Information
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <div>
                <label className="block text-[11px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Recipient Name / Site</label>
                <input
                  type="text"
                  required
                  className="w-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-3 px-4 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all"
                  placeholder="e.g. Matabeleland Reg Office"
                  value={dnData.recipient}
                  onChange={(e) => setDnData({ ...dnData, recipient: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Delivery Date</label>
                <input
                  type="date"
                  required
                  className="w-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-3 px-4 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all"
                  value={dnData.deliveryDate}
                  onChange={(e) => setDnData({ ...dnData, deliveryDate: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-[11px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Source Dept / Region</label>
                  <select
                    required
                    className="w-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-3 px-4 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all"
                    value={dnData.fromDepartment}
                    onChange={(e) => setDnData({ ...dnData, fromDepartment: e.target.value })}
                  >
                    {[...new Set([...REGIONS, ...DEPARTMENTS, ...customDepts.map(d => d.name)])].sort().map(d => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Dest. Dept / Region</label>
                  <select
                    required
                    className="w-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-3 px-4 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all"
                    value={dnData.toDepartment}
                    onChange={(e) => setDnData({ ...dnData, toDepartment: e.target.value })}
                  >
                    {[...new Set([...REGIONS, ...DEPARTMENTS, ...customDepts.map(d => d.name)])].sort().map(d => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Vehicle Reg Number</label>
                <input
                  type="text"
                  className="w-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-3 px-4 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all"
                  placeholder="e.g. AFY 6456"
                  value={dnData.regNumber || ''}
                  onChange={(e) => setDnData({ ...dnData, regNumber: e.target.value })}
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Notes / Reference</label>
                <textarea
                  className="w-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-3 px-4 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all min-h-[46px] resize-none"
                  placeholder="Reference number, courier details, etc."
                  value={dnData.notes}
                  onChange={(e) => setDnData({ ...dnData, notes: e.target.value })}
                />
              </div>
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
                  onClick={() => setIsAssetSelectorOpen(true)}
                  className="flex items-center gap-2 px-4 py-2 bg-[#1E3A8A] text-white rounded-xl text-sm font-bold hover:bg-[#1E3A8A]/90 transition-all shadow-sm"
                >
                  <Search size={18} />
                  Browse Assets
                </button>
                <button
                  type="button"
                  onClick={() => addItem()}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-50 text-blue-600 border border-blue-100 rounded-xl text-sm font-bold hover:bg-blue-100 transition-all"
                >
                  <Plus size={18} />
                  Add Row
                </button>
              </div>
            </div>

            <div className="p-6 space-y-6">
              <AnimatePresence>
                {dnData.items.length === 0 ? (
                  <div className="text-center py-12 text-[#6B7280] italic font-medium">
                    No items added yet. Click the buttons above to add items to this DN.
                  </div>
                ) : (
                  dnData.items.map((item, index) => (
                    <motion.div
                      key={index}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className="p-5 rounded-2xl border border-[#E5E7EB] bg-white shadow-sm hover:shadow-md transition-all relative group"
                    >
                      <button
                        type="button"
                        onClick={() => removeItem(index)}
                        className="absolute -top-2 -right-2 p-1.5 bg-white border border-[#E5E7EB] text-[#6B7280] hover:text-rose-500 hover:border-rose-200 hover:bg-rose-50 rounded-full shadow-sm transition-all opacity-0 group-hover:opacity-100 z-10"
                      >
                        <X size={14} />
                      </button>

                      <div className="flex flex-col md:flex-row items-start md:items-center gap-6">
                        <div className="flex-1 w-full">
                          <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Selected Asset</label>
                          <div className="relative">
                            <select
                              required
                              className="w-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-2.5 px-4 text-sm font-bold text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none appearance-none transition-all"
                              value={item.assetId}
                              onChange={(e) => updateItem(index, 'assetId', e.target.value)}
                            >
                              <option value="">Select Asset...</option>
                              {assets
                                .filter(a => a && (a.department === dnData.fromDepartment || a.region === dnData.fromDepartment))
                                .sort((a, b) => {
                                  if (!a || !b) return 0;
                                  return String(a.itemName || '').localeCompare(String(b.itemName || ''));
                                })
                                .map(a => (
                                  <option key={a.id} value={a.id}>
                                    {a.itemName || 'Unnamed'} | {a.deviceType || 'No Type'} | {a.serialNumber || 'No Serial'}
                                  </option>
                                ))}
                            </select>
                            <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-[#6B7280]">
                              <Hash size={14} />
                            </div>
                          </div>
                        </div>

                        <div className="w-full md:w-32">
                          <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Qty</label>
                          <input
                            type="number"
                            required
                            min="1"
                            disabled={!!item.assetId}
                            className="w-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-2.5 px-4 text-sm font-bold text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all disabled:opacity-50 text-center"
                            value={item.quantity}
                            onChange={(e) => updateItem(index, 'quantity', parseInt(e.target.value))}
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
              onClick={() => setDnData({ recipient: '', fromDepartment: 'Head Office', toDepartment: 'Head Office', deliveryDate: format(new Date(), 'yyyy-MM-dd'), notes: '', items: [] })}
              className="px-8 py-4 border border-[#E5E7EB] text-[#6B7280] font-bold rounded-2xl hover:bg-white transition-all"
            >
              Reset Form
            </button>
            <button
              type="submit"
              disabled={dnData.items.length === 0}
              className="btn-primary py-4 px-12 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Save size={20} />
              Record Delivery Note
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
                  placeholder="Search recipient, route, reg #, item..."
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
                  <option value="fully-signed">Fully Signed & Received</option>
                  <option value="pending">Pending Signatures (Any)</option>
                  <option value="pending-deliverer">Pending Driver / Deliverer</option>
                  <option value="pending-recipient">Pending Recipient / Customer</option>
                </select>
                <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={14} />
              </div>

              {/* Region / Route Filter */}
              <div className="relative">
                <select
                  value={filterRegion}
                  onChange={(e) => setFilterRegion(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 focus:bg-white focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A] outline-none transition-all appearance-none"
                >
                  <option value="all">All Regions & Routes</option>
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
            {(filterPeriod === 'monthYear' || filterPeriod === 'custom' || filterRegion !== 'all') && (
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

                {filterRegion !== 'all' && (
                  <div className="relative">
                    <select
                      value={filterRouteRole}
                      onChange={(e) => setFilterRouteRole(e.target.value as any)}
                      className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 focus:bg-white outline-none"
                    >
                      <option value="any">Origin or Destination</option>
                      <option value="origin">Origin Only (From {filterRegion})</option>
                      <option value="destination">Destination Only (To {filterRegion})</option>
                    </select>
                    <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={14} />
                  </div>
                )}
              </motion.div>
            )}

            {/* Filter State Bar & Reset Button */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 text-xs">
              <div className="flex items-center gap-2 text-gray-500 font-medium">
                <span>
                  Showing <strong className="text-gray-900">{filteredDns.length}</strong> of{' '}
                  <strong className="text-gray-900">{activeTab === 'pending' ? pendingDns.length : activeDns.length}</strong> Delivery Notes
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
                    <th className="px-6 py-5 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest">Recipient</th>
                    <th className="px-6 py-5 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest">Route (From &rarr; To)</th>
                    <th className="px-6 py-5 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest">Items</th>
                    <th className="px-6 py-5 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest text-center">Status</th>
                    <th className="px-6 py-5 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest text-right">Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {filteredDns.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-8 py-20 text-center text-[#6B7280] font-medium italic">
                        {isFiltered ? (
                          <div className="space-y-3">
                            <p>No Delivery Notes match your filter criteria.</p>
                            <button
                              onClick={resetFilters}
                              className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold rounded-xl transition-all"
                            >
                              Clear Filters
                            </button>
                          </div>
                        ) : activeTab === 'pending' ? (
                          'No pending Delivery Notes to sign.'
                        ) : (
                          'No Delivery Notes recorded yet.'
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredDns.map((dn, index) => {
                      const isDelivererSigned = !!(dn.deliveredBySignature || dn.signatureBase64);
                      const isRecipientSigned = !!dn.recipientSignature;
                      const isFullySigned = isDelivererSigned && isRecipientSigned;

                      return (
                        <tr key={dn.id} className="hover:bg-[#F9FAFB] transition-colors">
                          <td className="px-6 py-5 text-center text-xs font-bold text-[#6B7280]">
                            {index + 1}
                          </td>
                          <td className="px-6 py-5">
                            <div className="flex items-center gap-2 text-sm font-medium text-[#6B7280]">
                              <Calendar size={14} className="text-[#1E3A8A]" />
                              {formatDate(dn.deliveryDate || dn.timestamp)}
                            </div>
                          </td>
                          <td className="px-6 py-5">
                            <div className="font-bold text-[#111827]">{dn.recipient}</div>
                            {dn.regNumber && <div className="text-xs text-[#6B7280] font-bold">Reg: {dn.regNumber}</div>}
                          </td>
                          <td className="px-6 py-5">
                            <div className="flex items-center gap-2 text-xs font-bold text-[#111827]">
                              <MapPin size={12} className="text-[#1E3A8A]" />
                              {dn.fromDepartment || dn.fromRegion || '-'} <ArrowRight size={12} className="text-[#6B7280]" /> {dn.toDepartment || dn.toRegion || '-'}
                            </div>
                          </td>
                          <td className="px-6 py-5">
                            <div className="flex flex-wrap gap-1">
                              {(dn.items || []).slice(0, 2).map((item, i) => (
                                <span key={i} className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded-md text-[10px] font-bold">
                                  {item.itemName} ({item.quantity})
                                </span>
                              ))}
                              {(dn.items || []).length > 2 && (
                                <span className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded-md text-[10px] font-bold">
                                  +{dn.items.length - 2} more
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
                                onClick={() => setSelectedDn(dn)}
                                className="p-2 text-[#1E3A8A] hover:bg-[#1E3A8A]/5 rounded-lg transition-all"
                                title="View Details"
                              >
                                <FileText size={18} />
                              </button>
                              {(userProfile?.role === 'Admin' || userProfile?.role === 'Superadmin') && (
                                <button
                                  onClick={async () => {
                                    if (window.confirm("Are you sure you want to delete this Delivery Note? It will be moved to the Recycle Bin.")) {
                                      try {
                                        await softDeleteDeliveryNote(dn.id, {
                                          uid: userProfile.uid,
                                          name: userProfile.name,
                                          email: userProfile.email
                                        });
                                        toast.success("Delivery Note moved to Recycle Bin.");
                                      } catch (err) {
                                        toast.error("Failed to delete Delivery Note.");
                                      }
                                    }
                                  }}
                                  className="p-2 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
                                  title="Delete Delivery Note"
                                >
                                  <Trash2 size={18} />
                                </button>
                              )}
                              <span className="text-xs font-mono font-bold text-[#1E3A8A] bg-[#1E3A8A]/5 px-2 py-1 rounded-lg">
                                {dn.id.substring(0, 8).toUpperCase()}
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

      {/* DN Details Modal */}
      <AnimatePresence>
        {selectedDn && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedDn(null)}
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
                    <h2 className="text-2xl font-bold text-[#111827]">Delivery Note Details</h2>
                    <p className="text-sm text-[#6B7280] mt-1">Reference: {selectedDn.id.toUpperCase()}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => exportSingleDNToExcel(selectedDn)}
                      className="flex items-center gap-2 px-3.5 py-2 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 rounded-xl text-xs font-bold transition-all shadow-sm"
                      title="Export Delivery Note to Excel"
                    >
                      <FileSpreadsheet size={16} className="text-emerald-600" />
                      Excel
                    </button>
                    <button
                      onClick={() => downloadPDF(selectedDn)}
                      className="flex items-center gap-2 px-3.5 py-2 bg-[#1E3A8A] text-white rounded-xl text-xs font-bold hover:bg-[#1E3A8A]/90 transition-all shadow-sm"
                    >
                      <Download size={16} />
                      PDF
                    </button>
                    <button onClick={() => setSelectedDn(null)} className="p-2 hover:bg-gray-100 rounded-full text-gray-400 transition-colors">
                      <X size={20} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-5 gap-8 mb-8 p-6 bg-[#F9FAFB] rounded-2xl border border-[#E5E7EB]">
                  <div>
                    <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-1">Recipient</label>
                    <div className="text-sm font-bold text-[#111827]">{selectedDn.recipient}</div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-1">Delivery Date</label>
                    <div className="text-sm font-bold text-[#111827]">{formatDate(selectedDn.deliveryDate)}</div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-1">From</label>
                    <div className="text-sm font-bold text-[#111827]">{selectedDn.fromDepartment}</div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-1">To</label>
                    <div className="text-sm font-bold text-[#111827]">{selectedDn.toDepartment}</div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-1">Reg Number</label>
                    <div className="text-sm font-bold text-[#111827]">{selectedDn.regNumber || 'N/A'}</div>
                  </div>
                </div>

                <div className="overflow-x-auto border border-[#E5E7EB] rounded-2xl">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB]">
                        <th className="px-4 py-4 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest w-10 text-center">#</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest">Item Name / Asset Details</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest">Quantity</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E7EB]">
                      {selectedDn.items.map((item, i) => (
                        <tr key={i} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-4 text-center text-xs font-bold text-[#6B7280]">
                            {i + 1}
                          </td>
                          <td className="px-6 py-4">
                            <div className="text-sm font-bold text-[#111827]">{item.itemName}</div>
                          </td>
                          <td className="px-6 py-4 text-sm font-bold text-[#111827]">{item.quantity}</td>
                          <td className="px-6 py-4 text-sm font-bold text-emerald-600">Delivered</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {selectedDn.notes && (
                  <div className="mt-8">
                    <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-2">Notes</label>
                    <div className="p-4 bg-[#F9FAFB] rounded-xl border border-[#E5E7EB] text-sm text-[#111827] italic">
                      {selectedDn.notes}
                    </div>
                  </div>
                )}

                {/* E-Signature Section */}
                <div className="mt-8 pt-8 border-t border-[#E5E7EB]">
                  <h3 className="text-sm font-bold text-[#111827] uppercase tracking-wider mb-6">E-Signature Verification</h3>
                  
                  {(() => {
                    const delivererSig = selectedDn.deliveredBySignature || (!selectedDn.recipientSignature ? selectedDn.signatureBase64 : undefined);
                    const recipientSig = selectedDn.recipientSignature;
                    const isDelivererEligible = userProfile?.uid === selectedDn.deliveredBy || userProfile?.name === selectedDn.deliveredByName || userProfile?.role === 'Admin';
                    const isRecipientEligible = userProfile?.uid !== selectedDn.deliveredBy || userProfile?.role === 'Admin';

                    return (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* 1. Representative Signature Slot */}
                        <div className="p-6 rounded-2xl border border-gray-200 bg-gray-50/50 flex flex-col justify-between">
                          <div className="space-y-2 mb-4">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-[#6B7280] uppercase tracking-widest">Representative Signature</span>
                              {delivererSig ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded-full">
                                  <Check size={10} /> Signed
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-bold rounded-full">
                                  Pending
                                </span>
                              )}
                            </div>
                            <p className="text-sm font-bold text-[#111827]">{selectedDn.deliveredByName}</p>
                          </div>

                          {delivererSig ? (
                            <div className="bg-white p-3 rounded-xl border border-emerald-100 h-24 flex flex-col items-center justify-center overflow-hidden">
                              <img src={delivererSig} alt="Representative E-Signature" className="max-h-12 object-contain" />
                              <p className="text-[9px] text-[#9CA3AF] mt-1">
                                {selectedDn.signedAt ? `Signed on: ${new Date(selectedDn.signedAt).toLocaleDateString()}` : 'Verified Signer'}
                              </p>
                            </div>
                          ) : (
                            <div className="h-24 flex items-center justify-center">
                              {isDelivererEligible ? (
                                currentUserSignature ? (
                                  <button
                                    onClick={async () => {
                                      setIsSigning(true);
                                      try {
                                        await signDeliveryNoteDocument(
                                          selectedDn.id,
                                          currentUserSignature.signature,
                                          userProfile!.name,
                                          userProfile!.email,
                                          'deliverer'
                                        );
                                        setSelectedDn(prev => prev ? {
                                          ...prev,
                                          deliveredBySignature: currentUserSignature.signature,
                                          signatureBase64: currentUserSignature.signature,
                                          signedByName: userProfile!.name,
                                          signedByEmail: userProfile!.email,
                                          signedAt: new Date().toISOString()
                                        } : null);
                                        toast.success("Signed as Representative successfully!");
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
                                    Sign as Representative
                                  </button>
                                ) : (
                                  <span className="text-xs font-bold text-gray-400 bg-gray-100 px-4 py-2.5 rounded-xl border border-gray-200 block text-center w-full">
                                    Signature Setup Required
                                  </span>
                                )
                              ) : (
                                <span className="text-xs font-medium text-gray-400 italic flex items-center gap-1">
                                  <Lock size={12} /> Pending representative signature
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {/* 2. Customer Signature Slot */}
                        <div className="p-6 rounded-2xl border border-gray-200 bg-gray-50/50 flex flex-col justify-between">
                          <div className="space-y-2 mb-4">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-[#6B7280] uppercase tracking-widest">Customer Signature</span>
                              {recipientSig ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded-full">
                                  <Check size={10} /> Signed
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-gray-100 text-gray-600 text-[10px] font-bold rounded-full">
                                  Manual / E-Sign
                                </span>
                              )}
                            </div>
                            <p className="text-sm font-bold text-[#111827]">{selectedDn.recipient}</p>
                          </div>

                          {recipientSig ? (
                            <div className="bg-white p-3 rounded-xl border border-emerald-100 h-24 flex flex-col items-center justify-center overflow-hidden">
                              <img src={recipientSig} alt="Recipient E-Signature" className="max-h-12 object-contain" />
                              <p className="text-[9px] text-[#9CA3AF] mt-1">
                                Signed by: {selectedDn.recipientSignedByName || selectedDn.recipient}
                              </p>
                            </div>
                          ) : (
                            <div className="h-24 flex flex-col justify-center items-center gap-1">
                              <button
                                onClick={() => setIsSigPadOpen(true)}
                                disabled={isSigning}
                                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#1E3A8A] text-white font-bold rounded-xl text-xs hover:bg-[#172554] transition-all disabled:opacity-50 shadow-sm"
                              >
                                {isSigning ? <Loader2 size={12} className="animate-spin" /> : <PenTool size={12} />}
                                Sign Digitally
                              </button>
                              <span className="text-[10px] text-gray-400 font-medium text-center">
                                Or download & sign manually
                              </span>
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

      {/* Asset Selector Modal */}
      <AnimatePresence>
        {isAssetSelectorOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAssetSelectorOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-[30px] shadow-2xl w-full max-w-4xl relative z-10 overflow-hidden flex flex-col max-h-[80vh]"
            >
              <div className="p-6 border-b border-[#E5E7EB] flex items-center justify-between bg-white sticky top-0 z-20">
                <div>
                  <h2 className="text-xl font-bold text-[#111827]">Select Assets</h2>
                  <p className="text-sm text-[#6B7280]">Showing assets in {dnData.fromDepartment}</p>
                </div>
                <button onClick={() => setIsAssetSelectorOpen(false)} className="p-2 hover:bg-gray-100 rounded-full text-gray-400 transition-colors">
                  <X size={20} />
                </button>
              </div>

              <div className="p-6 bg-[#F9FAFB] border-b border-[#E5E7EB]">
                <div className="relative">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-[#6B7280]" size={18} />
                  <input
                    type="text"
                    placeholder="Search by name, serial number, or model..."
                    className="w-full pl-12 pr-4 py-3 bg-white border border-[#E5E7EB] rounded-2xl text-sm font-medium focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none transition-all shadow-sm"
                    value={assetSearchTerm}
                    onChange={(e) => setAssetSearchTerm(e.target.value)}
                    autoFocus
                  />
                </div>
              </div>

               <div className="flex-1 overflow-y-auto p-6 space-y-3">
                {assets
                  .filter(a => a && (a.department === dnData.fromDepartment || a.region === dnData.fromDepartment))
                  .filter(a => 
                    String(a.itemName || '').toLowerCase().includes((assetSearchTerm || '').toLowerCase()) ||
                    String(a.serialNumber || '').toLowerCase().includes((assetSearchTerm || '').toLowerCase()) ||
                    String(a.model || '').toLowerCase().includes((assetSearchTerm || '').toLowerCase()) ||
                    String(a.deviceType || '').toLowerCase().includes((assetSearchTerm || '').toLowerCase())
                  )
                  .map(asset => {
                    const isSelected = dnData.items.some(item => item.assetId === asset.id);
                    return (
                      <button
                        key={asset.id}
                        type="button"
                        disabled={isSelected}
                        onClick={() => addSelectedAssets([asset])}
                        className={`w-full flex items-center justify-between p-4 rounded-2xl border transition-all text-left ${
                          isSelected 
                            ? 'bg-gray-50 border-gray-200 opacity-50 cursor-not-allowed' 
                            : 'bg-white border-[#E5E7EB] hover:border-[#1E3A8A] hover:shadow-md group'
                        }`}
                      >
                        <div className="flex items-center gap-4">
                          <div className={`p-3 rounded-xl transition-colors ${isSelected ? 'bg-gray-100 text-gray-400' : 'bg-blue-50 text-[#1E3A8A] group-hover:bg-[#1E3A8A] group-hover:text-white'}`}>
                            <Monitor size={20} />
                          </div>
                          <div>
                            <div className="font-bold text-[#111827]">{asset.itemName}</div>
                            <div className="text-xs text-[#6B7280] font-medium">
                              {asset.deviceType} • {asset.model} • <span className="font-mono">{asset.serialNumber}</span>
                            </div>
                          </div>
                        </div>
                        {isSelected ? (
                          <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-3 py-1 rounded-full">Added</span>
                        ) : (
                          <Plus size={18} className="text-[#6B7280] group-hover:text-[#1E3A8A]" />
                        )}
                      </button>
                    );
                  })}
                
                {assets.filter(a => a && (a.department === dnData.fromDepartment || a.region === dnData.fromDepartment)).length === 0 && (
                  <div className="text-center py-12 text-[#6B7280] italic font-medium">
                    No assets found in {dnData.fromDepartment}.
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {isSigPadOpen && selectedDn && (
        <SignaturePad
          title="Customer Signature"
          subtitle={`Draw signature for receipt of Delivery Note from ${selectedDn.fromDepartment}`}
          defaultSignerName={selectedDn.recipient}
          onClose={() => setIsSigPadOpen(false)}
          onSave={handleSaveCustomerSignature}
        />
      )}
    </div>
  );
}
