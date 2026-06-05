import React, { useState, useEffect } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, Alert, Image, RefreshControl, Platform, Modal, TextInput as RNTextInput, Dimensions } from 'react-native';
import { Text, Surface, Button, Chip, ActivityIndicator, Portal, Dialog, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { db, storage, auth } from '../../firebase';
import { doc, getDoc, updateDoc, serverTimestamp, collection, query, where, getDocs, addDoc, increment } from 'firebase/firestore';
import { ref, uploadBytes, uploadString, getDownloadURL } from 'firebase/storage';
import { ChevronLeft, Camera, User, Phone, MapPin, Clipboard, Calendar, CheckCircle2, AlertCircle, Clock, Upload, Mail, Compass, IndianRupee, Trash2, Plus, CreditCard, Wallet, Calculator, ArrowRightLeft, Info, Banknote, X, Package } from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import { WebView } from 'react-native-webview';
import DateTimePicker from '@react-native-community/datetimepicker';
const COLORS = {
  primary: '#a8ce3a',
  secondary: '#258ec8',
  text: '#1e293b',
  muted: '#64748b',
  background: '#f8fafc',
  white: '#ffffff',
  border: '#e2e8f0',
  success: '#10b981',
  warning: '#f59e0b',
  danger: '#ef4444',
};

const PatientDetails = ({ route, navigation }) => {
  const { patientId } = route.params;
  const { userData } = useAuth();

  const [patient, setPatient] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [statusDialogVisible, setStatusDialogVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Lightbox States
  const [lightboxIndex, setLightboxIndex] = useState(-1);
  const [lightboxImages, setLightboxImages] = useState([]);
  const SCREEN_W = Dimensions.get('window').width;

  const [feeAmount, setFeeAmount] = useState(600);
  const [customAmount, setCustomAmount] = useState('600');
  const [paymentMethod, setPaymentMethod] = useState('cash'); // cash, upi, card

  // Digital Prescription Form States
  const [diagnosisNotes, setDiagnosisNotes] = useState('');
  const [medicines, setMedicines] = useState([]);
  const [followUpInterval, setFollowUpInterval] = useState('No Follow-up');
  const [followUpDate, setFollowUpDate] = useState('');
  const [medicalHistory, setMedicalHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [diagnosisMode, setDiagnosisMode] = useState('type'); // 'type' or 'draw'
  const [drawingBase64, setDrawingBase64] = useState(null);
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Package Management States
  const [packageMembership, setPackageMembership] = useState(null);
  const [checkingPackage, setCheckingPackage] = useState(false);
  const [packagePaidInput, setPackagePaidInput] = useState('');
  const [packagePaymentMethod, setPackagePaymentMethod] = useState('cash');
  
  // Add package modal states (for doctors)
  const [addPackageModalVisible, setAddPackageModalVisible] = useState(false);
  const [newPkgName, setNewPkgName] = useState('Standard Homeopathy Package');
  const [newPkgTotal, setNewPkgTotal] = useState('');
  const [newPkgPaid, setNewPkgPaid] = useState('0');
  const [newPkgStartDate, setNewPkgStartDate] = useState(new Date());
  const [newPkgEndDate, setNewPkgEndDate] = useState(new Date(new Date().setMonth(new Date().getMonth() + 3)));
  const [showNewPkgStartPicker, setShowNewPkgStartPicker] = useState(false);
  const [showNewPkgEndPicker, setShowNewPkgEndPicker] = useState(false);

  // Medicine Fee
  const [medicineFeeRequested, setMedicineFeeRequested] = useState('');
  const [medicineFeeMethod, setMedicineFeeMethod] = useState('cash'); // cash, phonepe, card, split
  const [showMedDiscountModal, setShowMedDiscountModal] = useState(false);
  const [medDiscountReqAmount, setMedDiscountReqAmount] = useState('');
  const [medDiscountNote, setMedDiscountNote] = useState('');
  const [splitMethod1, setSplitMethod1] = useState('cash');
  const [splitAmount1, setSplitAmount1] = useState('');
  const [splitMethod2, setSplitMethod2] = useState('phonepe');
  const [splitAmount2, setSplitAmount2] = useState('');
  useEffect(() => {
    const fetchGlobalAndDoctorSettings = async () => {
      try {
        let activeFee = 600;
        
        // 1. Check if patient has a doctor selected
        const docName = patient?.doctor || '';
        if (docName) {
          const cleanDocName = docName.replace('Dr. ', '').trim();
          const docWithPrefix = docName.startsWith('Dr. ') ? docName : `Dr. ${docName}`;
          
          const q = query(
            collection(db, 'users'),
            where('role', '==', 'doctor'),
            where('name', 'in', [docWithPrefix, cleanDocName, docName])
          );
          const snap = await getDocs(q);
          if (!snap.empty) {
            const docData = snap.docs[0].data();
            if (docData.consultationFee !== undefined && docData.consultationFee !== null) {
              activeFee = Number(docData.consultationFee);
              setFeeAmount(activeFee);
              if (!patient?.paymentAmount) {
                setCustomAmount(String(activeFee));
              }
              return;
            }
          }
        }
        
        // 2. Fallback to global setting
        const settingsRef = doc(db, 'settings', 'global');
        const settingsSnap = await getDoc(settingsRef);
        if (settingsSnap.exists() && settingsSnap.data().consultationFee) {
          activeFee = Number(settingsSnap.data().consultationFee);
        }
        
        setFeeAmount(activeFee);
        if (!patient?.paymentAmount) {
          setCustomAmount(String(activeFee));
        }
      } catch (e) {
        console.error("Error loading settings:", e);
      }
    };
    fetchGlobalAndDoctorSettings();
  }, [patient?.paymentAmount, patient?.doctor]);

  const handleMarkPaymentStatus = async (status) => {
    setLoading(true);
    try {
      const collectionName = patient?._type === 'online' ? 'appointments' : 'patients';
      const docRef = doc(db, collectionName, patientId);
      const amount = feeAmount;

      const updateData = {
        paymentStatus: status,
        updatedAt: serverTimestamp()
      };

      if (status === 'paid') {
        updateData.paymentAmount = amount;
        updateData.paymentMethod = paymentMethod;
        updateData.paymentCollectedAt = new Date().toISOString();

        // 1. Log consultation payment to transactions collection
        await addDoc(collection(db, 'transactions'), {
          type: 'consultation',
          patientId: patientId,
          patientName: patient?.fullName || 'Online Patient',
          amount: amount,
          method: paymentMethod,
          branchId: patient?.branchId || userData?.branchId || 'Unknown',
          branchName: patient?.branchName || userData?.branchName || 'Unknown',
          recordedBy: userData?.name || 'Staff',
          timestamp: serverTimestamp()
        });

        // 2. Award reward points ONLY if appointment is from Patient App (online booking)
        if (patient?._type === 'online') {
          const pointsEarned = Math.floor(amount / 100) * 2;
          if (pointsEarned > 0) {
            const cleanPhone = (patient.phone || '').replace(/\D/g, '').slice(-10);
            let patientUid = patient.patientId || null;
            let patientDocRef = null;

            if (patientUid && patientUid !== 'WALKIN_USER') {
              patientDocRef = doc(db, 'patients', patientUid);
            } else if (cleanPhone) {
              const qPatients = query(collection(db, 'patients'), where('phone', '==', cleanPhone));
              const snapPatients = await getDocs(qPatients);
              if (!snapPatients.empty) {
                patientDocRef = doc(db, 'patients', snapPatients.docs[0].id);
                patientUid = snapPatients.docs[0].id;
              }
            }

            const patientNameVal = patient.fullName || 'Patient';

            if (patientDocRef) {
              await updateDoc(patientDocRef, {
                rewardPoints: increment(pointsEarned)
              });
            } else {
              // Create profile document if not exists
              const newPatientRef = await addDoc(collection(db, 'patients'), {
                fullName: patientNameVal,
                phone: cleanPhone,
                rewardPoints: pointsEarned,
                createdAt: new Date().toISOString()
              });
              patientUid = newPatientRef.id;
            }

            // Generate coupon code
            const randomHex = Math.random().toString(36).substring(2, 8).toUpperCase();
            const generatedCouponCode = `SPH-${randomHex}`;
            const expiryDate = new Date();
            expiryDate.setMonth(expiryDate.getMonth() + 3);
            const expiryDateStr = expiryDate.toISOString().split('T')[0];

            await addDoc(collection(db, 'coupons'), {
              code: generatedCouponCode,
              userId: patientUid,
              patientName: patientNameVal,
              patientPhone: cleanPhone,
              pointsValue: pointsEarned,
              discountAmount: pointsEarned,
              status: 'active',
              createdAt: serverTimestamp(),
              expiryDate: expiryDate,
              expiryDateStr: expiryDateStr
            });

            // Log points transaction
            await addDoc(collection(db, 'reward_points_transactions'), {
              userId: patientUid,
              patientName: patientNameVal,
              type: 'earn',
              points: pointsEarned,
              description: `Earned ${pointsEarned} points for consultation fee payment of Dr. ${patient.doctor || 'Doctor'} (Paid at Reception)`,
              createdAt: serverTimestamp()
            });
          }
        }
      } else {
        updateData.paymentAmount = 0;
        updateData.paymentMethod = '';
        updateData.paymentCollectedAt = null;
      }

      await updateDoc(docRef, updateData);
      Alert.alert('Success', `Payment marked as ${status === 'paid' ? 'PAID' : 'UNPAID'}`);
      fetchPatientDetails();
    } catch (error) {
      console.error('Error updating payment status:', error);
      Alert.alert('Error', 'Failed to update payment status');
      setLoading(false);
    }
  };

  // (Removed Doctor request amount edit since consultation fee is fully handled by reception)

  const handleCollectMedicineFee = async () => {
    setLoading(true);
    try {
      const collectionName = patient?._type === 'online' ? 'appointments' : 'patients';
      const docRef = doc(db, collectionName, patientId);

      const amt = parseFloat(medicineFeeRequested) || 0;
      if (amt <= 0) {
        Alert.alert("Error", "No medicine fee requested.");
        setLoading(false);
        return;
      }

      let split1Amt = 0;
      let split2Amt = 0;

      if (medicineFeeMethod === 'split') {
        split1Amt = parseFloat(splitAmount1) || 0;
        split2Amt = parseFloat(splitAmount2) || 0;
        if (split1Amt + split2Amt > amt) {
          Alert.alert("Error", `Split amounts (₹${split1Amt + split2Amt}) cannot exceed the requested amount (₹${amt}).`);
          setLoading(false);
          return;
        }
      }

      const updateData = {
        medicineFeeStatus: 'paid',
        medicineFeeMethod: medicineFeeMethod,
        medicineFeeCollectedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };

      if (medicineFeeMethod === 'split') {
        updateData.medicineFeeSplitDetails = {
          [splitMethod1]: (updateData.medicineFeeSplitDetails?.[splitMethod1] || 0) + split1Amt,
          [splitMethod2]: (updateData.medicineFeeSplitDetails?.[splitMethod2] || 0) + split2Amt
        };
      }

      await updateDoc(docRef, updateData);

      // Log to transactions
      if (medicineFeeMethod === 'split') {
        if (split1Amt > 0) {
          await addDoc(collection(db, 'transactions'), {
            type: 'medicine', patientId, patientName: patient?.fullName || 'Online Patient',
            amount: split1Amt, method: splitMethod1,
            branchId: patient?.branchId || userData?.branchId || 'Unknown',
            branchName: patient?.branchName || userData?.branchName || 'Unknown',
            recordedBy: userData?.name || 'Staff', timestamp: serverTimestamp()
          });
        }
        if (split2Amt > 0) {
          await addDoc(collection(db, 'transactions'), {
            type: 'medicine', patientId, patientName: patient?.fullName || 'Online Patient',
            amount: split2Amt, method: splitMethod2,
            branchId: patient?.branchId || userData?.branchId || 'Unknown',
            branchName: patient?.branchName || userData?.branchName || 'Unknown',
            recordedBy: userData?.name || 'Staff', timestamp: serverTimestamp()
          });
        }
      } else {
        await addDoc(collection(db, 'transactions'), {
          type: 'medicine',
          patientId: patientId,
          patientName: patient?.fullName || 'Online Patient',
          amount: amt,
          method: medicineFeeMethod,
          branchId: patient?.branchId || userData?.branchId || 'Unknown',
          branchName: patient?.branchName || userData?.branchName || 'Unknown',
          recordedBy: userData?.name || 'Staff',
          timestamp: serverTimestamp()
        });
      }

      Alert.alert('Success', 'Medicine fee collected and logged!');
      fetchPatientDetails();
    } catch (e) {
      console.error(e);
      Alert.alert('Error', 'Failed to collect medicine fee.');
      setLoading(false);
    }
  };

  const onRefresh = React.useCallback(async () => {
    setRefreshing(true);
    await fetchPatientDetails();
    setRefreshing(false);
  }, [patientId]);

  const fetchMedicalHistory = async (phone, currentDocId) => {
    if (!phone) return;
    setHistoryLoading(true);
    try {
      const history = [];
      const cleanPhone = phone.replace(/\D/g, '').slice(-10);

      // 1. Query 'patients' by exact phone
      const qPatients = query(
        collection(db, 'patients'),
        where('phone', '==', phone),
        where('status', '==', 'completed')
      );
      const snapPatients = await getDocs(qPatients);
      snapPatients.forEach(docSnap => {
        if (docSnap.id !== currentDocId) {
          history.push({ id: docSnap.id, _collection: 'patients', ...docSnap.data() });
        }
      });

      // 2. Query 'appointments' by exact phone
      const qAppts = query(
        collection(db, 'appointments'),
        where('phone', '==', phone),
        where('status', '==', 'completed')
      );
      const snapAppts = await getDocs(qAppts);
      snapAppts.forEach(docSnap => {
        if (docSnap.id !== currentDocId && !history.some(h => h.id === docSnap.id)) {
          history.push({ id: docSnap.id, _collection: 'appointments', ...docSnap.data() });
        }
      });

      // 3. Optional cleaned phone query to match formatted / unformatted clinic records
      if (cleanPhone && cleanPhone !== phone) {
        const qPatientsClean = query(
          collection(db, 'patients'),
          where('phone', '==', cleanPhone),
          where('status', '==', 'completed')
        );
        const snapPatientsClean = await getDocs(qPatientsClean);
        snapPatientsClean.forEach(docSnap => {
          if (docSnap.id !== currentDocId && !history.some(h => h.id === docSnap.id)) {
            history.push({ id: docSnap.id, _collection: 'patients', ...docSnap.data() });
          }
        });

        const qApptsClean = query(
          collection(db, 'appointments'),
          where('phone', '==', cleanPhone),
          where('status', '==', 'completed')
        );
        const snapApptsClean = await getDocs(qApptsClean);
        snapApptsClean.forEach(docSnap => {
          if (docSnap.id !== currentDocId && !history.some(h => h.id === docSnap.id)) {
            history.push({ id: docSnap.id, _collection: 'appointments', ...docSnap.data() });
          }
        });
      }

      const sortedHistory = history.sort((a, b) => {
        const timeA = (a.completedAt && typeof a.completedAt.toDate === 'function') ? a.completedAt.toDate() : (a.updatedAt ? new Date(a.updatedAt) : 0);
        const timeB = (b.completedAt && typeof b.completedAt.toDate === 'function') ? b.completedAt.toDate() : (b.updatedAt ? new Date(b.updatedAt) : 0);
        return timeB - timeA;
      });
      setMedicalHistory(sortedHistory);
    } catch (e) {
      console.error("Error fetching medical history:", e);
    } finally {
      setHistoryLoading(false);
    }
  };

  const fetchPatientDetails = async () => {
    setLoading(true);
    try {
      let data = null;
      let docSnap = null;
      let matchedType = 'walkin';

      // 1. Try 'patients' first
      const patientRef = doc(db, 'patients', patientId);
      const patientSnap = await getDoc(patientRef);
      if (patientSnap.exists()) {
        docSnap = patientSnap;
        data = patientSnap.data();
        matchedType = 'walkin';
      } else {
        // 2. Try 'appointments' (online bookings) next
        const apptRef = doc(db, 'appointments', patientId);
        const apptSnap = await getDoc(apptRef);
        if (apptSnap.exists()) {
          docSnap = apptSnap;
          const apptData = apptSnap.data();

          let formattedDate = apptData.dateString || apptData.date || 'No Date';
          if (formattedDate.includes('-')) {
            const parts = formattedDate.split('-');
            if (parts.length === 3) {
              formattedDate = `${parts[2]}/${parts[1]}/${parts[0]}`;
            }
          }

          data = {
            id: apptSnap.id,
            _type: 'online',
            fullName: apptData.patientName || 'Online Patient',
            regId: 'ONLINE',
            phone: apptData.phone || 'N/A',
            email: apptData.email || '',
            appointmentDate: formattedDate,
            appointmentTime: apptData.timeSlot || 'N/A',
            doctor: apptData.doctorName ? (apptData.doctorName.startsWith('Dr.') ? apptData.doctorName : `Dr. ${apptData.doctorName}`) : 'General Doctor',
            status: apptData.status === 'pending' ? 'waiting' : (apptData.status || 'waiting'),
            createdAt: apptData.createdAt,
            complaint: apptData.subject || 'General Consultation',
            ...apptData
          };
          matchedType = 'online';
        }
      }

      if (data) {
        const isBranchMatch = () => {
          if (!userData?.branchId) return true;
          
          const normalizeBranch = (branch) => {
            if (!branch) return '';
            const str = branch.toLowerCase().trim();
            if (str.includes('kphb')) return 'kphb';
            if (str.includes('chnr') || str.includes('chandanagar') || str.includes('chandnagar')) return 'chnr';
            if (str.includes('dsnr') || str.includes('dilsukhnagar') || str.includes('dilshuknagar')) return 'dsnr';
            if (str.includes('nallagandla')) return 'nallagandla';
            return str.replace(/\s*branch\s*/i, '').trim();
          };

          const normVal = normalizeBranch(data.branchId);
          const normName = normalizeBranch(data.branchName);
          const normUserId = normalizeBranch(userData.branchId);
          const normUserName = normalizeBranch(userData.branchName);
          
          return normVal === normUserId || normVal === normUserName || 
                 normName === normUserId || normName === normUserName ||
                 data.branchId === userData.branchId || data.branchId === userData.branchName ||
                 data.branchName === userData.branchName || data.branchName === userData.branchId;
        };

        // Branch Isolation verification (For receptionist/staff only; allow doctor to bypass branch restrictions!)
        if (userData?.role !== 'doctor' && data.branchId && !isBranchMatch()) {
          Alert.alert('Access Denied', 'This patient belongs to another branch.');
          navigation.goBack();
          return;
        }

        if (data.paymentAmount) {
          setCustomAmount(String(data.paymentAmount));
        }
        if (data.paymentMethod) {
          setPaymentMethod(data.paymentMethod);
        }

        // Populate Digital Prescription States if present
        if (data.diagnosisNotes) setDiagnosisNotes(data.diagnosisNotes);
        if (data.medicines) setMedicines(data.medicines);
        if (data.followUpInterval) setFollowUpInterval(data.followUpInterval);
        if (data.followUpDate) setFollowUpDate(data.followUpDate);
        if (data.medicineFeeRequested) setMedicineFeeRequested(String(data.medicineFeeRequested));
        if (data.medicineFeeMethod) setMedicineFeeMethod(data.medicineFeeMethod);

        setPatient({ id: docSnap.id, _type: matchedType, ...data });

        // Fetch other completed visits for Medical History
        if (data.phone) {
          fetchMedicalHistory(data.phone, docSnap.id);
          fetchPackageMembership(data.phone);
        }
      } else {
        Alert.alert('Error', 'Patient not found');
        navigation.goBack();
      }
    } catch (error) {
      console.error('Error fetching patient:', error);
      Alert.alert('Error', 'Failed to load patient details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPatientDetails();
  }, [patientId]);

  const fetchPackageMembership = async (phone) => {
    if (!phone) return;
    setCheckingPackage(true);
    try {
      const q = query(
        collection(db, 'package_members'),
        where('patientMobile', '==', phone)
      );
      const snapshot = await getDocs(q);
      if (!snapshot.empty) {
        let matched = null;
        snapshot.forEach(docSnap => {
          const data = docSnap.data();
          const today = new Date().toISOString().split('T')[0];
          if (today >= data.startDate && today <= data.endDate) {
            matched = { id: docSnap.id, ...data };
          }
        });
        if (!matched) {
          const docs = [];
          snapshot.forEach(docSnap => docs.push({ id: docSnap.id, ...docSnap.data() }));
          matched = docs[0];
        }
        setPackageMembership(matched);
      } else {
        setPackageMembership(null);
      }
    } catch (e) {
      console.error("Error checking package: ", e);
    } finally {
      setCheckingPackage(false);
    }
  };

  const handleCollectPackagePayment = async () => {
    const amt = parseFloat(packagePaidInput) || 0;
    if (amt <= 0) {
      Alert.alert('Error', 'Please enter a valid amount to pay.');
      return;
    }
    if (!packageMembership) return;

    setLoading(true);
    try {
      const newPaid = (parseFloat(packageMembership.paidAmount) || 0) + amt;
      const newBalance = (parseFloat(packageMembership.totalAmount) || 0) - newPaid;

      if (newPaid > parseFloat(packageMembership.totalAmount)) {
        Alert.alert('Error', 'Total amount paid cannot exceed total package amount.');
        setLoading(false);
        return;
      }

      const pkgRef = doc(db, 'package_members', packageMembership.id);
      await updateDoc(pkgRef, {
        paidAmount: newPaid,
        balanceAmount: newBalance,
        updatedAt: serverTimestamp()
      });

      // Log transaction
      await addDoc(collection(db, 'transactions'), {
        type: 'package_payment',
        patientId: patientId,
        patientName: patient?.fullName || 'Package Patient',
        amount: amt,
        method: packagePaymentMethod,
        branchId: patient?.branchId || userData?.branchId || 'Unknown',
        branchName: patient?.branchName || userData?.branchName || 'Unknown',
        recordedBy: userData?.name || 'Staff',
        timestamp: serverTimestamp()
      });

      Alert.alert('Success', `Recorded payment of ₹${amt}`);
      setPackagePaidInput('');
      fetchPackageMembership(patient.phone);
    } catch (e) {
      console.error(e);
      Alert.alert('Error', 'Failed to record package payment.');
    } finally {
      setLoading(false);
    }
  };

  const handleDoctorEditPackage = async () => {
    Alert.prompt(
      'Edit Package Total Amount',
      `Current Total: ₹${packageMembership.totalAmount}. Enter new total package amount:`,
      async (text) => {
        const newTotal = parseFloat(text);
        if (isNaN(newTotal) || newTotal <= 0) {
          Alert.alert('Error', 'Please enter a valid amount.');
          return;
        }
        if (newTotal < parseFloat(packageMembership.paidAmount)) {
          Alert.alert('Error', 'New total cannot be less than already paid amount.');
          return;
        }
        setLoading(true);
        try {
          const newBalance = newTotal - (parseFloat(packageMembership.paidAmount) || 0);
          const pkgRef = doc(db, 'package_members', packageMembership.id);
          await updateDoc(pkgRef, {
            totalAmount: newTotal,
            balanceAmount: newBalance,
            updatedAt: serverTimestamp()
          });
          Alert.alert('Success', 'Package updated successfully.');
          fetchPackageMembership(patient.phone);
        } catch (e) {
          console.error(e);
          Alert.alert('Error', 'Failed to update package total.');
        } finally {
          setLoading(false);
        }
      },
      'plain-text',
      String(packageMembership.totalAmount)
    );
  };

  const handleCreatePackageFromDetails = async () => {
    const total = parseFloat(newPkgTotal) || 0;
    const paid = parseFloat(newPkgPaid) || 0;
    const balance = total - paid;

    if (total <= 0) {
      Alert.alert('Error', 'Total amount must be greater than 0.');
      return;
    }
    if (paid > total) {
      Alert.alert('Error', 'Paid amount cannot exceed total package amount.');
      return;
    }

    setLoading(true);
    try {
      await addDoc(collection(db, 'package_members'), {
        patientId: patientId,
        patientName: patient?.fullName || 'Package Patient',
        patientMobile: patient?.phone || '',
        packageName: newPkgName.trim(),
        totalAmount: total,
        paidAmount: paid,
        balanceAmount: balance,
        startDate: newPkgStartDate.toISOString().split('T')[0],
        endDate: newPkgEndDate.toISOString().split('T')[0],
        status: 'active',
        branchId: patient?.branchId || userData?.branchId || 'Unknown',
        branchName: patient?.branchName || userData?.branchName || 'Unknown',
        createdAt: serverTimestamp(),
        createdBy: auth.currentUser?.uid || 'doctor',
        createdByName: userData?.name || 'Doctor'
      });

      // Log transaction if paid > 0
      if (paid > 0) {
        await addDoc(collection(db, 'transactions'), {
          type: 'package_payment',
          patientId: patientId,
          patientName: patient?.fullName || 'Package Patient',
          amount: paid,
          method: 'cash',
          branchId: patient?.branchId || userData?.branchId || 'Unknown',
          branchName: patient?.branchName || userData?.branchName || 'Unknown',
          recordedBy: userData?.name || 'Staff',
          timestamp: serverTimestamp()
        });
      }

      setAddPackageModalVisible(false);
      Alert.alert('Success', 'Patient registered in package successfully!');
      fetchPackageMembership(patient.phone);
    } catch (e) {
      console.error(e);
      Alert.alert('Error', 'Failed to save package membership.');
    } finally {
      setLoading(false);
    }
  };

  const isPackageActive = (startDateStr, endDateStr) => {
    if (!startDateStr || !endDateStr) return false;
    const today = new Date().toISOString().split('T')[0];
    return today >= startDateStr && today <= endDateStr;
  };

  const updateStatus = async (newStatus) => {
    setStatusDialogVisible(false);
    setLoading(true);
    try {
      const collectionName = patient?._type === 'online' ? 'appointments' : 'patients';
      const docRef = doc(db, collectionName, patientId);
      
      const updateData = {
        status: newStatus,
        updatedAt: serverTimestamp()
      };

      if (newStatus === 'completed') {
        updateData.completedAt = serverTimestamp();
      }

      await updateDoc(docRef, updateData);

      Alert.alert('Success', `Status updated to ${newStatus.toUpperCase()}`);
      fetchPatientDetails();
    } catch (error) {
      console.error('Error updating status:', error);
      Alert.alert('Error', 'Failed to update patient status');
      setLoading(false);
    }
  };

  const handleRequestMedicineDiscount = async () => {
    if (!medDiscountReqAmount || !medDiscountNote) {
      Alert.alert('Error', 'Please enter requested amount and reason.');
      return;
    }
    setLoading(true);
    try {
      const collectionName = patient?._type === 'online' ? 'appointments' : 'patients';
      const docRef = doc(db, collectionName, patientId);
      
      await updateDoc(docRef, {
        medicineDiscountStatus: 'pending',
        medicineDiscountOriginal: patient.medicineFeeRequested,
        medicineDiscountRequested: parseFloat(medDiscountReqAmount),
        medicineDiscountNote: medDiscountNote,
        updatedAt: serverTimestamp()
      });
      
      Alert.alert('Success', 'Discount request sent to HR.');
      setShowMedDiscountModal(false);
      fetchPatientDetails();
    } catch (error) {
      console.error('Error requesting medicine discount:', error);
      Alert.alert('Error', 'Failed to request discount.');
      setLoading(false);
    }
  };


  const uploadPrescription = async () => {
    // Request permission
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission Denied', 'Camera permission is required to snap the prescription.');
      return;
    }

    let result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      quality: 0.7,
      base64: true,
    });

    if (result.canceled) return;

    setUploading(true);
    try {
      const imageUri = result.assets[0].uri;
      const blob = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.onload = function() { resolve(xhr.response); };
        xhr.onerror = function(e) { reject(new TypeError('Network request failed')); };
        xhr.responseType = 'blob';
        xhr.open('GET', imageUri, true);
        xhr.send(null);
      });
      
      const fileRef = ref(storage, `prescriptions/${patientId}_${Date.now()}.jpg`);
      await uploadBytes(fileRef, blob);
      const downloadUrl = await getDownloadURL(fileRef);

      const currentUrls = patient?.prescriptionUrls || (patient?.prescriptionUrl ? [patient.prescriptionUrl] : []);
      const newUrls = [...currentUrls, downloadUrl];

      const collectionName = patient?._type === 'online' ? 'appointments' : 'patients';
      const docRef = doc(db, collectionName, patientId);
      await updateDoc(docRef, {
        prescriptionUrls: newUrls,
        prescriptionUrl: newUrls.length > 0 ? newUrls[0] : null,
        updatedAt: serverTimestamp()
      });

      Alert.alert('Success', 'Prescription photo uploaded successfully.');
      fetchPatientDetails();
    } catch (error) {
      console.error('Error uploading prescription:', error);
      Alert.alert('Error', 'Failed to upload prescription');
    } finally {
      setUploading(false);
    }
  };

  const removePrescription = async (indexToRemove) => {
    Alert.alert("Remove Photo", "Are you sure you want to remove this prescription photo?", [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: async () => {
        setUploading(true);
        try {
          const currentUrls = patient?.prescriptionUrls || (patient?.prescriptionUrl ? [patient.prescriptionUrl] : []);
          const newUrls = currentUrls.filter((_, idx) => idx !== indexToRemove);
          const collectionName = patient?._type === 'online' ? 'appointments' : 'patients';
          const docRef = doc(db, collectionName, patientId);
          await updateDoc(docRef, {
            prescriptionUrls: newUrls,
            prescriptionUrl: newUrls.length > 0 ? newUrls[0] : null,
            updatedAt: serverTimestamp()
          });
          fetchPatientDetails();
        } catch (error) {
          console.error("Error removing photo:", error);
          Alert.alert("Error", "Failed to remove photo.");
        } finally {
          setUploading(false);
        }
      }}
    ]);
  };

  const base64ToUint8Array = (base64) => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const lookup = new Uint8Array(256);
    for (let i = 0; i < chars.length; i++) {
      lookup[chars.charCodeAt(i)] = i;
    }

    let bufferLength = base64.length * 0.75;
    if (base64[base64.length - 1] === '=') {
      bufferLength--;
      if (base64[base64.length - 2] === '=') {
        bufferLength--;
      }
    }

    const arrayBuffer = new ArrayBuffer(bufferLength);
    const bytes = new Uint8Array(arrayBuffer);

    let p = 0;
    for (let i = 0; i < base64.length; i += 4) {
      const encoded1 = lookup[base64.charCodeAt(i)];
      const encoded2 = lookup[base64.charCodeAt(i + 1)];
      const encoded3 = lookup[base64.charCodeAt(i + 2)];
      const encoded4 = lookup[base64.charCodeAt(i + 3)];

      bytes[p++] = (encoded1 << 2) | (encoded2 >> 4);
      if (p < bufferLength) {
        bytes[p++] = ((encoded2 & 15) << 4) | (encoded3 >> 2);
      }
      if (p < bufferLength) {
        bytes[p++] = ((encoded3 & 3) << 6) | (encoded4 & 63);
      }
    }

    return bytes;
  };

  const canvasHtml = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
      <style>
        body, html {
          margin: 0; padding: 0; width: 100%; height: 100%;
          overflow: hidden; background-color: #f8fafc;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        #container {
          display: flex; flex-direction: column; width: 100%; height: 100%;
        }
        #canvas {
          flex: 1; width: 100%; background-color: #ffffff;
          touch-action: none;
        }
        #controls {
          display: flex; padding: 10px; background: #e2e8f0; justify-content: space-around; align-items: center;
          border-top: 1px solid #cbd5e1;
        }
        .btn {
          padding: 8px 12px; border: none; border-radius: 8px; font-weight: bold; font-size: 12px; cursor: pointer;
        }
        .btn-tool { background: #64748b; color: white; }
        .btn-active { background: #258ec8; color: white; }
        .btn-clear { background: #ef4444; color: white; }
        .btn-save { background: #10b981; color: white; }
      </style>
    </head>
    <body>
      <div id="container">
        <canvas id="canvas"></canvas>
        <div id="controls">
          <button class="btn btn-tool btn-active" id="penBtn">✏️ Pen</button>
          <button class="btn btn-tool" id="eraserBtn">🧽 Eraser</button>
          <button class="btn btn-save" id="saveBtn">💾 Save</button>
          <button class="btn btn-clear" id="clearBtn">Clear</button>
        </div>
      </div>
      <script>
        const canvas = document.getElementById('canvas');
        const ctx = canvas.getContext('2d');
        
        let initialDrawingUrl = "${patient?.diagnosisDrawingUrl || ''}";
        let hasClearedInitial = false;
        let drawing = false;
        let isEraser = false;
        let paths = [];
        let currentPath = null;

        const penBtn = document.getElementById('penBtn');
        const eraserBtn = document.getElementById('eraserBtn');

        penBtn.addEventListener('click', () => {
          isEraser = false;
          penBtn.classList.add('btn-active');
          eraserBtn.classList.remove('btn-active');
        });

        eraserBtn.addEventListener('click', () => {
          isEraser = true;
          eraserBtn.classList.add('btn-active');
          penBtn.classList.remove('btn-active');
        });

        function resizeCanvas() {
          const rect = canvas.parentNode.getBoundingClientRect();
          canvas.width = rect.width;
          canvas.height = canvas.parentNode.clientHeight - 60;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          
          if (initialDrawingUrl && initialDrawingUrl.startsWith('data:image') && !hasClearedInitial) {
            const img = new Image();
            img.onload = function() {
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              redrawCanvas();
            };
            img.src = initialDrawingUrl;
          } else {
            redrawCanvas();
          }
        }
        
        window.addEventListener('resize', resizeCanvas);
        setTimeout(resizeCanvas, 100);

        function getTouchPos(e) {
          const rect = canvas.getBoundingClientRect();
          const clientX = e.touches ? e.touches[0].clientX : e.clientX;
          const clientY = e.touches ? e.touches[0].clientY : e.clientY;
          return {
            x: clientX - rect.left,
            y: clientY - rect.top
          };
        }

        function startDrawing(e) {
          drawing = true;
          const pos = getTouchPos(e);
          ctx.beginPath();
          ctx.strokeStyle = isEraser ? '#ffffff' : '#1e293b';
          ctx.lineWidth = isEraser ? 24 : 3.5;
          ctx.moveTo(pos.x, pos.y);
          currentPath = {
            points: [pos],
            color: isEraser ? '#ffffff' : '#1e293b',
            width: isEraser ? 24 : 3.5
          };
        }

        function draw(e) {
          if (!drawing) return;
          e.preventDefault();
          const pos = getTouchPos(e);
          ctx.lineTo(pos.x, pos.y);
          ctx.stroke();
          currentPath.points.push(pos);
        }

        function stopDrawing() {
          if (!drawing) return;
          drawing = false;
          paths.push(currentPath);
          currentPath = null;
          sendImage();
        }

        canvas.addEventListener('touchstart', startDrawing);
        canvas.addEventListener('touchmove', draw);
        canvas.addEventListener('touchend', stopDrawing);

        canvas.addEventListener('mousedown', startDrawing);
        canvas.addEventListener('mousemove', draw);
        canvas.addEventListener('mouseup', stopDrawing);

        document.getElementById('clearBtn').addEventListener('click', () => {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          paths = [];
          hasClearedInitial = true;
          initialDrawingUrl = "";
          sendImage(true);
        });

        document.getElementById('saveBtn').addEventListener('click', () => {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'SAVE_NOTES' }));
        });

        function redrawCanvas() {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          paths.forEach(path => {
            if (!path.points || path.points.length === 0) return;
            ctx.beginPath();
            ctx.strokeStyle = path.color;
            ctx.lineWidth = path.width;
            ctx.moveTo(path.points[0].x, path.points[0].y);
            for(let i = 1; i < path.points.length; i++) {
              ctx.lineTo(path.points[i].x, path.points[i].y);
            }
            ctx.stroke();
          });
        }

        function sendImage(isEmpty = false) {
          if (isEmpty) {
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'DRAWING', data: null }));
            return;
          }
          const dataUrl = canvas.toDataURL('image/png');
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'DRAWING', data: dataUrl }));
        }
      </script>
    </body>
    </html>
  `;

  const handleCanvasMessage = (event) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'DRAWING') {
        setDrawingBase64(msg.data);
      } else if (msg.type === 'SAVE_NOTES') {
        handleSaveDigitalPrescription(true);
      }
    } catch (e) {
      console.error("Canvas message error:", e);
    }
  };

  const handleAddMedicineRow = () => {
    setMedicines([...medicines, { name: '', dosage: '', days: '', price: '' }]);
  };

  const handleRemoveMedicineRow = (index) => {
    const updated = [...medicines];
    updated.splice(index, 1);
    setMedicines(updated);
  };

  const handleMedicineChange = (index, field, value) => {
    const updated = [...medicines];
    updated[index][field] = value;
    setMedicines(updated);
  };

  const handleSaveDigitalPrescription = async (isDraft = false) => {
    setLoading(true);
    try {
      const collectionName = patient?._type === 'online' ? 'appointments' : 'patients';
      const docRef = doc(db, collectionName, patientId);

      let drawingUrl = patient?.diagnosisDrawingUrl || '';
      if (drawingBase64 && drawingBase64.startsWith('data:image')) {
        drawingUrl = drawingBase64;
      }

      const updateData = {
        diagnosisNotes,
        diagnosisMode,
        diagnosisDrawingUrl: drawingUrl,
        medicines,
        medicineFeeRequested: parseFloat(medicineFeeRequested) || 0,
        followUpInterval,
        followUpDate,
        updatedAt: serverTimestamp()
      };

      if (!isDraft) {
        updateData.status = 'in-consultation'; // Send to Receptionist Active Queue
        updateData.doctorStatus = 'prescribed'; // Flag that doctor has finished their part
      }

      await updateDoc(docRef, updateData);

      if (isDraft) {
        Alert.alert('Success', 'Prescription draft saved.', [
          { text: 'OK', onPress: () => fetchPatientDetails() }
        ]);
      } else {
        Alert.alert('Success', 'Prescription finalized and sent to Reception for checkout.', [
          { text: 'OK', onPress: () => fetchPatientDetails() }
        ]);
      }
    } catch (error) {
      console.error('Error saving digital prescription:', error);
      Alert.alert('Error', 'Failed to save digital prescription');
    } finally {
      setLoading(false);
    }
  };



  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <ChevronLeft size={20} color={COLORS.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Patient File</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.loaderContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loaderText}>Loading details...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const getStatusColor = (status) => {
    switch (status) {
      case 'waiting': return COLORS.warning;
      case 'in-consultation': return COLORS.secondary;
      case 'completed': return COLORS.success;
      default: return COLORS.muted;
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <ChevronLeft size={20} color={COLORS.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Patient File</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[COLORS.secondary]}
            tintColor={COLORS.secondary}
          />
        }
      >
        {/* Profile Card */}
        <Surface style={styles.profileCard}>
          <View style={styles.profileHeader}>
            {patient?.patientPhoto ? (
              <Image source={{ uri: patient.patientPhoto }} style={styles.avatar} />
            ) : (
              <View style={styles.avatarPlaceholder}>
                <User size={28} color={COLORS.muted} />
              </View>
            )}
            <View style={styles.profileMeta}>
              <Text style={styles.patientName}>{patient?.fullName}</Text>
              {patient?.regId ? (
                <Text style={styles.regIdText}>Reg ID: {patient.regId}</Text>
              ) : null}
              <View style={styles.row}>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>
                    {patient?.gender || 'Unknown'} • {patient?.age || 'N/A'} yrs
                  </Text>
                </View>
                <View style={[styles.badge, { backgroundColor: getStatusColor(patient?.status) }]}>
                  <Text style={[styles.badgeText, { color: 'white' }]}>
                    {patient?.status?.toUpperCase()}
                  </Text>
                </View>
                <View style={[styles.badge, { backgroundColor: patient?.paymentStatus === 'paid' ? COLORS.success + '15' : COLORS.danger + '15' }]}>
                  <Text style={[styles.badgeText, { color: patient?.paymentStatus === 'paid' ? COLORS.success : COLORS.danger }]}>
                    {patient?.paymentStatus === 'paid' ? 'PAID' : 'UNPAID'}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          <View style={styles.divider} />

          {/* Contact and Branch Info */}
          <View style={styles.infoGrid}>
            <View style={styles.infoItem}>
              <Phone size={16} color={COLORS.muted} style={{ marginRight: 8 }} />
              <Text style={styles.infoLabel}>{patient?.phone}</Text>
            </View>
            {patient?.email ? (
              <View style={styles.infoItem}>
                <Mail size={16} color={COLORS.muted} style={{ marginRight: 8 }} />
                <Text style={styles.infoLabel}>{patient.email}</Text>
              </View>
            ) : null}
            {patient?.address ? (
              <View style={styles.infoItem}>
                <MapPin size={16} color={COLORS.muted} style={{ marginRight: 8 }} />
                <Text style={styles.infoLabel}>{patient.address}</Text>
              </View>
            ) : null}
            <View style={styles.infoItem}>
              <Calendar size={16} color={COLORS.muted} style={{ marginRight: 8 }} />
              <Text style={styles.infoLabel}>Appt Date: {patient?.appointmentDate}</Text>
            </View>
            <View style={styles.infoItem}>
              <User size={16} color={COLORS.muted} style={{ marginRight: 8 }} />
              <Text style={styles.infoLabel}>Doctor: {patient?.doctor || 'Unassigned'}</Text>
            </View>
            {patient?.source ? (
              <View style={styles.infoItem}>
                <Compass size={16} color={COLORS.muted} style={{ marginRight: 8 }} />
                <Text style={styles.infoLabel}>Source: {patient.source}</Text>
              </View>
            ) : null}
          </View>
        </Surface>

        {/* Present Complaint */}
        <Surface style={styles.complaintCard}>
          <View style={styles.sectionHeader}>
            <Clipboard size={18} color={COLORS.primary} style={{ marginRight: 8 }} />
            <Text style={styles.sectionTitle}>Consultation Subject</Text>
          </View>
          <Text style={styles.complaintText}>
            {patient?.complaint || 'No consultation subject registered.'}
          </Text>
        </Surface>

        {/* --- PACKAGE MEMBERSHIP AND INSTALLMENTS CARD --- */}
        {packageMembership ? (
          <Surface style={[styles.complaintCard, { borderColor: COLORS.success, borderWidth: 1 }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Package size={18} color={COLORS.success} style={{ marginRight: 8 }} />
                <Text style={[styles.sectionTitle, { color: COLORS.success }]}>Active Package Member</Text>
              </View>
              <Chip 
                style={{ backgroundColor: isPackageActive(packageMembership.startDate, packageMembership.endDate) ? COLORS.success + '15' : COLORS.danger + '15', height: 22 }}
                textStyle={{ color: isPackageActive(packageMembership.startDate, packageMembership.endDate) ? COLORS.success : COLORS.danger, fontSize: 9, fontWeight: '800' }}
              >
                {isPackageActive(packageMembership.startDate, packageMembership.endDate) ? 'VERIFIED ACTIVE' : 'EXPIRED'}
              </Chip>
            </View>
            
            <View style={{ gap: 4, marginBottom: 12 }}>
              <Text style={{ fontSize: 13, color: COLORS.text, fontWeight: '700' }}>
                Package: {packageMembership.packageName}
              </Text>
              <Text style={{ fontSize: 11, color: COLORS.muted }}>
                Duration: {packageMembership.startDate} to {packageMembership.endDate}
              </Text>
            </View>

            <View style={{ flexDirection: 'row', gap: 8, backgroundColor: '#f8fafc', padding: 10, borderRadius: 12, marginBottom: 12 }}>
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={{ fontSize: 9, color: COLORS.muted, fontWeight: '700', textTransform: 'uppercase' }}>Total</Text>
                <Text style={{ fontSize: 13, fontWeight: '800', color: COLORS.text, marginTop: 2 }}>₹{packageMembership.totalAmount}</Text>
              </View>
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={{ fontSize: 9, color: COLORS.muted, fontWeight: '700', textTransform: 'uppercase' }}>Paid</Text>
                <Text style={{ fontSize: 13, fontWeight: '800', color: COLORS.success, marginTop: 2 }}>₹{packageMembership.paidAmount}</Text>
              </View>
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={{ fontSize: 9, color: COLORS.muted, fontWeight: '700', textTransform: 'uppercase' }}>Balance</Text>
                <Text style={{ fontSize: 13, fontWeight: '800', color: packageMembership.balanceAmount > 0 ? COLORS.danger : COLORS.success, marginTop: 2 }}>₹{packageMembership.balanceAmount}</Text>
              </View>
            </View>

            {userData?.role === 'doctor' && (
              <Button 
                mode="outlined" 
                textColor={COLORS.secondary}
                style={{ borderColor: COLORS.secondary }}
                onPress={handleDoctorEditPackage}
                icon="pencil"
              >
                Edit Package Amount
              </Button>
            )}

            {userData?.role !== 'doctor' && packageMembership.balanceAmount > 0 && (
              <View style={{ borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 12, marginTop: 4 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.text, marginBottom: 8 }}>Record Package Payment (Installment)</Text>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                  <RNTextInput
                    style={{ flex: 1, backgroundColor: '#f1f5f9', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, height: 40, borderWidth: 1, borderColor: '#cbd5e1' }}
                    placeholder="Enter Paid Amount"
                    keyboardType="numeric"
                    value={packagePaidInput}
                    onChangeText={setPackagePaidInput}
                  />
                  <TouchableOpacity 
                    style={{ backgroundColor: COLORS.success, paddingHorizontal: 12, borderRadius: 8, height: 40, justifyContent: 'center' }}
                    onPress={handleCollectPackagePayment}
                  >
                    <Text style={{ color: 'white', fontWeight: '700', fontSize: 12 }}>Pay Now</Text>
                  </TouchableOpacity>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {['cash', 'phonepe', 'card'].map((method) => (
                    <TouchableOpacity
                      key={method}
                      style={{ flex: 1, paddingVertical: 6, alignItems: 'center', borderRadius: 6, borderWidth: 1, borderColor: packagePaymentMethod === method ? COLORS.secondary : COLORS.border, backgroundColor: packagePaymentMethod === method ? '#eff6ff' : 'white' }}
                      onPress={() => setPackagePaymentMethod(method)}
                    >
                      <Text style={{ fontSize: 10, fontWeight: '700', color: packagePaymentMethod === method ? COLORS.secondary : COLORS.muted }}>
                        {method.toUpperCase()}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}
          </Surface>
        ) : (
          userData?.role === 'doctor' && (
            <Surface style={styles.complaintCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Package size={18} color={COLORS.muted} style={{ marginRight: 8 }} />
                  <Text style={styles.sectionTitle}>Medical Package</Text>
                </View>
                <Button 
                  mode="contained" 
                  buttonColor={COLORS.secondary}
                  textColor="white"
                  onPress={() => {
                    setNewPkgName('Standard Homeopathy Package');
                    setNewPkgTotal('');
                    setNewPkgPaid('0');
                    setNewPkgStartDate(new Date());
                    setNewPkgEndDate(new Date(new Date().setMonth(new Date().getMonth() + 3)));
                    setAddPackageModalVisible(true);
                  }}
                  icon="plus"
                  labelStyle={{ fontSize: 11 }}
                  style={{ borderRadius: 8 }}
                >
                  Add Package
                </Button>
              </View>
            </Surface>
          )
        )}

        {/* Digital Prescription Intake (All-in-One clinical suite) - Strictly for doctors only */}
        {userData?.role === 'doctor' && (
          <Surface style={styles.clinicalCard}>
            <View style={styles.sectionHeader}>
              <Clipboard size={18} color={COLORS.secondary} style={{ marginRight: 8 }} />
              <Text style={styles.sectionTitle}>Digital Prescription</Text>
            </View>
            {/* Diagnosis Notes */}
            <Text style={styles.fieldLabel}>Diagnosis Notes</Text>

            {/* Option Toggles (Type vs Draw Canvas) */}
            <View style={styles.tabToggleRow}>
              <TouchableOpacity
                style={[styles.tabToggleBtn, diagnosisMode === 'type' && styles.tabToggleBtnActive]}
                onPress={() => setDiagnosisMode('type')}
              >
                <Text style={[styles.tabToggleText, diagnosisMode === 'type' && styles.tabToggleTextActive]}>
                  ⌨️ Type Notes
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.tabToggleBtn, diagnosisMode === 'draw' && styles.tabToggleBtnActive]}
                onPress={() => setDiagnosisMode('draw')}
              >
                <Text style={[styles.tabToggleText, diagnosisMode === 'draw' && styles.tabToggleTextActive]}>
                  ✍️ Draw Notes (Canvas)
                </Text>
              </TouchableOpacity>
            </View>

            {/* Input Components (Both mounted to keep drawing alive on tab toggle) */}
            <View style={diagnosisMode === 'type' ? {} : { display: 'none', height: 0, overflow: 'hidden' }}>
              <TextInput
                mode="outlined"
                multiline
                numberOfLines={4}
                placeholder="Enter detailed clinical notes and diagnosis..."
                value={diagnosisNotes}
                onChangeText={setDiagnosisNotes}
                style={styles.textArea}
                activeOutlineColor={COLORS.secondary}
              />
            </View>
            <View style={[styles.canvasContainer, diagnosisMode === 'draw' ? {} : { display: 'none', height: 0, overflow: 'hidden', marginBottom: 0 }]}>
              <WebView
                source={{ html: canvasHtml }}
                style={{ flex: 1 }}
                onMessage={handleCanvasMessage}
                javaScriptEnabled={true}
                domStorageEnabled={true}
                startInLoadingState={true}
              />
            </View>

            {/* Medicines Grid */}
            <View style={styles.rowBetween}>
              <Text style={styles.fieldLabel}>Medicines</Text>
              <TouchableOpacity onPress={handleAddMedicineRow} style={styles.addRowBtn}>
                <Plus size={16} color="white" style={{ marginRight: 4 }} />
                <Text style={styles.addRowBtnText}>Add Row</Text>
              </TouchableOpacity>
            </View>

            {/* Medicines Header */}
            {medicines.length > 0 && (
              <View style={styles.medHeaderRow}>
                <Text style={[styles.medHeaderCell, { flex: 2 }]}>Medicine Name</Text>
                <Text style={[styles.medHeaderCell, { flex: 1.2 }]}>Dosage</Text>
                <Text style={[styles.medHeaderCell, { flex: 1 }]}>Days</Text>
                <Text style={[styles.medHeaderCell, { flex: 1 }]}>Price</Text>
                <View style={{ width: 30 }} />
              </View>
            )}

            {/* Medicines Input Rows */}
            {medicines.map((med, index) => (
              <View key={index} style={styles.medInputRow}>
                <TextInput
                  mode="outlined"
                  dense
                  placeholder="Name..."
                  value={med.name}
                  onChangeText={(val) => handleMedicineChange(index, 'name', val)}
                  style={[styles.medInputCell, { flex: 2 }]}
                  activeOutlineColor={COLORS.secondary}
                />
                <TextInput
                  mode="outlined"
                  dense
                  placeholder="e.g. 1-0-1"
                  value={med.dosage}
                  onChangeText={(val) => handleMedicineChange(index, 'dosage', val)}
                  style={[styles.medInputCell, { flex: 1.2 }]}
                  activeOutlineColor={COLORS.secondary}
                />
                <TextInput
                  mode="outlined"
                  dense
                  placeholder="Days"
                  keyboardType="numeric"
                  value={med.days}
                  onChangeText={(val) => handleMedicineChange(index, 'days', val)}
                  style={[styles.medInputCell, { flex: 1 }]}
                  activeOutlineColor={COLORS.secondary}
                />
                <TextInput
                  mode="outlined"
                  dense
                  placeholder="₹"
                  keyboardType="numeric"
                  value={med.price}
                  onChangeText={(val) => handleMedicineChange(index, 'price', val)}
                  style={[styles.medInputCell, { flex: 1 }]}
                  activeOutlineColor={COLORS.secondary}
                />
                <TouchableOpacity onPress={() => handleRemoveMedicineRow(index)} style={styles.deleteRowBtn}>
                  <Trash2 size={16} color={COLORS.danger} />
                </TouchableOpacity>
              </View>
            ))}

            {/* Physical Prescription Snapshot (Optional) */}
            <View style={[styles.rowBetween, { marginTop: 16 }]}>
              <Text style={styles.fieldLabel}>Physical Prescriptions (Optional)</Text>
              {(patient?.prescriptionUrls?.length > 0 || patient?.prescriptionUrl) && (
                <Button mode="text" textColor={COLORS.secondary} onPress={uploadPrescription} icon="plus">Add Photo</Button>
              )}
            </View>
            
            {(() => {
              const prescUrls = patient?.prescriptionUrls || (patient?.prescriptionUrl ? [patient.prescriptionUrl] : []);
              if (prescUrls.length > 0) {
                return (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                    {prescUrls.map((url, index) => (
                      <View key={index} style={{ marginRight: 12, position: 'relative' }}>
                        <TouchableOpacity
                          activeOpacity={0.9}
                          onPress={() => {
                            setLightboxImages(prescUrls);
                            setLightboxIndex(index);
                          }}
                        >
                          <Image source={{ uri: url }} style={{ width: 200, height: 200, borderRadius: 12, resizeMode: 'cover' }} />
                        </TouchableOpacity>
                        <TouchableOpacity 
                          style={{ position: 'absolute', top: 8, right: 8, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 20, padding: 4 }}
                          onPress={() => removePrescription(index)}
                        >
                          <X size={16} color="white" />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </ScrollView>
                );
              } else {
                return (
                  <View style={styles.uploadArea}>
                    {uploading ? (
                      <ActivityIndicator color={COLORS.secondary} />
                    ) : (
                      <TouchableOpacity onPress={uploadPrescription} style={styles.uploadBox}>
                        <Upload size={24} color={COLORS.muted} style={{ marginBottom: 6 }} />
                        <Text style={styles.uploadBoxTitle}>Physical Prescription (Optional)</Text>
                        <Text style={styles.uploadBoxSub}>Upload clear photos of the handwritten prescription if available.</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              }
            })()}

            {/* Follow-up recommendation */}
            <Text style={[styles.fieldLabel, { marginTop: 16 }]}>Follow-up Recommendation</Text>
            <View style={styles.followUpRow}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={styles.subLabel}>Follow-up Interval</Text>
                <View style={styles.pickerWrapper}>
                  <TouchableOpacity
                    onPress={() => {
                      Alert.alert(
                        "Select Interval",
                        "Choose follow-up duration:",
                        [
                          { text: "No Follow-up", onPress: () => { setFollowUpInterval("No Follow-up"); setFollowUpDate(""); } },
                          { text: "3 Days", onPress: () => { setFollowUpInterval("3 Days"); const d = new Date(); d.setDate(d.getDate() + 3); setFollowUpDate(d.toISOString().split('T')[0]); } },
                          { text: "5 Days", onPress: () => { setFollowUpInterval("5 Days"); const d = new Date(); d.setDate(d.getDate() + 5); setFollowUpDate(d.toISOString().split('T')[0]); } },
                          { text: "1 Week", onPress: () => { setFollowUpInterval("1 Week"); const d = new Date(); d.setDate(d.getDate() + 7); setFollowUpDate(d.toISOString().split('T')[0]); } },
                          { text: "2 Weeks", onPress: () => { setFollowUpInterval("2 Weeks"); const d = new Date(); d.setDate(d.getDate() + 14); setFollowUpDate(d.toISOString().split('T')[0]); } },
                          { text: "1 Month", onPress: () => { setFollowUpInterval("1 Month"); const d = new Date(); d.setMonth(d.getMonth() + 1); setFollowUpDate(d.toISOString().split('T')[0]); } }
                        ]
                      );
                    }}
                    style={styles.pickerSelector}
                  >
                    <Text style={styles.pickerSelectorText}>{followUpInterval}</Text>
                  </TouchableOpacity>
                </View>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.subLabel}>Preferred Follow-up Date</Text>
                <TouchableOpacity onPress={() => setShowDatePicker(true)}>
                  <View pointerEvents="none">
                    <TextInput
                      mode="outlined"
                      dense
                      placeholder="YYYY-MM-DD"
                      value={followUpDate}
                      style={styles.followUpInput}
                      activeOutlineColor={COLORS.secondary}
                      editable={false}
                    />
                  </View>
                </TouchableOpacity>
                {showDatePicker && (
                  <DateTimePicker
                    value={followUpDate ? new Date(followUpDate) : new Date()}
                    mode="date"
                    display="default"
                    onValueChange={(event, selectedDate) => {
                      setShowDatePicker(false);
                      if (selectedDate) {
                        setFollowUpDate(selectedDate.toISOString().split('T')[0]);
                        setFollowUpInterval('Custom');
                      }
                    }}
                    onDismiss={() => setShowDatePicker(false)}
                  />
                )}
              </View>
            </View>

            {/* Doctor enters Medicine Amount */}
            <View style={{ marginTop: 16 }}>
              <Text style={styles.fieldLabel}>Pharmacy / Medicine Fee (₹)</Text>
              <TextInput
                mode="outlined"
                dense
                placeholder="Enter total amount for prescribed medicines"
                keyboardType="numeric"
                value={medicineFeeRequested}
                onChangeText={setMedicineFeeRequested}
                style={{ backgroundColor: '#fff', marginBottom: 4 }}
                activeOutlineColor={COLORS.secondary}
              />
              <Text style={{ fontSize: 11, color: COLORS.muted, marginBottom: 16 }}>
                The receptionist will collect this exact amount from the patient.
              </Text>
            </View>

            <Button
              mode="contained"
              buttonColor={COLORS.secondary}
              textColor="white"
              style={styles.savePrescBtn}
              onPress={() => handleSaveDigitalPrescription(false)}
              icon="send"
            >
              Send to Reception / Pharmacy
            </Button>
          </Surface>
        )}

        {/* Doctor's Prescription & Notes - Visible to receptionists only */}
        {userData?.role !== 'doctor' && (patient?.diagnosisNotes || patient?.diagnosisDrawingUrl || (patient?.medicines && patient?.medicines.length > 0)) && (
          <Surface style={styles.clinicalCard}>
            <View style={styles.sectionHeader}>
              <Clipboard size={18} color={COLORS.secondary} style={{ marginRight: 8 }} />
              <Text style={styles.sectionTitle}>Doctor's Prescription & Notes</Text>
            </View>

            {patient?.diagnosisNotes ? (
              <View style={{ marginBottom: 16 }}>
                <Text style={[styles.fieldLabel, { color: COLORS.secondary }]}>Diagnosis Notes</Text>
                <Text style={{ fontSize: 13, color: COLORS.text, lineHeight: 20, backgroundColor: '#f8fafc', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: COLORS.border }}>
                  {patient.diagnosisNotes}
                </Text>
              </View>
            ) : null}

            {patient?.diagnosisDrawingUrl ? (
              <View style={{ marginBottom: 16 }}>
                <Text style={[styles.fieldLabel, { color: COLORS.secondary, marginBottom: 8 }]}>Draw Notes (Canvas)</Text>
                <Image 
                  source={{ uri: patient.diagnosisDrawingUrl }} 
                  style={{ 
                    width: '100%', 
                    height: 220, 
                    borderRadius: 12, 
                    resizeMode: 'contain', 
                    backgroundColor: '#ffffff', 
                    borderWidth: 1, 
                    borderColor: COLORS.border 
                  }} 
                />
              </View>
            ) : null}

            {patient?.medicines && patient?.medicines.length > 0 ? (
              <View>
                <Text style={[styles.fieldLabel, { color: COLORS.secondary, marginBottom: 8 }]}>Prescribed Medicines</Text>
                <View style={{ backgroundColor: '#f8fafc', borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, padding: 12 }}>
                  <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: COLORS.border, paddingBottom: 6, marginBottom: 6 }}>
                    <Text style={{ flex: 2, fontSize: 11, fontWeight: '700', color: COLORS.muted }}>Name</Text>
                    <Text style={{ flex: 1.2, fontSize: 11, fontWeight: '700', color: COLORS.muted }}>Dosage</Text>
                    <Text style={{ flex: 1, fontSize: 11, fontWeight: '700', color: COLORS.muted }}>Days</Text>
                    <Text style={{ flex: 1, fontSize: 11, fontWeight: '700', color: COLORS.muted, textAlign: 'right' }}>Price</Text>
                  </View>
                  {patient.medicines.map((med, index) => (
                    <View key={index} style={{ flexDirection: 'row', paddingVertical: 4, alignItems: 'center' }}>
                      <Text style={{ flex: 2, fontSize: 12, color: COLORS.text, fontWeight: '600' }}>{med.name || 'N/A'}</Text>
                      <Text style={{ flex: 1.2, fontSize: 12, color: COLORS.text }}>{med.dosage || 'N/A'}</Text>
                      <Text style={{ flex: 1, fontSize: 12, color: COLORS.text }}>{med.days || '0'} days</Text>
                      <Text style={{ flex: 1, fontSize: 12, color: COLORS.text, fontWeight: '700', textAlign: 'right' }}>₹{med.price || '0'}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
          </Surface>
        )}

        {/* Physical Prescription Upload Card - Visible to receptionists only (Doctor has it in Digital Presc) */}
        {userData?.role !== 'doctor' && (
          <Surface style={styles.clinicalCard}>
            <View style={styles.sectionHeader}>
              <Camera size={18} color={COLORS.secondary} style={{ marginRight: 8 }} />
              <Text style={styles.sectionTitle}>Physical Prescription</Text>
            </View>
            <Text style={styles.statusDescription}>
              Upload a clear photo of the handwritten paper prescription sheet.
            </Text>

            {(() => {
              const prescUrls = patient?.prescriptionUrls || (patient?.prescriptionUrl ? [patient.prescriptionUrl] : []);
              if (prescUrls.length > 0) {
                return (
                  <View>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                      {prescUrls.map((url, index) => (
                        <View key={index} style={{ marginRight: 12, position: 'relative' }}>
                          <TouchableOpacity
                            activeOpacity={0.9}
                            onPress={() => {
                              setLightboxImages(prescUrls);
                              setLightboxIndex(index);
                            }}
                          >
                            <Image source={{ uri: url }} style={{ width: 250, height: 250, borderRadius: 12, resizeMode: 'cover' }} />
                          </TouchableOpacity>
                          <TouchableOpacity 
                            style={{ position: 'absolute', top: 8, right: 8, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 20, padding: 4 }}
                            onPress={() => removePrescription(index)}
                          >
                            <X size={20} color="white" />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </ScrollView>
                    <Button
                      mode="outlined"
                      textColor={COLORS.secondary}
                      borderColor={COLORS.secondary}
                      onPress={uploadPrescription}
                      style={{ marginTop: 12 }}
                      icon="plus"
                    >
                      Add Another Photo
                    </Button>
                  </View>
                );
              } else {
                return (
                  <View style={styles.uploadArea}>
                    {uploading ? (
                      <ActivityIndicator color={COLORS.secondary} style={{ marginVertical: 12 }} />
                    ) : (
                      <TouchableOpacity onPress={uploadPrescription} style={styles.uploadBox}>
                        <Upload size={24} color={COLORS.muted} style={{ marginBottom: 6 }} />
                        <Text style={styles.uploadBoxTitle}>Physical Prescription</Text>
                        <Text style={styles.uploadBoxSub}>Upload clear photos of the paper prescription sheets.</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              }
            })()}
          </Surface>
        )}

        {/* Medicine Fee Waived Card for Package Members */}
        {userData?.role !== 'doctor' && packageMembership && (
          <Surface style={[styles.exactCard, { borderColor: COLORS.success, borderLeftWidth: 4, borderLeftColor: COLORS.success }]}>
            <View style={styles.exactHeaderRow}>
              <View style={[styles.exactIconCircle, { backgroundColor: '#ecfdf5' }]}>
                <Package size={20} color={COLORS.success} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.exactTitle}>Medicine Fee Waived</Text>
                <Text style={styles.exactSubtitle}>Patient is enrolled in package: {packageMembership.packageName}</Text>
              </View>
            </View>
            <View style={{ marginTop: 12, backgroundColor: '#f0fdf4', padding: 12, borderRadius: 8 }}>
              <Text style={{ fontSize: 13, color: '#15803d', fontWeight: '600' }}>
                ✓ Medicines are covered under the active package. The receptionist does not collect any medicine fee for this visit.
              </Text>
            </View>
          </Surface>
        )}

        {/* Medicine Fee Collection Card for Receptionist */}
        {userData?.role !== 'doctor' && patient?.medicineFeeRequested > 0 && !packageMembership && (
          <Surface style={styles.exactCard}>
            <View style={styles.exactHeaderRow}>
              <View style={styles.exactIconCircle}>
                <IndianRupee size={20} color="#f59e0b" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.exactTitle}>Pharmacy / Medicine Fee</Text>
                <Text style={styles.exactSubtitle}>Collect and manage payment for medicines</Text>
              </View>
            </View>

            <View style={styles.exactRowBetween}>
              <Text style={styles.exactRowLabel}>Payment Status</Text>
              {patient?.medicineFeeStatus === 'paid' ? (
                <View style={[styles.exactStatusPill, { backgroundColor: '#dcfce7' }]}>
                  <Text style={[styles.exactStatusText, { color: '#16a34a' }]}>PAID</Text>
                </View>
              ) : (
                <View style={[styles.exactStatusPill, { backgroundColor: '#fee2e2' }]}>
                  <Text style={[styles.exactStatusText, { color: '#ef4444' }]}>NOT PAID</Text>
                </View>
              )}
            </View>

            <View style={[styles.exactRowBetween, { marginTop: 16 }]}>
              <Text style={styles.exactRowLabel}>Requested by Doctor (₹)</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {patient?.medicineDiscountStatus === 'pending' ? (
                  <View style={{ backgroundColor: '#fef3c7', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, marginRight: 8 }}>
                    <Text style={{ color: '#d97706', fontSize: 11, fontWeight: '700' }}>Pending HR Approval...</Text>
                  </View>
                ) : patient?.medicineDiscountStatus === 'rejected' ? (
                  <View style={{ backgroundColor: '#fee2e2', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, marginRight: 8 }}>
                    <Text style={{ color: '#ef4444', fontSize: 11, fontWeight: '700' }}>Discount Rejected</Text>
                  </View>
                ) : patient?.medicineDiscountStatus === 'approved' ? (
                  <View style={{ backgroundColor: '#dcfce7', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, marginRight: 8 }}>
                    <Text style={{ color: '#16a34a', fontSize: 11, fontWeight: '700' }}>Discount Approved</Text>
                  </View>
                ) : null}
                <Text style={styles.exactAmountText}>
                  ₹{patient?.medicineFeeRequested}
                </Text>
              </View>
            </View>

            {patient?.medicineFeeStatus !== 'paid' && patient?.medicineDiscountStatus !== 'pending' && (
              <TouchableOpacity 
                style={{ alignSelf: 'flex-end', marginTop: 6 }}
                onPress={() => {
                  setMedDiscountReqAmount('');
                  setMedDiscountNote('');
                  setShowMedDiscountModal(true);
                }}
              >
                <Text style={{ color: COLORS.secondary, fontSize: 12, fontWeight: '700' }}>Request HR Discount</Text>
              </TouchableOpacity>
            )}

            <View style={styles.exactDashedDivider} />

            {patient?.medicineFeeStatus === 'paid' ? (
              <View style={{ alignItems: 'center', paddingVertical: 20 }}>
                <CheckCircle2 size={48} color="#10b981" style={{ marginBottom: 12 }} />
                <Text style={{ fontSize: 16, fontWeight: '700', color: COLORS.text }}>Payment Recorded Successfully!</Text>
                <Text style={{ fontSize: 13, color: COLORS.muted, marginTop: 4 }}>
                  Method: {patient?.medicineFeeMethod?.toUpperCase()}
                </Text>
              </View>
            ) : patient?.medicineDiscountStatus === 'pending' ? (
              <View style={{ alignItems: 'center', paddingVertical: 20 }}>
                <Clock size={40} color="#f59e0b" style={{ marginBottom: 12 }} />
                <Text style={{ fontSize: 15, fontWeight: '700', color: COLORS.text }}>Awaiting HR Approval</Text>
                <Text style={{ fontSize: 12, color: COLORS.muted, marginTop: 4, textAlign: 'center', paddingHorizontal: 16 }}>
                  You cannot collect the medicine fee until HR approves or rejects the discount request.
                </Text>
              </View>
            ) : (
              <View>
                <Text style={styles.exactMethodTitle}>Payment Method</Text>
                <View style={styles.exactGridRow}>
                  <TouchableOpacity
                    style={[styles.exactMethodBtn, medicineFeeMethod === 'cash' && styles.exactMethodBtnActive]}
                    onPress={() => setMedicineFeeMethod('cash')}
                  >
                    <Banknote size={18} color="#16a34a" />
                    <Text style={[styles.exactMethodBtnText, medicineFeeMethod === 'cash' && styles.exactMethodBtnTextActive]}>Cash</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.exactMethodBtn, medicineFeeMethod === 'phonepe' && styles.exactMethodBtnActive]}
                    onPress={() => setMedicineFeeMethod('phonepe')}
                  >
                    <View style={styles.exactPhonePeCircle}>
                      <Text style={styles.exactPhonePeText}>पे</Text>
                    </View>
                    <Text style={[styles.exactMethodBtnText, medicineFeeMethod === 'phonepe' && styles.exactMethodBtnTextActive]}>PhonePe</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.exactGridRow}>
                  <TouchableOpacity
                    style={[styles.exactMethodBtn, medicineFeeMethod === 'card' && styles.exactMethodBtnActive]}
                    onPress={() => setMedicineFeeMethod('card')}
                  >
                    <CreditCard size={18} color="#3b82f6" />
                    <Text style={[styles.exactMethodBtnText, medicineFeeMethod === 'card' && styles.exactMethodBtnTextActive]}>Card</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.exactMethodBtn, medicineFeeMethod === 'split' && styles.exactMethodBtnActive]}
                    onPress={() => setMedicineFeeMethod('split')}
                  >
                    <ArrowRightLeft size={18} color="#3b82f6" />
                    <Text style={[styles.exactMethodBtnText, medicineFeeMethod === 'split' && styles.exactMethodBtnTextActive]}>Split Payment</Text>
                  </TouchableOpacity>
                </View>

                {medicineFeeMethod === 'split' && (
                  <View style={styles.exactSplitContainer}>
                    <View style={styles.exactSplitHeader}>
                      <Calculator size={16} color="#3b82f6" />
                      <Text style={styles.exactSplitTitle}>Enter Split Amounts</Text>
                    </View>

                    {/* Split 1 */}
                    <View style={styles.exactSplitRow}>
                      <View style={styles.exactSegmentedControl}>
                        {['cash', 'phonepe', 'card'].map((m) => {
                          const isActive = splitMethod1 === m;
                          let bg = '#ffffff';
                          let color = '#64748b';
                          if (isActive) {
                            if (m === 'cash') { bg = '#3b82f6'; color = '#ffffff'; }
                            if (m === 'phonepe') { bg = '#8b5cf6'; color = '#ffffff'; }
                            if (m === 'card') { bg = '#3b82f6'; color = '#ffffff'; }
                          }
                          return (
                            <TouchableOpacity
                              key={`s1-${m}`}
                              style={[styles.exactSegmentBtn, { backgroundColor: bg, borderRightWidth: m === 'card' ? 0 : 1 }]}
                              onPress={() => setSplitMethod1(m)}
                            >
                              <Text style={[styles.exactSegmentText, { color }]}>
                                {m === 'phonepe' ? 'PhonePe' : m.charAt(0).toUpperCase() + m.slice(1)}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                      <TextInput
                        mode="outlined"
                        label={`Amount for ${splitMethod1.toUpperCase()} (₹)`}
                        keyboardType="numeric"
                        value={splitAmount1}
                        onChangeText={setSplitAmount1}
                        style={{ backgroundColor: '#ffffff', height: 48, fontSize: 13 }}
                        outlineColor={splitMethod1 === 'cash' ? '#16a34a' : splitMethod1 === 'phonepe' ? '#8b5cf6' : '#3b82f6'}
                        activeOutlineColor={splitMethod1 === 'cash' ? '#16a34a' : splitMethod1 === 'phonepe' ? '#8b5cf6' : '#3b82f6'}
                        right={splitAmount1 ? <TextInput.Icon icon={() => <CheckCircle2 size={20} color="#16a34a" />} /> : null}
                      />
                    </View>

                    {/* Split 2 */}
                    <View style={styles.exactSplitRow}>
                      <View style={styles.exactSegmentedControl}>
                        {['cash', 'phonepe', 'card'].map((m) => {
                          const isActive = splitMethod2 === m;
                          let bg = '#ffffff';
                          let color = '#64748b';
                          if (isActive) {
                            if (m === 'cash') { bg = '#3b82f6'; color = '#ffffff'; }
                            if (m === 'phonepe') { bg = '#8b5cf6'; color = '#ffffff'; }
                            if (m === 'card') { bg = '#3b82f6'; color = '#ffffff'; }
                          }
                          return (
                            <TouchableOpacity
                              key={`s2-${m}`}
                              style={[styles.exactSegmentBtn, { backgroundColor: bg, borderRightWidth: m === 'card' ? 0 : 1 }]}
                              onPress={() => setSplitMethod2(m)}
                            >
                              <Text style={[styles.exactSegmentText, { color }]}>
                                {m === 'phonepe' ? 'PhonePe' : m.charAt(0).toUpperCase() + m.slice(1)}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                      <TextInput
                        mode="outlined"
                        label={`Amount for ${splitMethod2.toUpperCase()} (₹)`}
                        keyboardType="numeric"
                        value={splitAmount2}
                        onChangeText={setSplitAmount2}
                        style={{ backgroundColor: '#ffffff', height: 48, fontSize: 13 }}
                        outlineColor={splitMethod2 === 'cash' ? '#16a34a' : splitMethod2 === 'phonepe' ? '#8b5cf6' : '#3b82f6'}
                        activeOutlineColor={splitMethod2 === 'cash' ? '#16a34a' : splitMethod2 === 'phonepe' ? '#8b5cf6' : '#3b82f6'}
                        right={splitAmount2 ? <TextInput.Icon icon={() => <CheckCircle2 size={20} color="#16a34a" />} /> : null}
                      />
                    </View>

                    <View style={styles.exactSplitTotalRow}>
                      <Text style={styles.exactSplitTotalLabel}>Total</Text>
                      <Text style={[styles.exactSplitTotalValue, { color: (parseFloat(splitAmount1||0) + parseFloat(splitAmount2||0)) === parseFloat(patient?.medicineFeeRequested) ? '#16a34a' : '#ef4444' }]}>
                        ₹{parseFloat(splitAmount1||0) + parseFloat(splitAmount2||0)} / ₹{patient?.medicineFeeRequested}
                      </Text>
                    </View>
                  </View>
                )}

                <View style={styles.exactInfoBox}>
                  <Info size={16} color="#3b82f6" />
                  <Text style={styles.exactInfoText}>Please verify the payment details before collecting the fee.</Text>
                </View>

                <TouchableOpacity style={styles.exactSubmitBtn} onPress={handleCollectMedicineFee}>
                  <Wallet size={20} color="#ffffff" />
                  <Text style={styles.exactSubmitBtnText}>Collect Medicine Fee</Text>
                </TouchableOpacity>
              </View>
            )}
          </Surface>
        )}

        {/* Medical History Section */}
        <Surface style={styles.historyCard}>
          <View style={styles.sectionHeader}>
            <Calendar size={18} color={COLORS.primary} style={{ marginRight: 8 }} />
            <Text style={styles.sectionTitle}>Medical History</Text>
          </View>

          {historyLoading ? (
            <ActivityIndicator color={COLORS.primary} style={{ marginVertical: 12 }} />
          ) : medicalHistory.length === 0 ? (
            <View style={styles.emptyHistoryBox}>
              <AlertCircle size={28} color={COLORS.muted} style={{ marginBottom: 6 }} />
              <Text style={styles.emptyHistoryText}>No previous visits recorded for this patient.</Text>
            </View>
          ) : (
            medicalHistory.map((visit, idx) => (
              <View key={visit.id} style={styles.historyItem}>
                <View style={styles.historyItemHeader}>
                  <Text style={styles.historyDate}>
                    {visit.appointmentDate || (visit.completedAt ? new Date(visit.completedAt).toLocaleDateString() : 'Previous Visit')}
                  </Text>
                  <Chip style={styles.historyBranchChip} textStyle={styles.historyBranchChipText}>
                    {visit.branchName || 'Main Branch'}
                  </Chip>
                </View>
                {visit.diagnosisDrawingUrl ? (
                  <View style={{ marginVertical: 8 }}>
                    <Text style={{ fontWeight: '700', fontSize: 12, color: COLORS.text, marginBottom: 6 }}>Diagnosis Drawing:</Text>
                    <Image source={{ uri: visit.diagnosisDrawingUrl }} style={{ width: '100%', height: 160, borderRadius: 12, resizeMode: 'contain', backgroundColor: '#f8fafc', borderWidth: 1, borderColor: COLORS.border }} />
                  </View>
                ) : visit.diagnosisNotes ? (
                  <Text style={styles.historyNotes}>
                    <Text style={{ fontWeight: '700' }}>Diagnosis: </Text>
                    {visit.diagnosisNotes}
                  </Text>
                ) : null}
                {visit.medicines && visit.medicines.length > 0 ? (
                  <View style={styles.historyMedList}>
                    <Text style={styles.historyMedTitle}>Medicines Prescribed:</Text>
                    {visit.medicines.map((m, mIdx) => (
                      <Text key={mIdx} style={styles.historyMedItem}>
                        • {m.name} ({m.dosage}) - {m.days} days {m.price ? `(₹${m.price})` : ''}
                      </Text>
                    ))}
                  </View>
                ) : null}
                {idx < medicalHistory.length - 1 && <View style={styles.historyDivider} />}
              </View>
            ))
          )}
        </Surface>

        {/* Receptionist Final Checkout Button */}
        {userData?.role !== 'doctor' && patient?.status !== 'completed' && (
          <View style={{ marginTop: 24, paddingHorizontal: 16 }}>
            <Button
              mode="contained"
              buttonColor={COLORS.success}
              textColor="white"
              icon="check-all"
              onPress={() => updateStatus('completed')}
              style={{ paddingVertical: 8, borderRadius: 12 }}
              labelStyle={{ fontSize: 16, fontWeight: 'bold' }}
            >
              Complete Patient Visit
            </Button>
            <Text style={{ textAlign: 'center', color: COLORS.muted, fontSize: 12, marginTop: 8 }}>
              This will close the patient file and move them to the Completed queue.
            </Text>
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Queue Status Choice Dialog */}
      <Portal>
        <Dialog visible={statusDialogVisible} onDismiss={() => setStatusDialogVisible(false)} style={styles.dialog}>
          <Dialog.Title style={styles.dialogTitle}>Select Queue Status</Dialog.Title>
          <Dialog.Content>
            <TouchableOpacity style={styles.dialogItem} onPress={() => updateStatus('waiting')}>
              <View style={[styles.bullet, { backgroundColor: COLORS.warning }]} />
              <Text style={styles.dialogItemText}>Waiting (Queue)</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.dialogItem} onPress={() => updateStatus('in-consultation')}>
              <View style={[styles.bullet, { backgroundColor: COLORS.secondary }]} />
              <Text style={styles.dialogItemText}>In Consultation</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.dialogItem} onPress={() => updateStatus('completed')}>
              <View style={[styles.bullet, { backgroundColor: COLORS.success }]} />
              <Text style={styles.dialogItemText}>Completed</Text>
            </TouchableOpacity>
          </Dialog.Content>
        </Dialog>
        <Dialog visible={showMedDiscountModal} onDismiss={() => setShowMedDiscountModal(false)} style={styles.dialog}>
          <Dialog.Title style={styles.dialogTitle}>Request HR Discount</Dialog.Title>
          <Dialog.Content>
            <Text style={{ marginBottom: 12, color: COLORS.text, fontSize: 14, fontWeight: '600' }}>
              Original Fee: ₹{patient?.medicineFeeRequested}
            </Text>
            <TextInput
              mode="outlined"
              label="New Requested Amount (₹)"
              keyboardType="numeric"
              value={medDiscountReqAmount}
              onChangeText={setMedDiscountReqAmount}
              style={{ marginBottom: 16, backgroundColor: '#fff' }}
              activeOutlineColor={COLORS.secondary}
            />
            <TextInput
              mode="outlined"
              label="Reason / Note"
              value={medDiscountNote}
              onChangeText={setMedDiscountNote}
              style={{ marginBottom: 16, backgroundColor: '#fff' }}
              activeOutlineColor={COLORS.secondary}
            />
            <Button 
              mode="contained" 
              buttonColor={COLORS.secondary} 
              onPress={handleRequestMedicineDiscount}
              disabled={loading}
              loading={loading}
              style={{ borderRadius: 8 }}
            >
              Send Request to HR
            </Button>
          </Dialog.Content>
        </Dialog>
        
        {/* Doctor Add Package Modal */}
        <Modal visible={addPackageModalVisible} animationType="slide" transparent={true}>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
            <View style={{ backgroundColor: 'white', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '90%' }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <Text style={{ fontSize: 16, fontWeight: '800', color: COLORS.text }}>Register Patient in Package</Text>
                <TouchableOpacity onPress={() => setAddPackageModalVisible(false)}>
                  <X size={20} color={COLORS.text} />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.text, marginTop: 12, marginBottom: 6 }}>Package Name</Text>
                <RNTextInput
                  style={{ backgroundColor: '#f1f5f9', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, color: COLORS.text, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 12 }}
                  placeholder="Package Name"
                  value={newPkgName}
                  onChangeText={setNewPkgName}
                />

                <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.text, marginBottom: 6 }}>Total Package Amount (₹) *</Text>
                <RNTextInput
                  style={{ backgroundColor: '#f1f5f9', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, color: COLORS.text, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 12 }}
                  placeholder="Enter total package cost"
                  keyboardType="numeric"
                  value={newPkgTotal}
                  onChangeText={setNewPkgTotal}
                />

                <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.text, marginBottom: 6 }}>Initial Advance Paid (₹)</Text>
                <RNTextInput
                  style={{ backgroundColor: '#f1f5f9', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, color: COLORS.text, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 12 }}
                  placeholder="Enter initial paid amount"
                  keyboardType="numeric"
                  value={newPkgPaid}
                  onChangeText={setNewPkgPaid}
                />

                <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.text, marginBottom: 6 }}>Package Duration</Text>
                <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
                  <TouchableOpacity style={{ flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: '#f1f5f9', borderRadius: 8, padding: 8, borderWidth: 1, borderColor: '#e2e8f0' }} onPress={() => setShowNewPkgStartPicker(true)}>
                    <Calendar size={14} color={COLORS.secondary} style={{ marginRight: 6 }} />
                    <View>
                      <Text style={{ fontSize: 9, color: COLORS.muted, fontWeight: '700' }}>Start Date</Text>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.text, marginTop: 2 }}>{newPkgStartDate.toISOString().split('T')[0]}</Text>
                    </View>
                  </TouchableOpacity>

                  <TouchableOpacity style={{ flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: '#f1f5f9', borderRadius: 8, padding: 8, borderWidth: 1, borderColor: '#e2e8f0' }} onPress={() => setShowNewPkgEndPicker(true)}>
                    <Calendar size={14} color={COLORS.secondary} style={{ marginRight: 6 }} />
                    <View>
                      <Text style={{ fontSize: 9, color: COLORS.muted, fontWeight: '700' }}>End Date</Text>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.text, marginTop: 2 }}>{newPkgEndDate.toISOString().split('T')[0]}</Text>
                    </View>
                  </TouchableOpacity>
                </View>

                {showNewPkgStartPicker && (
                  <DateTimePicker
                    value={newPkgStartDate}
                    mode="date"
                    display="default"
                    onValueChange={(event, selectedDate) => {
                      setShowNewPkgStartPicker(false);
                      if (selectedDate) setNewPkgStartDate(selectedDate);
                    }}
                  />
                )}

                {showNewPkgEndPicker && (
                  <DateTimePicker
                    value={newPkgEndDate}
                    mode="date"
                    display="default"
                    onValueChange={(event, selectedDate) => {
                      setShowNewPkgEndPicker(false);
                      if (selectedDate) setNewPkgEndDate(selectedDate);
                    }}
                  />
                )}

                <Button
                  mode="contained"
                  buttonColor={COLORS.secondary}
                  textColor="white"
                  onPress={handleCreatePackageFromDetails}
                  style={{ marginTop: 20, borderRadius: 10, paddingVertical: 4 }}
                >
                  Create Package Membership
                </Button>
              </ScrollView>
            </View>
          </View>
        </Modal>
      {/* Lightbox Modal */}
      {lightboxIndex >= 0 && lightboxImages.length > 0 && (
        <Modal
          visible={lightboxIndex >= 0}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setLightboxIndex(-1)}
        >
          <View style={{
            flex: 1,
            backgroundColor: 'rgba(15, 23, 42, 0.95)',
            justifyContent: 'center',
            alignItems: 'center'
          }}>
            {/* Top Close Button and Page Counter */}
            <View style={{
              position: 'absolute',
              top: 40,
              left: 20,
              right: 20,
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              zIndex: 10
            }}>
              <Text style={{
                color: '#fff',
                fontSize: 14,
                fontWeight: 'bold',
                backgroundColor: 'rgba(0,0,0,0.5)',
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 15
              }}>
                {lightboxIndex + 1} of {lightboxImages.length}
              </Text>
              <TouchableOpacity
                onPress={() => setLightboxIndex(-1)}
                style={{
                  backgroundColor: 'rgba(255,255,255,0.2)',
                  borderRadius: 20,
                  width: 36,
                  height: 36,
                  justifyContent: 'center',
                  alignItems: 'center'
                }}
              >
                <X size={20} color="white" />
              </TouchableOpacity>
            </View>

            {/* Swipable Image ScrollView */}
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              contentOffset={{ x: lightboxIndex * SCREEN_W, y: 0 }}
              onMomentumScrollEnd={(e) => {
                const newIdx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_W);
                setLightboxIndex(newIdx);
              }}
              style={{ width: SCREEN_W, height: '100%' }}
              contentContainerStyle={{ alignItems: 'center' }}
            >
              {lightboxImages.map((url, index) => (
                <View key={index} style={{ width: SCREEN_W, height: '100%', justifyContent: 'center', alignItems: 'center' }}>
                  <Image
                    source={{ uri: url }}
                    style={{
                      width: SCREEN_W - 20,
                      height: '80%',
                      resizeMode: 'contain'
                    }}
                  />
                </View>
              ))}
            </ScrollView>
          </View>
        </Modal>
      )}
      </Portal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    minHeight: 56
  },
  backBtn: { padding: 6, borderRadius: 10, backgroundColor: COLORS.background },
  headerTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text },
  content: { padding: 16 },
  loaderContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.background },
  loaderText: { marginTop: 12, color: COLORS.muted, fontWeight: '600' },
  profileCard: { padding: 16, borderRadius: 20, backgroundColor: COLORS.white, elevation: 3, marginBottom: 16 },
  profileHeader: { flexDirection: 'row', alignItems: 'center' },
  avatar: { width: 56, height: 56, borderRadius: 28 },
  avatarPlaceholder: { width: 56, height: 56, borderRadius: 28, backgroundColor: COLORS.background, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  profileMeta: { marginLeft: 12, flex: 1 },
  patientName: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  regIdText: { fontSize: 10, fontWeight: '700', color: COLORS.secondary, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: 6, gap: 6, flexWrap: 'wrap' },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#f1f5f9',
    justifyContent: 'center',
    alignItems: 'center',
    height: 22,
    marginVertical: 2,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: COLORS.muted,
  },
  genderChip: { backgroundColor: '#f1f5f9', height: 22, borderRadius: 6 },
  genderChipText: { fontSize: 9, color: COLORS.muted, fontWeight: '700' },
  statusIndicator: { paddingHorizontal: 6, paddingVertical: 3, borderRadius: 5 },
  statusText: { fontSize: 8, fontWeight: '800', color: 'white' },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 16 },
  infoGrid: { gap: 12 },
  infoItem: { flexDirection: 'row', alignItems: 'center' },
  infoLabel: { fontSize: 13, color: COLORS.text, fontWeight: '500', flex: 1, flexShrink: 1 },
  complaintCard: { padding: 20, borderRadius: 24, backgroundColor: COLORS.white, elevation: 2, marginBottom: 16 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text },
  complaintText: { fontSize: 14, color: COLORS.text, lineHeight: 20 },
  statusControlCard: { padding: 20, borderRadius: 24, backgroundColor: COLORS.white, elevation: 2, marginBottom: 16 },
  statusDescription: { fontSize: 12, color: COLORS.muted, marginBottom: 16, lineHeight: 18 },
  statusActionRow: { flexDirection: 'row', gap: 12 },
  actionBtn: { flex: 1, borderRadius: 12 },
  clinicalCard: { padding: 20, borderRadius: 24, backgroundColor: COLORS.white, elevation: 2, marginBottom: 16 },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: COLORS.text, marginBottom: 8 },
  tabToggleRow: { flexDirection: 'row', backgroundColor: '#f1f5f9', borderRadius: 12, padding: 4, marginBottom: 12 },
  tabToggleBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 8 },
  tabToggleBtnActive: { backgroundColor: 'white', elevation: 1 },
  tabToggleText: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
  tabToggleTextActive: { color: COLORS.secondary, fontWeight: '700' },
  canvasContainer: { height: 260, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: COLORS.border, marginBottom: 16 },
  textArea: { backgroundColor: 'white', fontSize: 14, minHeight: 90, textAlignVertical: 'top', marginBottom: 16 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  addRowBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.secondary, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  addRowBtnText: { color: 'white', fontSize: 12, fontWeight: '700' },
  medHeaderRow: { flexDirection: 'row', marginBottom: 6, paddingHorizontal: 4 },
  medHeaderCell: { fontSize: 11, fontWeight: '700', color: COLORS.muted },
  medInputRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  medInputCell: { backgroundColor: 'white', height: 38, fontSize: 12 },
  deleteRowBtn: { width: 30, height: 38, justifyContent: 'center', alignItems: 'center' },
  physicalPrescPreview: { marginTop: 8, alignItems: 'center' },
  physicalPrescImage: { width: '100%', height: 200, borderRadius: 12, resizeMode: 'cover' },
  uploadArea: { marginTop: 8, marginBottom: 16 },
  uploadBox: { borderStyle: 'dashed', borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, padding: 16, alignItems: 'center', backgroundColor: '#f8fafc' },
  uploadBoxTitle: { fontSize: 13, fontWeight: '700', color: COLORS.text, marginBottom: 2 },
  uploadBoxSub: { fontSize: 10, color: COLORS.muted, textAlign: 'center' },
  followUpRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  subLabel: { fontSize: 11, color: COLORS.muted, marginBottom: 4, fontWeight: '600' },
  pickerWrapper: { height: 40, borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, backgroundColor: 'white', justifyContent: 'center' },
  pickerSelector: { paddingHorizontal: 12, paddingVertical: 10 },
  pickerSelectorText: { fontSize: 13, color: COLORS.text },
  followUpInput: { backgroundColor: 'white', height: 40 },
  totalAmountContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.border, marginVertical: 16 },
  totalAmountLabel: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  totalAmountVal: { fontSize: 16, fontWeight: '800', color: COLORS.success },
  savePrescBtn: { borderRadius: 12, paddingVertical: 4 },
  historyCard: { padding: 20, borderRadius: 24, backgroundColor: COLORS.white, elevation: 2, marginBottom: 16 },
  emptyHistoryBox: { paddingVertical: 20, alignItems: 'center' },
  emptyHistoryText: { fontSize: 12, color: COLORS.muted, fontWeight: '600' },
  historyItem: { paddingVertical: 12 },
  historyItemHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 6 },
  historyDate: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  historyBranchChip: { backgroundColor: '#f1f5f9', height: 24, borderRadius: 6 },
  historyBranchChipText: { fontSize: 9, color: COLORS.muted, fontWeight: '700' },
  historyNotes: { fontSize: 12, color: COLORS.text, lineHeight: 18, marginBottom: 6 },
  historyMedList: { backgroundColor: '#f8fafc', padding: 10, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border },
  historyMedTitle: { fontSize: 11, fontWeight: '700', color: COLORS.muted, marginBottom: 4 },
  historyMedItem: { fontSize: 11, color: COLORS.text, lineHeight: 16 },
  historyDivider: { height: 1, backgroundColor: COLORS.border, marginTop: 14 },
  dialog: { borderRadius: 20, backgroundColor: 'white' },
  dialogTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text, textAlign: 'center' },
  dialogItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: COLORS.background },
  bullet: { width: 12, height: 12, borderRadius: 6, marginRight: 16 },
  dialogItemText: { fontSize: 14, fontWeight: '600', color: COLORS.text },
  feeCard: { padding: 20, borderRadius: 24, backgroundColor: COLORS.white, elevation: 2, marginBottom: 16 },
  feeStatusContainer: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  feeStatusLabel: { fontSize: 14, fontWeight: '600', color: COLORS.text },
  paymentChip: { height: 28, borderRadius: 8 },
  paymentRecordedBox: { padding: 16, borderRadius: 16, backgroundColor: '#f0fdf4', borderWidth: 1, borderColor: '#bbf7d0' },
  recordedText: { fontSize: 14, color: COLORS.text, marginBottom: 4 },
  recordedSub: { fontSize: 11, color: COLORS.muted },
  collectFeeForm: { gap: 14 },
  amountInputRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  amountLabel: { fontSize: 14, fontWeight: '600', color: COLORS.text },
  amountTextInput: { width: 140, height: 40, backgroundColor: 'white' },
  methodLabel: { fontSize: 13, fontWeight: '600', color: COLORS.text, marginTop: 4 },
  methodRow: { flexDirection: 'row', gap: 10 },
  methodButton: { flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', backgroundColor: '#f8fafc' },
  methodButtonSelected: { borderColor: COLORS.secondary, backgroundColor: COLORS.secondary + '15' },
  methodButtonText: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
  methodButtonTextSelected: { color: COLORS.secondary },
  recordPaymentBtn: { borderRadius: 12, marginTop: 8 },
  exactCard: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 24,
    marginBottom: 20,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  exactHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
  },
  exactIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#fef3c7',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  exactTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0f172a',
    marginBottom: 2,
  },
  exactSubtitle: {
    fontSize: 12,
    color: '#64748b',
  },
  exactRowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  exactRowLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
  },
  exactStatusPill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  exactStatusText: {
    fontSize: 11,
    fontWeight: '800',
  },
  exactAmountText: {
    fontSize: 22,
    fontWeight: '900',
    color: '#0f172a',
  },
  exactDashedDivider: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#e2e8f0',
    marginVertical: 24,
  },
  exactMethodTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: 16,
  },
  exactGridRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  exactMethodBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    backgroundColor: '#ffffff',
  },
  exactMethodBtnActive: {
    borderColor: '#3b82f6',
    backgroundColor: '#eff6ff',
  },
  exactMethodBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0f172a',
    marginLeft: 12,
  },
  exactMethodBtnTextActive: {
    color: '#2563eb',
  },
  exactPhonePeCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#5e2096',
    justifyContent: 'center',
    alignItems: 'center',
  },
  exactPhonePeText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  exactSplitContainer: {
    backgroundColor: '#f8fafc',
    borderRadius: 16,
    padding: 16,
    marginTop: 8,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  exactSplitHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  exactSplitTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0f172a',
    marginLeft: 8,
  },
  exactSplitRow: {
    marginBottom: 20,
  },
  exactSegmentedControl: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    overflow: 'hidden',
    marginBottom: 12,
  },
  exactSegmentBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderColor: '#e2e8f0',
  },
  exactSegmentText: {
    fontSize: 12,
    fontWeight: '700',
  },
  exactSplitTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    paddingTop: 16,
  },
  exactSplitTotalLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0f172a',
  },
  exactSplitTotalValue: {
    fontSize: 14,
    fontWeight: '800',
  },
  exactInfoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#eff6ff',
    padding: 14,
    borderRadius: 10,
    marginBottom: 20,
  },
  exactInfoText: {
    fontSize: 12,
    color: '#334155',
    marginLeft: 10,
    flex: 1,
  },
  exactSubmitBtn: {
    backgroundColor: '#f59e0b',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 16,
    borderRadius: 14,
  },
  exactSubmitBtnText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '800',
    marginLeft: 10,
  },
});

export default PatientDetails;
