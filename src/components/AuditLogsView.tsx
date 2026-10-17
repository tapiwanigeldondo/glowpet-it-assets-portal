import React, { useEffect, useState } from 'react';
import { subscribeToAuditLogs } from '../services/documentService';
import { AuditLog } from '../types';
import { Loader2, Search, Calendar, User, ShieldAlert, ShieldCheck, RefreshCw, Layers } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

export const AuditLogsView: React.FC = () => {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<string>('all');

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeToAuditLogs((allLogs) => {
      setLogs(allLogs);
      setLoading(false);
    });
    return unsub;
  }, []);

  const getBadgeStyles = (action: string) => {
    const act = action.toLowerCase();
    if (act.includes('delete') || act.includes('remove')) {
      return 'bg-rose-50 text-rose-700 border-rose-100';
    }
    if (act.includes('restore')) {
      return 'bg-emerald-50 text-emerald-700 border-emerald-100';
    }
    if (act.includes('create') || act.includes('add') || act.includes('register')) {
      return 'bg-indigo-50 text-indigo-700 border-indigo-100';
    }
    if (act.includes('sign') || act.includes('signature') || act.includes('authorised')) {
      return 'bg-amber-50 text-amber-700 border-amber-100';
    }
    return 'bg-slate-50 text-slate-700 border-slate-100';
  };

  const filteredLogs = logs.filter(log => {
    const matchesSearch = 
      log.action.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.details.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.performedByName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.performedByEmail.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesType = 
      filterType === 'all' ||
      (filterType === 'grn' && log.documentType === 'GRN') ||
      (filterType === 'dn' && log.documentType === 'DN') ||
      (filterType === 'user' && log.documentType === 'User') ||
      (filterType === 'system' && log.documentType === 'System');

    return matchesSearch && matchesType;
  });

  const getFormatDate = (timestamp: any) => {
    if (!timestamp) return 'N/A';
    if (typeof timestamp.toDate === 'function') {
      return timestamp.toDate().toLocaleString();
    }
    if (timestamp instanceof Date) {
      return timestamp.toLocaleString();
    }
    return new Date(timestamp).toLocaleString();
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-[24px] shadow-sm border border-gray-100 p-6">
        <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
          <div>
            <h3 className="font-bold text-gray-900 text-lg">System Audit Logs</h3>
            <p className="text-xs text-gray-500">Traceable historical logs of all secure actions, signature additions, and soft deletions.</p>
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
              All Logs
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
            <button
              onClick={() => setFilterType('user')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                filterType === 'user' 
                  ? 'bg-[#1E3A8A] text-white' 
                  : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
              }`}
            >
              User Changes
            </button>
          </div>
        </div>

        {/* Search bar */}
        <div className="relative mt-4">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
          <input
            type="text"
            placeholder="Search by action, details, or user name/email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-12 pr-4 py-3 bg-gray-50 border border-gray-100 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 transition-all text-gray-700 placeholder-gray-400"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-24 bg-white rounded-[24px] border border-gray-100 shadow-sm">
          <Loader2 className="animate-spin text-[#1E3A8A] mb-3" size={32} />
          <p className="text-sm text-gray-500 font-medium">Loading system audit trails...</p>
        </div>
      ) : filteredLogs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 bg-white rounded-[24px] border border-gray-100 shadow-sm text-center px-6">
          <div className="w-16 h-16 bg-gray-50 rounded-2xl flex items-center justify-center text-gray-400 mb-4 border border-gray-100">
            <Layers size={28} />
          </div>
          <h4 className="font-bold text-gray-900 text-base">No Audit Logs Found</h4>
          <p className="text-xs text-gray-500 mt-1 max-w-sm">
            There are no operational logs recorded yet matching your filter parameters.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-[24px] shadow-sm border border-gray-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/50">
                  <th className="px-6 py-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider">Action</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider">Details</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider">Performed By</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider">Date/Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                <AnimatePresence>
                  {filteredLogs.map((log) => (
                    <motion.tr 
                      key={log.id} 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="hover:bg-gray-50/50 transition-colors"
                    >
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={`px-2.5 py-1 rounded-xl text-xs font-bold border ${getBadgeStyles(log.action)}`}>
                          {log.action}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-700 max-w-xs md:max-w-md">
                        <p className="font-medium text-gray-800 break-words">{log.details}</p>
                        {log.documentId && (
                          <span className="text-[10px] font-mono text-gray-400 mt-1 block">ID: {log.documentId}</span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-full bg-blue-50 text-blue-800 flex items-center justify-center font-bold text-xs shrink-0">
                            {log.performedByName.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <span className="font-bold text-gray-900 block text-xs">{log.performedByName}</span>
                            <span className="text-[10px] text-gray-400 block">{log.performedByEmail}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-xs text-gray-500 font-medium">
                        {getFormatDate(log.timestamp)}
                      </td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
          <div className="p-4 bg-gray-50/50 border-t border-gray-100 text-right text-xs text-gray-400 font-bold uppercase tracking-wider">
            Total Logs: {filteredLogs.length}
          </div>
        </div>
      )}
    </div>
  );
};
