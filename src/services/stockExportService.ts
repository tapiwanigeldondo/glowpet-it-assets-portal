import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { StockMovement, GRN, DeliveryNote } from '../types';
import { formatDate, getCompanyLogoDataUrl } from '../lib/utils';
import { format } from 'date-fns';

export interface StockExportFilterSummary {
  periodLabel: string;
  regionLabel?: string;
  typeLabel?: string;
  statusLabel?: string;
  searchTerm?: string;
  totalRecords: number;
  receiptsCount?: number;
}

/**
 * Safely adds signature section to a jsPDF document
 */
function drawSignatureBlock(
  doc: jsPDF,
  sigBase64: string | undefined,
  title: string,
  signerName: string | undefined,
  x: number,
  y: number,
  boxWidth: number = 75
) {
  const lineY = y + 20;

  if (sigBase64 && typeof sigBase64 === 'string' && sigBase64.startsWith('data:image')) {
    try {
      doc.addImage(sigBase64, 'PNG', x, lineY - 20, 45, 18);
      doc.setFontSize(7);
      doc.setTextColor(16, 185, 129); // Emerald-600
      doc.text('Digitally Signed', x, lineY - 2);
    } catch (e) {
      console.warn('Failed to draw signature image on PDF:', e);
      doc.setFontSize(8);
      doc.setTextColor(107, 114, 128);
      doc.text('[Digital Signature Verified]', x, lineY - 3);
    }
  } else {
    doc.setFontSize(8);
    doc.setTextColor(156, 163, 175); // Gray-400
    doc.text('(Pending Signature)', x, lineY - 3);
  }

  // Underline
  doc.setDrawColor(209, 213, 219); // Gray-300
  doc.line(x, lineY, x + boxWidth, lineY);

  // Title
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(17, 24, 39);
  doc.text(title, x, lineY + 5);

  // Signer Name
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(107, 114, 128);
  doc.text(signerName || 'Pending...', x, lineY + 10);
}

export interface MatchedReceiptDocument {
  receiptKey: string;
  docId: string;
  docRef: string;
  orderNumber: string;
  supplier: string;
  receivedDate: string;
  department: string;
  receivedBy: string;
  authorisedBy: string;
  isSigned: boolean;
  signatureStatus: string;
}

/**
 * Matches a stock movement to its document reference to determine the canonical receipt.
 * Matches:
 * 1. Direct or case-insensitive GRN ID from grnMap
 * 2. Order number / PO reference matching the movement's documentReference or documentId
 * 3. Fallback to normalized documentReference
 */
export function matchReceiptDocument(
  movement: StockMovement,
  grnMap?: Map<string, GRN>
): MatchedReceiptDocument {
  let grn: GRN | undefined;
  const rawDocId = (movement.documentId || '').trim();
  const rawDocRef = (movement.documentReference || '').trim();

  if (grnMap && grnMap.size > 0) {
    // 1. Direct ID match
    if (rawDocId && grnMap.has(rawDocId)) {
      grn = grnMap.get(rawDocId);
    }

    // 2. Case-insensitive / orderNumber match on documentId
    if (!grn && rawDocId) {
      const lowerDocId = rawDocId.toLowerCase();
      for (const g of grnMap.values()) {
        if (g.id.toLowerCase() === lowerDocId) {
          grn = g;
          break;
        }
        if (g.orderNumber && g.orderNumber.trim().toLowerCase() === lowerDocId) {
          grn = g;
          break;
        }
      }
    }

    // 3. Match by documentReference against orderNumber or supplier
    if (!grn && rawDocRef) {
      const lowerDocRef = rawDocRef.toLowerCase();
      for (const g of grnMap.values()) {
        if (g.orderNumber && g.orderNumber.trim().toLowerCase() === lowerDocRef) {
          grn = g;
          break;
        }
        if (g.id.toLowerCase() === lowerDocRef) {
          grn = g;
          break;
        }
        if (g.supplier && g.supplier.trim().toLowerCase() === lowerDocRef) {
          grn = g;
          break;
        }
      }
    }
  }

  if (grn) {
    const formattedDate = grn.receivedDate ? formatDate(grn.receivedDate) : formatDate(movement.timestamp);
    const displayRef = grn.orderNumber 
      ? `Order #${grn.orderNumber}` 
      : (rawDocRef || grn.supplier || `GRN-${grn.id.substring(0, 8).toUpperCase()}`);
    
    return {
      receiptKey: `GRN:${grn.id.toLowerCase()}`,
      docId: grn.id.toUpperCase(),
      docRef: displayRef,
      orderNumber: grn.orderNumber || 'N/A',
      supplier: grn.supplier || rawDocRef || 'N/A',
      receivedDate: formattedDate,
      department: movement.toRegion || grn.department || 'N/A',
      receivedBy: grn.receivedByName || movement.performedByName || 'N/A',
      authorisedBy: grn.authorisedByName || 'N/A',
      isSigned: Boolean(grn.receivedBySignature || grn.signatureBase64),
      signatureStatus: (grn.receivedBySignature || grn.signatureBase64) ? 'Digitally Signed' : 'Pending Signature'
    };
  }

  // Fallback: match by documentReference or documentId
  const key = rawDocRef 
    ? `REF:${rawDocRef.toLowerCase()}` 
    : (rawDocId ? `DOC:${rawDocId.toLowerCase()}` : `MVT:${movement.id}`);

  const displayRef = rawDocRef || (rawDocId ? `Doc #${rawDocId}` : 'N/A');

  return {
    receiptKey: key,
    docId: rawDocId ? rawDocId.toUpperCase() : 'N/A',
    docRef: displayRef,
    orderNumber: (rawDocRef.toLowerCase().includes('order') || rawDocRef.toLowerCase().includes('po')) ? rawDocRef : 'N/A',
    supplier: rawDocRef || 'N/A',
    receivedDate: formatDate(movement.timestamp),
    department: movement.toRegion || 'N/A',
    receivedBy: movement.performedByName || 'N/A',
    authorisedBy: 'N/A',
    isSigned: false,
    signatureStatus: 'Recorded in Ledger'
  };
}

/**
 * 1. Export Stock Movements Summary to Excel
 */
export function exportStockMovementsToExcel(
  movements: StockMovement[],
  filterSummary: StockExportFilterSummary,
  grnMap?: Map<string, GRN>,
  dnMap?: Map<string, DeliveryNote>
) {
  // 1. Calculate document-reference matched counts
  const inMovements = movements.filter(m => m.movementType === 'IN');
  const receiptDocsMap = new Map<string, {
    docId: string;
    docRef: string;
    orderNumber: string;
    supplier: string;
    receivedDate: string;
    department: string;
    itemsCount: number;
    totalQty: number;
    receivedBy: string;
    authorisedBy: string;
    signatureStatus: string;
  }>();

  inMovements.forEach(m => {
    const matched = matchReceiptDocument(m, grnMap);
    const qty = m.quantity || 1;

    if (!receiptDocsMap.has(matched.receiptKey)) {
      receiptDocsMap.set(matched.receiptKey, {
        docId: matched.docId,
        docRef: matched.docRef,
        orderNumber: matched.orderNumber,
        supplier: matched.supplier,
        receivedDate: matched.receivedDate,
        department: matched.department,
        itemsCount: 1,
        totalQty: qty,
        receivedBy: matched.receivedBy,
        authorisedBy: matched.authorisedBy,
        signatureStatus: matched.signatureStatus
      });
    } else {
      const existing = receiptDocsMap.get(matched.receiptKey)!;
      existing.itemsCount += 1;
      existing.totalQty += qty;
    }
  });

  // Count exact number of Goods Received Notes recorded
  const recordedGrnIds = new Set<string>();
  movements.forEach(m => {
    if (m.documentType === 'GRN' && m.documentId) {
      recordedGrnIds.add(m.documentId);
    } else if (m.documentId && grnMap?.has(m.documentId)) {
      recordedGrnIds.add(m.documentId);
    } else if (m.documentType === 'GRN') {
      recordedGrnIds.add(m.documentReference || m.id || 'GRN');
    } else if (m.movementType === 'IN') {
      const matched = matchReceiptDocument(m, grnMap);
      recordedGrnIds.add(matched.receiptKey);
    }
  });
  const grnsCount = recordedGrnIds.size;

  // Count exact number of Delivery Notes recorded
  const recordedDnIds = new Set<string>();
  movements.forEach(m => {
    if (m.documentType === 'DN' && m.documentId) {
      recordedDnIds.add(m.documentId);
    } else if (m.documentId && dnMap?.has(m.documentId)) {
      recordedDnIds.add(m.documentId);
    } else if (m.documentType === 'DN') {
      recordedDnIds.add(m.documentReference || m.id || 'DN');
    } else if (m.movementType === 'TRANSFER' && m.documentId) {
      recordedDnIds.add(m.documentId);
    }
  });
  const dnsCount = recordedDnIds.size;

  const outMovements = movements.filter(m => m.movementType === 'OUT');
  const uniqueOutDocs = new Set(
    outMovements.map(m => m.documentId || m.documentReference).filter(Boolean)
  );
  const outCount = uniqueOutDocs.size;
  const totalOutQty = outMovements.reduce((sum, m) => sum + (m.quantity || 1), 0);

  const headerRows = [
    ['GLOW PETROLEUM - STOCK MOVEMENTS AUDIT REPORT'],
    [`Period: ${filterSummary.periodLabel} | Region: ${filterSummary.regionLabel} | Type: ${filterSummary.typeLabel}`],
    [`Generated on: ${format(new Date(), 'PPpp')} | Total Movement Entries: ${movements.length}`],
    [
      `AUDIT SUMMARY: ${grnsCount} Goods Received Notes recorded | ` +
      `${dnsCount} Delivery notes recorded | ` +
      `${outCount} Issues / Stock Out`
    ],
    []
  ];

  const dataRows = movements.map((m, index) => {
    const linkedGRN = grnMap?.get(m.documentId);
    const linkedDN = dnMap?.get(m.documentId);

    let docReference = m.documentReference || 'N/A';
    if (m.documentType === 'GRN' && linkedGRN) {
      const orderRef = linkedGRN.orderNumber ? `PO/Order: ${linkedGRN.orderNumber}` : '';
      const supplierRef = linkedGRN.supplier ? `Supplier: ${linkedGRN.supplier}` : '';
      docReference = [orderRef, supplierRef].filter(Boolean).join(' | ') || docReference;
    } else if (m.documentType === 'DN' && linkedDN) {
      const recipientRef = linkedDN.recipient ? `To: ${linkedDN.recipient}` : '';
      const regRef = linkedDN.regNumber ? `Vehicle: ${linkedDN.regNumber}` : '';
      docReference = [recipientRef, regRef].filter(Boolean).join(' | ') || docReference;
    }

    return {
      '#': index + 1,
      'Date & Time': formatDate(m.timestamp, true),
      'Item Name': m.itemName || 'N/A',
      'Asset ID': m.itemId || 'N/A',
      'Movement Type': m.movementType === 'IN' ? 'Stock In (Receipt)' : m.movementType === 'OUT' ? 'Stock Out (Issue)' : 'Transfer',
      'Quantity': m.quantity || 1,
      'From (Region/Dept)': m.fromRegion || '-',
      'From Site': m.fromSite || '-',
      'To (Region/Dept)': m.toRegion || '-',
      'To Site': m.toSite || '-',
      'Document Type': m.documentType,
      'Document ID': m.documentId ? m.documentId.toUpperCase() : 'N/A',
      'Document Reference / Order #': docReference,
      'Performed By': m.performedByName || 'N/A',
      'Notes': m.notes || '-'
    };
  });

  const worksheet = XLSX.utils.aoa_to_sheet(headerRows);
  XLSX.utils.sheet_add_json(worksheet, dataRows, { origin: 'A6' });

  // Auto-fit column widths
  const cols = Object.keys(dataRows[0] || {}).map(key => {
    let maxLen = key.length;
    dataRows.forEach(r => {
      const val = String((r as any)[key] || '');
      if (val.length > maxLen) maxLen = val.length;
    });
    return { wch: Math.min(Math.max(12, maxLen + 3), 45) };
  });
  worksheet['!cols'] = cols;

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Stock Movements');

  const fileDate = format(new Date(), 'yyyy-MM-dd_HHmm');
  XLSX.writeFile(workbook, `Glow_Stock_Movements_${fileDate}.xlsx`);
}

