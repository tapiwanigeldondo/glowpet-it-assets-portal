import { 
  collection, 
  addDoc, 
  doc, 
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query, 
  onSnapshot, 
  serverTimestamp, 
  runTransaction,
  limit,
  Timestamp,
  FieldValue,
  orderBy,
  where
} from 'firebase/firestore';
import { db, auth } from './firebase';
import { 
  GRN, 
  DeliveryNote, 
  OperationType, 
  FirestoreErrorInfo,
  Asset,
  StockMovement,
  AuditLog
} from '../types';

const GRN_COLLECTION = 'grns';
const DN_COLLECTION = 'deliveryNotes';
const ASSETS_COLLECTION = 'assets';
const MOVEMENTS_COLLECTION = 'stockMovements';

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function sanitizeData(data: any): any {
  if (data === null || typeof data !== 'object') return data;
  if (data instanceof Date || data instanceof Timestamp || data instanceof FieldValue) return data;
  if (Array.isArray(data)) return data.map(sanitizeData);
  
  const sanitized: any = {};
  Object.keys(data).forEach(key => {
    const value = data[key];
    if (value !== undefined && value !== null) {
      sanitized[key] = sanitizeData(value);
    }
  });
  return sanitized;
}

const getLocationId = (itemId: string, department: string) => {
  return `${itemId}_${department.replace(/\s+/g, '_')}`;
};

export const createGRN = async (grnData: Omit<GRN, 'id' | 'timestamp' | 'receivedBy' | 'receivedByName'>, user: { uid: string, name: string, email?: string }) => {
  try {
    const grnId = await runTransaction(db, async (transaction) => {
      const grnRef = doc(collection(db, GRN_COLLECTION));
      const grnId = grnRef.id;

      for (const item of grnData.items) {
        const serials = item.serialNumbers && item.serialNumbers.length > 0 
          ? item.serialNumbers.filter((s: string) => s.trim() !== '')
          : [item.serialNumber].filter((s: string) => s && s.trim() !== '');

        for (const sn of serials) {
          // Create New Asset for each serial number
          const assetRef = doc(collection(db, ASSETS_COLLECTION));
          transaction.set(assetRef, sanitizeData({
            itemName: item.itemName,
            category: item.category,
            deviceType: item.deviceType,
            serialNumber: sn,
            model: item.model,
            status: 'Working',
            region: '', 
            department: grnData.department,
            location: grnData.department,
            description: `Received via GRN ${grnId}`,
            quantity: 1,
            imeiNumber: '',
            assignedUser: '',
            phoneNumber: '',
            network: '',
            assetNumber: '',
            ...(item.deviceType === 'Computer' ? {
              oneDriveStatus: 'Not Logged In',
              esetStatus: 'Inactive'
            } : {}),
            createdAt: serverTimestamp(),
            lastChecked: new Date().toISOString().split('T')[0]
          }));

          // Record Movement
          const movementRef = doc(collection(db, MOVEMENTS_COLLECTION));
          transaction.set(movementRef, sanitizeData({
            itemId: assetRef.id,
            itemName: item.itemName,
            movementType: 'IN',
            quantity: 1,
            toRegion: grnData.department,
            toSite: '',
            performedBy: user.uid,
            performedByName: user.name,
            timestamp: serverTimestamp(),
            documentId: grnId,
            documentType: 'GRN',
            documentReference: grnData.orderNumber 
              ? (grnData.supplier ? `${grnData.orderNumber} - ${grnData.supplier}` : grnData.orderNumber) 
              : grnData.supplier
          }));
        }
      }

      transaction.set(grnRef, sanitizeData({
        ...grnData,
        receivedBy: user.uid,
        receivedByName: user.name,
        timestamp: serverTimestamp()
      }));

      return grnId;
    });

    if (grnId) {
      await createAuditLog(
        'Create GRN',
        `Goods Received Note was created for supplier ${grnData.supplier} with ${grnData.items.length} item types.`,
        { uid: user.uid, name: user.name, email: user.email || auth.currentUser?.email || '' },
        grnId,
        'GRN'
      );
    }
    return grnId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, GRN_COLLECTION);
  }
};

