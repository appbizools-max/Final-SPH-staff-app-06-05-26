import React, { useState, useEffect } from 'react';
import { View, StyleSheet, TouchableOpacity, Alert, Modal, TextInput } from 'react-native';
import { Text, Surface, Button, Avatar, Chip, IconButton } from 'react-native-paper';
import { db } from '../firebase';
import { doc, updateDoc, addDoc, collection, serverTimestamp, query, where, onSnapshot, getDoc } from 'firebase/firestore';
import { CheckCircle, X, Upload } from 'lucide-react-native';

async function sendPushNotification(expoPushToken, title, body, data = {}) {
  const message = {
    to: expoPushToken,
    sound: 'default',
    title: title,
    body: body,
    data: data,
  };

  try {
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(message),
    });
    console.log("[Push Notification] Send status:", response.status);
  } catch (error) {
    console.error("[Push Notification] Failed to send push:", error);
  }
}


const AppointmentCard = ({ appointment, onRefresh }) => {
  const [paymentModalVisible, setPaymentModalVisible] = useState(false);
  const [amountInput, setAmountInput] = useState('');
  const [isActivePackageMember, setIsActivePackageMember] = useState(false);

  const [requestModalVisible, setRequestModalVisible] = useState(false);
  const [requestAmountInput, setRequestAmountInput] = useState('');
  const [sendingRequest, setSendingRequest] = useState(false);

  useEffect(() => {
    if (!appointment.phone) return;
    const q = query(
      collection(db, 'package_members'),
      where('patientMobile', '==', appointment.phone)
    );
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      let active = false;
      const today = new Date().toISOString().split('T')[0];
      snapshot.forEach(snap => {
        const data = snap.data();
        if (today >= data.startDate && today <= data.endDate) {
          active = true;
        }
      });
      setIsActivePackageMember(active);
    }, (error) => {
      console.error("Error listening to package member in AppointmentCard: ", error);
    });

    return () => unsubscribe();
  }, [appointment.phone]);

  const handleMarkPaid = async () => {
    const amount = parseFloat(amountInput);
    if (isNaN(amount) || amount <= 0) {
      Alert.alert('Invalid amount', 'Please enter a valid payment amount');
      return;
    }
    try {
      const ref = doc(db, 'appointments', appointment.id);
      await updateDoc(ref, {
        paymentStatus: 'paid',
        paymentAmount: amount,
        paymentCollectedAt: serverTimestamp(),
        paymentMethod: 'cash',
        paymentId: 'MANUAL_CASH'
      });

      // 1. Log transaction to transactions collection
      await addDoc(collection(db, 'transactions'), {
        type: 'consultation',
        patientId: appointment.id,
        patientName: appointment.fullName || 'Online Patient',
        amount: amount,
        method: 'cash',
        branchId: appointment.branchId || 'Unknown',
        branchName: appointment.branchName || 'Unknown',
        recordedBy: 'Receptionist',
        paymentId: 'MANUAL_CASH',
        timestamp: serverTimestamp()
      });

      // 2. Sync online booking payments with patients visit collection for SuperAdmin Consultation Revenue Dashboard
      const cleanPhone = (appointment.phone || '').replace(/\D/g, '').slice(-10);
      const apptDate = appointment.appointmentDate || '';
      
      await addDoc(collection(db, 'patients'), {
        fullName: appointment.fullName || 'Online Patient',
        phone: cleanPhone,
        email: appointment.email || '',
        registrationId: appointment.regId || 'ONLINE',
        doctor: appointment.doctor || 'General Doctor',
        subject: appointment.subject || 'Online Appointment Consultation',
        appointmentDate: apptDate,
        paymentStatus: 'paid',
        paymentAmount: amount,
        paymentMethod: 'cash',
        paymentCollectedAt: new Date().toISOString(),
        branchId: appointment.branchId || 'Unknown',
        branchName: appointment.branchName || 'Unknown',
        source: 'UserApp',
        createdAt: new Date().toISOString()
      });

      // 3. Send receipt notification to patient
      let patientUid = appointment.patientId || null;
      if (!patientUid && cleanPhone) {
        const qPatients = query(collection(db, 'patients'), where('phone', '==', cleanPhone));
        const snapPatients = await getDocs(qPatients);
        if (!snapPatients.empty) {
          patientUid = snapPatients.docs[0].id;
        }
      }

      if (patientUid && patientUid !== 'WALKIN_USER') {
        const msgBody = `Your consultation fee of ₹${amount} is paid via CASH.`;
        await addDoc(collection(db, 'notifications'), {
          userId: patientUid,
          title: '💳 Payment Confirmed',
          body: msgBody,
          type: 'payment_receipt',
          isRead: false,
          createdAt: serverTimestamp()
        });

        // Trigger push notification if token exists
        try {
          const patientSnap = await getDoc(doc(db, 'patients', patientUid));
          if (patientSnap.exists()) {
            const token = patientSnap.data().expoPushToken;
            if (token) {
              await sendPushNotification(
                token,
                "💳 Payment Confirmed",
                msgBody,
                { type: 'payment_receipt' }
              );
            }
          }
        } catch (pushErr) {
          console.error("Error sending push notification to patient from AppointmentCard:", pushErr);
        }
      }

      setPaymentModalVisible(false);
      Alert.alert('Success', 'Payment recorded');
      onRefresh && onRefresh();
    } catch (e) {
      console.error('Error marking payment:', e);
      Alert.alert('Error', 'Failed to record payment');
    }
  };

  const handleRequestPayment = async () => {
    const amount = parseFloat(requestAmountInput);
    if (isNaN(amount) || amount <= 0) {
      Alert.alert('Invalid amount', 'Please enter a valid request amount');
      return;
    }
    setSendingRequest(true);
    try {
      const ref = doc(db, 'appointments', appointment.id);
      await updateDoc(ref, {
        paymentRequested: true,
        requestedAmount: amount,
        paymentStatus: 'pending',
        paymentRequestedAt: serverTimestamp(),
      });

      if (appointment.patientId) {
        try {
          const patientRef = doc(db, 'patients', appointment.patientId);
          const patientSnap = await getDoc(patientRef);
          if (patientSnap.exists()) {
            const token = patientSnap.data().expoPushToken;
            if (token) {
              await sendPushNotification(
                token,
                "💳 Consultation Fee Requested",
                `Please pay ₹${amount} for your consultation with Dr. ${appointment.doctor || 'your doctor'}.`
              );
              console.log("[Push Notification] Sent successfully to token:", token);
            } else {
              console.log("[Push Notification] No push token found for patient:", appointment.patientId);
            }
          }
        } catch (pushErr) {
          console.error("Error retrieving patient push token or sending push:", pushErr);
        }
      }

      setRequestModalVisible(false);
      Alert.alert('Success', 'Consultation fee requested from patient');
      onRefresh && onRefresh();
    } catch (e) {
      console.error('Error requesting payment:', e);
      Alert.alert('Error', 'Failed to request payment');
    } finally {
      setSendingRequest(false);
    }
  };


  const handleRequestAmountEdit = async () => {
    // Open a prompt to request new amount and reason
    Alert.prompt(
      'Request Amount Edit',
      'Enter the new amount and a brief reason (separate by a semicolon)',
      async (text) => {
        const [newAmtStr, reason] = text.split(';').map(t => t.trim());
        const newAmt = parseFloat(newAmtStr);
        if (isNaN(newAmt) || !reason) {
          Alert.alert('Invalid input', 'Please provide amount and reason');
          return;
        }
        try {
          await addDoc(collection(db, 'amount_requests'), {
            patientId: appointment.id,
            appointmentId: appointment.id,
            requestedAmount: newAmt,
            reason,
            status: 'pending',
            requestedBy: 'reception',
            requestedAt: serverTimestamp(),
          });
          Alert.alert('Request Sent', 'HR/Admin will review the amount change');
        } catch (e) {
          console.error('Error creating amount request:', e);
          Alert.alert('Error', 'Failed to send request');
        }
      },
      'plain-text'
    );
  };

  const handleUploadPrescription = async () => {
    // Placeholder: In a real app you would invoke an image picker and upload to storage.
    Alert.alert('Upload Prescription', 'Feature to upload prescription image will be added later.');
  };

  return (
    <Surface style={styles.card}>
      <View style={styles.header}>
        <Avatar.Text size={40} label={appointment.fullName?.charAt(0) || 'P'} />
        <View style={styles.headerInfo}>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <Text style={styles.name}>{appointment.fullName}</Text>
            {isActivePackageMember && (
              <View style={{
                backgroundColor: '#ecfdf5',
                borderColor: '#a7f3d0',
                borderWidth: 1,
                borderRadius: 6,
                paddingHorizontal: 4,
                paddingVertical: 1,
              }}>
                <Text style={{
                  color: '#059669',
                  fontSize: 7,
                  fontWeight: '800',
                  letterSpacing: 0.3
                }}>PKG</Text>
              </View>
            )}
          </View>
          <Text style={styles.sub}>Reg: {appointment.regId}</Text>
        </View>
        <Chip style={styles.statusChip} textStyle={styles.chipText}>
          {appointment.status?.toUpperCase()}
        </Chip>
      </View>

      <View style={styles.row}>
        <Text style={styles.label}>Doctor:</Text>
        <Text style={styles.value}>{appointment.doctor}</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.label}>Date:</Text>
        <Text style={styles.value}>{appointment.appointmentDate}</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.label}>Time:</Text>
        <Text style={styles.value}>{appointment.appointmentTime}</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.label}>Payment:</Text>
        <Text style={styles.value}>{appointment.paymentStatus === 'paid' ? `Paid ₹${appointment.paymentAmount}` : 'Unpaid'}</Text>
      </View>

      <View style={styles.actions}>
        {appointment.paymentStatus !== 'paid' && (
          <>
            {(appointment._type === 'online' || appointment.source === 'UserApp') && (
              <Button 
                mode="contained" 
                onPress={() => setRequestModalVisible(true)} 
                style={styles.actionBtn}
                buttonColor="#0ea5e9"
              >
                {appointment.paymentRequested ? `Requested ₹${appointment.requestedAmount}` : "Request Fee"}
              </Button>
            )}
            <Button mode="contained" onPress={() => setPaymentModalVisible(true)} style={styles.actionBtn}>
              Mark Paid
            </Button>
          </>
        )}
        <Button mode="outlined" onPress={handleRequestAmountEdit} style={styles.actionBtn}>
          Request Amount Edit
        </Button>
        <Button mode="text" onPress={handleUploadPrescription} style={styles.actionBtn}>
          Upload Prescription
        </Button>
      </View>

      {/* Payment Modal */}
      <Modal visible={paymentModalVisible} transparent animationType="slide" onRequestClose={() => setPaymentModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Enter payment amount</Text>
            <TextInput
              placeholder="Amount (e.g. 500)"
              keyboardType="numeric"
              value={amountInput}
              onChangeText={setAmountInput}
              style={styles.amountInput}
            />
            <View style={styles.modalButtons}>
              <Button mode="contained" onPress={handleMarkPaid}>Save</Button>
              <Button mode="text" onPress={() => setPaymentModalVisible(false)}>Cancel</Button>
            </View>
          </View>
        </View>
      </Modal>

      {/* Request Modal */}
      <Modal visible={requestModalVisible} transparent animationType="slide" onRequestClose={() => setRequestModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Request Consultation Fee</Text>
            <Text style={{ fontSize: 11, color: '#64748b', marginBottom: 12 }}>
              Enter the consultation fee to request from {appointment.fullName || 'the patient'}. They will receive an app notification to pay online.
            </Text>
            <TextInput
              placeholder="Amount (e.g. 500)"
              keyboardType="numeric"
              value={requestAmountInput}
              onChangeText={setRequestAmountInput}
              style={styles.amountInput}
            />
            <View style={styles.modalButtons}>
              <Button mode="contained" onPress={handleRequestPayment} loading={sendingRequest} buttonColor="#0ea5e9">Send Request</Button>
              <Button mode="text" onPress={() => setRequestModalVisible(false)} textColor="#64748b">Cancel</Button>
            </View>
          </View>
        </View>
      </Modal>
    </Surface>
  );
};

const styles = StyleSheet.create({
  card: {
    marginVertical: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#fff',
    elevation: 2,
  },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  headerInfo: { marginLeft: 12, flex: 1 },
  name: { fontSize: 16, fontWeight: '600' },
  sub: { fontSize: 12, color: '#64748b' },
  statusChip: { backgroundColor: '#f59e0b' },
  chipText: { color: '#fff' },
  row: { flexDirection: 'row', marginVertical: 2 },
  label: { fontWeight: '500', width: 80 },
  value: { flex: 1 },
  actions: { flexDirection: 'row', marginTop: 12, justifyContent: 'space-between' },
  actionBtn: { flex: 1, marginHorizontal: 4 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { backgroundColor: '#fff', padding: 20, borderRadius: 12, width: '80%' },
  modalTitle: { fontSize: 18, marginBottom: 12, fontWeight: '600' },
  amountInput: { borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 8, padding: 8, marginBottom: 12 },
  modalButtons: { flexDirection: 'row', justifyContent: 'space-between' },
});

export default AppointmentCard;
