import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import admin from 'firebase-admin';
import { getFirestore, initializeFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import fs from 'fs';

// Initialize Firebase Admin
const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
const serviceAccountPath = path.join(process.cwd(), 'service-account.json');
let firebaseConfig: any = {};
if (fs.existsSync(configPath)) {
  firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
}

let hasServiceAccount = false;

if (!admin.apps.length) {
  try {
    if (fs.existsSync(serviceAccountPath)) {
      const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
      // Only use if it looks like a real service account (not the placeholder)
      if (serviceAccount.project_id && serviceAccount.project_id !== 'YOUR_PROJECT_ID') {
        admin.initializeApp({
          credential: admin.credential.cert(serviceAccount),
          databaseURL: `https://${serviceAccount.project_id}-default-rtdb.firebaseio.com`
        });
        hasServiceAccount = true;
        console.log('[Startup] Firebase Admin initialized using service-account.json');
      } else {
        console.log('[Startup] Placeholder service-account.json detected. Direct operations handled via Client SDK.');
        admin.initializeApp({
          projectId: firebaseConfig.projectId,
        });
      }
    } else {
      admin.initializeApp({
        projectId: firebaseConfig.projectId,
      });
      console.log('[Startup] Firebase Admin initialized using project ID from config (no service account). Direct operations handled via Client SDK.');
    }
  } catch (error) {
    console.error('Error initializing Firebase Admin:', error);
    admin.initializeApp();
  }
}

const db = getFirestore(admin.apps[0], firebaseConfig.firestoreDatabaseId || '(default)');
const auth = getAuth(admin.apps[0]);

async function startServer() {
  if (hasServiceAccount) {
    try {
      console.log(`[Startup] Testing connection to database: ${db.databaseId}`);
      const testDoc = await db.collection('users').limit(1).get();
      console.log(`[Startup] Successfully reached Firestore. Found documents: ${testDoc.size}`);
    } catch (error) {
      console.warn('[Startup] Firestore admin connection test failed:', error);
    }
  } else {
    console.log('[Startup] Running in client-governed Firebase mode. Firestore security rules enforce client access.');
  }

  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Routes
  app.post('/api/admin/create-user', async (req, res) => {
    const { name, email, role, password, requesterIdToken } = req.body;

    if (!requesterIdToken) {
      return res.status(401).json({ error: 'Missing authentication token' });
    }

    if (!hasServiceAccount) {
      // In web apps without server service accounts, user creation is safely handled directly by the Client SDK
      console.log(`[API] Client SDK handling creation for user: ${email}`);
      return res.status(200).json({ success: true, clientDelegated: true });
    }

    try {
      console.log(`[API] Create user request: ${email}`);
      const decodedToken = await auth.verifyIdToken(requesterIdToken);
      const requesterUid = decodedToken.uid;

      // Verify Admin/Superadmin status in Firestore
      const requesterDoc = await db.collection('users').doc(requesterUid).get();
      const requesterRole = requesterDoc.data()?.role;
      if (!requesterDoc.exists || (requesterRole !== 'Admin' && requesterRole !== 'Superadmin')) {
        return res.status(403).json({ error: 'Permission denied. Admins only.' });
      }

      const userRecord = await auth.createUser({
        email,
        password,
        displayName: name,
        emailVerified: true
      });

      await db.collection('users').doc(userRecord.uid).set({
        name,
        email: email.toLowerCase(),
        role,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        createdBy: requesterUid
      });

      await db.collection('pre_registrations').doc(email.toLowerCase()).delete().catch(() => {});

      res.status(201).json({ success: true, uid: userRecord.uid });
    } catch (error: any) {
      console.error('[API] Create user error:', error);
      res.status(500).json({ error: error.message || 'Failed to create user' });
    }
  });

  app.delete('/api/admin/delete-user', async (req, res) => {
    const { targetUid, requesterIdToken } = req.body;

    if (!requesterIdToken || !targetUid) {
      return res.status(400).json({ error: 'Missing required parameters' });
    }

    if (!hasServiceAccount) {
      console.log(`[API] Client SDK handling deletion for UID: ${targetUid}`);
      return res.status(200).json({ success: true, clientDelegated: true });
    }

    try {
      console.log(`[API] Delete user request for UID: ${targetUid}`);
      
      // 1. Verify requester
      const decodedToken = await auth.verifyIdToken(requesterIdToken);
      const requesterUid = decodedToken.uid;
      console.log(`[API] Verified requester: ${requesterUid}`);

      // 2. Check Admin/Superadmin status
      const requesterDoc = await db.collection('users').doc(requesterUid).get();
      const requesterRole = requesterDoc.data()?.role;
      if (!requesterDoc.exists || (requesterRole !== 'Admin' && requesterRole !== 'Superadmin')) {
        console.warn(`[API] Unauthorized delete attempt by ${requesterUid}`);
        return res.status(403).json({ error: 'Permission denied. Only admins can delete users.' });
      }

      if (requesterUid === targetUid) {
        return res.status(400).json({ error: 'You cannot delete your own account.' });
      }

      // 2b. Prevent deleting Superadmin accounts
      const targetDoc = await db.collection('users').doc(targetUid).get();
      if (targetDoc.exists && targetDoc.data()?.role === 'Superadmin') {
        return res.status(400).json({ error: 'Superadmin accounts cannot be deleted.' });
      }

      // 3. Delete from Firebase Auth
      console.log(`[API] Deleting Auth account for: ${targetUid}`);
      await auth.deleteUser(targetUid);

      // 4. Delete from Firestore
      console.log(`[API] Deleting Firestore record for: ${targetUid}`);
      await db.collection('users').doc(targetUid).delete();

      console.log(`[API] Successfully deleted user: ${targetUid}`);
      res.status(200).json({ success: true });
    } catch (error: any) {
      console.error('[API] Detailed delete user error:', error);
      res.status(500).json({ error: error.message || 'Failed to delete user' });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
}

startServer();
