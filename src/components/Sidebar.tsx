import React from 'react';
import { NavLink } from 'react-router-dom';
import { 
  LayoutDashboard, 
  Package, 
  FileText, 
  ChevronLeft, 
  ChevronRight,
  LogOut,
  Boxes,
  ArrowLeftRight,
  LifeBuoy,
  Wrench,
  Users,
  Settings,
  Monitor,
  X
} from 'lucide-react';
import { motion } from 'framer-motion';
import { auth } from '../services/firebase';
import { signOut } from 'firebase/auth';
import { cn } from '../lib/utils';

interface SidebarProps {
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  isMobileOpen?: boolean;
  setIsMobileOpen?: (open: boolean) => void;
  userRole?: string;
  pendingGRNCount?: number;
  pendingDNCount?: number;
}

const Sidebar: React.FC<SidebarProps> = ({ collapsed, setCollapsed, isMobileOpen, setIsMobileOpen, userRole, pendingGRNCount = 0, pendingDNCount = 0 }) => {
  const menuItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, path: '/dashboard' },
    { id: 'assets', label: 'Assets', icon: Monitor, path: '/assets' },
    { id: 'grn', label: 'Goods Received', icon: FileText, path: '/grn' },
    { id: 'delivery-notes', label: 'Delivery Notes', icon: FileText, path: '/delivery-notes' },
    { id: 'movements', label: 'Stock Movements', icon: ArrowLeftRight, path: '/movements' },
    { id: 'reports', label: 'Reports', icon: FileText, path: '/reports' },
  ];

  menuItems.push({ id: 'users', label: 'System Administration', icon: Users, path: '/users' });

  return (
    <motion.aside
      initial={false}
      animate={{ 
        width: collapsed ? 80 : 240,
      }}
      transition={{ type: 'spring', damping: 25, stiffness: 200 }}
      className={cn(
        "bg-white border-r border-[#E5E7EB] h-screen sticky top-0 flex flex-col z-[70] overflow-hidden transition-transform duration-300 ease-in-out",
        "fixed lg:sticky",
        isMobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
      )}
    >
      <div className="p-6 flex items-center justify-between">
        <div className="flex-shrink-0">
          <img 
            src="https://glowpetroleum.com/wp-content/uploads/2023/04/Glow-Logo-1-scaled.jpg" 
            alt="Glow Logo" 
            className={cn(
              "object-contain transition-all duration-300",
              collapsed ? "w-10 h-10 rounded-xl shadow-sm" : ""
            )}
            style={!collapsed ? { width: '80px', height: '53px', paddingLeft: '0px', marginLeft: '50px' } : {}}
          />
        </div>
        {isMobileOpen && (
          <button 
            onClick={() => setIsMobileOpen?.(false)}
            className="p-2 rounded-xl hover:bg-gray-50 text-gray-500 lg:hidden"
          >
            <X size={20} />
          </button>
        )}
      </div>

      <nav className="flex-1 px-4 space-y-1 mt-4 overflow-y-auto">
        {menuItems.map((item) => (
          <NavLink
            key={item.id}
            to={item.path}
            onClick={() => setIsMobileOpen?.(false)}
            className={({ isActive }) => cn(
              "sidebar-item w-full group",
              isActive && "active"
            )}
          >
            {({ isActive }) => (
              <div className="flex items-center w-full relative">
                <item.icon size={20} className={cn(
                  "transition-colors",
                  isActive ? "text-[#1E3A8A]" : "text-[#6B7280] group-hover:text-[#1E3A8A]"
                )} />
                {!collapsed && (
                  <motion.span 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="text-sm ml-3 flex-1"
                  >
                    {item.label}
                  </motion.span>
                )}
                {item.id === 'grn' && pendingGRNCount > 0 && (
                  <span className={cn(
                    "bg-[#DC2626] text-white font-extrabold text-[10px] flex items-center justify-center rounded-full shadow-sm animate-pulse",
                    collapsed ? "absolute -top-1.5 -right-1.5 w-4 h-4 text-[9px]" : "ml-auto px-2 py-0.5"
                  )}>
                    {pendingGRNCount}
                  </span>
                )}
                {item.id === 'delivery-notes' && pendingDNCount > 0 && (
                  <span className={cn(
                    "bg-[#DC2626] text-white font-extrabold text-[10px] flex items-center justify-center rounded-full shadow-sm animate-pulse",
                    collapsed ? "absolute -top-1.5 -right-1.5 w-4 h-4 text-[9px]" : "ml-auto px-2 py-0.5"
                  )}>
                    {pendingDNCount}
                  </span>
                )}
              </div>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="p-4 border-t border-gray-100 space-y-2">
        <button
          onClick={() => signOut(auth)}
          className="sidebar-item w-full text-[#DC2626] hover:bg-red-50 hover:text-red-700"
        >
          <LogOut size={20} />
          {!collapsed && <span className="text-sm">Logout</span>}
        </button>
        
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="w-full hidden lg:flex items-center justify-center p-2 rounded-xl bg-gray-50 hover:bg-gray-100 text-gray-500 transition-all border border-gray-200"
        >
          {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
        </button>
      </div>
    </motion.aside>
  );
};

export default Sidebar;
