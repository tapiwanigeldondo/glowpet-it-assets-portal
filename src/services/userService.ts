import { 
  doc, 
  setDoc, 
  getDoc, 
  onSnapshot,
  collection,
  query,
  updateDoc,
  where,
  getDocs,
  deleteDoc
} from 'firebase/firestore';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, updateProfile, signOut } from 'firebase/auth';
import { db, auth } from './firebase';
import { UserProfile, OperationType, FirestoreErrorInfo, UserRole, PreRegisteredUser } from '../types';
import { toast } from 'react-hot-toast';
// @ts-ignore
import firebaseConfig from '../../firebase-applet-config.json';

const USERS_COLLECTION = 'users';
const PRE_REG_COLLECTION = 'pre_registrations';

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const msg = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: msg,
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
  throw new Error(msg);
}

export const createUserProfile = async (uid: string, name: string, email: string) => {
  try {
    const cleanEmail = email.toLowerCase().trim();
    const docRef = doc(db, USERS_COLLECTION, uid);
    const docSnap = await getDoc(docRef);
    
    // Default admin check - tapiwanigeldondo@gmail.com is Superadmin
    const isSuperadminEmail = cleanEmail === "tapiwanigeldondo@gmail.com";
    
    if (docSnap.exists()) {
      if (isSuperadminEmail && docSnap.data().role !== "Superadmin") {
        await updateDoc(docRef, { role: "Superadmin" });
      }
      // Also delete any dangling pre-registration for this active user
      await deletePreRegistration(cleanEmail).catch(() => {});
      return;
    }

    // If profile doesn't exist, check if there's a pre-registered user with this email
    const preRegRef = doc(db, PRE_REG_COLLECTION, cleanEmail);
    const preRegSnap = await getDoc(preRegRef);

    let preRegData = preRegSnap.exists() ? preRegSnap.data() : null;
    let foundDocRef = preRegSnap.exists() ? preRegRef : null;

    if (!preRegData) {
      // Also query by email attribute in case doc ID was case-sensitive or auto-generated
      try {
        const q = query(collection(db, PRE_REG_COLLECTION), where("email", "==", cleanEmail));
        const qSnap = await getDocs(q);
        if (!qSnap.empty) {
          preRegData = qSnap.docs[0].data();
          foundDocRef = qSnap.docs[0].ref;
        }
      } catch (err) {
        console.warn('Error querying pre_registrations by email:', err);
      }
    }

    if (preRegData) {
      // Found a pre-registered user. Activate them by creating their UserProfile in Firestore
      await setDoc(docRef, {
        name: name || preRegData.name || 'User',
        email: cleanEmail,
        role: preRegData.role || 'User',
        activatedAt: new Date().toISOString(),
        uid
      });
      console.log('User profile created and activated for:', cleanEmail);
      // Clean up pre-registration document
      if (foundDocRef) {
        await deleteDoc(foundDocRef).catch(() => {});
      }
      await deleteDoc(preRegRef).catch(() => {});
    } else if (isSuperadminEmail) {
      // Hardcoded superadmin is always allowed
      await setDoc(docRef, {
        name: name || 'Superadmin',
        email: cleanEmail,
        role: 'Superadmin',
        uid
      });
    } else {
      // Not authorized
      throw new Error('Account not authorized. Please contact your administrator.');
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${USERS_COLLECTION}/${uid}`);
    throw error; // Re-throw to handle in UI
  }
};

export const adminCreateUser = async (name: string, email: string, role: UserRole): Promise<{ status: 'created' | 'updated'; email: string }> => {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = name.trim();

  try {
    // Check if active user profile already exists
    const usersRef = collection(db, USERS_COLLECTION);
    const q = query(usersRef, where("email", "==", cleanEmail));
    const querySnapshot = await getDocs(q);
    
    if (!querySnapshot.empty) {
      throw new Error(`An active user profile with email "${cleanEmail}" already exists in the system.`);
    }

    const preRegRef = doc(db, PRE_REG_COLLECTION, cleanEmail);
    const preRegSnap = await getDoc(preRegRef);
    const isExisting = preRegSnap.exists();

    // Create or update pre-registration document using email as ID
    await setDoc(preRegRef, {
      name: cleanName || (isExisting ? (preRegSnap.data().name || 'User') : 'User'),
      email: cleanEmail,
      role,
      createdAt: isExisting ? (preRegSnap.data().createdAt || new Date().toISOString()) : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });

    return { status: isExisting ? 'updated' : 'created', email: cleanEmail };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, PRE_REG_COLLECTION);
    throw error;
  }
};

export const subscribeToPreRegistrations = (callback: (preUsers: PreRegisteredUser[]) => void) => {
  const q = query(collection(db, PRE_REG_COLLECTION));
  return onSnapshot(q, (snapshot) => {
    const list = snapshot.docs.map(doc => {
      const d = doc.data();
      return {
        id: doc.id,
        email: (d.email || doc.id).toLowerCase().trim(),
        name: d.name || 'User',
        role: d.role || 'User',
        createdAt: d.createdAt,
        updatedAt: d.updatedAt
      } as PreRegisteredUser;
    });
    callback(list);
  }, (error) => {
    console.error('Error fetching pre-registrations:', error);
  });
};

export const deletePreRegistration = async (idOrEmail: string) => {
  const clean = idOrEmail.trim().toLowerCase();
  // Delete by doc id
  await deleteDoc(doc(db, PRE_REG_COLLECTION, idOrEmail)).catch(() => {});
  if (idOrEmail !== clean) {
    await deleteDoc(doc(db, PRE_REG_COLLECTION, clean)).catch(() => {});
  }
  // Also query to make sure any doc where email matches is removed
  try {
    const q = query(collection(db, PRE_REG_COLLECTION), where("email", "==", clean));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      await deleteDoc(d.ref).catch(() => {});
    }
  } catch {}
};

export const updatePreRegistrationRole = async (email: string, role: UserRole) => {
  const cleanEmail = email.trim().toLowerCase();
  const preRegRef = doc(db, PRE_REG_COLLECTION, cleanEmail);
  await updateDoc(preRegRef, { role, updatedAt: new Date().toISOString() });
};

export const adminRegisterUserFull = async (name: string, email: string, role: UserRole, password: string): Promise<string> => {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('You must be logged in to register users.');

  const trimmedEmail = email.trim().toLowerCase();
  const trimmedName = name.trim();

  // Create an isolated secondary Firebase app to create the user in Firebase Auth without signing out the active admin
  const tempAppName = `temp-user-creator-${Date.now()}`;
  let tempApp: any = null;
  try {
    tempApp = initializeApp(firebaseConfig, tempAppName);
    const tempAuth = getAuth(tempApp);

    // 1. Create the Auth account
    const userCredential = await createUserWithEmailAndPassword(tempAuth, trimmedEmail, password);
    const newUid = userCredential.user.uid;

    if (trimmedName) {
      await updateProfile(userCredential.user, { displayName: trimmedName }).catch(() => {});
    }

    // Sign out from the temporary auth session
    await signOut(tempAuth).catch(() => {});

    // 2. Create the User Document in Firestore using the active Admin session
    const docRef = doc(db, USERS_COLLECTION, newUid);
    await setDoc(docRef, {
      name: trimmedName,
      email: trimmedEmail,
      role,
      createdAt: new Date().toISOString(),
      createdBy: currentUser.uid,
      uid: newUid
    });

    // 3. Clean up any pre-registration record for this email
    const preRegRef = doc(db, PRE_REG_COLLECTION, trimmedEmail);
    await deleteDoc(preRegRef).catch(() => {});

    return 'created';
  } catch (error: any) {
    console.error('Error in adminRegisterUserFull:', error);
    
    // Provide user-friendly errors and handle pre-existing accounts
    if (error.code === 'auth/email-already-in-use') {
      // Check if user already exists in Firestore active users
      const usersRef = collection(db, USERS_COLLECTION);
      const q = query(usersRef, where("email", "==", trimmedEmail));
      const snap = await getDocs(q).catch(() => null);
      if (snap && !snap.empty) {
        throw new Error(`A user with email "${trimmedEmail}" already has an active account in the system.`);
      } else {
        // Pre-register or update pre-registration so their permissions exist when they log in
        const result = await adminCreateUser(trimmedName, trimmedEmail, role);
        return result.status === 'updated' ? 'pre-registered-updated' : 'pre-registered';
      }
    } else if (error.code === 'auth/weak-password') {
      throw new Error('Password must be at least 6 characters long.');
    } else if (error.code === 'auth/invalid-email') {
      throw new Error('The email address is invalid.');
    } else if (error.code === 'auth/operation-not-allowed') {
      // If Email/Password auth is disabled in Firebase console, fall back to pre-registration!
      const result = await adminCreateUser(trimmedName, trimmedEmail, role);
      return result.status === 'updated' ? 'pre-registered-updated' : 'pre-registered-sso';
    }
    
    throw error;
  } finally {
    if (tempApp) {
      await deleteApp(tempApp).catch(() => {});
    }
  }
};

export const adminDeleteUserFull = async (targetUid: string): Promise<boolean> => {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('You must be logged in to delete users.');

  console.log(`[userService] Deleting user profile ${targetUid} from Firestore...`);
  // 1. Delete user from Firestore directly using Admin permissions
  await deleteUserProfile(targetUid);

  // 2. Optionally notify server if service account exists, but don't fail if it doesn't
  try {
    const idToken = await currentUser.getIdToken();
    await fetch('/api/admin/delete-user', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetUid, requesterIdToken: idToken })
    }).catch(() => {});
  } catch (e) {
    console.warn('[userService] Backend user delete skipped or not available:', e);
  }

  return true;
};

export const getUserProfile = async (uid: string) => {
  try {
    const docRef = doc(db, USERS_COLLECTION, uid);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return { uid: docSnap.id, ...docSnap.data() } as UserProfile;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${USERS_COLLECTION}/${uid}`);
    return null;
  }
};

