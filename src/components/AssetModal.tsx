import React, { useState, useEffect } from 'react';
import { X, Laptop, Printer, AlertCircle, Smartphone, Package, Zap, Battery, Camera, HardDrive, MousePointer2, Monitor, Keyboard, Router, Network, Speaker, Cctv, Trash2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Asset, DeviceType, AssetStatus, AssetCategory, AssetCondition, CustomDepartment, CustomDeviceType } from '../types';
import { checkDuplicateSerialNumber, subscribeToCustomDepartments, addCustomDepartment, subscribeToCustomDeviceTypes, addCustomDeviceType, deleteCustomDepartment, deleteCustomDeviceType } from '../services/assetService';
import { REGIONS, SITES, Region, DEPARTMENTS, CATEGORIES } from '../constants';

interface AssetModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (asset: Omit<Asset, 'id' | 'createdAt'> & { itemsDetails?: Array<{ serialNumber: string; assetNumber: string }> }) => void;
  editingAsset?: Asset | null;
}

const AssetModal: React.FC<AssetModalProps> = ({ isOpen, onClose, onSave, editingAsset }) => {
  const [formData, setFormData] = useState<Omit<Asset, 'id' | 'createdAt'>>({
    category: 'Computing',
    deviceType: 'Computer',
    serialNumber: '',
    imeiNumber: '',
    model: '',
    quantity: 1,
    status: 'Working',
    condition: 'Good',
    location: '',
    department: '',
    assignedUser: '',
    phoneNumber: '',
    network: '',
    description: '',
    assetNumber: '',
    issuedAs: undefined,
    issuedDate: '',
    oneDriveStatus: 'Not Logged In',
    esetStatus: 'Inactive',
    lastChecked: '',
  });

  const [itemsDetails, setItemsDetails] = useState<Array<{ serialNumber: string; assetNumber: string }>>([
    { serialNumber: '', assetNumber: '' }
  ]);

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [customDepts, setCustomDepts] = useState<CustomDepartment[]>([]);
  const [customDeviceTypes, setCustomDeviceTypes] = useState<CustomDeviceType[]>([]);

  useEffect(() => {
    const unsubDepts = subscribeToCustomDepartments(setCustomDepts);
    const unsubDeviceTypes = subscribeToCustomDeviceTypes(setCustomDeviceTypes);
    return () => {
      unsubDepts();
      unsubDeviceTypes();
    };
  }, []);

  useEffect(() => {
    const qty = Math.max(1, formData.quantity || 1);
    setItemsDetails(prev => {
      const next = [...prev];
      if (next.length < qty) {
        while (next.length < qty) {
          next.push({ serialNumber: '', assetNumber: '' });
        }
      } else if (next.length > qty) {
        next.splice(qty);
      }
      return next;
    });
  }, [formData.quantity]);

  useEffect(() => {
    if (editingAsset) {
      const qty = editingAsset.quantity || 1;
      setFormData({
        category: editingAsset.category || 'Computing',
        deviceType: editingAsset.deviceType,
        serialNumber: editingAsset.serialNumber || '',
        imeiNumber: editingAsset.imeiNumber || '',
        model: editingAsset.model || '',
        quantity: qty,
        status: editingAsset.status,
        condition: editingAsset.condition || 'Good',
        location: editingAsset.location,
        department: editingAsset.department || '',
        assignedUser: editingAsset.assignedUser || '',
        phoneNumber: editingAsset.phoneNumber || '',
        network: editingAsset.network || '',
        description: editingAsset.description || '',
        assetNumber: editingAsset.assetNumber || '',
        issuedAs: editingAsset.issuedAs,
        issuedDate: editingAsset.issuedDate || '',
        oneDriveStatus: editingAsset.oneDriveStatus || 'Not Logged In',
        esetStatus: editingAsset.esetStatus || 'Inactive',
        lastChecked: editingAsset.lastChecked || '',
      });
      setItemsDetails([{ serialNumber: editingAsset.serialNumber || '', assetNumber: editingAsset.assetNumber || '' }]);
    } else {
      setFormData({
        category: 'Computing',
        deviceType: 'Computer',
        serialNumber: '',
        imeiNumber: '',
        model: '',
        quantity: 1,
        status: 'Working',
        condition: 'Good',
        location: '',
        department: '',
        assignedUser: '',
        phoneNumber: '',
        network: '',
        description: '',
        assetNumber: '',
        issuedAs: undefined,
        issuedDate: '',
        oneDriveStatus: 'Not Logged In',
        esetStatus: 'Inactive',
        lastChecked: '',
      });
      setItemsDetails([{ serialNumber: '', assetNumber: '' }]);
    }
    setError(null);
  }, [editingAsset, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    let finalDepartment = formData.department;
    let finalLocation = formData.location;

    if (!finalDepartment) {
      setError('Please select a Department / Region.');
      setLoading(false);
      return;
    }

    let finalDeviceType = formData.deviceType;
    let finalCategory = formData.category;

    const qty = Math.max(1, formData.quantity || 1);

    if (qty > 1) {
      const snSet = new Set<string>();
      for (let i = 0; i < itemsDetails.length; i++) {
        const sn = itemsDetails[i]?.serialNumber?.trim();
        if (sn) {
          if (snSet.has(sn.toLowerCase())) {
            setError(`Duplicate serial number "${sn}" entered for Item #${i + 1}.`);
            setLoading(false);
            return;
          }
          snSet.add(sn.toLowerCase());

          const isDuplicate = await checkDuplicateSerialNumber(sn, editingAsset?.id);
          if (isDuplicate) {
            setError(`Serial number "${sn}" for Item #${i + 1} already exists.`);
            setLoading(false);
            return;
          }
        }
      }
    } else {
      const sn = itemsDetails[0]?.serialNumber || formData.serialNumber;
      if (sn) {
        const isDuplicate = await checkDuplicateSerialNumber(sn, editingAsset?.id);
        if (isDuplicate) {
          setError('Serial number already exists.');
          setLoading(false);
          return;
        }
      }
    }

    const primarySn = qty > 1 ? (itemsDetails[0]?.serialNumber || formData.serialNumber) : (itemsDetails[0]?.serialNumber || formData.serialNumber);
    const primaryAn = qty > 1 ? (itemsDetails[0]?.assetNumber || formData.assetNumber) : (itemsDetails[0]?.assetNumber || formData.assetNumber);

    const saveData = {
      ...formData,
      serialNumber: primarySn,
      assetNumber: primaryAn,
      department: finalDepartment,
      location: finalLocation,
      deviceType: finalDeviceType,
      category: finalCategory,
      ...(qty > 1 ? { itemsDetails } : {})
    };

    if (finalDeviceType !== 'Computer') {
      delete saveData.oneDriveStatus;
      delete saveData.esetStatus;
    }

    onSave(saveData);
    setLoading(false);
  };

  const getIconForDeviceType = (type: string, category: string) => {
    const t = type.toLowerCase();
    if (t.includes('computer') || t.includes('laptop') || t.includes('desktop')) return Monitor;
    if (t.includes('phone') || t.includes('mobile')) return Smartphone;
    if (t.includes('camera')) return Camera;
    if (t.includes('printer')) return Printer;
    if (t.includes('toner') || t.includes('cartridge')) return Package;
    if (t.includes('mouse')) return MousePointer2;
    if (t.includes('charger')) return Zap;
    if (t.includes('keyboard')) return Keyboard;
    if (t.includes('amplifyer') || t.includes('speaker')) return Speaker;
    if (t.includes('cctv')) return Cctv;
    if (t.includes('harddrive') || t.includes('storage') || t.includes('ssd')) return HardDrive;
    if (t.includes('powerbank') || t.includes('battery') || t.includes('ups')) return Battery;
    if (t.includes('router')) return Router;
    if (t.includes('switch') || t.includes('network')) return Network;
    
    switch (category) {
      case 'Computing': return Monitor;
      case 'Printing': return Printer;
      case 'Consumables': return Package;
      case 'Peripherals': return MousePointer2;
      case 'Storage Devices': return HardDrive;
      case 'Power Devices': return Battery;
      case 'Networking': return Network;
      default: return Laptop;
    }
  };

  const assetCategories = (() => {
    if (customDeviceTypes.length > 0) {
      const categoriesOrder: AssetCategory[] = [
        'Computing',
        'Printing',
        'Consumables',
        'Peripherals',
        'Storage Devices',
        'Power Devices',
        'Networking',
        'Other'
      ];
      return categoriesOrder.map(cat => {
        const typesForCat = customDeviceTypes.filter(ct => ct.category === cat);
        const uniqueTypes: { value: string; icon: any }[] = [];
        const seen = new Set<string>();
        for (const ct of typesForCat) {
          if (!seen.has(ct.name)) {
            seen.add(ct.name);
            uniqueTypes.push({
              value: ct.name,
              icon: getIconForDeviceType(ct.name, cat)
            });
          }
        }
        return {
          label: cat,
          types: uniqueTypes
        };
      }).filter(cat => cat.types.length > 0);
    }

    return [
      {
        label: 'Computing' as AssetCategory,
        types: [
          { value: 'Computer', icon: Monitor },
          { value: 'Cellphone', icon: Smartphone },
          { value: 'Camera', icon: Camera }
        ]
      },
      {
        label: 'Printing' as AssetCategory,
        types: [
          { value: 'Printer', icon: Printer }
        ]
      },
      {
        label: 'Consumables' as AssetCategory,
        types: [
          { value: 'Toner Cartridge', icon: Package }
        ]
      },
      {
        label: 'Peripherals' as AssetCategory,
        types: [
          { value: 'Mouse', icon: MousePointer2 },
          { value: 'Charger', icon: Zap },
          { value: 'Keyboard', icon: Keyboard },
          { value: 'Amplifyer', icon: Speaker },
          { value: 'CCTV Equipment', icon: Cctv }
        ]
      },
      {
        label: 'Storage Devices' as AssetCategory,
        types: [
          { value: 'Harddrive', icon: HardDrive }
        ]
      },
      {
        label: 'Power Devices' as AssetCategory,
        types: [
          { value: 'Powerbank', icon: Battery }
        ]
      },
      {
        label: 'Networking' as AssetCategory,
        types: [
          { value: 'Router', icon: Router },
          { value: 'Switch', icon: Network }
        ]
      }
    ];
  })();

  const getCategoryForType = (type: DeviceType): AssetCategory => {
    for (const cat of assetCategories) {
      if (cat.types.some(t => t.value === type)) return cat.label as AssetCategory;
    }
    return 'Computing';
  };

  const getIconForType = (type: DeviceType) => {
    for (const cat of assetCategories) {
      const found = cat.types.find(t => t.value === type);
      if (found) return found.icon;
    }
    return Monitor;
  };

  const SelectedIcon = getIconForType(formData.deviceType);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />
          
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="bg-white rounded-[30px] shadow-[0_10px_30px_rgba(0,0,0,0.1)] w-full max-w-lg relative z-10 overflow-y-auto max-h-[90vh] border-t-[6px] border-[#EF1C25]"
          >
            <div className="p-8">
              <div className="flex items-center justify-between mb-8">
                <div>
                  <h2 className="text-2xl font-bold text-[#111827]">
                    {editingAsset ? 'Edit Asset' : 'Add New Asset'}
                  </h2>
                  <p className="text-sm text-[#6B7280] mt-1">Enter the details of the asset below.</p>
                </div>
                <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full text-gray-400 transition-colors">
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-[11px] font-bold text-[#111827] uppercase tracking-wider">Device Type</label>
                      <div className="relative">
                        <div className="absolute left-4 top-1/2 -translate-y-1/2 text-[#1E3A8A]">
                          <SelectedIcon size={18} />
                        </div>
                        <select
                          value={formData.deviceType}
                          onChange={(e) => {
                            const type = e.target.value as DeviceType;
                            setFormData({ 
                              ...formData, 
                              deviceType: type,
                              category: getCategoryForType(type)
                            });
                          }}
                          className="input-field w-full pl-12 !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white"
                        >
                          {assetCategories.map(cat => (
                            <optgroup key={cat.label} label={cat.label}>
                              {cat.types.map(t => (
                                <option key={t.value} value={t.value}>{t.value}</option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                      </div>
                    </div>

                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-[#111827] uppercase tracking-wider">Status</label>
                    <select
                      value={formData.status}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value as AssetStatus })}
                      className="input-field w-full !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white"
                    >
                      <option value="Working">Working</option>
                      <option value="Non-working">Non-working</option>
                    </select>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-[#111827] uppercase tracking-wider">Condition</label>
                    <select
                      value={formData.condition}
                      onChange={(e) => {
                        const condition = e.target.value as AssetCondition;
                        const status = condition === 'Obsolete' ? 'Non-working' : formData.status;
                        setFormData({ ...formData, condition, status });
                      }}
                      className="input-field w-full !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white"
                    >
                      <option value="Good">Good</option>
                      <option value="Fair">Fair</option>
                      <option value="Bad">Bad</option>
                      <option value="Obsolete">Obsolete</option>
                    </select>
                    {formData.condition === 'Obsolete' && (
                      <p className="text-[10px] text-amber-600 font-bold uppercase tracking-tight italic">
                        Note: Obsolete assets are automatically marked as Non-working
                      </p>
                    )}
                  </div>
                </div>

                {formData.quantity <= 1 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-[11px] font-bold text-[#111827] uppercase tracking-wider">Serial Number</label>
                      <input
                        type="text"
                        value={formData.serialNumber}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData({ ...formData, serialNumber: val });
                          setItemsDetails(prev => {
                            const next = [...prev];
                            if (next[0]) next[0] = { ...next[0], serialNumber: val };
                            return next;
                          });
                        }}
                        className="input-field w-full !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white"
                        placeholder="Enter serial number"
                      />
                    </div>
                    {formData.deviceType === 'Cellphone' && (
                      <div className="space-y-2">
                        <label className="text-[11px] font-bold text-[#111827] uppercase tracking-wider">IMEI Number</label>
                        <input
                          type="text"
                          value={formData.imeiNumber}
                          onChange={(e) => setFormData({ ...formData, imeiNumber: e.target.value })}
                          className="input-field w-full !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white"
                          placeholder="Enter IMEI number"
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  formData.deviceType === 'Cellphone' && (
                    <div className="space-y-2">
                      <label className="text-[11px] font-bold text-[#111827] uppercase tracking-wider">IMEI Number</label>
                      <input
                        type="text"
                        value={formData.imeiNumber}
                        onChange={(e) => setFormData({ ...formData, imeiNumber: e.target.value })}
                        className="input-field w-full !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white"
                        placeholder="Enter IMEI number"
                      />
                    </div>
                  )
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-[#111827] uppercase tracking-wider">Model</label>
                    <input
                      type="text"
                      value={formData.model}
                      onChange={(e) => setFormData({ ...formData, model: e.target.value })}
                      className="input-field w-full !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white"
                      placeholder="Enter model"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-[#111827] uppercase tracking-wider">Quantity</label>
                    <input
                      type="number"
                      value={formData.quantity}
                      onChange={(e) => setFormData({ ...formData, quantity: Math.max(1, parseInt(e.target.value) || 1) })}
                      className="input-field w-full !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white"
                      min="1"
                    />
                  </div>
                </div>

                {formData.quantity > 1 && (
                  <div className="space-y-3 bg-[#F9FAFB] p-4 rounded-2xl border border-[#E5E7EB]">
                    <div className="flex items-center justify-between pb-2 border-b border-gray-200">
                      <h4 className="text-xs font-bold text-[#111827] uppercase tracking-wider flex items-center gap-2">
                        <Package size={14} className="text-[#1E3A8A]" />
                        Individual Item Details ({formData.quantity} Items)
                      </h4>
                      <span className="text-[10px] font-semibold text-gray-500 bg-gray-200/70 px-2 py-0.5 rounded-md">
                        Enter serial & asset numbers for each
                      </span>
                    </div>
                    <div className="space-y-3 max-h-[280px] overflow-y-auto pr-1">
                      {Array.from({ length: formData.quantity }).map((_, i) => (
                        <div key={i} className="p-3 bg-white border border-[#E5E7EB] rounded-xl space-y-2.5 shadow-2xs">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-[#111827]">
                              Item #{i + 1}
                            </span>
                            <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md">
                              {formData.deviceType} #{i + 1}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <label className="text-[10px] font-bold text-gray-600 uppercase tracking-wider">
                                Serial Number
                              </label>
                              <input
                                type="text"
                                value={itemsDetails[i]?.serialNumber || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const next = [...itemsDetails];
                                  if (!next[i]) next[i] = { serialNumber: '', assetNumber: '' };
                                  next[i] = { ...next[i], serialNumber: val };
                                  setItemsDetails(next);
                                  if (i === 0) setFormData(prev => ({ ...prev, serialNumber: val }));
                                }}
                                className="input-field w-full !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white text-xs py-2"
                                placeholder={`Serial # for item ${i + 1}`}
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[10px] font-bold text-gray-600 uppercase tracking-wider">
                                Asset Number
                              </label>
                              <input
                                type="text"
                                value={itemsDetails[i]?.assetNumber || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const next = [...itemsDetails];
                                  if (!next[i]) next[i] = { serialNumber: '', assetNumber: '' };
                                  next[i] = { ...next[i], assetNumber: val };
                                  setItemsDetails(next);
                                  if (i === 0) setFormData(prev => ({ ...prev, assetNumber: val }));
                                }}
                                className="input-field w-full !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white text-xs py-2"
                                placeholder={`Asset # for item ${i + 1}`}
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-[#111827] uppercase tracking-wider">Assigned User</label>
                    <input
                      type="text"
                      value={formData.assignedUser}
                      onChange={(e) => setFormData({ ...formData, assignedUser: e.target.value })}
                      className="input-field w-full !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white"
                      placeholder="Enter user name"
                    />
                  </div>
                  {formData.deviceType === 'Cellphone' && (
                    <div className="space-y-2">
                      <label className="text-[11px] font-bold text-[#111827] uppercase tracking-wider">Phone Number</label>
                      <input
                        type="text"
                        value={formData.phoneNumber}
                        onChange={(e) => setFormData({ ...formData, phoneNumber: e.target.value })}
                        className="input-field w-full !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white"
                        placeholder="Enter phone number"
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="text-[11px] font-bold text-[#111827] uppercase tracking-wider">Department / Region *</label>
                  <select
                    value={formData.department}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData({ ...formData, department: val, location: val });
                    }}
                    className="input-field w-full !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white"
                    required
                  >
                    <option value="">Select Department / Region</option>
                    {(customDepts.length > 0 
                      ? [...new Set(customDepts.map(d => d.name))].sort()
                      : [...new Set([...REGIONS, ...DEPARTMENTS])].sort()
                    ).map(d => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  {formData.quantity <= 1 && (
                    <div className="space-y-2">
                      <label className="text-[11px] font-bold text-[#111827] uppercase tracking-wider">Asset Number</label>
                      <input
                        type="text"
                        value={formData.assetNumber}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData({ ...formData, assetNumber: val });
                          setItemsDetails(prev => {
                            const next = [...prev];
                            if (next[0]) next[0] = { ...next[0], assetNumber: val };
                            return next;
                          });
                        }}
                        className="input-field w-full !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white"
                        placeholder="Enter asset number"
                      />
                    </div>
                  )}
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-[#111827] uppercase tracking-wider">Issued As</label>
                    <select
                      value={formData.issuedAs || ''}
                      onChange={(e) => setFormData({ ...formData, issuedAs: (e.target.value || undefined) as 'New' | 'Preowned' | undefined })}
                      className="input-field w-full !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white"
                    >
                      <option value="">N/A</option>
                      <option value="New">New</option>
                      <option value="Preowned">Preowned</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-[#111827] uppercase tracking-wider">Issued Date</label>
                    <input
                      type="date"
                      value={formData.issuedDate}
                      onChange={(e) => setFormData({ ...formData, issuedDate: e.target.value })}
                      className="input-field w-full !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white"
                    />
                  </div>
                </div>

                {formData.deviceType === 'Computer' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-[11px] font-bold text-[#111827] uppercase tracking-wider">OneDrive Status</label>
                      <select
                        value={formData.oneDriveStatus}
                        onChange={(e) => setFormData({ ...formData, oneDriveStatus: e.target.value as 'Logged In' | 'Not Logged In' })}
                        className="input-field w-full !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white"
                      >
                        <option value="Logged In">Logged In</option>
                        <option value="Not Logged In">Not Logged In</option>
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-[11px] font-bold text-[#111827] uppercase tracking-wider">ESET Status</label>
                      <select
                        value={formData.esetStatus}
                        onChange={(e) => setFormData({ ...formData, esetStatus: e.target.value as 'Active' | 'Inactive' })}
                        className="input-field w-full !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white"
                      >
                        <option value="Active">Active</option>
                        <option value="Inactive">Inactive</option>
                      </select>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-[#111827] uppercase tracking-wider">Last Checked</label>
                    <input
                      type="date"
                      value={formData.lastChecked}
                      onChange={(e) => setFormData({ ...formData, lastChecked: e.target.value })}
                      className="input-field w-full !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[11px] font-bold text-[#111827] uppercase tracking-wider">Description</label>
                  <textarea
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="input-field w-full min-h-[100px] py-3 !bg-[#F9FAFB] border-[#E5E7EB] focus:!bg-white"
                    placeholder="Device description, specs, or notes..."
                  />
                </div>

                {error && (
                  <div className="flex items-center gap-3 text-[#DC2626] text-sm bg-red-50 p-4 rounded-xl border border-red-100">
                    <AlertCircle size={18} />
                    <span className="font-medium">{error}</span>
                  </div>
                )}

                <div className="flex gap-4 pt-6">
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex-1 px-6 py-3 border border-[#E5E7EB] text-[#6B7280] font-bold rounded-xl hover:bg-gray-50 transition-all"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 bg-[#1E3A8A] hover:bg-[#162E6F] text-white font-bold py-3 px-6 rounded-xl transition-all active:scale-95 shadow-sm flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {loading ? 'Saving...' : editingAsset ? 'Update Asset' : 'Add Asset'}
                  </button>
                </div>
              </form>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default AssetModal;
