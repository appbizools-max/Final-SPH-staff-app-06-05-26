import React, { createContext, useContext, useState, useEffect } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { auth, db } from '../firebase';

const AuthContext = createContext({});

const HOSPITAL_ID = 'sph-main';

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [userData, setUserData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        try {
          // 1. Try fetching by UID first
          const docRef = doc(db, `users`, currentUser.uid);
          const docSnap = await getDoc(docRef);

          if (docSnap.exists()) {
            setUserData(docSnap.data());
          } else {
            let found = false;

            // A. Try querying by uid field
            const qUid = query(collection(db, 'users'), where('uid', '==', currentUser.uid));
            const querySnapshotUid = await getDocs(qUid);
            if (!querySnapshotUid.empty) {
              setUserData(querySnapshotUid.docs[0].data());
              found = true;
            }

            // B. Try email match if not found
            if (!found && currentUser.email && !currentUser.email.startsWith('dummyphone_')) {
              const emailToUse = currentUser.email.toLowerCase().trim();
              const q = query(collection(db, 'users'), where('email', '==', emailToUse));
              const querySnapshot = await getDocs(q);
              if (!querySnapshot.empty) {
                setUserData(querySnapshot.docs[0].data());
                found = true;
              } else {
                // Try case-insensitive email match in memory
                const qAll = query(collection(db, 'users'), where('role', 'in', ['staff', 'hr', 'doctor', 'receptionist']));
                const querySnapshotAll = await getDocs(qAll);
                const matchedDoc = querySnapshotAll.docs.find(d => d.data().email?.toLowerCase().trim() === emailToUse);
                if (matchedDoc) {
                  setUserData(matchedDoc.data());
                  found = true;
                }
              }
            }

            // C. Try phone number match if not found
            if (!found && currentUser.phoneNumber) {
              const cleanPhone = currentUser.phoneNumber.replace('+91', '').trim();
              const phoneNum = parseInt(cleanPhone, 10);

              let q = query(collection(db, 'users'), where('phone', '==', phoneNum));
              let querySnapshot = await getDocs(q);

              if (querySnapshot.empty) {
                q = query(collection(db, 'users'), where('phone', '==', cleanPhone));
                querySnapshot = await getDocs(q);
              }

              if (!querySnapshot.empty) {
                setUserData(querySnapshot.docs[0].data());
                found = true;
              }
            }

            // D. Try dummy phone email bypass if not found
            if (!found && currentUser.email && currentUser.email.startsWith('dummyphone_')) {
              const cleanPhone = currentUser.email.replace('dummyphone_', '').replace('@sph.com', '').trim();
              const phoneNum = parseInt(cleanPhone, 10);

              let q = query(collection(db, 'users'), where('phone', '==', phoneNum));
              let querySnapshot = await getDocs(q);

              if (querySnapshot.empty) {
                q = query(collection(db, 'users'), where('phone', '==', cleanPhone));
                querySnapshot = await getDocs(q);
              }

              if (!querySnapshot.empty) {
                setUserData(querySnapshot.docs[0].data());
                found = true;
              }
            }
          }
        } catch (error) {
          console.error("Error fetching staff data:", error);
        }
      } else {
        setUserData(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  return (
    <AuthContext.Provider value={{ user, userData, loading }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);