export const subscribeToUserProfile = (uid: string, callback: (profile: UserProfile | null) => void) => {
  const docRef = doc(db, USERS_COLLECTION, uid);
  return onSnapshot(docRef, (docSnap) => {
    if (docSnap.exists()) {
      callback({ uid: docSnap.id, ...docSnap.data() } as UserProfile);
    } else {
      callback(null);
    }
  }, (error) => {
    handleFirestoreError(error, OperationType.GET, `${USERS_COLLECTION}/${uid}`);
  });
};

export const subscribeToAllUsers = (callback: (users: UserProfile[]) => void) => {
  const q = query(collection(db, USERS_COLLECTION));
  return onSnapshot(q, (snapshot) => {
    const users = snapshot.docs.map(doc => ({
      uid: doc.id,
      ...doc.data()
    })) as UserProfile[];
    callback(users);
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, USERS_COLLECTION);
  });
};

export const updateUserProfile = async (uid: string, name: string) => {
  try {
    const docRef = doc(db, USERS_COLLECTION, uid);
    await updateDoc(docRef, { name });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${USERS_COLLECTION}/${uid}`);
    throw error;
  }
};

export const updateUserRole = async (uid: string, role: UserRole) => {
  try {
    const docRef = doc(db, USERS_COLLECTION, uid);
    await updateDoc(docRef, { role });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${USERS_COLLECTION}/${uid}`);
  }
};