export const createDeliveryNote = async (dnData: Omit<DeliveryNote, 'id' | 'timestamp' | 'deliveredBy' | 'deliveredByName'>, user: { uid: string, name: string, email?: string }) => {
  try {
    const dnId = await runTransaction(db, async (transaction) => {
      const dnRef = doc(collection(db, DN_COLLECTION));
      const dnId = dnRef.id;

      // 1. Perform all reads first
      const assetDocs: { ref: any, data: any }[] = [];
      for (const item of dnData.items) {
        if (item.assetId) {
          const assetRef = doc(db, ASSETS_COLLECTION, item.assetId);
          const assetDoc = await transaction.get(assetRef);
          if (!assetDoc.exists()) throw new Error(`Asset ${item.assetId} not found`);
          assetDocs.push({ ref: assetRef, data: assetDoc.data() });
        } else {
          assetDocs.push({ ref: null, data: null });
        }
      }

      // 2. Perform all writes after all reads
      dnData.items.forEach((item, index) => {
        const assetInfo = assetDocs[index];
        if (item.assetId && assetInfo.ref) {
          // Update Asset Location & Assigned User
          const assetUpdates: any = {
            department: dnData.toDepartment || assetInfo.data.department,
            location: dnData.toDepartment || assetInfo.data.location,
            lastChecked: new Date().toISOString().split('T')[0]
          };
          if (dnData.recipient) {
            assetUpdates.assignedUser = dnData.recipient;
          }

          transaction.update(assetInfo.ref, assetUpdates);

          // Record Movement
          const movementRef = doc(collection(db, MOVEMENTS_COLLECTION));
          transaction.set(movementRef, sanitizeData({
            itemId: item.assetId,
            itemName: item.itemName,
            movementType: 'TRANSFER',
            quantity: item.quantity || 1,
            fromRegion: dnData.fromDepartment,
            fromSite: '',
            toRegion: dnData.toDepartment,
            toSite: '',
            performedBy: user.uid,
            performedByName: user.name,
            timestamp: serverTimestamp(),
            documentId: dnId,
            documentType: 'DN',
            documentReference: dnData.recipient
          }));
        }
      });

      transaction.set(dnRef, sanitizeData({
        ...dnData,
        deliveredBy: user.uid,
        deliveredByName: user.name,
        timestamp: serverTimestamp()
      }));

      return dnId;
    });

    if (dnId) {
      await createAuditLog(
        'Create DN',
        `Delivery Note was created for recipient ${dnData.recipient} with ${dnData.items.length} items.`,
        { uid: user.uid, name: user.name, email: user.email || auth.currentUser?.email || '' },
        dnId,
        'DN'
      );
    }
    return dnId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, DN_COLLECTION);
  }
};

export const subscribeToGRNs = (callback: (grns: GRN[]) => void) => {
  const q = query(collection(db, GRN_COLLECTION), limit(1000));
  return onSnapshot(q, (snapshot) => {
    const grns = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as GRN[];
    callback(grns);
  }, (error) => handleFirestoreError(error, OperationType.LIST, GRN_COLLECTION));
};

export const subscribeToDeletedGRNs = (callback: (grns: GRN[]) => void) => {
  const q = query(collection(db, GRN_COLLECTION), where("deleted", "==", true));
  return onSnapshot(q, (snapshot) => {
    const grns = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as GRN[];
    callback(grns);
  }, (error) => handleFirestoreError(error, OperationType.LIST, GRN_COLLECTION));
};

let hasSyncedDNs = false;

export const syncDeliveryNotesRecipientsToAssets = async () => {
  try {
    const dnsQuery = query(collection(db, DN_COLLECTION));
    const snapshot = await getDocs(dnsQuery);
    const dns = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as DeliveryNote[];

    dns.sort((a, b) => {
      const timeA = a.timestamp?.seconds ? a.timestamp.seconds * 1000 : new Date(a.deliveryDate || 0).getTime();
      const timeB = b.timestamp?.seconds ? b.timestamp.seconds * 1000 : new Date(b.deliveryDate || 0).getTime();
      return timeA - timeB;
    });

    for (const dn of dns) {
      if (dn.deleted) continue;
      if (!dn.recipient || !dn.items || dn.items.length === 0) continue;

      for (const item of dn.items) {
        if (!item.assetId) continue;
        const assetRef = doc(db, ASSETS_COLLECTION, item.assetId);
        const assetSnap = await getDoc(assetRef);
        if (assetSnap.exists()) {
          const assetData = assetSnap.data();
          const updates: any = {};

          if (dn.recipient && assetData.assignedUser !== dn.recipient) {
            updates.assignedUser = dn.recipient;
          }
          if (dn.toDepartment && assetData.department !== dn.toDepartment) {
            updates.department = dn.toDepartment;
            updates.location = dn.toDepartment;
          }

          if (Object.keys(updates).length > 0) {
            await updateDoc(assetRef, updates);
          }
        }
      }
    }
  } catch (error) {
    console.error('Error syncing delivery note recipients to assets:', error);
  }
};

