import React, { useState, useMemo, useEffect } from 'react';
import { Download, FileText, Filter, CheckCircle2, MapPin, Box, ChevronDown, FileSpreadsheet, File as FilePdf } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { cn, formatDate, getCompanyLogoDataUrl } from '../lib/utils';
import { Asset, AssetCategory, DeviceType, AssetStatus, CustomDepartment, CustomDeviceType } from '../types';
import { REGIONS, SITES, Region, CATEGORIES, CATEGORY_MAP, DEPARTMENTS } from '../constants';
import { subscribeToCustomDepartments, subscribeToCustomDeviceTypes } from '../services/assetService';

interface ReportsProps {
  assets: Asset[];
}

const Reports: React.FC<ReportsProps> = ({ assets }) => {
  const [selectedCategory, setSelectedCategory] = useState<AssetCategory | 'All'>('All');
  const [selectedType, setSelectedType] = useState<DeviceType | 'All'>('All');
  const [selectedDepartment, setSelectedDepartment] = useState('All');
  const [selectedSite, setSelectedSite] = useState('All');
  const [isExporting, setIsExporting] = useState(false);
  const [showExportOptions, setShowExportOptions] = useState(false);
  const [customDepts, setCustomDepts] = useState<CustomDepartment[]>([]);
  const [customDeviceTypes, setCustomDeviceTypes] = useState<CustomDeviceType[]>([]);

  const availableSites = useMemo(() => {
    const allPredefinedSites = Object.values(SITES).flat();
    const assetSites = assets.map(a => a.site).filter(Boolean);
    return [...new Set([...allPredefinedSites, ...assetSites])].sort();
  }, [assets]);

  useEffect(() => {
    const unsubDepts = subscribeToCustomDepartments(setCustomDepts);
    const unsubDeviceTypes = subscribeToCustomDeviceTypes(setCustomDeviceTypes);
    return () => {
      unsubDepts();
      unsubDeviceTypes();
    };
  }, []);

  const filteredAssets = useMemo(() => {
    return assets.filter(a => {
      const matchesCategory = selectedCategory === 'All' || a.category === selectedCategory;
      const matchesType = selectedType === 'All' || a.deviceType === selectedType;
      const matchesDepartment = selectedDepartment === 'All' || a.department === selectedDepartment || a.region === selectedDepartment;
      const matchesSite = selectedSite === 'All' || a.site === selectedSite;
      return matchesCategory && matchesType && matchesDepartment && matchesSite;
    });
  }, [assets, selectedCategory, selectedType, selectedDepartment, selectedSite]);

  const getExportData = () => {
    return filteredAssets.map(a => ({
      'Category': a.category,
      'Device Type': a.deviceType,
      'Serial Number': a.serialNumber || 'N/A',
      'IMEI Number': a.imeiNumber || 'N/A',
      'Asset Number': a.assetNumber || 'N/A',
      'Issued As': a.issuedAs || 'N/A',
      'OneDrive Status': a.deviceType === 'Computer' ? (a.oneDriveStatus || 'N/A') : 'N/A',
      'ESET Status': a.deviceType === 'Computer' ? (a.esetStatus || 'N/A') : 'N/A',
      'Last Checked': a.lastChecked || 'N/A',
      'Model': a.model || 'N/A',
      'Quantity': a.quantity || 1,
      'Status': a.status,
      'Assigned User': a.assignedUser || 'N/A',
      'Department': a.department || a.region || 'N/A',
      'Phone Number': a.phoneNumber || 'N/A',
      'Network': a.network || 'N/A',
      'Description': a.description || 'N/A',
      'Created At': formatDate(a.createdAt) || 'N/A'
    }));
  };

  const handleExportExcel = () => {
    setIsExporting(true);
    const exportData = getExportData();
    const headerRows = [
      ['Glow Petroleum IT Asset Inventory Report'],
      [`Scope: ${selectedDepartment}`],
      [`Generated on: ${new Date().toLocaleString()}`],
      [] // empty spacer row
    ];

    const worksheet = XLSX.utils.aoa_to_sheet(headerRows);
    XLSX.utils.sheet_add_json(worksheet, exportData, { origin: 'A5' });

    // Set auto-fit column widths where all details fit neatly
    const cols = Object.keys(exportData[0] || {}).map(key => {
      let maxLength = key.length;
      exportData.forEach(row => {
        const val = row[key as keyof typeof row];
        if (val !== null && val !== undefined) {
          const strVal = String(val);
          if (strVal.length > maxLength) {
            maxLength = strVal.length;
          }
        }
      });
      return { wch: Math.max(12, maxLength + 3) };
    });
    worksheet['!cols'] = cols;

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Assets");
    
    const fileName = `Glow_Asset_Report_${selectedDepartment}_${new Date().toLocaleDateString()}.xlsx`;
    XLSX.writeFile(workbook, fileName);
    
    setTimeout(() => {
      setIsExporting(false);
      setShowExportOptions(false);
    }, 1000);
  };

  const handleExportPDF = () => {
    setIsExporting(true);
    const doc = new jsPDF('l', 'mm', 'a4');
    
    const logoUrl = getCompanyLogoDataUrl();
    if (logoUrl) {
      doc.addImage(logoUrl, 'JPEG', 14, 10, 50, 15);
    }
    
    const exportData = getExportData();
    
    const headers = Object.keys(exportData[0]);
    const data = exportData.map(item => Object.values(item));

    doc.setFontSize(18);
    doc.text('Glow Petroleum IT Asset Inventory Report', 14, 34);
    doc.setFontSize(11);
    doc.setTextColor(100);
    doc.text(`Generated on: ${new Date().toLocaleString()}`, 14, 40);
    doc.text(`Scope: ${selectedDepartment}`, 14, 46);

    autoTable(doc, {
      head: [headers],
      body: data,
      startY: 52,
      margin: { left: 14, right: 14 },
      styles: { 
        fontSize: 5.5, 
        cellPadding: 1, 
        overflow: 'linebreak',
        halign: 'left',
        valign: 'middle'
      },
      headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [249, 250, 251] },
      columnStyles: {
        0: { cellWidth: 15 }, // Category
        1: { cellWidth: 15 }, // Device Type
        2: { cellWidth: 20 }, // Serial Number
        3: { cellWidth: 18 }, // IMEI Number
        4: { cellWidth: 15 }, // Asset Number
        5: { cellWidth: 12 }, // Issued As
        6: { cellWidth: 12 }, // OneDrive Status
        7: { cellWidth: 12 }, // ESET Status
        8: { cellWidth: 14 }, // Last Checked
        9: { cellWidth: 18 }, // Model
        10: { cellWidth: 8, halign: 'center' },  // Quantity
        11: { cellWidth: 10 }, // Status
        12: { cellWidth: 20 }, // Assigned User
        13: { cellWidth: 20 }, // Department
        14: { cellWidth: 16 }, // Phone Number
        15: { cellWidth: 12 }, // Network
        16: { cellWidth: 25 }, // Description
        17: { cellWidth: 17 }  // Created At
      }
    });

    const fileName = `Glow_Asset_Report_${selectedDepartment}_${new Date().toLocaleDateString()}.pdf`;
    doc.save(fileName);
    
    setTimeout(() => {
      setIsExporting(false);
      setShowExportOptions(false);
    }, 1000);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl font-bold text-[#111827] tracking-tight">System Reports</h1>
          <p className="text-[#6B7280] mt-1 text-base font-medium">Generate and export asset inventory data.</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative flex-1 min-w-[180px]">
            <Box className="absolute left-4 top-1/2 -translate-y-1/2 text-[#6B7280]" size={18} />
            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value as any);
                setSelectedType('All');
              }}
              className="w-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-3 pl-12 pr-10 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none appearance-none transition-all"
            >
              <option value="All">All Categories</option>
              {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="relative flex-1 min-w-[180px]">
            <Filter className="absolute left-4 top-1/2 -translate-y-1/2 text-[#6B7280]" size={18} />
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value as any)}
              className="w-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-3 pl-12 pr-10 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none appearance-none transition-all disabled:opacity-50"
              disabled={selectedCategory === 'All'}
            >
              <option value="All">All Types</option>
              {selectedCategory !== 'All' && [...new Set([
                ...(CATEGORY_MAP[selectedCategory as AssetCategory] || []),
                ...customDeviceTypes.filter(ct => ct.category === selectedCategory).map(ct => ct.name)
              ])].map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div className="relative flex-1 min-w-[180px]">
            <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 text-[#6B7280]" size={18} />
            <select
              value={selectedDepartment}
              onChange={(e) => setSelectedDepartment(e.target.value)}
              className="w-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-3 pl-12 pr-10 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none appearance-none transition-all"
            >
              <option value="All">All Departments/Regions</option>
              {[...new Set([...REGIONS, ...DEPARTMENTS, ...customDepts.map(d => d.name)])].sort().map(d => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div className="relative flex-1 min-w-[180px]">
            <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 text-[#6B7280]" size={18} />
            <select
              value={selectedSite}
              onChange={(e) => setSelectedSite(e.target.value)}
              className="w-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-3 pl-12 pr-10 text-sm font-medium text-[#111827] focus:ring-4 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] outline-none appearance-none transition-all"
            >
              <option value="All">All Sites</option>
              {availableSites.map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          
          <div className="relative">
            <button
              onClick={() => setShowExportOptions(!showExportOptions)}
              disabled={filteredAssets.length === 0 || isExporting}
              className="bg-[#1E3A8A] hover:bg-[#162E6F] text-white font-bold py-3 px-6 rounded-xl transition-all active:scale-95 shadow-sm flex items-center gap-2 disabled:opacity-50 w-full lg:w-auto justify-center text-sm shadow-lg shadow-[#1E3A8A]/20"
            >
              {isExporting ? <CheckCircle2 size={20} /> : <Download size={20} />}
              {isExporting ? 'Exporting...' : 'Export Report'}
              <ChevronDown size={16} className={cn("transition-transform duration-200", showExportOptions && "rotate-180")} />
            </button>

            <AnimatePresence>
              {showExportOptions && (
                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.95 }}
                  className="absolute right-0 mt-2 w-56 bg-white rounded-2xl shadow-2xl border border-[#E5E7EB] p-2 z-50"
                >
                  <button
                    onClick={handleExportPDF}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold text-[#111827] hover:bg-[#F9FAFB] rounded-xl transition-colors"
                  >
                    <div className="w-8 h-8 rounded-lg bg-red-50 flex items-center justify-center text-red-600">
                      <FilePdf size={18} />
                    </div>
                    Download PDF
                  </button>
                  <button
                    onClick={handleExportExcel}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold text-[#111827] hover:bg-[#F9FAFB] rounded-xl transition-colors"
                  >
                    <div className="w-8 h-8 rounded-lg bg-green-50 flex items-center justify-center text-green-600">
                      <FileSpreadsheet size={18} />
                    </div>
                    Download Excel
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-2xl shadow-[0_4px_20px_rgba(0,0,0,0.05)] border-l-4 border-[#1E3A8A]">
          <p className="text-[#6B7280] text-[11px] font-bold uppercase tracking-widest">Report Scope</p>
          <h3 className="text-2xl font-bold text-[#111827] mt-1 truncate">
            {selectedDepartment === 'All' ? 'Organization' : selectedDepartment}
          </h3>
        </div>
        <div className="bg-white p-6 rounded-2xl shadow-[0_4px_20px_rgba(0,0,0,0.05)] border-l-4 border-[#EF1C25]">
          <p className="text-[#6B7280] text-[11px] font-bold uppercase tracking-widest">Total Assets in Report</p>
          <h3 className="text-2xl font-bold text-[#111827] mt-1">{filteredAssets.length}</h3>
        </div>
        <div className="bg-white p-6 rounded-2xl shadow-[0_4px_20px_rgba(0,0,0,0.05)] border-l-4 border-[#16A34A]">
          <p className="text-[#6B7280] text-[11px] font-bold uppercase tracking-widest">Working Percentage</p>
          <h3 className="text-2xl font-bold text-[#111827] mt-1">
            {filteredAssets.length > 0 
              ? Math.round((filteredAssets.filter(a => a.status === 'Working').length / filteredAssets.length) * 100) 
              : 0}%
          </h3>
        </div>
      </div>

      <div className="bg-white rounded-[24px] shadow-[0_4px_20px_rgba(0,0,0,0.05)] overflow-hidden border border-[#E5E7EB]">
        <div className="p-8 border-b border-[#E5E7EB] flex items-center justify-between bg-[#F9FAFB]">
          <h3 className="text-lg font-bold text-[#111827] flex items-center gap-3">
            <FileText size={22} className="text-[#EF1C25]" />
            Report Preview
          </h3>
          <span className="text-[10px] text-[#6B7280] font-bold uppercase tracking-[0.2em]">Last 10 Assets</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB]">
                <th className="px-8 py-5 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest w-12">#</th>
                <th className="px-8 py-5 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest">Category</th>
                <th className="px-8 py-5 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest">Type</th>
                <th className="px-8 py-5 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest">Identifier</th>
                <th className="px-8 py-5 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest">Department/Region</th>
                <th className="px-8 py-5 text-[11px] font-bold text-[#6B7280] uppercase tracking-widest">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {filteredAssets.slice(0, 10).map((asset, index) => (
                <tr key={asset.id} className="hover:bg-[#F9FAFB] transition-colors">
                  <td className="px-8 py-5">
                    <span className="text-xs font-bold text-[#6B7280]">
                      {index + 1}
                    </span>
                  </td>
                  <td className="px-8 py-5 text-sm font-bold text-[#111827]">{asset.category}</td>
                  <td className="px-8 py-5 text-sm font-medium text-[#6B7280]">{asset.deviceType}</td>
                  <td className="px-8 py-5 font-mono text-sm font-bold text-[#111827]">
                    {String(asset.serialNumber || asset.imeiNumber || '-')}
                  </td>
                  <td className="px-8 py-5 text-sm font-medium text-[#6B7280]">{asset.department || asset.region || '-'}</td>
                  <td className="px-8 py-5">
                    <span className={`badge ${
                      asset.status === 'Working' ? 'badge-success' : 'badge-danger'
                    }`}>
                      {String(asset.status)}
                    </span>
                  </td>
                </tr>
              ))}
              {filteredAssets.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-8 py-20 text-center text-[#6B7280] font-medium italic">
                    No assets found for the selected location.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default Reports;
