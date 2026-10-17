import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  ArrowLeftRight, 
  Calendar, 
  User, 
  MapPin, 
  FileText, 
  Search, 
  ArrowRight,
  X,
  Download,
  Printer,
  Package,
  Hash,
  Filter,
  FileSpreadsheet,
  ChevronDown,
  RotateCcw,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Layers,
  FileCheck,
  Trash2
} from 'lucide-react';
import { 
  subscribeToStockMovements, 
  subscribeToGRNs,
  subscribeToDeliveryNotes,
  deleteStockMovement,
  getGRN, 
  getDeliveryNote 
} from '../services/documentService';
import { StockMovement, GRN, DeliveryNote, UserProfile } from '../types';
import { formatDate } from '../lib/utils';
import { format } from 'date-fns';
import { toast } from 'react-hot-toast';
import { REGIONS } from '../constants';
import { 
  exportStockMovementsToExcel,
  exportStockMovementsToPDF,
  exportConsolidatedDossierToExcel,
  exportConsolidatedDossierToPDF,
  exportSingleGRNToPDF,
  exportSingleDNToPDF,
  exportSingleGRNToExcel,
  exportSingleDNToExcel,
  matchReceiptDocument,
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

function getMovementDate(timestamp: any): Date | null {
  if (!timestamp) return null;
  if (typeof timestamp.toDate === 'function') return timestamp.toDate();
  if (timestamp instanceof Date) return timestamp;
  if (timestamp.seconds !== undefined) return new Date(timestamp.seconds * 1000);
  if (typeof timestamp === 'string') {
    const d = new Date(timestamp);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

interface StockMovementsProps {
  userProfile?: UserProfile | null;
}

export default function StockMovements({ userProfile }: StockMovementsProps) {
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [grns, setGrns] = useState<GRN[]>([]);
  const [dns, setDns] = useState<DeliveryNote[]>([]);
  const [movementsLoaded, setMovementsLoaded] = useState(false);
  const [grnsLoaded, setGrnsLoaded] = useState(false);
  const [dnsLoaded, setDnsLoaded] = useState(false);
  
  // Filtering states
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'IN' | 'TRANSFER' | 'OUT'>('all');
  const [filterRegion, setFilterRegion] = useState('all');
  const [filterRouteRole, setFilterRouteRole] = useState<'any' | 'origin' | 'destination'>('any');
  
  // Date/Period states
  const [filterPeriod, setFilterPeriod] = useState<
    'all' | 'today' | 'thisWeek' | 'thisMonth' | 'lastMonth' | 'thisYear' | 'monthYear' | 'custom'
  >('all');
  const [filterMonth, setFilterMonth] = useState<number | 'all'>('all');
  const [filterYear, setFilterYear] = useState<number | 'all'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Export states
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [exportingType, setExportingType] = useState<string | null>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  // Document modal states
  const [selectedDoc, setSelectedDoc] = useState<{ type: string, id: string } | null>(null);
  const [docData, setDocData] = useState<{ type: 'GRN' | 'DN', data: GRN | DeliveryNote } | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(false);

  useEffect(() => {
    const unsubMovements = subscribeToStockMovements((data) => {
      setMovements(data);
      setMovementsLoaded(true);
    });

    const unsubGrns = subscribeToGRNs((data) => {
      setGrns(data);
      setGrnsLoaded(true);
    });

    const unsubDns = subscribeToDeliveryNotes((data) => {
      setDns(data);
      setDnsLoaded(true);
    });

    return () => {
      unsubMovements();
      unsubGrns();
      unsubDns();
    };
  }, []);

  const loading = !movementsLoaded || !grnsLoaded || !dnsLoaded;

  // Active, valid non-deleted document IDs and Maps
  const validGrnIds = useMemo(() => {
    return new Set(grns.filter(g => g && g.id && g.deleted !== true).map(g => g.id));
  }, [grns]);

  const validDnIds = useMemo(() => {
    return new Set(dns.filter(d => d && d.id && d.deleted !== true).map(d => d.id));
  }, [dns]);

  const grnMap = useMemo(() => {
    const map = new Map<string, GRN>();
    grns.forEach(g => {
      if (g && g.id && g.deleted !== true) map.set(g.id, g);
    });
    return map;
  }, [grns]);

  const dnMap = useMemo(() => {
    const map = new Map<string, DeliveryNote>();
    dns.forEach(d => {
      if (d && d.id && d.deleted !== true) map.set(d.id, d);
    });
    return map;
  }, [dns]);

  // Valid movements whose associated document (GRN / DN) exists and has not been deleted
  const validMovements = useMemo(() => {
    if (!movementsLoaded || !grnsLoaded || !dnsLoaded) return [];

    return movements.filter(m => {
      if (!m.documentId || !m.documentType) return false;
      if (m.documentType === 'GRN') {
        return validGrnIds.has(m.documentId);
      }
      if (m.documentType === 'DN') {
        return validDnIds.has(m.documentId);
      }
      return false;
    });
  }, [movements, validGrnIds, validDnIds, movementsLoaded, grnsLoaded, dnsLoaded]);

  // Auto-clean: completely remove orphaned recordings from Firestore if the document was deleted or not found
  const hasCleanedUpRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!movementsLoaded || !grnsLoaded || !dnsLoaded) return;

    const orphaned = movements.filter(m => {
      if (!m.id) return false;
      if (hasCleanedUpRef.current.has(m.id)) return false;

      if (!m.documentId || !m.documentType) return true;
      if (m.documentType === 'GRN') {
        return !validGrnIds.has(m.documentId);
      }
      if (m.documentType === 'DN') {
        return !validDnIds.has(m.documentId);
      }
      return true;
    });

    if (orphaned.length > 0) {
      orphaned.forEach(m => {
        hasCleanedUpRef.current.add(m.id);
        deleteStockMovement(m.id).catch(err => {
          console.warn(`Could not delete orphaned movement ${m.id}:`, err);
        });
      });
    }
  }, [movements, validGrnIds, validDnIds, movementsLoaded, grnsLoaded, dnsLoaded]);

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

  // Fetch document when clicked
  useEffect(() => {
    const fetchDoc = async () => {
      if (!selectedDoc) {
        setDocData(null);
        return;
      }

      setLoadingDoc(true);
      try {
        if (selectedDoc.type === 'GRN') {
          const data = await getGRN(selectedDoc.id);
          if (data && !data.deleted) setDocData({ type: 'GRN', data });
          else toast.error('GRN not found or has been deleted');
        } else if (selectedDoc.type === 'DN') {
          const data = await getDeliveryNote(selectedDoc.id);
          if (data && !data.deleted) setDocData({ type: 'DN', data });
          else toast.error('Delivery Note not found or has been deleted');
        }
      } catch (err) {
        toast.error('Failed to load document');
      } finally {
        setLoadingDoc(false);
      }
    };

    fetchDoc();
  }, [selectedDoc]);

  // Extract unique available years and regions from validMovements
  const availableYears = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const years = new Set<number>([currentYear]);
    validMovements.forEach(m => {
      const d = getMovementDate(m.timestamp);
      if (d) years.add(d.getFullYear());
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [validMovements]);

  const availableRegions = useMemo(() => {
    const regions = new Set<string>(REGIONS);
    validMovements.forEach(m => {
      if (m.fromRegion) regions.add(m.fromRegion);
      if (m.toRegion) regions.add(m.toRegion);
    });
    return Array.from(regions).sort();
  }, [validMovements]);

  // Filtered movements logic from validMovements
  const filteredMovements = useMemo(() => {
    return validMovements.filter(m => {
      // 1. Search Query
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchSearch = 
          String(m.itemName || '').toLowerCase().includes(q) ||
          String(m.itemId || '').toLowerCase().includes(q) ||
          String(m.documentId || '').toLowerCase().includes(q) ||
          String(m.documentReference || '').toLowerCase().includes(q) ||
          String(m.performedByName || '').toLowerCase().includes(q) ||
          String(m.notes || '').toLowerCase().includes(q) ||
          String(m.fromRegion || '').toLowerCase().includes(q) ||
          String(m.toRegion || '').toLowerCase().includes(q);
        if (!matchSearch) return false;
      }

      // 2. Movement Type
      if (filterType !== 'all' && m.movementType !== filterType) {
        return false;
      }

      // 3. Region / Route
      if (filterRegion !== 'all') {
        if (filterRouteRole === 'origin') {
          if (m.fromRegion !== filterRegion) return false;
        } else if (filterRouteRole === 'destination') {
          if (m.toRegion !== filterRegion) return false;
        } else {
          // 'any'
          if (m.fromRegion !== filterRegion && m.toRegion !== filterRegion) return false;
        }
      }

      // 4. Date / Period
      const mDate = getMovementDate(m.timestamp);
      if (!mDate && filterPeriod !== 'all') {
        return false;
      }

      if (mDate) {
        const now = new Date();
        if (filterPeriod === 'today') {
          const todayStr = format(now, 'yyyy-MM-dd');
          const mStr = format(mDate, 'yyyy-MM-dd');
          if (todayStr !== mStr) return false;
        } else if (filterPeriod === 'thisWeek') {
          const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
          if (mDate < sevenDaysAgo || mDate > now) return false;
        } else if (filterPeriod === 'thisMonth') {
          if (mDate.getFullYear() !== now.getFullYear() || mDate.getMonth() !== now.getMonth()) {
            return false;
          }
        } else if (filterPeriod === 'lastMonth') {
          const prevMonth = now.getMonth() === 0 ? 11 : now.getMonth() - 1;
          const prevYear = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
          if (mDate.getFullYear() !== prevYear || mDate.getMonth() !== prevMonth) {
            return false;
          }
        } else if (filterPeriod === 'thisYear') {
          if (mDate.getFullYear() !== now.getFullYear()) {
            return false;
          }
        } else if (filterPeriod === 'monthYear') {
          if (filterYear !== 'all' && mDate.getFullYear() !== Number(filterYear)) {
            return false;
          }
          if (filterMonth !== 'all' && mDate.getMonth() !== Number(filterMonth)) {
            return false;
          }
        } else if (filterPeriod === 'custom') {
          if (startDate) {
            const s = new Date(startDate);
            s.setHours(0, 0, 0, 0);
            if (mDate < s) return false;
          }
          if (endDate) {
            const e = new Date(endDate);
            e.setHours(23, 59, 59, 999);
            if (mDate > e) return false;
          }
        }
      }

      return true;
    }).sort((a, b) => {
      const timeA = a.timestamp?.seconds ? a.timestamp.seconds * 1000 : (getMovementDate(a.timestamp)?.getTime() || 0);
      const timeB = b.timestamp?.seconds ? b.timestamp.seconds * 1000 : (getMovementDate(b.timestamp)?.getTime() || 0);
      return timeB - timeA;
    });
  }, [validMovements, searchTerm, filterType, filterRegion, filterRouteRole, filterPeriod, filterMonth, filterYear, startDate, endDate]);

  const isFiltered = 
    searchTerm !== '' || 
    filterType !== 'all' || 
    filterRegion !== 'all' || 
    filterRouteRole !== 'any' || 
    filterPeriod !== 'all' || 
    startDate !== '' || 
    endDate !== '';

  const resetFilters = () => {
    setSearchTerm('');
    setFilterType('all');
    setFilterRegion('all');
    setFilterRouteRole('any');
    setFilterPeriod('all');
    setFilterMonth('all');
    setFilterYear('all');
    setStartDate('');
    setEndDate('');
  };

  // Distinct count of Goods Received Notes and Delivery Notes recorded
  const { uniqueGrnsCount, uniqueDnsCount } = useMemo(() => {
    const grnIdsSet = new Set<string>();
    const dnIdsSet = new Set<string>();
    filteredMovements.forEach(m => {
      if (m.documentType === 'GRN' && m.documentId) {
        grnIdsSet.add(m.documentId);
      } else if (m.documentId && grnMap.has(m.documentId)) {
        grnIdsSet.add(m.documentId);
      } else if (m.documentType === 'GRN') {
        grnIdsSet.add(m.documentReference || m.id || 'GRN');
      } else if (m.movementType === 'IN') {
        const matched = matchReceiptDocument(m, grnMap);
        grnIdsSet.add(matched.receiptKey);
      }

      if (m.documentType === 'DN' && m.documentId) {
        dnIdsSet.add(m.documentId);
      } else if (m.documentId && dnMap.has(m.documentId)) {
        dnIdsSet.add(m.documentId);
      } else if (m.documentType === 'DN') {
        dnIdsSet.add(m.documentReference || m.id || 'DN');
      } else if (m.movementType === 'TRANSFER' && m.documentId) {
        dnIdsSet.add(m.documentId);
      }
    });
    return { uniqueGrnsCount: grnIdsSet.size, uniqueDnsCount: dnIdsSet.size };
  }, [filteredMovements, grnMap, dnMap]);

  // Build filter summary string for reports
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

    let regionLabel = filterRegion === 'all' ? 'All Regions' : filterRegion;
    if (filterRegion !== 'all' && filterRouteRole !== 'any') {
      regionLabel += ` (${filterRouteRole === 'origin' ? 'Origin' : 'Destination'})`;
    }

    const typeLabel = filterType === 'all' 
      ? 'All Types' 
      : filterType === 'IN' 
      ? 'Stock In (GRN)' 
      : filterType === 'OUT' 
      ? 'Stock Out' 
      : 'Delivery Notes';

    return {
      periodLabel,
      regionLabel,
      typeLabel,
      searchTerm: searchTerm || undefined,
      totalRecords: filteredMovements.length,
      receiptsCount: uniqueGrnsCount
    };
  };

  // Export handlers
  const handleExportMovementsExcel = () => {
    if (filteredMovements.length === 0) {
      toast.error('No stock movements match current filters');
      return;
    }
    setExportingType('movements-excel');
    try {
      exportStockMovementsToExcel(filteredMovements, getFilterSummary(), grnMap, dnMap);
      toast.success('Stock movements exported to Excel');
    } catch (err) {
      toast.error('Failed to export Excel');
    } finally {
      setExportingType(null);
      setShowExportMenu(false);
    }
  };

  const handleExportMovementsPDF = () => {
    if (filteredMovements.length === 0) {
      toast.error('No stock movements match current filters');
      return;
    }
    setExportingType('movements-pdf');
    try {
      exportStockMovementsToPDF(filteredMovements, getFilterSummary(), grnMap, dnMap);
      toast.success('Stock movements exported to PDF');
    } catch (err) {
      toast.error('Failed to export PDF');
    } finally {
      setExportingType(null);
      setShowExportMenu(false);
    }
  };

  const handleExportConsolidatedDossier = async (exportFormat: 'excel' | 'pdf') => {
    if (filteredMovements.length === 0) {
      toast.error('No stock movements selected to build dossier');
      return;
    }

    setExportingType(`dossier-${exportFormat}`);
    const toastId = toast.loading(`Preparing Consolidated Dossier (${exportFormat.toUpperCase()})... Fetching linked GRNs and DNotes with digital signatures...`);

    try {
      const grnIds: string[] = Array.from(new Set(
        filteredMovements
          .filter(m => m.documentType === 'GRN' && typeof m.documentId === 'string' && m.documentId.trim() !== '')
          .map(m => m.documentId as string)
      ));
      const dnIds: string[] = Array.from(new Set(
        filteredMovements
          .filter(m => m.documentType === 'DN' && typeof m.documentId === 'string' && m.documentId.trim() !== '')
          .map(m => m.documentId as string)
      ));

      const grnMap = new Map<string, GRN>();
      const dnMap = new Map<string, DeliveryNote>();

      const grnResults = await Promise.all(grnIds.map(id => getGRN(id)));
      grnResults.forEach(g => {
        if (g) grnMap.set(g.id, g);
      });

      const dnResults = await Promise.all(dnIds.map(id => getDeliveryNote(id)));
      dnResults.forEach(d => {
        if (d) dnMap.set(d.id, d);
      });

      const summary = getFilterSummary();

      if (exportFormat === 'excel') {
        exportConsolidatedDossierToExcel(filteredMovements, grnMap, dnMap, summary);
        toast.success(`Exported Consolidated Dossier Excel (${grnMap.size} GRNs, ${dnMap.size} DNs)`, { id: toastId });
      } else {
        exportConsolidatedDossierToPDF(filteredMovements, grnMap, dnMap, summary);
        toast.success(`Exported Consolidated Dossier PDF with Digital Signatures`, { id: toastId });
      }
    } catch (err) {
      console.error('Failed to generate consolidated dossier:', err);
      toast.error('Failed to generate dossier document', { id: toastId });
    } finally {
      setExportingType(null);
      setShowExportMenu(false);
    }
  };

  const getMovementBadge = (type: string) => {
    switch (type) {
      case 'IN':
        return <span className="px-2.5 py-1 bg-emerald-100 text-emerald-700 rounded-lg text-xs font-bold border border-emerald-200">STOCK IN</span>;
      case 'OUT':
        return <span className="px-2.5 py-1 bg-rose-100 text-rose-700 rounded-lg text-xs font-bold border border-rose-200">STOCK OUT</span>;
      case 'TRANSFER':
        return <span className="px-2.5 py-1 bg-blue-100 text-blue-700 rounded-lg text-xs font-bold border border-blue-200">TRANSFER</span>;
      default:
        return <span className="px-2.5 py-1 bg-gray-100 text-gray-700 rounded-lg text-xs font-bold border border-gray-200">{type}</span>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Title & Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-[#111827] tracking-tight">Stock Movements</h1>
          <p className="text-[#6B7280] mt-1 text-sm font-medium">
            Detailed ledger of all asset transfers, receipts (GRN), and dispatches (Delivery Notes) with digital signatures.
          </p>
        </div>

        {/* Export Dropdown Toolbar */}
        <div className="flex items-center gap-3 relative" ref={exportMenuRef}>
          <button
            onClick={() => setShowExportMenu(!showExportMenu)}
            disabled={exportingType !== null}
            className="flex items-center gap-2.5 px-5 py-3 bg-[#1E3A8A] text-white rounded-2xl font-bold shadow-lg shadow-[#1E3A8A]/20 hover:bg-[#172554] active:scale-95 transition-all text-sm disabled:opacity-50"
          >
            {exportingType ? (
              <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}>
                <ArrowLeftRight size={18} />
              </motion.div>
            ) : (
              <Download size={18} />
            )}
            <span>Export & Downloads</span>
            <ChevronDown size={16} className={`transition-transform duration-200 ${showExportMenu ? 'rotate-180' : ''}`} />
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
                  <p className="text-[11px] text-gray-500">Filtered movements ({filteredMovements.length} records • {uniqueGrnsCount} GRNs • {uniqueDnsCount} DNs)</p>
                </div>

                {/* Movements Summary */}
                <div className="space-y-1">
                  <button
                    onClick={handleExportMovementsExcel}
                    className="w-full flex items-center justify-between px-3 py-2.5 text-left text-xs font-bold text-gray-700 hover:bg-emerald-50 hover:text-emerald-700 rounded-xl transition-colors group"
                  >
                    <div className="flex items-center gap-2.5">
                      <FileSpreadsheet size={16} className="text-emerald-600" />
                      <span>Stock Movements (Excel)</span>
                    </div>
                    <span className="text-[10px] text-gray-400 font-mono">.xlsx</span>
                  </button>

                  <button
                    onClick={handleExportMovementsPDF}
                    className="w-full flex items-center justify-between px-3 py-2.5 text-left text-xs font-bold text-gray-700 hover:bg-rose-50 hover:text-rose-700 rounded-xl transition-colors group"
                  >
                    <div className="flex items-center gap-2.5">
                      <FileText size={16} className="text-rose-600" />
                      <span>Stock Movements (PDF)</span>
                    </div>
                    <span className="text-[10px] text-gray-400 font-mono">.pdf</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Control Panel: Filters & Search */}
      <div className="bg-white rounded-[24px] shadow-sm border border-[#E5E7EB] p-5 space-y-4">
        {/* Top Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Search Input */}
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input
              type="text"
              placeholder="Search item, ID, document, user..."
              className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A] outline-none transition-all"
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

          {/* Movement Type Filter */}
          <div className="relative">
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as any)}
              className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 focus:bg-white focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A] outline-none transition-all appearance-none"
            >
              <option value="all">All Movement Types</option>
              <option value="IN">Stock In (GRN Receipts)</option>
              <option value="TRANSFER">Delivery Notes</option>
              <option value="OUT">Stock Out (Dispatches)</option>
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

        {/* Secondary Filter Row: Dynamic based on period or route options */}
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
            <span>Showing <strong className="text-gray-900">{filteredMovements.length}</strong> of {validMovements.length} stock movements</span>
            {isFiltered && (
              <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#1E3A8A] font-bold text-[11px]">
                Filtered
              </span>
            )}
          </div>

          {isFiltered && (
            <button
              onClick={resetFilters}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#EF1C25] hover:bg-red-50 rounded-xl transition-colors"
            >
              <RotateCcw size={13} />
              <span>Reset All Filters</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Stock Movements Table */}
      <div className="bg-white rounded-[24px] shadow-sm border border-[#E5E7EB] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB]">
                <th className="px-6 py-4 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest">Date & Time</th>
                <th className="px-6 py-4 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest">Item / Asset</th>
                <th className="px-6 py-4 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest">Type</th>
                <th className="px-6 py-4 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest">Route (Origin &rarr; Dest)</th>
                <th className="px-6 py-4 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest">Document & Ref</th>
                <th className="px-6 py-4 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest">Performed By</th>
                <th className="px-6 py-4 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-8 py-20 text-center">
                    <div className="flex items-center justify-center gap-3 text-[#6B7280] font-medium">
                      <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}>
                        <ArrowLeftRight size={20} />
                      </motion.div>
                      Loading movements...
                    </div>
                  </td>
                </tr>
              ) : filteredMovements.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-8 py-20 text-center text-[#6B7280] font-medium italic">
                    No movements found matching the selected filters.
                  </td>
                </tr>
              ) : (
                filteredMovements.map((m) => (
                  <tr key={m.id} className="hover:bg-[#F9FAFB] transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2 text-xs font-medium text-[#111827]">
                        <Calendar size={13} className="text-[#1E3A8A]" />
                        {formatDate(m.timestamp, true)}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-bold text-xs text-[#111827]">{m.itemName}</div>
                      <div className="text-[10px] font-mono text-[#6B7280] mt-0.5 uppercase">ID: {m.itemId ? m.itemId.substring(0, 8) : 'N/A'}</div>
                    </td>
                    <td className="px-6 py-4">
                      {getMovementBadge(m.movementType)}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#111827]">
                        {m.fromRegion ? (
                          <>
                            <span className="text-[#6B7280]">{m.fromRegion}</span>
                            <ArrowRight size={12} className="text-[#6B7280]" />
                            <span>{m.toRegion}</span>
                          </>
                        ) : (
                          <>
                            <span className="text-emerald-600">Received at</span>
                            <ArrowRight size={12} className="text-[#6B7280]" />
                            <span>{m.toRegion || 'N/A'}</span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <button 
                        onClick={() => setSelectedDoc({ type: m.documentType, id: m.documentId || '' })}
                        className="flex items-center gap-2 hover:bg-[#1E3A8A]/5 p-1.5 rounded-xl transition-all group"
                      >
                        <FileText size={14} className="text-[#1E3A8A]" />
                        <div className="text-left">
                          <span className="text-xs font-bold text-[#1E3A8A] bg-[#1E3A8A]/10 px-2 py-0.5 rounded-lg group-hover:bg-[#1E3A8A] group-hover:text-white transition-colors">
                            {m.documentType}: {m.documentId ? m.documentId.substring(0, 8).toUpperCase() : 'N/A'}
                          </span>
                          {m.documentReference && (
                            <div className="text-[10px] text-[#6B7280] mt-1 font-medium italic">
                              Ref: {m.documentReference}
                            </div>
                          )}
                        </div>
                      </button>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2 text-xs font-medium text-[#111827]">
                        <User size={13} className="text-[#6B7280]" />
                        {m.performedByName || 'System'}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      {(userProfile?.role === 'Admin' || userProfile?.role === 'Superadmin') && (
                        <button
                          onClick={async () => {
                            if (window.confirm(`Are you sure you want to completely remove this movement record for "${m.itemName}"?`)) {
                              try {
                                await deleteStockMovement(m.id);
                                toast.success('Movement record removed successfully');
                              } catch (err) {
                                toast.error('Failed to remove movement record');
                              }
                            }
                          }}
                          className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
                          title="Completely remove this movement record"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Document Detail Modal */}
      <AnimatePresence>
        {(selectedDoc || loadingDoc) && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedDoc(null)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-[30px] shadow-2xl w-full max-w-5xl relative z-10 overflow-hidden border-t-[6px] border-[#1E3A8A] max-h-[90vh] flex flex-col"
            >
              {loadingDoc ? (
                <div className="flex flex-col items-center justify-center h-full min-h-[400px] gap-4 p-12">
                  <motion.div 
                    animate={{ rotate: 360 }} 
                    transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
                    className="text-[#1E3A8A]"
                  >
                    <ArrowLeftRight size={40} />
                  </motion.div>
                  <p className="text-[#6B7280] font-bold">Loading document & digital signatures...</p>
                </div>
              ) : docData ? (
                <div className="flex flex-col h-full overflow-hidden">
                  {/* Modal Header */}
                  <div className="p-6 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0 bg-[#F9FAFB]">
                    <div>
                      <h2 className="text-2xl font-bold text-[#111827]">
                        {docData.type === 'GRN' ? 'Goods Received Note (GRN)' : 'Delivery Note (DN)'}
                      </h2>
                      <p className="text-xs text-[#6B7280] mt-1 font-mono uppercase tracking-wider">
                        Document ID: {docData.data.id.toUpperCase()}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {/* Download Excel */}
                      <button
                        onClick={() => {
                          if (docData.type === 'GRN') exportSingleGRNToExcel(docData.data as GRN);
                          else exportSingleDNToExcel(docData.data as DeliveryNote);
                        }}
                        className="flex items-center gap-2 px-4 py-2 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-xl text-xs font-bold transition-all border border-emerald-200"
                        title="Download Document as Excel sheet"
                      >
                        <FileSpreadsheet size={15} />
                        <span>Excel</span>
                      </button>

                      {/* Download PDF with Signatures */}
                      <button
                        onClick={() => {
                          if (docData.type === 'GRN') exportSingleGRNToPDF(docData.data as GRN);
                          else exportSingleDNToPDF(docData.data as DeliveryNote);
                        }}
                        className="flex items-center gap-2 px-5 py-2 bg-[#1E3A8A] text-white rounded-xl text-xs font-bold hover:bg-[#1E3A8A]/90 transition-all shadow-md active:scale-95"
                        title="Download Document PDF with digital signatures"
                      >
                        <Download size={15} />
                        <span>Download PDF (Signed)</span>
                      </button>

                      <button 
                        onClick={() => setSelectedDoc(null)} 
                        className="p-2 hover:bg-gray-200 rounded-full text-gray-400 hover:text-gray-600 transition-colors"
                      >
                        <X size={18} />
                      </button>
                    </div>
                  </div>

                  {/* Modal Body */}
                  <div className="p-6 overflow-y-auto flex-1 space-y-6">
                    {docData.type === 'GRN' ? (
                      <GRNContent grn={docData.data as GRN} />
                    ) : (
                      <DNContent dn={docData.data as DeliveryNote} />
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center h-full min-h-[400px] gap-4 p-12">
                  <FileText size={40} className="text-rose-500" />
                  <p className="text-[#6B7280] font-bold">Document not found.</p>
                  <button onClick={() => setSelectedDoc(null)} className="px-6 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl text-xs">Close</button>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function GRNContent({ grn }: { grn: GRN }) {
  const receiverSig = grn.receivedBySignature || (!grn.authorisedBySignature ? grn.signatureBase64 : undefined);
  const checkerSig = grn.authorisedBySignature;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-5 bg-[#F9FAFB] rounded-2xl border border-[#E5E7EB]">
        <div>
          <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-1">Supplier</label>
          <div className="text-sm font-bold text-[#111827]">{grn.supplier}</div>
        </div>
        <div>
          <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-1">Order Number</label>
          <div className="text-sm font-bold text-[#111827]">{grn.orderNumber || 'N/A'}</div>
        </div>
        <div>
          <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-1">Date Received</label>
          <div className="text-sm font-bold text-[#111827]">{formatDate(grn.receivedDate)}</div>
        </div>
        <div>
          <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-1">Department</label>
          <div className="text-sm font-bold text-[#111827]">{grn.department}</div>
        </div>
      </div>

      <div className="overflow-x-auto border border-[#E5E7EB] rounded-2xl">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB]">
              <th className="px-4 py-3.5 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest w-10 text-center">#</th>
              <th className="px-6 py-3.5 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest">Item Name / Description</th>
              <th className="px-6 py-3.5 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest">Device Type</th>
              <th className="px-6 py-3.5 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest text-center">Delivered Qty</th>
              <th className="px-6 py-3.5 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest">Received By</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB]">
            {(grn.items || []).map((item, i) => (
              <tr key={i} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3 text-center text-xs font-bold text-[#6B7280]">{i + 1}</td>
                <td className="px-6 py-3">
                  <div className="text-sm font-bold text-[#111827]">{item.itemName}</div>
                  {(item.serialNumbers || [item.serialNumber]).filter(Boolean).map((sn: string, snIdx: number) => (
                    <div key={snIdx} className="text-[10px] font-mono text-[#6B7280]">S/N: {sn}</div>
                  ))}
                </td>
                <td className="px-6 py-3 text-xs text-[#6B7280] font-medium">{item.deviceType || '-'}</td>
                <td className="px-6 py-3 text-xs font-bold text-[#111827] text-center">{item.deliveredQuantity || item.quantity}</td>
                <td className="px-6 py-3 text-xs text-[#6B7280] font-medium">{item.receivedBy || grn.receivedByName}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {grn.notes && (
        <div className="p-4 bg-[#F9FAFB] rounded-xl border border-[#E5E7EB] text-xs text-[#111827]">
          <span className="font-bold text-gray-500 uppercase text-[10px] block mb-1">Notes:</span>
          <p className="italic">{grn.notes}</p>
        </div>
      )}

      {/* Visual Digital Signatures Block */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-gray-100">
        {/* Receiver Signature */}
        <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Receiver Signature</span>
            {receiverSig ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                <ShieldCheck size={11} />
                Digitally Signed
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-200 text-gray-600">
                <Clock size={11} />
                Pending
              </span>
            )}
          </div>

          <div className="h-20 bg-white rounded-xl border border-dashed border-gray-300 flex items-center justify-center p-2 mb-2 overflow-hidden">
            {receiverSig ? (
              <img src={receiverSig} alt="Receiver Signature" className="max-h-full max-w-full object-contain" />
            ) : (
              <span className="text-xs text-gray-400 italic">No signature recorded</span>
            )}
          </div>
          <div>
            <p className="text-xs font-bold text-gray-900">{grn.receivedByName}</p>
            <p className="text-[10px] text-gray-500">Date: {formatDate(grn.receivedDate)}</p>
          </div>
        </div>

        {/* Checker / Authoriser Signature */}
        <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Checked / Authorised By</span>
            {checkerSig ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                <ShieldCheck size={11} />
                Digitally Signed
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-200 text-gray-600">
                <Clock size={11} />
                Pending
              </span>
            )}
          </div>

          <div className="h-20 bg-white rounded-xl border border-dashed border-gray-300 flex items-center justify-center p-2 mb-2 overflow-hidden">
            {checkerSig ? (
              <img src={checkerSig} alt="Authoriser Signature" className="max-h-full max-w-full object-contain" />
            ) : (
              <span className="text-xs text-gray-400 italic">No signature recorded</span>
            )}
          </div>
          <div>
            <p className="text-xs font-bold text-gray-900">{grn.authorisedByName || 'Pending Authorization'}</p>
            <p className="text-[10px] text-gray-500">{grn.authorisedBy ? 'Verified Checker' : 'Awaiting review'}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function DNContent({ dn }: { dn: DeliveryNote }) {
  const delivererSig = dn.deliveredBySignature || (!dn.recipientSignature ? dn.signatureBase64 : undefined);
  const recipientSig = dn.recipientSignature;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-5 bg-[#F9FAFB] rounded-2xl border border-[#E5E7EB]">
        <div>
          <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-1">Recipient</label>
          <div className="text-sm font-bold text-[#111827]">{dn.recipient}</div>
        </div>
        <div>
          <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-1">Delivery Date</label>
          <div className="text-sm font-bold text-[#111827]">{formatDate(dn.deliveryDate)}</div>
        </div>
        <div>
          <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-1">From Department</label>
          <div className="text-sm font-bold text-[#111827]">{dn.fromDepartment}</div>
        </div>
        <div>
          <label className="block text-[10px] font-bold text-[#6B7280] uppercase tracking-widest mb-1">To Department</label>
          <div className="text-sm font-bold text-[#111827]">{dn.toDepartment}</div>
        </div>
      </div>

      <div className="overflow-x-auto border border-[#E5E7EB] rounded-2xl">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB]">
              <th className="px-4 py-3.5 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest w-10 text-center">#</th>
              <th className="px-6 py-3.5 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest">Item Name / Asset Details</th>
              <th className="px-6 py-3.5 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest text-center">Qty</th>
              <th className="px-6 py-3.5 text-[10px] font-bold text-[#6B7280] uppercase tracking-widest text-center">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB]">
            {(dn.items || []).map((item, i) => (
              <tr key={i} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3 text-center text-xs font-bold text-[#6B7280]">{i + 1}</td>
                <td className="px-6 py-3">
                  <div className="text-sm font-bold text-[#111827]">{item.itemName}</div>
                </td>
                <td className="px-6 py-3 text-xs font-bold text-[#111827] text-center">{item.quantity}</td>
                <td className="px-6 py-3 text-xs font-bold text-emerald-600 text-center">Delivered</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {dn.notes && (
        <div className="p-4 bg-[#F9FAFB] rounded-xl border border-[#E5E7EB] text-xs text-[#111827]">
          <span className="font-bold text-gray-500 uppercase text-[10px] block mb-1">Notes:</span>
          <p className="italic">{dn.notes}</p>
        </div>
      )}

      {/* Visual Digital Signatures Block */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-gray-100">
        {/* Deliverer Signature */}
        <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Representative / Deliverer</span>
            {delivererSig ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                <ShieldCheck size={11} />
                Digitally Signed
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-200 text-gray-600">
                <Clock size={11} />
                Pending
              </span>
            )}
          </div>

          <div className="h-20 bg-white rounded-xl border border-dashed border-gray-300 flex items-center justify-center p-2 mb-2 overflow-hidden">
            {delivererSig ? (
              <img src={delivererSig} alt="Deliverer Signature" className="max-h-full max-w-full object-contain" />
            ) : (
              <span className="text-xs text-gray-400 italic">No signature recorded</span>
            )}
          </div>
          <div>
            <p className="text-xs font-bold text-gray-900">{dn.deliveredByName}</p>
            <p className="text-[10px] text-gray-500">Date: {formatDate(dn.deliveryDate)}</p>
          </div>
        </div>

        {/* Recipient Signature */}
        <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Recipient Signature</span>
            {recipientSig ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                <ShieldCheck size={11} />
                Digitally Signed
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-200 text-gray-600">
                <Clock size={11} />
                Pending
              </span>
            )}
          </div>

          <div className="h-20 bg-white rounded-xl border border-dashed border-gray-300 flex items-center justify-center p-2 mb-2 overflow-hidden">
            {recipientSig ? (
              <img src={recipientSig} alt="Recipient Signature" className="max-h-full max-w-full object-contain" />
            ) : (
              <span className="text-xs text-gray-400 italic">No signature recorded</span>
            )}
          </div>
          <div>
            <p className="text-xs font-bold text-gray-900">{dn.recipientSignedByName || dn.recipient}</p>
            <p className="text-[10px] text-gray-500">
              {dn.recipientSignedDate ? `Signed on: ${formatDate(dn.recipientSignedDate)}` : 'Pending Recipient Sign-off'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
