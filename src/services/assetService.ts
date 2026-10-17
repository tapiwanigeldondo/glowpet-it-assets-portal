import { 
  collection, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  getDoc,
  setDoc,
  query, 
  onSnapshot, 
  serverTimestamp,
  getDocs,
  where,
  writeBatch
} from 'firebase/firestore';
import { db, auth } from './firebase';
import { Asset, OperationType, FirestoreErrorInfo, CustomDepartment, CustomDeviceType, AssetCategory } from '../types';
import { REGIONS, DEPARTMENTS, CATEGORY_MAP } from '../constants';

const ASSETS_COLLECTION = 'assets';

export function getCleanErrorMessage(error: any): string {
  if (!error) return 'An unknown error occurred.';
  const msg = error.message || String(error);
  try {
    const parsed = JSON.parse(msg);
    if (parsed && typeof parsed === 'object' && parsed.error) {
      return parsed.error;
    }
  } catch {
    // Not JSON
  }
  return msg;
}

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
  if (data === null || typeof data !== 'object') {
    return data;
  }

  if (data instanceof Date) {
    return data;
  }

  // If it's not a plain object and not an array, it's likely a special Firestore object 
  // (like FieldValue or Timestamp) or a custom class instance.
  if (!Array.isArray(data) && data.constructor !== Object) {
    return data;
  }

  if (Array.isArray(data)) {
    return data.map(sanitizeData);
  }

  const sanitized: any = {};
  Object.keys(data).forEach(key => {
    const value = data[key];
    if (value !== undefined && value !== null) {
      sanitized[key] = sanitizeData(value);
    }
  });
  return sanitized;
}

export const addAsset = async (asset: Omit<Asset, 'id' | 'createdAt'> & { itemsDetails?: Array<{ serialNumber: string; assetNumber: string }> }) => {
  try {
    const qty = asset.quantity && asset.quantity > 1 ? asset.quantity : 1;
    const itemsDetails = asset.itemsDetails;
    const timestamp = serverTimestamp();
    const lastChecked = new Date().toISOString().split('T')[0];

    if (qty > 1) {
      const batch = writeBatch(db);
      const singleAsset = { ...asset, quantity: 1, lastChecked, createdAt: timestamp };
      delete (singleAsset as any).itemsDetails;

      let firstId = '';
      for (let i = 0; i < qty; i++) {
        const docRef = doc(collection(db, ASSETS_COLLECTION));
        if (i === 0) firstId = docRef.id;

        const detail = itemsDetails?.[i];
        let sn = '';
        if (detail && detail.serialNumber !== undefined && detail.serialNumber !== '') {
          sn = detail.serialNumber;
        } else if (asset.serialNumber) {
          sn = qty > 1 ? `${asset.serialNumber}-${i + 1}` : asset.serialNumber;
        }

        let an = '';
        if (detail && detail.assetNumber !== undefined && detail.assetNumber !== '') {
          an = detail.assetNumber;
        } else if (asset.assetNumber) {
          an = asset.assetNumber;
        }

        batch.set(docRef, sanitizeData({
          ...singleAsset,
          serialNumber: sn,
          assetNumber: an
        }));
      }
      await batch.commit();
      return firstId;
    }

    const singleAsset = { ...asset };
    delete (singleAsset as any).itemsDetails;

    const docRef = await addDoc(collection(db, ASSETS_COLLECTION), sanitizeData({
      ...singleAsset,
      quantity: 1,
      lastChecked,
      createdAt: timestamp,
    }));
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, ASSETS_COLLECTION);
  }
};

