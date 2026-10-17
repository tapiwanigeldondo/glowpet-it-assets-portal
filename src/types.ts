export type DeviceType = string;
export type AssetStatus = 'Working' | 'Non-working';
export type AssetCondition = 'Good' | 'Fair' | 'Bad' | 'Obsolete';
export type AssetCategory = 'Computing' | 'Printing' | 'Consumables' | 'Peripherals' | 'Storage Devices' | 'Power Devices' | 'Networking' | 'Other';
export type UserRole = 'Superadmin' | 'Admin' | 'User';

export type MovementType = 'IN' | 'OUT' | 'TRANSFER';

export interface StockMovement {
  id: string;
  itemId: string; // This will be the Asset ID
  itemName: string;
  movementType: MovementType;
  quantity: number;
  fromRegion?: string;
  fromSite?: string;
  toRegion?: string;
  toSite?: string;
  performedBy: string;
  performedByName: string;
  timestamp: any;
  documentId: string; // GRN or DN ID
  documentType: 'GRN' | 'DN';
  documentReference?: string; // Supplier for GRN, Recipient for DN
  notes?: string;
}

export interface Asset {
  id: string;
  itemName: string;
  category: AssetCategory;
  deviceType: DeviceType;
  serialNumber?: string;
  imeiNumber?: string;
  model?: string;
  quantity?: number;
  status: AssetStatus;
  condition?: AssetCondition;
  location: string;
  region: string;
  site: string;
  department?: string;
  assignedUser?: string;
  phoneNumber?: string;
  network?: string;
  description: string;
  assetNumber?: string;
  issuedAs?: 'New' | 'Preowned' | 'N/A';
  issuedDate?: string;
  oneDriveStatus?: 'Logged In' | 'Not Logged In';
  esetStatus?: 'Active' | 'Inactive';
  lastChecked?: any;
  createdAt: any;
}

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface PreRegisteredUser {
  email: string;
  name: string;
  role: UserRole;
  createdAt?: string;
  updatedAt?: string;
}

export interface CustomDepartment {
  id: string;
  name: string;
  createdAt?: any;
}

export interface CustomDeviceType {
  id: string;
  name: string;
  category: AssetCategory;
  createdAt?: any;
}

export interface GRN {
  id: string;
  supplier: string;
  orderNumber?: string;
  department: string;
  deliveryRegion?: string; // Keep for backward compatibility
  deliverySite?: string;   // Keep for backward compatibility
  receivedDate: any;
  receivedBy: string;
  receivedByName: string;
  receivedBySignature?: string;
  authorisedBy?: string;
  authorisedByName?: string;
  authorisedBySignature?: string;
  notes?: string;
  items: {
    assetId?: string;
    itemName: string;
    category: AssetCategory;
    quantity: number;
    orderQuantity: number;
    deliveredQuantity: number;
    serialNumber?: string;
    serialNumbers?: string[];
    model?: string;
    deviceType?: DeviceType;
    receivedBy?: string;
    checkedBy?: string;
  }[];
  timestamp: any;
  // Signature Fields
  signatureBase64?: string;
  signedByName?: string;
  signedByEmail?: string;
  signedAt?: string;
  // Soft Delete Fields
  deleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
  deletedByName?: string;
}

export interface DeliveryNote {
  id: string;
  recipient: string;
  fromDepartment: string;
  toDepartment: string;
  fromRegion?: string;
  fromSite?: string;
  toRegion?: string;
  toSite?: string;
  deliveryDate: any;
  deliveredBy: string;
  deliveredByName: string;
  deliveredBySignature?: string;
  recipientSignature?: string;
  recipientSignedByName?: string;
  recipientSignedDate?: string;
  regNumber?: string;
  notes?: string;
  items: {
    assetId?: string;
    itemName: string;
    quantity: number;
  }[];
  timestamp: any;
  // Signature Fields
  signatureBase64?: string;
  signedByName?: string;
  signedByEmail?: string;
  signedAt?: string;
  // Soft Delete Fields
  deleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
  deletedByName?: string;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string;
    email?: string | null;
    emailVerified?: boolean;
    isAnonymous?: boolean;
    tenantId?: string | null;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

export interface AuditLog {
  id: string;
  action: string;
  details: string;
  performedBy: string;
  performedByName: string;
  performedByEmail: string;
  timestamp: any;
  documentId?: string;
  documentType?: 'GRN' | 'DN' | 'User' | 'Asset' | 'System';
}
