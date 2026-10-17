import React from 'react';
import { X, Download } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import QRCode from 'react-qr-code';
import { Asset } from '../types';

interface QRModalProps {
  isOpen: boolean;
  onClose: () => void;
  asset: Asset | null;
}

const QRModal: React.FC<QRModalProps> = ({ isOpen, onClose, asset }) => {
  if (!asset) return null;

  const downloadQR = () => {
    const svg = document.getElementById("AssetQR");
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const img = new Image();
    img.onload = () => {
      canvas.width = img.width;
      canvas.height = img.height;
      ctx?.drawImage(img, 0, 0);
      const pngFile = canvas.toDataURL("image/png");
      const downloadLink = document.createElement("a");
      downloadLink.download = `QR_${asset.serialNumber}.png`;
      downloadLink.href = `${pngFile}`;
      downloadLink.click();
    };
    img.src = `data:image/svg+xml;base64,${btoa(svgData)}`;
  };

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
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="bg-white rounded-[30px] shadow-[0_10px_30px_rgba(0,0,0,0.1)] w-full max-w-sm relative z-10 text-center p-8 border-t-[6px] border-[#EF1C25]"
          >
            <div className="flex items-center justify-between mb-8">
              <h2 className="text-2xl font-bold text-[#111827]">Asset QR Code</h2>
              <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full text-gray-400 transition-colors">
                <X size={20} />
              </button>
            </div>

            <div className="bg-[#F9FAFB] p-8 rounded-3xl inline-block mb-8 border border-[#E5E7EB] shadow-inner">
              <QRCode 
                id="AssetQR"
                value={JSON.stringify({
                  serial: asset.serialNumber,
                  type: asset.deviceType,
                  location: asset.location
                })} 
                size={200}
                level="H"
                className="mx-auto"
              />
            </div>

            <div className="space-y-2 mb-8">
              <p className="text-[#111827] font-bold text-xl tracking-tight">{asset.serialNumber}</p>
              <p className="text-[#6B7280] text-sm font-medium uppercase tracking-widest text-[11px]">{asset.deviceType} • {asset.location}</p>
            </div>

            <button
              onClick={downloadQR}
              className="btn-primary w-full flex items-center justify-center gap-2 py-4"
            >
              <Download size={20} />
              Download PNG
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default QRModal;