export const updateAsset = async (id: string, asset: Partial<Asset>) => {
  try {
    const docRef = doc(db, ASSETS_COLLECTION, id);
    await updateDoc(docRef, sanitizeData({
      ...asset,
      lastChecked: new Date().toISOString().split('T')[0]
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ASSETS_COLLECTION}/${id}`);
  }
};

export const deleteAsset = async (id: string) => {
  try {
    const docRef = doc(db, ASSETS_COLLECTION, id);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${ASSETS_COLLECTION}/${id}`);
  }
};

export const deleteAssets = async (ids: string[]) => {
  try {
    // Firestore batches are limited to 500 operations
    const chunks = [];
    for (let i = 0; i < ids.length; i += 500) {
      chunks.push(ids.slice(i, i + 500));
    }

    for (const chunk of chunks) {
      const batch = writeBatch(db);
      chunk.forEach(id => {
        const docRef = doc(db, ASSETS_COLLECTION, id);
        batch.delete(docRef);
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, ASSETS_COLLECTION);
  }
};

export const bulkAddAssets = async (assets: Omit<Asset, 'id' | 'createdAt'>[]) => {
  try {
    const expandedAssets: Omit<Asset, 'id' | 'createdAt'>[] = [];
    assets.forEach(asset => {
      const qty = asset.quantity && asset.quantity > 1 ? asset.quantity : 1;
      for (let i = 0; i < qty; i++) {
        expandedAssets.push({
          ...asset,
          quantity: 1,
          serialNumber: asset.serialNumber 
            ? (qty > 1 ? `${asset.serialNumber}-${i + 1}` : asset.serialNumber) 
            : ''
        });
      }
    });

    const chunks = [];
    for (let i = 0; i < expandedAssets.length; i += 500) {
      chunks.push(expandedAssets.slice(i, i + 500));
    }

    const timestamp = serverTimestamp();
    const lastChecked = new Date().toISOString().split('T')[0];

    for (const chunk of chunks) {
      const batch = writeBatch(db);
      chunk.forEach(asset => {
        const docRef = doc(collection(db, ASSETS_COLLECTION));
        batch.set(docRef, sanitizeData({
          ...asset,
          lastChecked,
          createdAt: timestamp,
        }));
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, ASSETS_COLLECTION);
  }
};

export const subscribeToAssets = (callback: (assets: Asset[]) => void) => {
  const q = query(collection(db, ASSETS_COLLECTION));
  return onSnapshot(q, (snapshot) => {
    const assets: Asset[] = [];
    const docsToSplit: { doc: any; data: any }[] = [];

    snapshot.docs.forEach(docSnap => {
      const data = docSnap.data() as Omit<Asset, 'id'>;
      const qty = data.quantity && data.quantity > 1 ? data.quantity : 1;
      if (qty > 1) {
        docsToSplit.push({ doc: docSnap, data });
        for (let i = 0; i < qty; i++) {
          assets.push({
            id: `${docSnap.id}_qty_${i}`,
            ...data,
            quantity: 1,
            serialNumber: data.serialNumber ? (data.serialNumber.includes('-') ? data.serialNumber : `${data.serialNumber}-${i + 1}`) : ''
          } as Asset);
        }
      } else {
        assets.push({
          id: docSnap.id,
          ...data,
          quantity: 1,
        } as Asset);
      }
    });

    callback(assets);

    // Auto-split existing multi-quantity assets in Firestore into individual documents
    if (docsToSplit.length > 0) {
      (async () => {
        try {
          const batch = writeBatch(db);
          docsToSplit.forEach(({ doc: docItem, data }) => {
            const qty = data.quantity;
            batch.update(docItem.ref, { quantity: 1 });
            for (let i = 1; i < qty; i++) {
              const newRef = doc(collection(db, ASSETS_COLLECTION));
              batch.set(newRef, sanitizeData({
                ...data,
                quantity: 1,
                serialNumber: data.serialNumber ? `${data.serialNumber}-${i + 1}` : '',
                createdAt: data.createdAt || serverTimestamp(),
                lastChecked: data.lastChecked || new Date().toISOString().split('T')[0]
              }));
            }
          });
          await batch.commit();
        } catch (err) {
          console.error("Error auto-splitting multi-quantity assets:", err);
        }
      })();
    }
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, ASSETS_COLLECTION);
  });
};

export const checkDuplicateSerialNumber = async (serialNumber: string, excludeId?: string) => {
  try {
    if (!serialNumber) return false;
    const q = query(collection(db, ASSETS_COLLECTION), where('serialNumber', '==', serialNumber));
    const snapshot = await getDocs(q);
    if (excludeId) {
      return snapshot.docs.some(doc => doc.id !== excludeId);
    }
    return !snapshot.empty;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, ASSETS_COLLECTION);
    return false;
  }
};

export const checkDuplicateImeiNumber = async (imeiNumber: string, excludeId?: string) => {
  try {
    if (!imeiNumber) return false;
    const q = query(collection(db, ASSETS_COLLECTION), where('imeiNumber', '==', imeiNumber));
    const snapshot = await getDocs(q);
    if (excludeId) {
      return snapshot.docs.some(doc => doc.id !== excludeId);
    }
    return !snapshot.empty;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, ASSETS_COLLECTION);
    return false;
  }
};

const DEPARTMENTS_COLLECTION = 'departments';
const DEVICE_TYPES_COLLECTION = 'deviceTypes';

let isSeeding = false;

export const seedDepartmentsAndDeviceTypesIfNeeded = async () => {
  if (isSeeding) return;
  isSeeding = true;
  try {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      isSeeding = false;
      return;
    }

    let isAdmin = currentUser.email?.toLowerCase() === 'tapiwanigeldondo@gmail.com';
    if (!isAdmin) {
      const userDocRef = doc(db, 'users', currentUser.uid);
      const userSnap = await getDoc(userDocRef);
      if (userSnap.exists()) {
        const role = userSnap.data()?.role;
        isAdmin = role === 'Admin' || role === 'Superadmin';
      }
    }

    if (!isAdmin) {
      isSeeding = false;
      return;
    }

    const settingsRef = doc(db, 'settings', 'dropdowns');
    const settingsSnap = await getDoc(settingsRef);
    if (settingsSnap.exists() && settingsSnap.data().seeded) {
      isSeeding = false;
      return;
    }

    const deptsCollection = collection(db, DEPARTMENTS_COLLECTION);
    const deptsSnap = await getDocs(deptsCollection);
    
    const deviceTypesCollection = collection(db, DEVICE_TYPES_COLLECTION);
    const deviceTypesSnap = await getDocs(deviceTypesCollection);

    const batch = writeBatch(db);
    let needCommit = false;

    if (deptsSnap.empty) {
      const allDefaults = [...new Set([...REGIONS, ...DEPARTMENTS])];
      for (const name of allDefaults) {
        const docRef = doc(collection(db, DEPARTMENTS_COLLECTION));
        batch.set(docRef, sanitizeData({
          name,
          createdAt: serverTimestamp()
        }));
      }
      needCommit = true;
    }

    if (deviceTypesSnap.empty) {
      for (const [category, types] of Object.entries(CATEGORY_MAP)) {
        for (const name of types) {
          const docRef = doc(collection(db, DEVICE_TYPES_COLLECTION));
          batch.set(docRef, sanitizeData({
            name,
            category: category as AssetCategory,
            createdAt: serverTimestamp()
          }));
        }
      }
      needCommit = true;
    }

    if (needCommit) {
      await batch.commit();
    }

    await setDoc(settingsRef, { seeded: true });
    console.log('Dropdown options seeding completed successfully');
  } catch (error) {
    console.error('Failed to seed default dropdown options:', error);
  } finally {
    isSeeding = false;
  }
};

export const addCustomDepartment = async (name: string) => {
  try {
    const docRef = await addDoc(collection(db, DEPARTMENTS_COLLECTION), sanitizeData({
      name,
      createdAt: serverTimestamp(),
    }));
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, DEPARTMENTS_COLLECTION);
  }
};