/**
 * 2. Export Stock Movements Summary to PDF
 */
export function exportStockMovementsToPDF(
  movements: StockMovement[],
  filterSummary: StockExportFilterSummary,
  grnMap?: Map<string, GRN>,
  dnMap?: Map<string, DeliveryNote>
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  // 1. Calculate document-reference matched counts
  const inMovements = movements.filter(m => m.movementType === 'IN');
  const receiptDocsMap = new Map<string, {
    docId: string;
    docRef: string;
    orderNumber: string;
    supplier: string;
    receivedDate: string;
    department: string;
    itemsCount: number;
    totalQty: number;
    receivedBy: string;
    isSigned: boolean;
  }>();

  inMovements.forEach(m => {
    const matched = matchReceiptDocument(m, grnMap);
    const qty = m.quantity || 1;

    if (!receiptDocsMap.has(matched.receiptKey)) {
      receiptDocsMap.set(matched.receiptKey, {
        docId: matched.docId,
        docRef: matched.docRef,
        orderNumber: matched.orderNumber,
        supplier: matched.supplier,
        receivedDate: matched.receivedDate,
        department: matched.department,
        itemsCount: 1,
        totalQty: qty,
        receivedBy: matched.receivedBy,
        isSigned: matched.isSigned
      });
    } else {
      const existing = receiptDocsMap.get(matched.receiptKey)!;
      existing.itemsCount += 1;
      existing.totalQty += qty;
    }
  });

  // Count exact number of Goods Received Notes recorded
  const recordedGrnIds = new Set<string>();
  movements.forEach(m => {
    if (m.documentType === 'GRN' && m.documentId) {
      recordedGrnIds.add(m.documentId);
    } else if (m.documentId && grnMap?.has(m.documentId)) {
      recordedGrnIds.add(m.documentId);
    } else if (m.documentType === 'GRN') {
      recordedGrnIds.add(m.documentReference || m.id || 'GRN');
    } else if (m.movementType === 'IN') {
      const matched = matchReceiptDocument(m, grnMap);
      recordedGrnIds.add(matched.receiptKey);
    }
  });
  const grnsCount = recordedGrnIds.size;

  // Count exact number of Delivery Notes recorded
  const recordedDnIds = new Set<string>();
  movements.forEach(m => {
    if (m.documentType === 'DN' && m.documentId) {
      recordedDnIds.add(m.documentId);
    } else if (m.documentId && dnMap?.has(m.documentId)) {
      recordedDnIds.add(m.documentId);
    } else if (m.documentType === 'DN') {
      recordedDnIds.add(m.documentReference || m.id || 'DN');
    } else if (m.movementType === 'TRANSFER' && m.documentId) {
      recordedDnIds.add(m.documentId);
    }
  });
  const dnsCount = recordedDnIds.size;

  const outMovements = movements.filter(m => m.movementType === 'OUT');
  const uniqueOutDocs = new Set(
    outMovements.map(m => m.documentId || m.documentReference).filter(Boolean)
  );
  const outCount = uniqueOutDocs.size;
  const totalOutQty = outMovements.reduce((sum, m) => sum + (m.quantity || 1), 0);

  // Logo
  const logo = getCompanyLogoDataUrl();
  if (logo) {
    try {
      doc.addImage(logo, 'JPEG', 14, 10, 45, 14);
    } catch {}
  }

  // Header Titles
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 58, 138); // Navy blue
  doc.text('STOCK MOVEMENTS AUDIT REPORT', 282, 18, { align: 'right' });

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(107, 114, 128);
  doc.text(`Generated: ${format(new Date(), 'MMM d, yyyy HH:mm')}`, 282, 24, { align: 'right' });
  doc.text(`Period: ${filterSummary.periodLabel} | Region: ${filterSummary.regionLabel} | Type: ${filterSummary.typeLabel}`, 282, 29, { align: 'right' });

  // Summary KPI banner correctly counting Goods Received Notes and Delivery Notes
  autoTable(doc, {
    startY: 34,
    head: [['Total Movement Records', 'Goods Received Notes recorded', 'Delivery Notes recorded', 'Stock Out (Dispatches)']],
    body: [[
      `${movements.length}`,
      `${grnsCount}`,
      `${dnsCount}`,
      `${outCount}`
    ]],
    theme: 'grid',
    headStyles: { fillColor: [243, 244, 246], textColor: [75, 85, 99], fontStyle: 'bold', fontSize: 8 },
    bodyStyles: { textColor: [17, 24, 39], fontStyle: 'bold', fontSize: 8.5, halign: 'center' },
    margin: { left: 14, right: 14 }
  });

  const finalSummaryY = (doc as any).lastAutoTable.finalY;

  // Movements Ledger Table
  autoTable(doc, {
    startY: finalSummaryY + 6,
    head: [[
      '#',
      'Date & Time',
      'Item / Asset Name',
      'Asset ID',
      'Type',
      'Route (Origin -> Dest)',
      'Document Ref',
      'Qty',
      'Performed By'
    ]],
    body: movements.map((m, idx) => {
      const route = m.fromRegion 
        ? `${m.fromRegion} -> ${m.toRegion || 'N/A'}`
        : `Received at ${m.toRegion || 'N/A'}`;
      
      const linkedGRN = grnMap?.get(m.documentId);
      const linkedDN = dnMap?.get(m.documentId);

      let docRefDetails = m.documentReference || '';
      if (m.documentType === 'GRN' && linkedGRN) {
        if (linkedGRN.orderNumber && linkedGRN.supplier) {
          docRefDetails = `Order: ${linkedGRN.orderNumber}\n${linkedGRN.supplier}`;
        } else if (linkedGRN.orderNumber) {
          docRefDetails = `Order: ${linkedGRN.orderNumber}`;
        } else if (linkedGRN.supplier) {
          docRefDetails = linkedGRN.supplier;
        }
      } else if (m.documentType === 'DN' && linkedDN) {
        docRefDetails = linkedDN.recipient ? `To: ${linkedDN.recipient}${linkedDN.regNumber ? ` (${linkedDN.regNumber})` : ''}` : docRefDetails;
      }

      const docLabel = `${m.documentType}: ${m.documentId ? m.documentId.substring(0, 8).toUpperCase() : 'N/A'}${docRefDetails ? `\n${docRefDetails}` : ''}`;

      return [
        idx + 1,
        formatDate(m.timestamp, true),
        m.itemName || 'N/A',
        m.itemId ? m.itemId.substring(0, 8).toUpperCase() : '-',
        m.movementType,
        route,
        docLabel,
        m.quantity || 1,
        m.performedByName || '-'
      ];
    }),
    theme: 'striped',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontStyle: 'bold', fontSize: 8 },
    bodyStyles: { fontSize: 8, cellPadding: 2.5 },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 32 },
      2: { cellWidth: 45 },
      3: { cellWidth: 22, font: 'courier' },
      4: { cellWidth: 22, fontStyle: 'bold' },
      5: { cellWidth: 55 },
      6: { cellWidth: 45 },
      7: { cellWidth: 12, halign: 'center', fontStyle: 'bold' },
      8: { cellWidth: 25 }
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 4) {
        if (data.cell.raw === 'IN') {
          data.cell.styles.textColor = [5, 150, 105]; // Emerald
        } else if (data.cell.raw === 'OUT') {
          data.cell.styles.textColor = [225, 29, 72]; // Rose
        } else if (data.cell.raw === 'TRANSFER') {
          data.cell.styles.textColor = [37, 99, 235]; // Blue
        }
      }
    },
    margin: { left: 14, right: 14 }
  });

  const fileDate = format(new Date(), 'yyyy-MM-dd_HHmm');
  doc.save(`Glow_Stock_Movements_${fileDate}.pdf`);
}

