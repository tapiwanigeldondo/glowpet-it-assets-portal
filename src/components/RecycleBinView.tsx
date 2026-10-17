import React, { useEffect, useState } from 'react';
import { 
  subscribeToDeletedGRNs, 
  subscribeToDeletedDeliveryNotes, 
  restoreGRN, 
  restoreDeliveryNote,
  hardDeleteGRN,
  hardDeleteDeliveryNote,
  createAuditLog 
} from '../services/documentService';
import { GRN, DeliveryNote, UserProfile } from '../types';
import { RotateCcw, Trash2, FileText, Loader2, Search, Calendar, User, ShoppingBag, ArrowRight } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { motion, AnimatePresence } from 'framer-motion';

interface RecycleBinViewProps {
  currentUserProfile: UserProfile | null;
}

export const RecycleBinView: React.FC<RecycleBinViewProps> = ({ currentUserProfile }) => {
  const [grns, setGrns] = useState<GRN[]>([]);
  const [dns, setDns] = useState<DeliveryNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'grn' | 'dn'>('all');
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    
    const unsubGrns = subscribeToDeletedGRNs((deletedGrns) => {
      setGrns(deletedGrns);
      setLoading(false);
    });

    const unsubDns = subscribeToDeletedDeliveryNotes((deletedDns) => {
      setDns(deletedDns);
      setLoading(false);
    });

    return () => {
      unsubGrns();
      unsubDns();
    };
  }, []);

  const handleRestoreGRN = async (id: string) => {
    if (!currentUserProfile) return;
    setRestoringId(id);
    try {
      await restoreGRN(id, {
        uid: currentUserProfile.uid,
        name: currentUserProfile.name,
        email: currentUserProfile.email
      });
      toast.success('Goods Received Note restored successfully.');
    } catch (err) {
      toast.error('Failed to restore Goods Received Note.');
    } finally {
      setRestoringId(null);
    }
  };

  const handleRestoreDN = async (id: string) => {
    if (!currentUserProfile) return;
    setRestoringId(id);
    try {
      await restoreDeliveryNote(id, {
        uid: currentUserProfile.uid,
        name: currentUserProfile.name,
        email: currentUserProfile.email
      });
      toast.success('Delivery Note restored successfully.');
    } catch (err) {
      toast.error('Failed to restore Delivery Note.');
    } finally {
      setRestoringId(null);
    }
  };

  const handleHardDeleteGRN = async (id: string) => {
    if (!currentUserProfile) return;
    if (!window.confirm("Are you sure you want to PERMANENTLY delete this Goods Received Note? This action cannot be undone.")) {
      return;
    }
    setDeletingId(id);
    try {
      await hardDeleteGRN(id, {
        uid: currentUserProfile.uid,
        name: currentUserProfile.name,
        email: currentUserProfile.email
      });
      toast.success('Goods Received Note permanently deleted.');
    } catch (err) {
      toast.error('Failed to permanently delete Goods Received Note.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleHardDeleteDN = async (id: string) => {
    if (!currentUserProfile) return;
    if (!window.confirm("Are you sure you want to PERMANENTLY delete this Delivery Note? This action cannot be undone.")) {
      return;
    }
    setDeletingId(id);
    try {
      await hardDeleteDeliveryNote(id, {
        uid: currentUserProfile.uid,
        name: currentUserProfile.name,
        email: currentUserProfile.email
      });
      toast.success('Delivery Note permanently deleted.');
    } catch (err) {
      toast.error('Failed to permanently delete Delivery Note.');
    } finally {
      setDeletingId(null);
    }
  };

  // Combine deleted documents
  const combinedDocs = [
    ...grns.map(g => ({
      id: g.id,
      type: 'GRN' as const,
      title: `GRN from ${g.supplier}`,
      ref: g.orderNumber || 'N/A',
      department: g.department,
      deletedAt: g.deletedAt,
      deletedByName: g.deletedByName || 'Unknown',
      itemsCount: g.items.length,
      raw: g
    })),
    ...dns.map(d => ({
      id: d.id,
      type: 'DN' as const,
      title: `DN to ${d.recipient}`,
      ref: d.regNumber || 'N/A',
      department: `${d.fromDepartment} → ${d.toDepartment}`,
      deletedAt: d.deletedAt,
      deletedByName: d.deletedByName || 'Unknown',
      itemsCount: d.items.length,
      raw: d
    }))
  ].sort((a, b) => {
    const dateA = a.deletedAt ? new Date(a.deletedAt).getTime() : 0;
    const dateB = b.deletedAt ? new Date(b.deletedAt).getTime() : 0;
    return dateB - dateA;
  });

  const filteredDocs = combinedDocs.filter(doc => {
    const matchesSearch = 
      String(doc.title || '').toLowerCase().includes((searchTerm || '').toLowerCase()) ||
      String(doc.id || '').toLowerCase().includes((searchTerm || '').toLowerCase()) ||
      String(doc.ref || '').toLowerCase().includes((searchTerm || '').toLowerCase()) ||
      String(doc.deletedByName || '').toLowerCase().includes((searchTerm || '').toLowerCase());
    
    const matchesType = 
      filterType === 'all' || 
      (filterType === 'grn' && doc.type === 'GRN') ||
      (filterType === 'dn' && doc.type === 'DN');

    return matchesSearch && matchesType;
  });

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-[24px] shadow-sm border border-gray-100 p-6">
        <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
          <div>
            <h3 className="font-bold text-gray-900 text-lg">Recycle Bin</h3>
            <p className="text-xs text-gray-500">Manage soft-deleted Delivery Notes and Goods Received Notes. Documents here can be fully restored to active status.</p>
          </div>
          <div className="flex flex-wrap gap-2 w-full md:w-auto">
            <button
              onClick={() => setFilterType('all')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                filterType === 'all' 
                  ? 'bg-[#1E3A8A] text-white' 
                  : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
              }`}
            >
              All Documents
            </button>
            <button
              onClick={() => setFilterType('grn')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                filterType === 'grn' 
                  ? 'bg-[#1E3A8A] text-white' 
                  : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
              }`}
            >
              Goods Received Notes (GRN)
            </button>
            <button
              onClick={() => setFilterType('dn')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                filterType === 'dn' 
                  ? 'bg-[#1E3A8A] text-white' 
                  : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
              }`}
            >
              Delivery Notes (DN)
            </button>
          </div>
        </div>

        {/* Search bar */}
        <div className="relative mt-4">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
          <input
            type="text"
            placeholder="Search by supplier, recipient, ID, or deleted by user..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-12 pr-4 py-3 bg-gray-50 border border-gray-100 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 transition-all text-gray-700 placeholder-gray-400"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-24 bg-white rounded-[24px] border border-gray-100 shadow-sm">
          <Loader2 className="animate-spin text-[#1E3A8A] mb-3" size={32} />
          <p className="text-sm text-gray-500 font-medium">Loading deleted documents...</p>
        </div>
      ) : filteredDocs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 bg-white rounded-[24px] border border-gray-100 shadow-sm text-center px-6">
          <div className="w-16 h-16 bg-gray-50 rounded-2xl flex items-center justify-center text-gray-400 mb-4 border border-gray-100">
            <Trash2 size={28} />
          </div>
          <h4 className="font-bold text-gray-900 text-base">Recycle Bin is Empty</h4>
          <p className="text-xs text-gray-500 mt-1 max-w-sm">
            There are no deleted {filterType !== 'all' ? (filterType === 'grn' ? 'Goods Received Notes' : 'Delivery Notes') : 'documents'} matching your criteria in the bin.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <AnimatePresence mode="popLayout">
            {filteredDocs.map((doc) => (
              <motion.div
                key={doc.id}
                layout
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.2 }}
                className="bg-white rounded-[24px] p-6 border border-gray-100 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-6 relative overflow-hidden group"
              >
                {/* Visual marker */}
                <div className={`absolute top-0 left-0 w-2.5 h-full ${doc.type === 'GRN' ? 'bg-[#1E3A8A]' : 'bg-teal-600'}`} />

                <div className="pl-3 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider ${
                          doc.type === 'GRN' 
                            ? 'bg-blue-50 text-[#1E3A8A]' 
                            : 'bg-teal-50 text-teal-800'
                        }`}>
                          {doc.type}
                        </span>
                        <span className="text-xs font-mono text-gray-400">ID: {doc.id.substring(0, 8)}...</span>
                      </div>
                      <h4 className="font-bold text-gray-900 text-base group-hover:text-[#1E3A8A] transition-colors">{doc.title}</h4>
                    </div>
                    <div className="p-3 rounded-xl bg-gray-50 text-gray-400 shrink-0">
                      <FileText size={20} />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 pt-1 text-xs border-t border-gray-50">
                    <div>
                      <span className="text-gray-400 block">Department/Route</span>
                      <span className="font-semibold text-gray-700 mt-0.5 block truncate">{doc.department}</span>
                    </div>
                    <div>
                      <span className="text-gray-400 block">Total Items</span>
                      <span className="font-semibold text-gray-700 mt-0.5 block">{doc.itemsCount} unique item(s)</span>
                    </div>
                  </div>

                  <div className="bg-amber-50/50 rounded-xl p-3 border border-amber-100/50 text-[11px] text-amber-800 space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-amber-900">
                      <Trash2 size={13} />
                      Moved to Bin
                    </div>
                    <p className="font-medium">
                      Deleted by <span className="font-bold">{doc.deletedByName}</span>
                      {doc.deletedAt && ` on ${new Date(doc.deletedAt).toLocaleString()}`}
                    </p>
                  </div>
                </div>

                <div className="pl-3 flex items-center justify-between border-t border-gray-100 pt-4 gap-2">
                  <button
                    disabled={deletingId === doc.id || restoringId === doc.id}
                    onClick={() => doc.type === 'GRN' ? handleHardDeleteGRN(doc.id) : handleHardDeleteDN(doc.id)}
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-red-50 text-red-600 hover:bg-red-100 hover:text-red-700 disabled:opacity-50 transition-all text-xs font-bold rounded-xl"
                  >
                    {deletingId === doc.id ? (
                      <Loader2 className="animate-spin" size={14} />
                    ) : (
                      <Trash2 size={14} />
                    )}
                    Permanently Delete
                  </button>

                  <button
                    disabled={deletingId === doc.id || restoringId === doc.id}
                    onClick={() => doc.type === 'GRN' ? handleRestoreGRN(doc.id) : handleRestoreDN(doc.id)}
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 hover:text-emerald-800 disabled:opacity-50 transition-all text-xs font-bold rounded-xl"
                  >
                    {restoringId === doc.id ? (
                      <Loader2 className="animate-spin" size={14} />
                    ) : (
                      <RotateCcw size={14} />
                    )}
                    Restore Document
                  </button>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
};