export const subscribeToCustomDepartments = (callback: (departments: CustomDepartment[]) => void) => {
  const q = query(collection(db, DEPARTMENTS_COLLECTION));
  seedDepartmentsAndDeviceTypesIfNeeded().catch(console.error);
  return onSnapshot(q, (snapshot) => {
    const departments = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as CustomDepartment[];
    callback(departments);
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, DEPARTMENTS_COLLECTION);
  });
};

export const deleteCustomDepartment = async (id: string) => {
  try {
    const deptDocRef = doc(db, DEPARTMENTS_COLLECTION, id);
    const deptSnap = await getDoc(deptDocRef);
    if (!deptSnap.exists()) {
      throw new Error('Department not found.');
    }
    const deptName = deptSnap.data().name;

    // Check if any asset is using this department
    const assetsQuery = query(collection(db, ASSETS_COLLECTION), where('department', '==', deptName));
    const assetsSnap = await getDocs(assetsQuery);
    if (!assetsSnap.empty) {
      throw new Error(`Cannot delete department "${deptName}" because there are ${assetsSnap.size} device(s) assigned to it.`);
    }

    await deleteDoc(deptDocRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, DEPARTMENTS_COLLECTION);
    throw error;
  }
};

export const addCustomDeviceType = async (name: string, category: AssetCategory) => {
  try {
    const docRef = await addDoc(collection(db, DEVICE_TYPES_COLLECTION), sanitizeData({
      name,
      category,
      createdAt: serverTimestamp(),
    }));
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, DEVICE_TYPES_COLLECTION);
  }
};

export const subscribeToCustomDeviceTypes = (callback: (deviceTypes: CustomDeviceType[]) => void) => {
  const q = query(collection(db, DEVICE_TYPES_COLLECTION));
  seedDepartmentsAndDeviceTypesIfNeeded().catch(console.error);
  return onSnapshot(q, (snapshot) => {
    const deviceTypes = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as CustomDeviceType[];
    callback(deviceTypes);
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, DEVICE_TYPES_COLLECTION);
  });
};

export const deleteCustomDeviceType = async (id: string) => {
  try {
    const deviceTypeDocRef = doc(db, DEVICE_TYPES_COLLECTION, id);
    const deviceTypeSnap = await getDoc(deviceTypeDocRef);
    if (!deviceTypeSnap.exists()) {
      throw new Error('Device type not found.');
    }
    const typeName = deviceTypeSnap.data().name;

    // Check if any asset is using this device type
    const assetsQuery = query(collection(db, ASSETS_COLLECTION), where('deviceType', '==', typeName));
    const assetsSnap = await getDocs(assetsQuery);
    if (!assetsSnap.empty) {
      throw new Error(`Cannot delete device type "${typeName}" because there are ${assetsSnap.size} device(s) of this type.`);
    }

    await deleteDoc(deviceTypeDocRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, DEVICE_TYPES_COLLECTION);
    throw error;
  }
};