/**
 * 3. Export Consolidated Dossier (Stock Movements + Linked GRNs + Linked Delivery Notes) to Excel
 */
export function exportConsolidatedDossierToExcel(
  movements: StockMovement[],
  grnMap: Map<string, GRN>,
  dnMap: Map<string, DeliveryNote>,
  filterSummary: StockExportFilterSummary
) {
  const workbook = XLSX.utils.book_new();

  // 1. Precise receipts and movement counts
  const inMovements = movements.filter(m => m.movementType === 'IN');
  const receiptKeys = new Set<string>();
  inMovements.forEach(m => {
    const matched = matchReceiptDocument(m, grnMap);
    receiptKeys.add(matched.receiptKey);
  });
  const receiptsCount = receiptKeys.size;
  const totalReceivedQty = inMovements.reduce((sum, m) => sum + (m.quantity || 1), 0);

  // SHEET 1: Stock Movements Ledger
  const movementsHeaders = [
    ['GLOW PETROLEUM - CONSOLIDATED STOCK MOVEMENTS & AUDIT DOSSIER'],
    [`Period: ${filterSummary.periodLabel} | Region: ${filterSummary.regionLabel} | Type: ${filterSummary.typeLabel}`],
    [`Generated: ${format(new Date(), 'PPpp')} | Total Movement Entries: ${movements.length}`],
    [`Audit Summary: ${grnMap.size} Goods Received Notes recorded | ${dnMap.size} Delivery Notes recorded`],
    []
  ];
  const movementsRows = movements.map((m, idx) => {
    const linkedGRN = grnMap.get(m.documentId);
    const linkedDN = dnMap.get(m.documentId);
    let docRef = m.documentReference || 'N/A';
    if (m.documentType === 'GRN' && linkedGRN) {
      docRef = linkedGRN.orderNumber ? `PO: ${linkedGRN.orderNumber} | Supplier: ${linkedGRN.supplier}` : linkedGRN.supplier;
    } else if (m.documentType === 'DN' && linkedDN) {
      docRef = `Recipient: ${linkedDN.recipient}${linkedDN.regNumber ? ` | Reg: ${linkedDN.regNumber}` : ''}`;
    }

    return {
      '#': idx + 1,
      'Date & Time': formatDate(m.timestamp, true),
      'Item Name': m.itemName || 'N/A',
      'Asset ID': m.itemId || 'N/A',
      'Movement Type': m.movementType === 'IN' ? 'Stock In (Receipt)' : m.movementType === 'OUT' ? 'Stock Out (Issue)' : 'Transfer',
      'Quantity': m.quantity || 1,
      'From Region': m.fromRegion || '-',
      'From Site': m.fromSite || '-',
      'To Region': m.toRegion || '-',
      'To Site': m.toSite || '-',
      'Document Type': m.documentType,
      'Document Reference ID': m.documentId ? m.documentId.toUpperCase() : 'N/A',
      'Document Reference / Order #': docRef,
      'Performed By': m.performedByName || 'N/A',
      'Notes': m.notes || '-'
    };
  });
  const wsMovements = XLSX.utils.aoa_to_sheet(movementsHeaders);
  XLSX.utils.sheet_add_json(wsMovements, movementsRows, { origin: 'A6' });
  XLSX.utils.book_append_sheet(workbook, wsMovements, 'Stock Movements');

  // SHEET 2: Linked Goods Received Notes (GRN)
  const grnList = Array.from(grnMap.values());
  const grnHeaders = [
    ['Linked Goods Received Notes (GRN) Summary'],
    [`Total Linked GRNs: ${grnList.length}`],
    []
  ];
  const grnRows = grnList.map((g, idx) => ({
    '#': idx + 1,
    'GRN ID': g.id ? g.id.toUpperCase() : 'N/A',
    'Received Date': formatDate(g.receivedDate),
    'Supplier': g.supplier,
    'Order Number': g.orderNumber || 'N/A',
    'Department / Region': g.department,
    'Items Count': g.items?.length || 0,
    'Received By': g.receivedByName,
    'Receiver Signed?': (g.receivedBySignature || g.signatureBase64) ? 'YES (Digitally Signed)' : 'NO (Pending)',
    'Authorised / Checked By': g.authorisedByName || 'N/A',
    'Authoriser Signed?': g.authorisedBySignature ? 'YES (Digitally Signed)' : 'NO (Pending)',
    'Notes': g.notes || '-'
  }));
  const wsGRN = XLSX.utils.aoa_to_sheet(grnHeaders);
  XLSX.utils.sheet_add_json(wsGRN, grnRows, { origin: 'A4' });
  XLSX.utils.book_append_sheet(workbook, wsGRN, 'Linked GRNs');

  // SHEET 3: GRN Items Detailed
  const grnItemsRows: any[] = [];
  grnList.forEach(g => {
    (g.items || []).forEach((item, itemIdx) => {
      const serials = (item.serialNumbers || [item.serialNumber]).filter(Boolean).join(', ');
      grnItemsRows.push({
        'GRN ID': g.id ? g.id.toUpperCase() : 'N/A',
        'Supplier': g.supplier,
        'Item #': itemIdx + 1,
        'Item Name': item.itemName,
        'Category': item.category || '-',
        'Device Type': item.deviceType || '-',
        'Delivered Quantity': item.deliveredQuantity || item.quantity,
        'Order Quantity': item.orderQuantity || item.quantity,
        'Serial Numbers': serials || 'N/A',
        'Model': item.model || 'N/A',
        'Received By': item.receivedBy || g.receivedByName,
        'Checked By': item.checkedBy || g.authorisedByName || '-'
      });
    });
  });
  const wsGRNItems = XLSX.utils.json_to_sheet(grnItemsRows);
  XLSX.utils.book_append_sheet(workbook, wsGRNItems, 'GRN Items Detail');

  // SHEET 4: Linked Delivery Notes (DN)
  const dnList = Array.from(dnMap.values());
  const dnHeaders = [
    ['Linked Delivery Notes (DN) Summary'],
    [`Total Linked Delivery Notes: ${dnList.length}`],
    []
  ];
  const dnRows = dnList.map((d, idx) => ({
    '#': idx + 1,
    'Delivery Note ID': d.id ? d.id.toUpperCase() : 'N/A',
    'Delivery Date': formatDate(d.deliveryDate),
    'Recipient': d.recipient,
    'From Department': d.fromDepartment,
    'To Department': d.toDepartment,
    'Vehicle / Reg #': d.regNumber || 'N/A',
    'Delivered By': d.deliveredByName,
    'Deliverer Signed?': (d.deliveredBySignature || d.signatureBase64) ? 'YES (Digitally Signed)' : 'NO (Pending)',
    'Recipient Signed By': d.recipientSignedByName || d.recipient || 'N/A',
    'Recipient Sign Date': d.recipientSignedDate ? formatDate(d.recipientSignedDate) : '-',
    'Recipient Signed?': d.recipientSignature ? 'YES (Digitally Signed)' : 'NO (Pending)',
    'Total Items': d.items?.length || 0,
    'Notes': d.notes || '-'
  }));
  const wsDN = XLSX.utils.aoa_to_sheet(dnHeaders);
  XLSX.utils.sheet_add_json(wsDN, dnRows, { origin: 'A4' });
  XLSX.utils.book_append_sheet(workbook, wsDN, 'Linked Delivery Notes');

  // SHEET 5: Delivery Note Items Detailed
  const dnItemsRows: any[] = [];
  dnList.forEach(d => {
    (d.items || []).forEach((item, itemIdx) => {
      dnItemsRows.push({
        'Delivery Note ID': d.id ? d.id.toUpperCase() : 'N/A',
        'Recipient': d.recipient,
        'Item #': itemIdx + 1,
        'Item Name': item.itemName,
        'Quantity': item.quantity,
        'Status': 'Delivered'
      });
    });
  });
  const wsDNItems = XLSX.utils.json_to_sheet(dnItemsRows);
  XLSX.utils.book_append_sheet(workbook, wsDNItems, 'DN Items Detail');

  const fileDate = format(new Date(), 'yyyy-MM-dd_HHmm');
  XLSX.writeFile(workbook, `Glow_Consolidated_Stock_Dossier_${fileDate}.xlsx`);
}

/**
 * 4. Export Consolidated Dossier (Stock Movements + Linked GRNs + Linked Delivery Notes WITH Digital Signatures) to PDF
 */
