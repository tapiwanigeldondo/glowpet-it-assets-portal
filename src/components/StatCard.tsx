import React from 'react';
import { motion } from 'framer-motion';
import { LucideIcon } from 'lucide-react';

interface StatCardProps {
  icon: LucideIcon;
  label: string;
  value: number | string;
  subValue?: string;
  color: string; // This will be the hex or tailwind color for the indicator
  onClick?: () => void;
}

const StatCard: React.FC<StatCardProps> = ({ icon: Icon, label, value, subValue, color, onClick }) => {
  return (
    <motion.div
      whileHover={{ y: -4, shadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)' }}
      onClick={onClick}
      className={`bg-white rounded-2xl p-5 shadow-[0_4px_20px_rgba(0,0,0,0.03)] border border-[#E5E7EB] flex items-center gap-4 relative overflow-hidden group transition-all ${onClick ? 'cursor-pointer' : ''}`}
    >
      {/* Colored Indicator Bar */}
      <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${color}`}></div>
      
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center bg-gray-50 text-gray-400 group-hover:bg-gray-100 group-hover:text-[#1E3A8A] transition-colors`}>
        <Icon size={24} />
      </div>
      
      <div className="flex flex-col min-w-0">
        <span className="text-[11px] font-bold text-[#6B7280] uppercase tracking-[0.1em] mb-1 truncate">{label}</span>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-bold text-[#111827] tracking-tight">{value}</span>
          {subValue && <span className="text-xs font-bold text-[#6B7280] truncate">{subValue}</span>}
        </div>
      </div>
    </motion.div>
  );
};

export default StatCard;
