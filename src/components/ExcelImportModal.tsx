import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Upload, FileSpreadsheet, CheckCircle2, AlertCircle, ChevronRight, Table } from 'lucide-react';
import * as XLSX from 'xlsx';
import { Asset, AssetCategory, DeviceType, AssetStatus } from '../types';
import { bulkAddAssets } from '../services/assetService';
import { CATEGORY_MAP } from '../constants';
import { toast } from 'react-hot-toast';

const DEVICE_TYPE_KEYWORDS: Record<string, DeviceType[]> = {
  'computer': ['Computer'],
  'laptop': ['Computer'],
  'desktop': ['Computer'],
  'pc': ['Computer'],
  'macbook': ['Computer'],
  't-pad': ['Computer'],
  'tablet': ['Computer'],
  'printer': ['Printer'],
  'laserjet': ['Printer'],
  'officejet': ['Printer'],
  'toner': ['Toner Cartridge'],
  'cartridge': ['Toner Cartridge'],
  'phone': ['Cellphone'],
  'mobile': ['Cellphone'],
  'samsung': ['Cellphone'],
  'iphone': ['Cellphone'],
  'galaxy': ['Cellphone'],
  'charger': ['Charger'],
  'adapter': ['Charger'],
  'powerbank': ['Powerbank'],
  'camera': ['Camera'],
  'harddrive': ['Harddrive'],
  'ssd': ['Harddrive'],
  'hdd': ['Harddrive'],
  'mouse': ['Mouse'],
  'keyboard': ['Keyboard'],
  'router': ['Router'],
  'switch': ['Switch'],
  'hub': ['Switch'],
  'amplifyer': ['Amplifyer'],
  'speaker': ['Amplifyer'],
  'cctv': ['CCTV Equipment'],
  'camera surveillance': ['CCTV Equipment'],
};

interface ProcessedAsset extends Omit<Asset, 'id' | 'createdAt'> {
  _detectedFields?: string[];
}

const detectTypeAndCategory = (name: string): { type: DeviceType, category: AssetCategory } => {
  const text = name.toLowerCase();
  let detectedType: DeviceType = 'Computer'; // Default
  
  for (const [keyword, types] of Object.entries(DEVICE_TYPE_KEYWORDS)) {
    if (text.includes(keyword)) {
      detectedType = types[0];
      break;
    }
  }

  // Find category based on detected type
  let detectedCategory: AssetCategory = 'Computing';
  for (const [cat, types] of Object.entries(CATEGORY_MAP)) {
    if ((types as string[]).includes(detectedType)) {
      detectedCategory = cat as AssetCategory;
      break;
    }
  }

  return { type: detectedType, category: detectedCategory };
};

interface ExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const ASSET_FIELDS = [
  { key: 'itemName', label: 'Item Name', required: true },
  { key: 'category', label: 'Category', required: false },
  { key: 'deviceType', label: 'Device Type', required: false },
  { key: 'serialNumber', label: 'Serial Number', required: false },
  { key: 'model', label: 'Model', required: false },
  { key: 'assetNumber', label: 'Asset Number', required: false },
  { key: 'status', label: 'Status', required: true },
  { key: 'condition', label: 'Condition', required: false },
  { key: 'department', label: 'Department', required: false },
  { key: 'region', label: 'Region', required: false },
  { key: 'site', label: 'Site', required: false },
  { key: 'assignedUser', label: 'Assigned User', required: false },
  { key: 'phoneNumber', label: 'Phone Number', required: false },
  { key: 'description', label: 'Description', required: false },
  { key: 'imeiNumber', label: 'IMEI Number', required: false },
  { key: 'issuedDate', label: 'Issued Date', required: false },
  { key: 'quantity', label: 'Quantity', required: false },
  { key: 'esetStatus', label: 'ESET Status', required: false },
  { key: 'oneDriveStatus', label: 'OneDrive Status', required: false },
] as const;