export function exportConsolidatedDossierToPDF(
  movements: StockMovement[],
  grnMap: Map<string, GRN>,
  dnMap: Map<string, DeliveryNote>,
  filterSummary: StockExportFilterSummary
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm

  // PAGE 1: COVER & MOVEMENTS SUMMARY
  const logo = getCompanyLogoDataUrl();
  if (logo) {
    try {
      doc.addImage(logo, 'JPEG', 14, 12, 45, 14);
    } catch {}
  }

  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 58, 138); // Navy
  doc.text('CONSOLIDATED AUDIT DOSSIER', pageWidth - 14, 18, { align: 'right' });

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(107, 114, 128);
  doc.text('Stock Movements, Goods Received Notes & Delivery Notes', pageWidth - 14, 24, { align: 'right' });
  doc.text(`Generated: ${format(new Date(), 'MMM d, yyyy HH:mm')}`, pageWidth - 14, 29, { align: 'right' });

  // KPI Overview
  const grnList = Array.from(grnMap.values());
  const dnList = Array.from(dnMap.values());
  const inMovements = movements.filter(m => m.movementType === 'IN');
  const receiptKeys = new Set<string>();
  inMovements.forEach(m => {
    const matched = matchReceiptDocument(m, grnMap);
    receiptKeys.add(matched.receiptKey);
  });
  const receiptsCount = receiptKeys.size;
  const totalReceivedQty = inMovements.reduce((sum, m) => sum + (m.quantity || 1), 0);

  autoTable(doc, {
    startY: 35,
    head: [['Report Period', 'Region Scope', 'Movement Filter', 'Movements', 'Goods Received Notes recorded', 'Delivery Notes recorded']],
    body: [[
      filterSummary.periodLabel,
      filterSummary.regionLabel,
      filterSummary.typeLabel,
      `${movements.length}`,
      `${grnList.length}`,
      `${dnList.length}`
    ]],
    theme: 'grid',
    headStyles: { fillColor: [243, 244, 246], textColor: [75, 85, 99], fontStyle: 'bold', fontSize: 8 },
    bodyStyles: { textColor: [17, 24, 39], fontStyle: 'bold', fontSize: 8.5, halign: 'center' },
    margin: { left: 14, right: 14 }
  });

  let currentY = (doc as any).lastAutoTable.finalY + 6;

  // Section Header 1
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 58, 138);
  doc.text('PART 1: STOCK MOVEMENTS AUDIT LOG', 14, currentY);

  // Table of Movements
  autoTable(doc, {
    startY: currentY + 3,
    head: [['#', 'Date & Time', 'Item Name', 'Type', 'Route (From -> To)', 'Doc Ref', 'Qty']],
    body: movements.map((m, idx) => {
      const linkedGRN = grnMap.get(m.documentId);
      const linkedDN = dnMap.get(m.documentId);
      let refText = '';
      if (m.documentType === 'GRN' && linkedGRN) {
        refText = linkedGRN.orderNumber ? `PO: ${linkedGRN.orderNumber}` : (linkedGRN.supplier || '');
      } else if (m.documentType === 'DN' && linkedDN) {
        refText = linkedDN.recipient ? `To: ${linkedDN.recipient}` : '';
      }
      const docLabel = `${m.documentType}: ${m.documentId ? m.documentId.substring(0, 8).toUpperCase() : 'N/A'}${refText ? `\n(${refText})` : ''}`;

      return [
        idx + 1,
        formatDate(m.timestamp, true),
        m.itemName || 'N/A',
        m.movementType,
        m.fromRegion ? `${m.fromRegion} -> ${m.toRegion || 'N/A'}` : `Recv @ ${m.toRegion || 'N/A'}`,
        docLabel,
        m.quantity || 1
      ];
    }),
    theme: 'striped',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontStyle: 'bold', fontSize: 8 },
    bodyStyles: { fontSize: 7.5, cellPadding: 2 },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 30 },
      2: { cellWidth: 42 },
      3: { cellWidth: 20, fontStyle: 'bold' },
      4: { cellWidth: 44 },
      5: { cellWidth: 28 },
      6: { cellWidth: 10, halign: 'center', fontStyle: 'bold' }
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 3) {
        if (data.cell.raw === 'IN') data.cell.styles.textColor = [5, 150, 105];
        else if (data.cell.raw === 'OUT') data.cell.styles.textColor = [225, 29, 72];
        else if (data.cell.raw === 'TRANSFER') data.cell.styles.textColor = [37, 99, 235];
      }
    },
    margin: { left: 14, right: 14 }
  });

  // PART 2: LINKED GOODS RECEIVED NOTES (GRN) WITH DIGITAL SIGNATURES
  if (grnList.length > 0) {
    doc.addPage();
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 58, 138);
    doc.text('PART 2: LINKED GOODS RECEIVED NOTES (GRN)', 14, 18);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(107, 114, 128);
    doc.text(`Total Goods Received Notes referenced in selected movements: ${grnList.length}`, 14, 23);

    let grnY = 28;

    grnList.forEach((grn, gIdx) => {
      // Check if we need a new page for the next GRN
      if (grnY > 220) {
        doc.addPage();
        grnY = 18;
      }

      // GRN Box Header
      doc.setFillColor(243, 244, 246);
      doc.roundedRect(14, grnY, pageWidth - 28, 14, 2, 2, 'F');
      
      doc.setFontSize(10);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(17, 24, 39);
      doc.text(`GRN #${gIdx + 1}: ${grn.id ? grn.id.toUpperCase() : 'N/A'}`, 18, grnY + 6);

      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(75, 85, 99);
      doc.text(`Supplier: ${grn.supplier}   |   Order #: ${grn.orderNumber || 'N/A'}   |   Date: ${formatDate(grn.receivedDate)}   |   Dept: ${grn.department}`, 18, grnY + 11);

      grnY += 17;

      // Items autoTable
      autoTable(doc, {
        startY: grnY,
        head: [['#', 'Item Name / Description', 'Device Type', 'Order Qty', 'Delivered Qty', 'Serial Numbers']],
        body: (grn.items || []).map((it, iIdx) => [
          iIdx + 1,
          it.itemName,
          it.deviceType || '-',
          it.orderQuantity || it.quantity,
          it.deliveredQuantity || it.quantity,
          (it.serialNumbers || [it.serialNumber]).filter(Boolean).join(', ') || 'N/A'
        ]),
        theme: 'grid',
        headStyles: { fillColor: [249, 250, 251], textColor: [107, 114, 128], fontStyle: 'bold', fontSize: 7.5 },
        bodyStyles: { fontSize: 7.5, cellPadding: 1.5 },
        columnStyles: {
          0: { cellWidth: 8, halign: 'center' },
          1: { cellWidth: 50 },
          2: { cellWidth: 25 },
          3: { cellWidth: 18, halign: 'center' },
          4: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
          5: { cellWidth: 61 }
        },
        margin: { left: 14, right: 14 }
      });

      let finalTableY = (doc as any).lastAutoTable.finalY;

      // Notes if any
      if (grn.notes) {
        doc.setFontSize(7.5);
        doc.setFont('helvetica', 'italic');
        doc.setTextColor(107, 114, 128);
        doc.text(`Notes: ${grn.notes}`, 14, finalTableY + 4, { maxWidth: pageWidth - 28 });
        finalTableY += 7;
      }

      // Check if space exists for signatures (requires ~28mm)
      if (finalTableY + 28 > pageHeight - 15) {
        doc.addPage();
        finalTableY = 15;
      }

      // Signatures
      const receiverSig = grn.receivedBySignature || (!grn.authorisedBySignature ? grn.signatureBase64 : undefined);
      drawSignatureBlock(
        doc,
        receiverSig,
        'Received By / Signature',
        grn.receivedByName,
        14,
        finalTableY + 2,
        75
      );

      drawSignatureBlock(
        doc,
        grn.authorisedBySignature,
        'Checked By / Authorised Signature',
        grn.authorisedByName,
        115,
        finalTableY + 2,
        75
      );

      grnY = finalTableY + 36;
    });
  }

  // PART 3: LINKED DELIVERY NOTES (DN) WITH DIGITAL SIGNATURES
  if (dnList.length > 0) {
    doc.addPage();
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 58, 138);
    doc.text('PART 3: LINKED DELIVERY NOTES (DN)', 14, 18);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(107, 114, 128);
    doc.text(`Total Delivery Notes referenced in selected movements: ${dnList.length}`, 14, 23);

    let dnY = 28;

    dnList.forEach((dn, dIdx) => {
      // Check if we need a new page for next DN
      if (dnY > 220) {
        doc.addPage();
        dnY = 18;
      }

      // DN Box Header
      doc.setFillColor(243, 244, 246);
      doc.roundedRect(14, dnY, pageWidth - 28, 14, 2, 2, 'F');
      
      doc.setFontSize(10);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(17, 24, 39);
      doc.text(`DN #${dIdx + 1}: ${dn.id ? dn.id.toUpperCase() : 'N/A'}`, 18, dnY + 6);

      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(75, 85, 99);
      doc.text(`Recipient: ${dn.recipient}   |   Date: ${formatDate(dn.deliveryDate)}   |   From: ${dn.fromDepartment} -> To: ${dn.toDepartment}   |   Reg: ${dn.regNumber || 'N/A'}`, 18, dnY + 11);

      dnY += 17;

      // Items autoTable
      autoTable(doc, {
        startY: dnY,
        head: [['#', 'Item Name / Asset Details', 'Quantity', 'Status']],
        body: (dn.items || []).map((it, iIdx) => [
          iIdx + 1,
          it.itemName,
          it.quantity,
          'Delivered'
        ]),
        theme: 'grid',
        headStyles: { fillColor: [249, 250, 251], textColor: [107, 114, 128], fontStyle: 'bold', fontSize: 7.5 },
        bodyStyles: { fontSize: 7.5, cellPadding: 1.5 },
        columnStyles: {
          0: { cellWidth: 10, halign: 'center' },
          1: { cellWidth: 110 },
          2: { cellWidth: 30, halign: 'center', fontStyle: 'bold' },
          3: { cellWidth: 32, halign: 'center', textColor: [5, 150, 105], fontStyle: 'bold' }
        },
        margin: { left: 14, right: 14 }
      });

      let finalTableY = (doc as any).lastAutoTable.finalY;

      if (dn.notes) {
        doc.setFontSize(7.5);
        doc.setFont('helvetica', 'italic');
        doc.setTextColor(107, 114, 128);
        doc.text(`Notes: ${dn.notes}`, 14, finalTableY + 4, { maxWidth: pageWidth - 28 });
        finalTableY += 7;
      }

      // Check if space exists for signatures
      if (finalTableY + 28 > pageHeight - 15) {
        doc.addPage();
        finalTableY = 15;
      }

      // Signatures
      const delivererSig = dn.deliveredBySignature || (!dn.recipientSignature ? dn.signatureBase64 : undefined);
      drawSignatureBlock(
        doc,
        delivererSig,
        'Representative / Deliverer Signature',
        dn.deliveredByName,
        14,
        finalTableY + 2,
        75
      );

      drawSignatureBlock(
        doc,
        dn.recipientSignature,
        'Recipient Signature',
        dn.recipientSignedByName || dn.recipient,
        115,
        finalTableY + 2,
        75
      );

      dnY = finalTableY + 36;
    });
  }

  // Add page numbers
  const totalPages = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(156, 163, 175);
    doc.text(`Glow Petroleum - Stock Movement Audit Dossier | Page ${i} of ${totalPages}`, pageWidth / 2, pageHeight - 7, { align: 'center' });
  }

  const fileDate = format(new Date(), 'yyyy-MM-dd_HHmm');
  doc.save(`Glow_Consolidated_Stock_Dossier_${fileDate}.pdf`);
}