export const deleteUserProfile = async (uid: string) => {
  try {
    const docRef = doc(db, USERS_COLLECTION, uid);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${USERS_COLLECTION}/${uid}`);
    throw error;
  }
};

const SIGNATURES_COLLECTION = 'signatures';

export interface ESignature {
  userId: string;
  userName: string;
  userEmail: string;
  signature: string; // base64 string
  updatedAt?: string;
}

export const saveUserSignature = async (userId: string, userName: string, userEmail: string, signature: string) => {
  try {
    const docRef = doc(db, SIGNATURES_COLLECTION, userId);
    await setDoc(docRef, {
      userId,
      userName,
      userEmail,
      signature,
      updatedAt: new Date().toISOString()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SIGNATURES_COLLECTION}/${userId}`);
    throw error;
  }
};

export const getUserSignature = async (userId: string): Promise<ESignature | null> => {
  try {
    const docRef = doc(db, SIGNATURES_COLLECTION, userId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return docSnap.data() as ESignature;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${SIGNATURES_COLLECTION}/${userId}`);
    return null;
  }
};

export const deleteUserSignature = async (userId: string) => {
  try {
    const docRef = doc(db, SIGNATURES_COLLECTION, userId);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${SIGNATURES_COLLECTION}/${userId}`);
    throw error;
  }
};

export const subscribeToUserSignature = (userId: string, callback: (sig: ESignature | null) => void) => {
  const docRef = doc(db, SIGNATURES_COLLECTION, userId);
  return onSnapshot(docRef, (docSnap) => {
    if (docSnap.exists()) {
      callback(docSnap.data() as ESignature);
    } else {
      callback(null);
    }
  }, (error) => {
    handleFirestoreError(error, OperationType.GET, `${SIGNATURES_COLLECTION}/${userId}`);
  });
};

export const subscribeToAllSignatures = (callback: (sigs: ESignature[]) => void) => {
  const q = query(collection(db, SIGNATURES_COLLECTION));
  return onSnapshot(q, (snapshot) => {
    const sigs = snapshot.docs.map(doc => doc.data() as ESignature);
    callback(sigs);
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, SIGNATURES_COLLECTION);
  });
};