export const subscribeToDeliveryNotes = (callback: (dns: DeliveryNote[]) => void) => {
  const q = query(collection(db, DN_COLLECTION), limit(1000));
  if (!hasSyncedDNs) {
    hasSyncedDNs = true;
    syncDeliveryNotesRecipientsToAssets().catch(err => console.error('Auto sync error:', err));
  }
  return onSnapshot(q, (snapshot) => {
    const dns = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as DeliveryNote[];
    callback(dns);
  }, (error) => handleFirestoreError(error, OperationType.LIST, DN_COLLECTION));
};

export const subscribeToDeletedDeliveryNotes = (callback: (dns: DeliveryNote[]) => void) => {
  const q = query(collection(db, DN_COLLECTION), where("deleted", "==", true));
  return onSnapshot(q, (snapshot) => {
    const dns = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as DeliveryNote[];
    callback(dns);
  }, (error) => handleFirestoreError(error, OperationType.LIST, DN_COLLECTION));
};

export const subscribeToStockMovements = (callback: (movements: StockMovement[]) => void) => {
  const q = query(collection(db, MOVEMENTS_COLLECTION), limit(1000));
  return onSnapshot(q, (snapshot) => {
    const movements = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as StockMovement[];
    callback(movements);
  }, (error) => handleFirestoreError(error, OperationType.LIST, MOVEMENTS_COLLECTION));
};

export const deleteStockMovement = async (movementId: string) => {
  try {
    const docRef = doc(db, MOVEMENTS_COLLECTION, movementId);
    await deleteDoc(docRef);
  } catch (error) {
    console.error(`Failed to delete stock movement ${movementId}:`, error);
  }
};

export const deleteStockMovementsForDocument = async (documentId: string, documentType?: 'GRN' | 'DN') => {
  try {
    const q = query(collection(db, MOVEMENTS_COLLECTION), where('documentId', '==', documentId));
    const snapshot = await getDocs(q);
    const deletePromises = snapshot.docs.map(docSnap => deleteDoc(docSnap.ref));
    await Promise.all(deletePromises);
  } catch (error) {
    console.error(`Failed to delete stock movements for document ${documentId}:`, error);
  }
};

export const getGRN = async (id: string): Promise<GRN | null> => {
  try {
    const docRef = doc(db, GRN_COLLECTION, id);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return { id: docSnap.id, ...docSnap.data() } as GRN;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, GRN_COLLECTION);
    return null;
  }
};

export const getDeliveryNote = async (id: string): Promise<DeliveryNote | null> => {
  try {
    const docRef = doc(db, DN_COLLECTION, id);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return { id: docSnap.id, ...docSnap.data() } as DeliveryNote;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, DN_COLLECTION);
    return null;
  }
};

export const signGRNDocument = async (grnId: string, signatureBase64: string, name: string, email: string, role?: 'receiver' | 'checker', userId?: string) => {
  try {
    const docRef = doc(db, GRN_COLLECTION, grnId);
    const updateData: any = {
      signatureBase64,
      signedByName: name,
      signedByEmail: email,
      signedAt: new Date().toISOString()
    };
    if (role === 'receiver') {
      updateData.receivedBySignature = signatureBase64;
    } else if (role === 'checker') {
      updateData.authorisedBySignature = signatureBase64;
      updateData.authorisedBy = userId || auth.currentUser?.uid || '';
      updateData.authorisedByName = name;
    } else {
      updateData.receivedBySignature = signatureBase64;
    }
    await updateDoc(docRef, updateData);

    // Add audit log
    await createAuditLog(
      role === 'checker' ? 'Sign GRN as Checker' : 'Sign GRN as Receiver',
      `Goods Received Note ${grnId} was signed by ${name} (${role || 'receiver'}).`,
      { uid: userId || auth.currentUser?.uid || 'System', name, email },
      grnId,
      'GRN'
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${GRN_COLLECTION}/${grnId}`);
  }
};

export const signDeliveryNoteDocument = async (dnId: string, signatureBase64: string, name: string, email: string, role?: 'deliverer' | 'recipient', userId?: string) => {
  try {
    const docRef = doc(db, DN_COLLECTION, dnId);
    const updateData: any = {
      signatureBase64,
      signedByName: name,
      signedByEmail: email,
      signedAt: new Date().toISOString()
    };
    if (role === 'deliverer') {
      updateData.deliveredBySignature = signatureBase64;
    } else if (role === 'recipient') {
      updateData.recipientSignature = signatureBase64;
      updateData.recipientSignedByName = name;
      updateData.recipientSignedDate = new Date().toISOString();
    } else {
      updateData.deliveredBySignature = signatureBase64;
    }
    await updateDoc(docRef, updateData);

    // Add audit log
    await createAuditLog(
      role === 'recipient' ? 'Sign DN as Recipient' : 'Sign DN as Deliverer',
      `Delivery Note ${dnId} was signed by ${name} (${role || 'deliverer'}).`,
      { uid: userId || auth.currentUser?.uid || 'System', name, email },
      dnId,
      'DN'
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${DN_COLLECTION}/${dnId}`);
  }
};