/**
 * 5. Export Individual GRN to PDF with Digital Signatures
 */
export function exportSingleGRNToPDF(grn: GRN) {
  const doc = new jsPDF();
  
  const logoUrl = getCompanyLogoDataUrl();
  if (logoUrl) {
    try {
      doc.addImage(logoUrl, 'JPEG', 14, 10, 50, 15);
    } catch {}
  }
  
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 58, 138); 
  doc.text('GOODS RECEIVED NOTE', 196, 20, { align: 'right' });
  
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(107, 114, 128);
  doc.text(`Reference: ${grn.id ? grn.id.toUpperCase() : 'N/A'}`, 196, 26, { align: 'right' });
  
  autoTable(doc, {
    startY: 38,
    head: [['Supplier', 'Order Number', 'Date Received', 'Department']],
    body: [[grn.supplier, grn.orderNumber || 'N/A', formatDate(grn.receivedDate), grn.department]],
    theme: 'grid',
    headStyles: { fillColor: [249, 250, 251], textColor: [107, 114, 128], fontStyle: 'bold', fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 }
  });
  
  const finalY = (doc as any).lastAutoTable.finalY;
  autoTable(doc, {
    startY: finalY + 8,
    head: [['#', 'Item Name / Description', 'Device Type', 'Order Qty', 'Delivered Qty', 'Received By', 'Checked By']],
    body: (grn.items || []).map((item, index) => [
      index + 1,
      item.itemName + ((item.serialNumbers || [item.serialNumber]).filter(Boolean).length > 0 
        ? `\nS/N: ${(item.serialNumbers || [item.serialNumber]).filter(Boolean).join(', ')}` 
        : ''),
      item.deviceType || '-',
      item.orderQuantity || item.quantity,
      item.deliveredQuantity || item.quantity,
      item.receivedBy || grn.receivedByName,
      item.checkedBy || grn.authorisedByName || '-'
    ]),
    theme: 'striped',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontStyle: 'bold', fontSize: 8.5 },
    bodyStyles: { fontSize: 8, cellPadding: 2.5 }
  });
  
  let itemsFinalY = (doc as any).lastAutoTable.finalY;

  if (grn.notes) {
    doc.setFontSize(9);
    doc.setTextColor(107, 114, 128);
    doc.text('Notes:', 14, itemsFinalY + 8);
    doc.setFontSize(8.5);
    doc.setTextColor(17, 24, 39);
    doc.text(grn.notes, 14, itemsFinalY + 13, { maxWidth: 180 });
    itemsFinalY += 15;
  }

  // Signature Block
  const sigY = Math.max(itemsFinalY + 20, 245);

  const receiverSig = grn.receivedBySignature || (!grn.authorisedBySignature ? grn.signatureBase64 : undefined);
  drawSignatureBlock(
    doc,
    receiverSig,
    'Received By / Signature',
    grn.receivedByName,
    14,
    sigY,
    75
  );

  drawSignatureBlock(
    doc,
    grn.authorisedBySignature,
    'Checked By / Signature',
    grn.authorisedByName || 'Date: ______________',
    115,
    sigY,
    75
  );
  
  doc.save(`GRN_${grn.id ? grn.id.substring(0, 8).toUpperCase() : 'DOC'}.pdf`);
}

/**
 * 6. Export Individual Delivery Note to PDF with Digital Signatures
 */
export function exportSingleDNToPDF(dn: DeliveryNote) {
  const doc = new jsPDF();
  
  const logoUrl = getCompanyLogoDataUrl();
  if (logoUrl) {
    try {
      doc.addImage(logoUrl, 'JPEG', 14, 10, 50, 15);
    } catch {}
  }
  
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 58, 138); 
  doc.text('DELIVERY NOTE', 196, 20, { align: 'right' });

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(107, 114, 128);
  doc.text(`Reference: ${dn.id ? dn.id.toUpperCase() : 'N/A'}`, 196, 26, { align: 'right' });
  
  autoTable(doc, {
    startY: 38,
    head: [['Recipient', 'Delivery Date', 'From Department', 'To Department', 'Reg / Vehicle #']],
    body: [[
      dn.recipient, 
      formatDate(dn.deliveryDate), 
      dn.fromDepartment, 
      dn.toDepartment,
      dn.regNumber || 'N/A'
    ]],
    theme: 'grid',
    headStyles: { fillColor: [249, 250, 251], textColor: [107, 114, 128], fontStyle: 'bold', fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 }
  });
  
  const finalY = (doc as any).lastAutoTable.finalY;
  autoTable(doc, {
    startY: finalY + 8,
    head: [['#', 'Item Name / Asset Details', 'Quantity', 'Status']],
    body: (dn.items || []).map((item, index) => [
      index + 1, 
      item.itemName, 
      item.quantity, 
      'Delivered'
    ]),
    theme: 'striped',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontStyle: 'bold', fontSize: 8.5 },
    bodyStyles: { fontSize: 8, cellPadding: 2.5 }
  });
  
  let itemsFinalY = (doc as any).lastAutoTable.finalY;

  if (dn.notes) {
    doc.setFontSize(9);
    doc.setTextColor(107, 114, 128);
    doc.text('Notes:', 14, itemsFinalY + 8);
    doc.setFontSize(8.5);
    doc.setTextColor(17, 24, 39);
    doc.text(dn.notes, 14, itemsFinalY + 13, { maxWidth: 180 });
    itemsFinalY += 15;
  }

  // Signature Block
  const sigY = Math.max(itemsFinalY + 20, 245);

  const delivererSig = dn.deliveredBySignature || (!dn.recipientSignature ? dn.signatureBase64 : undefined);
  drawSignatureBlock(
    doc,
    delivererSig,
    'Representative / Deliverer Signature',
    dn.deliveredByName,
    14,
    sigY,
    75
  );

  drawSignatureBlock(
    doc,
    dn.recipientSignature,
    'Recipient Signature',
    dn.recipientSignedByName || dn.recipient,
    115,
    sigY,
    75
  );
  
  doc.save(`DN_${dn.id ? dn.id.substring(0, 8).toUpperCase() : 'DOC'}.pdf`);
}

/**
 * 7. Export Individual GRN to Excel
 */
export function exportSingleGRNToExcel(grn: GRN) {
  const workbook = XLSX.utils.book_new();

  const infoRows = [
    ['Glow Petroleum - Goods Received Note'],
    [`GRN Reference: ${grn.id ? grn.id.toUpperCase() : 'N/A'}`],
    [`Supplier: ${grn.supplier}`],
    [`Order Number: ${grn.orderNumber || 'N/A'}`],
    [`Date Received: ${formatDate(grn.receivedDate)}`],
    [`Department / Region: ${grn.department}`],
    [`Received By: ${grn.receivedByName}`],
    [`Receiver Signed: ${(grn.receivedBySignature || grn.signatureBase64) ? 'YES (Digitally Signed)' : 'NO'}`],
    [`Authorised / Checked By: ${grn.authorisedByName || 'N/A'}`],
    [`Authoriser Signed: ${grn.authorisedBySignature ? 'YES (Digitally Signed)' : 'NO'}`],
    [`Notes: ${grn.notes || '-'}`],
    []
  ];

  const itemRows = (grn.items || []).map((it, idx) => ({
    '#': idx + 1,
    'Item Name': it.itemName,
    'Category': it.category || '-',
    'Device Type': it.deviceType || '-',
    'Order Qty': it.orderQuantity || it.quantity,
    'Delivered Qty': it.deliveredQuantity || it.quantity,
    'Serial Numbers': (it.serialNumbers || [it.serialNumber]).filter(Boolean).join(', ') || 'N/A',
    'Model': it.model || 'N/A',
    'Received By': it.receivedBy || grn.receivedByName,
    'Checked By': it.checkedBy || grn.authorisedByName || '-'
  }));

  const worksheet = XLSX.utils.aoa_to_sheet(infoRows);
  XLSX.utils.sheet_add_json(worksheet, itemRows, { origin: `A${infoRows.length + 1}` });

  XLSX.utils.book_append_sheet(workbook, worksheet, 'GRN Details');
  XLSX.writeFile(workbook, `GRN_${grn.id ? grn.id.substring(0, 8).toUpperCase() : 'DOC'}.xlsx`);
}

/**
 * 8. Export Individual Delivery Note to Excel
 */
export function exportSingleDNToExcel(dn: DeliveryNote) {
  const workbook = XLSX.utils.book_new();

  const infoRows = [
    ['Glow Petroleum - Delivery Note'],
    [`Delivery Note Reference: ${dn.id ? dn.id.toUpperCase() : 'N/A'}`],
    [`Recipient: ${dn.recipient}`],
    [`Delivery Date: ${formatDate(dn.deliveryDate)}`],
    [`From Department: ${dn.fromDepartment}`],
    [`To Department: ${dn.toDepartment}`],
    [`Vehicle / Reg #: ${dn.regNumber || 'N/A'}`],
    [`Delivered By: ${dn.deliveredByName}`],
    [`Deliverer Signed: ${(dn.deliveredBySignature || dn.signatureBase64) ? 'YES (Digitally Signed)' : 'NO'}`],
    [`Recipient Signed By: ${dn.recipientSignedByName || dn.recipient || 'N/A'}`],
    [`Recipient Signed: ${dn.recipientSignature ? 'YES (Digitally Signed)' : 'NO'}`],
    [`Recipient Signed Date: ${dn.recipientSignedDate ? formatDate(dn.recipientSignedDate) : '-'}`],
    [`Notes: ${dn.notes || '-'}`],
    []
  ];

  const itemRows = (dn.items || []).map((it, idx) => ({
    '#': idx + 1,
    'Item Name': it.itemName,
    'Quantity': it.quantity,
    'Status': 'Delivered'
  }));

  const worksheet = XLSX.utils.aoa_to_sheet(infoRows);
  XLSX.utils.sheet_add_json(worksheet, itemRows, { origin: `A${infoRows.length + 1}` });

  XLSX.utils.book_append_sheet(workbook, worksheet, 'Delivery Note Details');
  XLSX.writeFile(workbook, `DN_${dn.id ? dn.id.substring(0, 8).toUpperCase() : 'DOC'}.xlsx`);
}