const ExcelImportModal: React.FC<ExcelImportModalProps> = ({ isOpen, onClose }) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [excelData, setExcelData] = useState<any[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [isImporting, setIsImporting] = useState(false);
  const [processedAssets, setProcessedAssets] = useState<ProcessedAsset[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary', cellDates: true });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws, { header: 1 }) as any[][];

        if (data.length < 2) {
          toast.error('The file appears to be empty or missing headers');
          return;
        }

        const fileHeaders = data[0].map(h => String(h).trim());
        const jsonData = XLSX.utils.sheet_to_json(ws) as any[];

        setHeaders(fileHeaders);
        setExcelData(jsonData);

        // Auto-match headers
        const initialMapping: Record<string, string> = {};
        ASSET_FIELDS.forEach(field => {
          const match = fileHeaders.find(h => {
            const lowerH = h.toLowerCase();
            const lowerLabel = field.label.toLowerCase();
            const lowerKey = field.key.toLowerCase();
            
            if (lowerH === lowerLabel || lowerH === lowerKey) return true;
            
            // Special mappings
            if (field.key === 'issuedDate' && lowerH === 'new stock') return true;
            if (field.key === 'esetStatus' && (lowerH === 'eset' || lowerH === 'eset status')) return true;
            if (field.key === 'oneDriveStatus' && (lowerH === 'onedrive' || lowerH === 'one drive status')) return true;
            
            return false;
          });
          if (match) initialMapping[field.key] = match;
        });

        setMapping(initialMapping);
        setStep(2);
      } catch (error) {
        console.error('Excel parse error:', error);
        toast.error('Failed to read Excel file');
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleProcessData = () => {
    // Validate required fields
    const missingFields = ASSET_FIELDS.filter(f => f.required && !mapping[f.key]);
    if (missingFields.length > 0) {
      toast.error(`Please map required fields: ${missingFields.map(f => f.label).join(', ')}`);
      return;
    }

    const processed = excelData.map(row => {
      const asset: any = {
        status: 'Working',
        location: '',
        _detectedFields: []
      };

      ASSET_FIELDS.forEach(field => {
        const excelHeader = mapping[field.key];
        if (excelHeader) {
          let value = row[excelHeader];
          
          // Special handling for dates
          if (field.key === 'issuedDate' && value) {
            if (value instanceof Date) {
              value = value.toISOString().split('T')[0];
            } else if (typeof value === 'number') {
              // Convert Excel serial date to JS Date
              const date = new Date(Math.round((value - 25569) * 86400 * 1000));
              value = date.toISOString().split('T')[0];
            }
          } else if (value !== undefined && value !== null) {
            // For other fields, ensure they are strings if they aren't numbers
            if (field.key === 'quantity') {
              value = Number(value) || 1;
            } else if (value instanceof Date) {
              // If we got a date for a non-date field, convert to string
              value = value.toLocaleDateString();
            } else {
              value = String(value).trim();
            }
          }
          
          asset[field.key] = value;
        }
      });

      // Smart detection if not explicitly mapped or if mapped value is empty
      if (!asset.deviceType || !asset.category) {
        const { type, category } = detectTypeAndCategory(asset.itemName || '');
        if (!asset.deviceType) {
          asset.deviceType = type;
          asset._detectedFields.push('deviceType');
        }
        if (!asset.category) {
          asset.category = category;
          asset._detectedFields.push('category');
        }
      }

      // Ensure defaults and correct types
      if (!asset.status || !['Working', 'Non-working'].includes(asset.status)) {
        asset.status = 'Working';
      }

      if (asset.condition) {
        // Normalize condition values
        const cond = String(asset.condition).trim().toLowerCase();
        if (cond.includes('good')) asset.condition = 'Good';
        else if (cond.includes('fair')) asset.condition = 'Fair';
        else if (cond.includes('bad')) asset.condition = 'Bad';
        else if (cond.includes('obsolete')) {
          asset.condition = 'Obsolete';
          asset.status = 'Non-working';
        }
        else delete asset.condition;
      }

      // Normalize ESET and OneDrive status for Computers only
      if (asset.deviceType !== 'Computer') {
        delete asset.esetStatus;
        delete asset.oneDriveStatus;
      } else {
        if (asset.esetStatus) {
          const val = String(asset.esetStatus).trim().toLowerCase();
          if (val === 'active') asset.esetStatus = 'Active';
          else if (val === 'not active' || val === 'inactive') asset.esetStatus = 'Inactive';
          else delete asset.esetStatus;
        }

        if (asset.oneDriveStatus) {
          const val = String(asset.oneDriveStatus).trim().toLowerCase();
          if (val === 'active' || val === 'logged in') asset.oneDriveStatus = 'Logged In';
          else if (val === 'not active' || val === 'not logged in' || val === 'inactive') asset.oneDriveStatus = 'Not Logged In';
          else delete asset.oneDriveStatus;
        }
      }
      
      asset.location = asset.department || asset.region || 'Head Office';
      
      return asset as ProcessedAsset;
    });

    setProcessedAssets(processed);
    setStep(3);
  };

  const handleImport = async () => {
    setIsImporting(true);
    try {
      await bulkAddAssets(processedAssets);
      toast.success(`Successfully imported ${processedAssets.length} assets`);
      onClose();
      // Reset state
      setStep(1);
      setExcelData([]);
      setHeaders([]);
      setMapping({});
      setProcessedAssets([]);
    } catch (error) {
      console.error('Import error:', error);
      toast.error('Failed to import assets');
    } finally {
      setIsImporting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 sm:p-6 overflow-hidden">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-[#000000]/60 backdrop-blur-md"
      />
      
      <motion.div
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 20 }}
        className="relative bg-white rounded-[32px] shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-[#E5E7EB]"
      >
        {/* Header */}
        <div className="px-8 py-6 border-b border-[#E5E7EB] flex items-center justify-between bg-[#F9FAFB]">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#1E3A8A]/10 flex items-center justify-center text-[#1E3A8A]">
              <FileSpreadsheet size={24} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-[#111827]">Import Assets from Excel</h3>
              <p className="text-xs font-medium text-[#6B7280]">Bulk import inventory from spreadsheet</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-2 hover:bg-white rounded-xl text-[#000000]/40 hover:text-[#000000] transition-all shadow-sm"
          >
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-8">
          {step === 1 && (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-6 py-12">
              <div 
                onClick={() => fileInputRef.current?.click()}
                className="w-full max-w-md aspect-video rounded-[32px] border-2 border-dashed border-[#E5E7EB] hover:border-[#1E3A8A] hover:bg-[#1E3A8A]/5 transition-all flex flex-col items-center justify-center cursor-pointer group"
              >
                <div className="w-16 h-16 rounded-full bg-[#1E3A8A]/10 flex items-center justify-center text-[#1E3A8A] group-hover:scale-110 transition-transform mb-4">
                  <Upload size={32} />
                </div>
                <p className="text-lg font-bold text-[#111827]">Click or Drag to Upload</p>
                <p className="text-sm font-medium text-[#6B7280] mt-1">Excel (.xlsx, .xls) files supported</p>
                <input 
                  type="file" 
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                  accept=".xlsx, .xls"
                  className="hidden"
                />
              </div>
              <div className="flex items-center gap-2 text-xs font-bold text-[#6B7280] bg-gray-50 px-4 py-2 rounded-full border border-gray-100">
                <AlertCircle size={14} className="text-[#1E3A8A]" />
                Make sure your excel has clear headers for item names, serial numbers, etc.
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
              <div className="bg-[#1E3A8A]/5 border border-[#1E3A8A]/10 rounded-2xl p-6 flex items-start gap-4">
                <div className="p-3 bg-white rounded-xl text-[#1E3A8A] shadow-sm">
                  <Table size={24} />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-[#1E3A8A]">Map Your Columns</h4>
                  <p className="text-xs font-medium text-[#1E3A8A]/60 mt-1">Connect your Excel headers to asset properties. Red asterisk (*) denotes required fields.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-6">
                {ASSET_FIELDS.map(field => (
                  <div key={field.key} className="flex items-center justify-between gap-4 p-4 bg-white border border-gray-100 rounded-2xl shadow-sm hover:border-[#1E3A8A]/30 transition-all">
                    <label className="text-xs font-bold text-[#111827] flex items-center gap-1 min-w-[140px]">
                      {field.label}
                      {field.required && <span className="text-rose-500">*</span>}
                    </label>
                    <select
                      value={mapping[field.key] || ''}
                      onChange={(e) => setMapping(prev => ({ ...prev, [field.key]: e.target.value }))}
                      className="flex-1 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl py-2 px-3 text-[11px] font-bold text-[#111827] outline-none focus:ring-2 focus:ring-[#1E3A8A]/10 focus:border-[#1E3A8A] transition-all"
                    >
                      <option value="">
                        {field.key === 'deviceType' || field.key === 'category' ? 'Auto-detect' : 'Do not map'}
                      </option>
                      {headers.map(h => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
              <div className="bg-[#10B981]/5 border border-[#10B981]/10 rounded-2xl p-6 flex items-start gap-4">
                <div className="p-3 bg-white rounded-xl text-[#10B981] shadow-sm">
                  <CheckCircle2 size={24} />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-[#10B981]">Preview Processed Data</h4>
                  <p className="text-xs font-medium text-[#10B981]/60 mt-1">Review how your data will be imported. Device types and categories have been mapped or auto-detected.</p>
                </div>
              </div>

              <div className="border border-gray-100 rounded-2xl overflow-hidden bg-white shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-100">
                        <th className="px-6 py-4 text-[10px] font-bold text-gray-500 uppercase tracking-widest">Item Name</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-gray-500 uppercase tracking-widest">Category</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-gray-500 uppercase tracking-widest">Device Type</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-gray-500 uppercase tracking-widest">Condition</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-gray-500 uppercase tracking-widest">Status</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-gray-500 uppercase tracking-widest">S/N</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-gray-500 uppercase tracking-widest">Location</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {processedAssets.slice(0, 10).map((asset, i) => (
                        <tr key={i} className="hover:bg-gray-50/50 transition-colors">
                          <td className="px-6 py-4 text-xs font-bold text-gray-900">
                            {asset.itemName}
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex flex-col gap-1">
                              <span className="px-2 py-1 bg-blue-50 text-blue-600 rounded-lg text-[10px] font-bold border border-blue-100 w-fit">
                                {asset.category}
                              </span>
                              {asset._detectedFields?.includes('category') && (
                                <span className="text-[9px] font-bold text-emerald-500 uppercase tracking-tight italic">Auto-detected</span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex flex-col gap-1">
                              <span className="px-2 py-1 bg-gray-100 text-gray-600 rounded-lg text-[10px] font-bold border border-gray-200 w-fit">
                                {asset.deviceType}
                              </span>
                              {asset._detectedFields?.includes('deviceType') && (
                                <span className="text-[9px] font-bold text-emerald-500 uppercase tracking-tight italic">Auto-detected</span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex flex-col gap-1">
                              <span className={`px-2 py-1 rounded-lg text-[10px] font-bold border w-fit ${
                                asset.condition === 'Good' ? 'bg-green-50 text-green-600 border-green-100' :
                                asset.condition === 'Fair' ? 'bg-yellow-50 text-yellow-600 border-yellow-100' :
                                asset.condition === 'Bad' ? 'bg-red-50 text-red-600 border-red-100' :
                                'bg-purple-50 text-purple-600 border-purple-100'
                              }`}>
                                {asset.condition || 'Good'}
                              </span>
                              {asset.condition === 'Obsolete' && (
                                <span className="text-[8px] font-bold text-purple-400 uppercase tracking-tight italic">Auto Non-working</span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <span className={`px-2 py-1 rounded-lg text-[10px] font-bold border w-fit ${
                              asset.status === 'Working' ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-rose-50 text-rose-600 border-rose-100'
                            }`}>
                              {asset.status}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-xs font-mono text-gray-500">{asset.serialNumber || 'N/A'}</td>
                          <td className="px-6 py-4 text-[10px] font-medium text-gray-400">{asset.location}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {processedAssets.length > 10 && (
                  <div className="p-4 bg-gray-50 border-t border-gray-100 text-center">
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">And {processedAssets.length - 10} more items...</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-8 py-6 border-t border-[#E5E7EB] bg-[#F9FAFB] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${step >= 1 ? 'bg-[#1E3A8A] text-white shadow-md' : 'bg-gray-200 text-gray-500'}`}>1</div>
            <div className={`w-12 h-0.5 rounded-full ${step >= 2 ? 'bg-[#1E3A8A]' : 'bg-gray-200'}`}></div>
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${step >= 2 ? 'bg-[#1E3A8A] text-white shadow-md' : 'bg-gray-200 text-gray-500'}`}>2</div>
            <div className={`w-12 h-0.5 rounded-full ${step >= 3 ? 'bg-[#1E3A8A]' : 'bg-gray-200'}`}></div>
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${step >= 3 ? 'bg-[#1E3A8A] text-white shadow-md' : 'bg-gray-200 text-gray-500'}`}>3</div>
          </div>
          
          <div className="flex gap-4">
            <button
              onClick={() => {
                if (step > 1) {
                  setStep((step - 1) as any);
                } else {
                  onClose();
                }
              }}
              className="px-6 py-3 text-sm font-bold text-[#6B7280] hover:text-[#111827] transition-colors"
            >
              {step === 1 ? 'Cancel' : 'Back'}
            </button>
            {step === 2 && (
              <button
                onClick={handleProcessData}
                className="btn-primary min-w-[160px] flex items-center justify-center gap-2 group"
              >
                <span>Preview Data</span>
                <ChevronRight size={20} className="group-hover:translate-x-1 transition-transform" />
              </button>
            )}
            {step === 3 && (
              <button
                disabled={isImporting}
                onClick={handleImport}
                className="btn-primary min-w-[160px] flex items-center justify-center gap-2 group !bg-emerald-600 hover:!bg-emerald-700 shadow-emerald-200"
              >
                {isImporting ? (
                  <>
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Importing...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={20} className="group-hover:scale-110 transition-transform" />
                    <span>Confirm & Import</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export default ExcelImportModal;