const AUDIT_LOG_COLLECTION = 'auditLogs';

export const createAuditLog = async (
  action: string,
  details: string,
  user: { uid: string; name: string; email: string },
  documentId?: string,
  documentType?: 'GRN' | 'DN' | 'User' | 'Asset' | 'System'
) => {
  try {
    const logRef = collection(db, AUDIT_LOG_COLLECTION);
    await addDoc(logRef, {
      action,
      details,
      performedBy: user.uid,
      performedByName: user.name,
      performedByEmail: user.email,
      timestamp: serverTimestamp(),
      documentId: documentId || '',
      documentType: documentType || 'System'
    });
  } catch (error) {
    console.error('Failed to write audit log: ', error);
  }
};

export const subscribeToAuditLogs = (callback: (logs: AuditLog[]) => void) => {
  const q = query(collection(db, AUDIT_LOG_COLLECTION), orderBy('timestamp', 'desc'), limit(150));
  return onSnapshot(q, (snapshot) => {
    const logs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as AuditLog[];
    callback(logs);
  }, (error) => handleFirestoreError(error, OperationType.LIST, AUDIT_LOG_COLLECTION));
};

export const softDeleteGRN = async (grnId: string, user: { uid: string; name: string; email: string }) => {
  try {
    const docRef = doc(db, GRN_COLLECTION, grnId);
    await updateDoc(docRef, {
      deleted: true,
      deletedAt: new Date().toISOString(),
      deletedBy: user.uid,
      deletedByName: user.name
    });
    // Remove associated stock movements immediately
    await deleteStockMovementsForDocument(grnId, 'GRN');
    await createAuditLog('Delete GRN', `Goods Received Note ${grnId} was moved to the Bin.`, user, grnId, 'GRN');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${GRN_COLLECTION}/${grnId}`);
  }
};

export const restoreGRN = async (grnId: string, user: { uid: string; name: string; email: string }) => {
  try {
    const docRef = doc(db, GRN_COLLECTION, grnId);
    await updateDoc(docRef, {
      deleted: false,
      deletedAt: '',
      deletedBy: '',
      deletedByName: ''
    });
    await createAuditLog('Restore GRN', `Goods Received Note ${grnId} was restored from the Bin.`, user, grnId, 'GRN');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${GRN_COLLECTION}/${grnId}`);
  }
};

export const softDeleteDeliveryNote = async (dnId: string, user: { uid: string; name: string; email: string }) => {
  try {
    const docRef = doc(db, DN_COLLECTION, dnId);
    await updateDoc(docRef, {
      deleted: true,
      deletedAt: new Date().toISOString(),
      deletedBy: user.uid,
      deletedByName: user.name
    });
    // Remove associated stock movements immediately
    await deleteStockMovementsForDocument(dnId, 'DN');
    await createAuditLog('Delete DN', `Delivery Note ${dnId} was moved to the Bin.`, user, dnId, 'DN');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${DN_COLLECTION}/${dnId}`);
  }
};

export const restoreDeliveryNote = async (dnId: string, user: { uid: string; name: string; email: string }) => {
  try {
    const docRef = doc(db, DN_COLLECTION, dnId);
    await updateDoc(docRef, {
      deleted: false,
      deletedAt: '',
      deletedBy: '',
      deletedByName: ''
    });
    await createAuditLog('Restore DN', `Delivery Note ${dnId} was restored from the Bin.`, user, dnId, 'DN');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${DN_COLLECTION}/${dnId}`);
  }
};

export const hardDeleteGRN = async (grnId: string, user: { uid: string; name: string; email: string }) => {
  try {
    const docRef = doc(db, GRN_COLLECTION, grnId);
    await deleteDoc(docRef);
    // Remove associated stock movements
    await deleteStockMovementsForDocument(grnId, 'GRN');
    await createAuditLog('Permanent Delete GRN', `Goods Received Note ${grnId} was permanently deleted from the system.`, user, grnId, 'GRN');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${GRN_COLLECTION}/${grnId}`);
  }
};

export const hardDeleteDeliveryNote = async (dnId: string, user: { uid: string; name: string; email: string }) => {
  try {
    const docRef = doc(db, DN_COLLECTION, dnId);
    await deleteDoc(docRef);
    // Remove associated stock movements
    await deleteStockMovementsForDocument(dnId, 'DN');
    await createAuditLog('Permanent Delete DN', `Delivery Note ${dnId} was permanently deleted from the system.`, user, dnId, 'DN');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${DN_COLLECTION}/${dnId}`);
  }
};