/**
 * 9. Export Goods Received Notes Report to Excel
 */
export function exportGRNReportToExcel(
  grns: GRN[],
  filterSummary: StockExportFilterSummary
) {
  const workbook = XLSX.utils.book_new();

  const totalDeliveredQty = grns.reduce((sum, g) => {
    return sum + (g.items || []).reduce((iSum, it) => iSum + (it.deliveredQuantity || it.quantity || 0), 0);
  }, 0);

  const headerRows = [
    ['GLOW PETROLEUM - GOODS RECEIVED NOTES (GRN) REPORT'],
    [`Period: ${filterSummary.periodLabel} | Region: ${filterSummary.regionLabel || 'All Regions'} | Status: ${filterSummary.statusLabel || 'All'}`],
    [`Generated on: ${format(new Date(), 'PPpp')} | Total GRNs: ${grns.length} | Total Units Received: ${totalDeliveredQty}`],
    []
  ];

  const grnSummaryRows = grns.map((g, idx) => ({
    '#': idx + 1,
    'GRN ID': g.id ? g.id.toUpperCase() : 'N/A',
    'Date Received': formatDate(g.receivedDate),
    'Supplier': g.supplier,
    'Order Number': g.orderNumber || 'N/A',
    'Department / Region': g.department || g.deliveryRegion || '-',
    'Items Count': g.items?.length || 0,
    'Total Delivered Qty': (g.items || []).reduce((sum, it) => sum + (it.deliveredQuantity || it.quantity || 0), 0),
    'Received By': g.receivedByName,
    'Receiver Signed?': (g.receivedBySignature || g.signatureBase64) ? 'YES' : 'NO',
    'Authorised By': g.authorisedByName || 'N/A',
    'Authoriser Signed?': g.authorisedBySignature ? 'YES' : 'NO',
    'Notes': g.notes || '-'
  }));

  const wsGRN = XLSX.utils.aoa_to_sheet(headerRows);
  XLSX.utils.sheet_add_json(wsGRN, grnSummaryRows, { origin: 'A5' });
  XLSX.utils.book_append_sheet(workbook, wsGRN, 'GRN Summary');

  // Sheet 2: Items Detailed
  const itemRows: any[] = [];
  grns.forEach(g => {
    (g.items || []).forEach((it, iIdx) => {
      const serials = (it.serialNumbers || [it.serialNumber]).filter(Boolean).join(', ');
      itemRows.push({
        'GRN ID': g.id ? g.id.toUpperCase() : 'N/A',
        'Order Number': g.orderNumber || 'N/A',
        'Supplier': g.supplier,
        'Item #': iIdx + 1,
        'Item Name': it.itemName,
        'Category': it.category || '-',
        'Device Type': it.deviceType || '-',
        'Order Qty': it.orderQuantity || it.quantity || 0,
        'Delivered Qty': it.deliveredQuantity || it.quantity || 0,
        'Serial Numbers': serials || 'N/A',
        'Model': it.model || 'N/A',
        'Received By': it.receivedBy || g.receivedByName,
        'Checked By': it.checkedBy || g.authorisedByName || '-'
      });
    });
  });

  const wsItems = XLSX.utils.json_to_sheet(itemRows);
  XLSX.utils.book_append_sheet(workbook, wsItems, 'GRN Items Detail');

  const fileDate = format(new Date(), 'yyyy-MM-dd_HHmm');
  XLSX.writeFile(workbook, `Glow_GRN_Report_${fileDate}.xlsx`);
}

/**
 * 10. Export Goods Received Notes Report to PDF
 */
export function exportGRNReportToPDF(
  grns: GRN[],
  filterSummary: StockExportFilterSummary
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  const logo = getCompanyLogoDataUrl();
  if (logo) {
    try {
      doc.addImage(logo, 'JPEG', 14, 12, 45, 14);
    } catch {}
  }

  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 58, 138);
  doc.text('GOODS RECEIVED NOTES REPORT', pageWidth - 14, 18, { align: 'right' });

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(107, 114, 128);
  doc.text(`Generated: ${format(new Date(), 'MMM d, yyyy HH:mm')}`, pageWidth - 14, 24, { align: 'right' });
  doc.text(`Period: ${filterSummary.periodLabel} | Region: ${filterSummary.regionLabel || 'All'} | Status: ${filterSummary.statusLabel || 'All'}`, pageWidth - 14, 29, { align: 'right' });

  const totalDeliveredQty = grns.reduce((sum, g) => {
    return sum + (g.items || []).reduce((iSum, it) => iSum + (it.deliveredQuantity || it.quantity || 0), 0);
  }, 0);

  autoTable(doc, {
    startY: 35,
    head: [['Total GRNs', 'Total Items Delivered', 'Fully Signed', 'Pending Signatures']],
    body: [[
      `${grns.length} Documents`,
      `${totalDeliveredQty} Units`,
      `${grns.filter(g => (g.receivedBySignature || g.signatureBase64) && g.authorisedBySignature).length}`,
      `${grns.filter(g => !(g.receivedBySignature || g.signatureBase64) || !g.authorisedBySignature).length}`
    ]],
    theme: 'grid',
    headStyles: { fillColor: [243, 244, 246], textColor: [75, 85, 99], fontStyle: 'bold', fontSize: 8 },
    bodyStyles: { textColor: [17, 24, 39], fontStyle: 'bold', fontSize: 8.5, halign: 'center' },
    margin: { left: 14, right: 14 }
  });

  let currentY = (doc as any).lastAutoTable.finalY + 8;

  grns.forEach((grn, gIdx) => {
    if (currentY > 220) {
      doc.addPage();
      currentY = 18;
    }

    doc.setFillColor(243, 244, 246);
    doc.roundedRect(14, currentY, pageWidth - 28, 14, 2, 2, 'F');

    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(17, 24, 39);
    doc.text(`GRN #${gIdx + 1}: ${grn.id ? grn.id.toUpperCase() : 'N/A'}`, 18, currentY + 6);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(75, 85, 99);
    doc.text(`Supplier: ${grn.supplier}   |   Order #: ${grn.orderNumber || 'N/A'}   |   Date: ${formatDate(grn.receivedDate)}   |   Dept: ${grn.department || '-'}`, 18, currentY + 11);

    currentY += 17;

    autoTable(doc, {
      startY: currentY,
      head: [['#', 'Item Name', 'Device Type', 'Order Qty', 'Delivered Qty', 'Serial Numbers']],
      body: (grn.items || []).map((it, iIdx) => [
        iIdx + 1,
        it.itemName,
        it.deviceType || '-',
        it.orderQuantity || it.quantity,
        it.deliveredQuantity || it.quantity,
        (it.serialNumbers || [it.serialNumber]).filter(Boolean).join(', ') || 'N/A'
      ]),
      theme: 'grid',
      headStyles: { fillColor: [249, 250, 251], textColor: [107, 114, 128], fontStyle: 'bold', fontSize: 7.5 },
      bodyStyles: { fontSize: 7.5, cellPadding: 1.5 },
      columnStyles: {
        0: { cellWidth: 8, halign: 'center' },
        1: { cellWidth: 50 },
        2: { cellWidth: 25 },
        3: { cellWidth: 18, halign: 'center' },
        4: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
        5: { cellWidth: 61 }
      },
      margin: { left: 14, right: 14 }
    });

    let finalTableY = (doc as any).lastAutoTable.finalY;

    if (grn.notes) {
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'italic');
      doc.setTextColor(107, 114, 128);
      doc.text(`Notes: ${grn.notes}`, 14, finalTableY + 4, { maxWidth: pageWidth - 28 });
      finalTableY += 7;
    }

    if (finalTableY + 28 > pageHeight - 15) {
      doc.addPage();
      finalTableY = 15;
    }

    const receiverSig = grn.receivedBySignature || (!grn.authorisedBySignature ? grn.signatureBase64 : undefined);
    drawSignatureBlock(
      doc,
      receiverSig,
      'Received By / Signature',
      grn.receivedByName,
      14,
      finalTableY + 2,
      75
    );

    drawSignatureBlock(
      doc,
      grn.authorisedBySignature,
      'Checked By / Authorised Signature',
      grn.authorisedByName,
      115,
      finalTableY + 2,
      75
    );

    currentY = finalTableY + 36;
  });

  const fileDate = format(new Date(), 'yyyy-MM-dd_HHmm');
  doc.save(`Glow_GRN_Report_${fileDate}.pdf`);
}

/**
 * 11. Export Delivery Notes Report to Excel
 */
