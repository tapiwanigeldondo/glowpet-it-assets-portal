import React from 'react';
import { User, Menu } from 'lucide-react';
import { UserProfile } from '../types';

interface NavbarProps {
  userProfile: UserProfile | null;
  onMenuClick?: () => void;
  onProfileClick?: () => void;
}

const Navbar: React.FC<NavbarProps> = ({ userProfile, onMenuClick, onProfileClick }) => {
  return (
    <nav className="bg-white border-b border-[#E5E7EB] h-[60px] px-4 sm:px-8 flex items-center justify-between sticky top-0 z-40 shadow-sm">
      <div className="flex items-center gap-4 flex-1">
        <button 
          onClick={onMenuClick}
          className="p-2 -ml-2 rounded-xl hover:bg-gray-50 text-gray-500 lg:hidden transition-all"
        >
          <Menu size={20} />
        </button>
      </div>

      <div className="flex items-center gap-4">
        <div className="h-8 w-px bg-[#E5E7EB] mx-1"></div>

        <div 
          onClick={onProfileClick}
          className="flex items-center gap-3 pl-2 group cursor-pointer hover:bg-gray-50/80 p-1.5 pr-3 rounded-2xl transition-all"
        >
          <div className="text-right hidden sm:block">
            <p className="text-sm font-bold text-[#111827] leading-none group-hover:text-[#1E3A8A] transition-colors">{userProfile?.name || 'Loading...'}</p>
            <p className="text-[10px] font-bold text-[#6B7280] mt-1.5 uppercase tracking-widest">{userProfile?.role || 'User'}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#1E3A8A] flex items-center justify-center text-white shadow-sm ring-2 ring-gray-50 group-hover:scale-105 transition-transform relative">
            <User size={20} />
            <div className="absolute -bottom-1 -right-1 w-4 h-4 bg-green-500 border-2 border-white rounded-full"></div>
          </div>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