export function exportDNReportToExcel(
  dns: DeliveryNote[],
  filterSummary: StockExportFilterSummary
) {
  const workbook = XLSX.utils.book_new();

  const totalDeliveredQty = dns.reduce((sum, d) => {
    return sum + (d.items || []).reduce((iSum, it) => iSum + (it.quantity || 0), 0);
  }, 0);

  const headerRows = [
    ['GLOW PETROLEUM - DELIVERY NOTES (DN) REPORT'],
    [`Period: ${filterSummary.periodLabel} | Region: ${filterSummary.regionLabel || 'All Regions'} | Status: ${filterSummary.statusLabel || 'All'}`],
    [`Generated on: ${format(new Date(), 'PPpp')} | Total Delivery Notes: ${dns.length} | Total Units Dispatched: ${totalDeliveredQty}`],
    []
  ];

  const dnSummaryRows = dns.map((d, idx) => ({
    '#': idx + 1,
    'Delivery Note ID': d.id ? d.id.toUpperCase() : 'N/A',
    'Delivery Date': formatDate(d.deliveryDate),
    'Recipient': d.recipient,
    'From Department': d.fromDepartment,
    'To Department': d.toDepartment,
    'Vehicle / Reg #': d.regNumber || 'N/A',
    'Delivered By': d.deliveredByName,
    'Deliverer Signed?': (d.deliveredBySignature || d.signatureBase64) ? 'YES' : 'NO',
    'Recipient Signed By': d.recipientSignedByName || d.recipient || 'N/A',
    'Recipient Sign Date': d.recipientSignedDate ? formatDate(d.recipientSignedDate) : '-',
    'Recipient Signed?': d.recipientSignature ? 'YES' : 'NO',
    'Items Count': d.items?.length || 0,
    'Total Delivered Qty': (d.items || []).reduce((sum, it) => sum + (it.quantity || 0), 0),
    'Notes': d.notes || '-'
  }));

  const wsDN = XLSX.utils.aoa_to_sheet(headerRows);
  XLSX.utils.sheet_add_json(wsDN, dnSummaryRows, { origin: 'A5' });
  XLSX.utils.book_append_sheet(workbook, wsDN, 'Delivery Notes Summary');

  // Sheet 2: Items Detailed
  const itemRows: any[] = [];
  dns.forEach(d => {
    (d.items || []).forEach((it, iIdx) => {
      itemRows.push({
        'Delivery Note ID': d.id ? d.id.toUpperCase() : 'N/A',
        'Recipient': d.recipient,
        'Delivery Date': formatDate(d.deliveryDate),
        'From Department': d.fromDepartment,
        'To Department': d.toDepartment,
        'Item #': iIdx + 1,
        'Item Name': it.itemName,
        'Quantity': it.quantity,
        'Status': 'Delivered'
      });
    });
  });

  const wsItems = XLSX.utils.json_to_sheet(itemRows);
  XLSX.utils.book_append_sheet(workbook, wsItems, 'DN Items Detail');

  const fileDate = format(new Date(), 'yyyy-MM-dd_HHmm');
  XLSX.writeFile(workbook, `Glow_Delivery_Notes_Report_${fileDate}.xlsx`);
}

/**
 * 12. Export Delivery Notes Report to PDF
 */
export function exportDNReportToPDF(
  dns: DeliveryNote[],
  filterSummary: StockExportFilterSummary
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  const logo = getCompanyLogoDataUrl();
  if (logo) {
    try {
      doc.addImage(logo, 'JPEG', 14, 12, 45, 14);
    } catch {}
  }

  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 58, 138);
  doc.text('DELIVERY NOTES REPORT', pageWidth - 14, 18, { align: 'right' });

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(107, 114, 128);
  doc.text(`Generated: ${format(new Date(), 'MMM d, yyyy HH:mm')}`, pageWidth - 14, 24, { align: 'right' });
  doc.text(`Period: ${filterSummary.periodLabel} | Region: ${filterSummary.regionLabel || 'All'} | Status: ${filterSummary.statusLabel || 'All'}`, pageWidth - 14, 29, { align: 'right' });

  const totalDeliveredQty = dns.reduce((sum, d) => {
    return sum + (d.items || []).reduce((iSum, it) => iSum + (it.quantity || 0), 0);
  }, 0);

  autoTable(doc, {
    startY: 35,
    head: [['Total Delivery Notes', 'Total Units Dispatched', 'Fully Signed', 'Pending Signatures']],
    body: [[
      `${dns.length} Documents`,
      `${totalDeliveredQty} Units`,
      `${dns.filter(d => (d.deliveredBySignature || d.signatureBase64) && d.recipientSignature).length}`,
      `${dns.filter(d => !(d.deliveredBySignature || d.signatureBase64) || !d.recipientSignature).length}`
    ]],
    theme: 'grid',
    headStyles: { fillColor: [243, 244, 246], textColor: [75, 85, 99], fontStyle: 'bold', fontSize: 8 },
    bodyStyles: { textColor: [17, 24, 39], fontStyle: 'bold', fontSize: 8.5, halign: 'center' },
    margin: { left: 14, right: 14 }
  });

  let currentY = (doc as any).lastAutoTable.finalY + 8;

  dns.forEach((dn, dIdx) => {
    if (currentY > 220) {
      doc.addPage();
      currentY = 18;
    }

    doc.setFillColor(243, 244, 246);
    doc.roundedRect(14, currentY, pageWidth - 28, 14, 2, 2, 'F');

    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(17, 24, 39);
    doc.text(`DN #${dIdx + 1}: ${dn.id ? dn.id.toUpperCase() : 'N/A'}`, 18, currentY + 6);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(75, 85, 99);
    doc.text(`Recipient: ${dn.recipient}   |   Date: ${formatDate(dn.deliveryDate)}   |   From: ${dn.fromDepartment} -> To: ${dn.toDepartment}   |   Reg: ${dn.regNumber || 'N/A'}`, 18, currentY + 11);

    currentY += 17;

    autoTable(doc, {
      startY: currentY,
      head: [['#', 'Item Name / Asset Details', 'Quantity', 'Status']],
      body: (dn.items || []).map((it, iIdx) => [
        iIdx + 1,
        it.itemName,
        it.quantity,
        'Delivered'
      ]),
      theme: 'grid',
      headStyles: { fillColor: [249, 250, 251], textColor: [107, 114, 128], fontStyle: 'bold', fontSize: 7.5 },
      bodyStyles: { fontSize: 7.5, cellPadding: 1.5 },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 110 },
        2: { cellWidth: 30, halign: 'center', fontStyle: 'bold' },
        3: { cellWidth: 32, halign: 'center', textColor: [5, 150, 105], fontStyle: 'bold' }
      },
      margin: { left: 14, right: 14 }
    });

    let finalTableY = (doc as any).lastAutoTable.finalY;

    if (dn.notes) {
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'italic');
      doc.setTextColor(107, 114, 128);
      doc.text(`Notes: ${dn.notes}`, 14, finalTableY + 4, { maxWidth: pageWidth - 28 });
      finalTableY += 7;
    }

    if (finalTableY + 28 > pageHeight - 15) {
      doc.addPage();
      finalTableY = 15;
    }

    const delivererSig = dn.deliveredBySignature || (!dn.recipientSignature ? dn.signatureBase64 : undefined);
    drawSignatureBlock(
      doc,
      delivererSig,
      'Delivered By / Signature',
      dn.deliveredByName,
      14,
      finalTableY + 2,
      75
    );

    drawSignatureBlock(
      doc,
      dn.recipientSignature,
      'Recipient Signature',
      dn.recipientSignedByName || dn.recipient,
      115,
      finalTableY + 2,
      75
    );

    currentY = finalTableY + 36;
  });

  const fileDate = format(new Date(), 'yyyy-MM-dd_HHmm');
  doc.save(`Glow_Delivery_Notes_Report_${fileDate}.pdf`);
}

/**
 * 13. Export Combined GRN and DN to Excel Dossier
 */
export function exportCombinedGRNAndDNToExcel(
  grns: GRN[],
  dns: DeliveryNote[],
  filterSummary: StockExportFilterSummary
) {
  const workbook = XLSX.utils.book_new();

  // Overview Sheet
  const overviewHeaders = [
    ['GLOW PETROLEUM - CONSOLIDATED AUDIT DOSSIER (GRNs & DELIVERY NOTES)'],
    [`Period: ${filterSummary.periodLabel} | Region: ${filterSummary.regionLabel || 'All Regions'} | Status: ${filterSummary.statusLabel || 'All'}`],
    [`Generated: ${format(new Date(), 'PPpp')} | Total GRNs: ${grns.length} | Total Delivery Notes: ${dns.length}`],
    []
  ];

  // Sheet 1: GRN Summary
  const grnRows = grns.map((g, idx) => ({
    '#': idx + 1,
    'GRN ID': g.id ? g.id.toUpperCase() : 'N/A',
    'Received Date': formatDate(g.receivedDate),
    'Supplier': g.supplier,
    'Order Number': g.orderNumber || 'N/A',
    'Department / Region': g.department || g.deliveryRegion || '-',
    'Items Count': g.items?.length || 0,
    'Received By': g.receivedByName,
    'Receiver Signed?': (g.receivedBySignature || g.signatureBase64) ? 'YES' : 'NO',
    'Authorised By': g.authorisedByName || 'N/A',
    'Authoriser Signed?': g.authorisedBySignature ? 'YES' : 'NO',
    'Notes': g.notes || '-'
  }));
  const wsGRN = XLSX.utils.aoa_to_sheet(overviewHeaders);
  XLSX.utils.sheet_add_json(wsGRN, grnRows, { origin: 'A5' });
  XLSX.utils.book_append_sheet(workbook, wsGRN, 'Goods Received Notes');

  // Sheet 2: GRN Items Detail
  const grnItemsRows: any[] = [];
  grns.forEach(g => {
    (g.items || []).forEach((item, itemIdx) => {
      const serials = (item.serialNumbers || [item.serialNumber]).filter(Boolean).join(', ');
      grnItemsRows.push({
        'GRN ID': g.id ? g.id.toUpperCase() : 'N/A',
        'Order Number': g.orderNumber || 'N/A',
        'Supplier': g.supplier,
        'Item #': itemIdx + 1,
        'Item Name': item.itemName,
        'Category': item.category || '-',
        'Device Type': item.deviceType || '-',
        'Delivered Quantity': item.deliveredQuantity || item.quantity,
        'Order Quantity': item.orderQuantity || item.quantity,
        'Serial Numbers': serials || 'N/A',
        'Model': item.model || 'N/A',
        'Received By': item.receivedBy || g.receivedByName,
        'Checked By': item.checkedBy || g.authorisedByName || '-'
      });
    });
  });
  const wsGRNItems = XLSX.utils.json_to_sheet(grnItemsRows);
  XLSX.utils.book_append_sheet(workbook, wsGRNItems, 'GRN Items Detail');

  // Sheet 3: Delivery Notes Summary
  const dnRows = dns.map((d, idx) => ({
    '#': idx + 1,
    'Delivery Note ID': d.id ? d.id.toUpperCase() : 'N/A',
    'Delivery Date': formatDate(d.deliveryDate),
    'Recipient': d.recipient,
    'From Department': d.fromDepartment,
    'To Department': d.toDepartment,
    'Vehicle / Reg #': d.regNumber || 'N/A',
    'Delivered By': d.deliveredByName,
    'Deliverer Signed?': (d.deliveredBySignature || d.signatureBase64) ? 'YES' : 'NO',
    'Recipient Signed By': d.recipientSignedByName || d.recipient || 'N/A',
    'Recipient Sign Date': d.recipientSignedDate ? formatDate(d.recipientSignedDate) : '-',
    'Recipient Signed?': d.recipientSignature ? 'YES' : 'NO',
    'Total Items': d.items?.length || 0,
    'Notes': d.notes || '-'
  }));
  const wsDN = XLSX.utils.json_to_sheet(dnRows);
  XLSX.utils.book_append_sheet(workbook, wsDN, 'Delivery Notes');

  // Sheet 4: Delivery Note Items Detailed
  const dnItemsRows: any[] = [];
  dns.forEach(d => {
    (d.items || []).forEach((item, itemIdx) => {
      dnItemsRows.push({
        'Delivery Note ID': d.id ? d.id.toUpperCase() : 'N/A',
        'Recipient': d.recipient,
        'Item #': itemIdx + 1,
        'Item Name': item.itemName,
        'Quantity': item.quantity,
        'Status': 'Delivered'
      });
    });
  });
  const wsDNItems = XLSX.utils.json_to_sheet(dnItemsRows);
  XLSX.utils.book_append_sheet(workbook, wsDNItems, 'DN Items Detail');

  const fileDate = format(new Date(), 'yyyy-MM-dd_HHmm');
  XLSX.writeFile(workbook, `Glow_Consolidated_GRN_DN_Dossier_${fileDate}.xlsx`);
}

/**
 * 14. Export Combined GRN and DN to PDF Dossier
 */
export function exportCombinedGRNAndDNToPDF(
  grns: GRN[],
  dns: DeliveryNote[],
  filterSummary: StockExportFilterSummary
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Cover Page & KPI Overview
  const logo = getCompanyLogoDataUrl();
  if (logo) {
    try {
      doc.addImage(logo, 'JPEG', 14, 12, 45, 14);
    } catch {}
  }

  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 58, 138);
  doc.text('CONSOLIDATED AUDIT DOSSIER', pageWidth - 14, 18, { align: 'right' });

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(107, 114, 128);
  doc.text('Goods Received Notes & Delivery Notes with Digital Signatures', pageWidth - 14, 24, { align: 'right' });
  doc.text(`Generated: ${format(new Date(), 'MMM d, yyyy HH:mm')}`, pageWidth - 14, 29, { align: 'right' });

  autoTable(doc, {
    startY: 35,
    head: [['Report Period', 'Region Scope', 'Status Filter', 'Total GRNs', 'Total Delivery Notes']],
    body: [[
      filterSummary.periodLabel,
      filterSummary.regionLabel || 'All',
      filterSummary.statusLabel || 'All',
      `${grns.length} Documents`,
      `${dns.length} Documents`
    ]],
    theme: 'grid',
    headStyles: { fillColor: [243, 244, 246], textColor: [75, 85, 99], fontStyle: 'bold', fontSize: 8 },
    bodyStyles: { textColor: [17, 24, 39], fontStyle: 'bold', fontSize: 8.5, halign: 'center' },
    margin: { left: 14, right: 14 }
  });

  let currentY = (doc as any).lastAutoTable.finalY + 10;

  // PART 1: GOODS RECEIVED NOTES
  if (grns.length > 0) {
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 58, 138);
    doc.text('PART 1: GOODS RECEIVED NOTES (GRN)', 14, currentY);
    currentY += 6;

    grns.forEach((grn, gIdx) => {
      if (currentY > 220) {
        doc.addPage();
        currentY = 18;
      }

      doc.setFillColor(243, 244, 246);
      doc.roundedRect(14, currentY, pageWidth - 28, 14, 2, 2, 'F');

      doc.setFontSize(10);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(17, 24, 39);
      doc.text(`GRN #${gIdx + 1}: ${grn.id ? grn.id.toUpperCase() : 'N/A'}`, 18, currentY + 6);

      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(75, 85, 99);
      doc.text(`Supplier: ${grn.supplier}   |   Order #: ${grn.orderNumber || 'N/A'}   |   Date: ${formatDate(grn.receivedDate)}   |   Dept: ${grn.department || '-'}`, 18, currentY + 11);

      currentY += 17;

      autoTable(doc, {
        startY: currentY,
        head: [['#', 'Item Name', 'Device Type', 'Order Qty', 'Delivered Qty', 'Serial Numbers']],
        body: (grn.items || []).map((it, iIdx) => [
          iIdx + 1,
          it.itemName,
          it.deviceType || '-',
          it.orderQuantity || it.quantity,
          it.deliveredQuantity || it.quantity,
          (it.serialNumbers || [it.serialNumber]).filter(Boolean).join(', ') || 'N/A'
        ]),
        theme: 'grid',
        headStyles: { fillColor: [249, 250, 251], textColor: [107, 114, 128], fontStyle: 'bold', fontSize: 7.5 },
        bodyStyles: { fontSize: 7.5, cellPadding: 1.5 },
        columnStyles: {
          0: { cellWidth: 8, halign: 'center' },
          1: { cellWidth: 50 },
          2: { cellWidth: 25 },
          3: { cellWidth: 18, halign: 'center' },
          4: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
          5: { cellWidth: 61 }
        },
        margin: { left: 14, right: 14 }
      });

      let finalTableY = (doc as any).lastAutoTable.finalY;

      if (grn.notes) {
        doc.setFontSize(7.5);
        doc.setFont('helvetica', 'italic');
        doc.setTextColor(107, 114, 128);
        doc.text(`Notes: ${grn.notes}`, 14, finalTableY + 4, { maxWidth: pageWidth - 28 });
        finalTableY += 7;
      }

      if (finalTableY + 28 > pageHeight - 15) {
        doc.addPage();
        finalTableY = 15;
      }

      const receiverSig = grn.receivedBySignature || (!grn.authorisedBySignature ? grn.signatureBase64 : undefined);
      drawSignatureBlock(
        doc,
        receiverSig,
        'Received By / Signature',
        grn.receivedByName,
        14,
        finalTableY + 2,
        75
      );

      drawSignatureBlock(
        doc,
        grn.authorisedBySignature,
        'Checked By / Authorised Signature',
        grn.authorisedByName,
        115,
        finalTableY + 2,
        75
      );

      currentY = finalTableY + 36;
    });
  }

  // PART 2: DELIVERY NOTES
  if (dns.length > 0) {
    doc.addPage();
    currentY = 18;

    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 58, 138);
    doc.text('PART 2: DELIVERY NOTES (DN)', 14, currentY);
    currentY += 6;

    dns.forEach((dn, dIdx) => {
      if (currentY > 220) {
        doc.addPage();
        currentY = 18;
      }

      doc.setFillColor(243, 244, 246);
      doc.roundedRect(14, currentY, pageWidth - 28, 14, 2, 2, 'F');

      doc.setFontSize(10);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(17, 24, 39);
      doc.text(`DN #${dIdx + 1}: ${dn.id ? dn.id.toUpperCase() : 'N/A'}`, 18, currentY + 6);

      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(75, 85, 99);
      doc.text(`Recipient: ${dn.recipient}   |   Date: ${formatDate(dn.deliveryDate)}   |   From: ${dn.fromDepartment} -> To: ${dn.toDepartment}   |   Reg: ${dn.regNumber || 'N/A'}`, 18, currentY + 11);

      currentY += 17;

      autoTable(doc, {
        startY: currentY,
        head: [['#', 'Item Name / Asset Details', 'Quantity', 'Status']],
        body: (dn.items || []).map((it, iIdx) => [
          iIdx + 1,
          it.itemName,
          it.quantity,
          'Delivered'
        ]),
        theme: 'grid',
        headStyles: { fillColor: [249, 250, 251], textColor: [107, 114, 128], fontStyle: 'bold', fontSize: 7.5 },
        bodyStyles: { fontSize: 7.5, cellPadding: 1.5 },
        columnStyles: {
          0: { cellWidth: 10, halign: 'center' },
          1: { cellWidth: 110 },
          2: { cellWidth: 30, halign: 'center', fontStyle: 'bold' },
          3: { cellWidth: 32, halign: 'center', textColor: [5, 150, 105], fontStyle: 'bold' }
        },
        margin: { left: 14, right: 14 }
      });

      let finalTableY = (doc as any).lastAutoTable.finalY;

      if (dn.notes) {
        doc.setFontSize(7.5);
        doc.setFont('helvetica', 'italic');
        doc.setTextColor(107, 114, 128);
        doc.text(`Notes: ${dn.notes}`, 14, finalTableY + 4, { maxWidth: pageWidth - 28 });
        finalTableY += 7;
      }

      if (finalTableY + 28 > pageHeight - 15) {
        doc.addPage();
        finalTableY = 15;
      }

      const delivererSig = dn.deliveredBySignature || (!dn.recipientSignature ? dn.signatureBase64 : undefined);
      drawSignatureBlock(
        doc,
        delivererSig,
        'Delivered By / Signature',
        dn.deliveredByName,
        14,
        finalTableY + 2,
        75
      );

      drawSignatureBlock(
        doc,
        dn.recipientSignature,
        'Recipient Signature',
        dn.recipientSignedByName || dn.recipient,
        115,
        finalTableY + 2,
        75
      );

      currentY = finalTableY + 36;
    });
  }

  const fileDate = format(new Date(), 'yyyy-MM-dd_HHmm');
  doc.save(`Glow_Consolidated_GRN_DN_Dossier_${fileDate}.pdf`);
}
