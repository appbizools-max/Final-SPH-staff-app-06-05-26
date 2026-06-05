import React, { useState, useEffect, useCallback } from 'react';
import {
  View, StyleSheet, ScrollView, TouchableOpacity,
  Image, RefreshControl, Linking, Alert, Dimensions, Modal
} from 'react-native';
import { Text, Surface, ActivityIndicator, Chip, Avatar } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { db } from '../../firebase';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
import {
  ChevronLeft, User, Phone, Mail, MapPin, Calendar, Clock,
  UserCheck, Clipboard, CheckCircle2, AlertCircle, IndianRupee,
  Image as ImageIcon, ChevronRight, FileText, Stethoscope, X
} from 'lucide-react-native';

const { width: SCREEN_W } = Dimensions.get('window');

const COLORS = {
  primary: '#a8ce3a',
  secondary: '#258ec8',
  text: '#0f172a',
  muted: '#64748b',
  background: '#f8fafc',
  white: '#ffffff',
  border: '#e2e8f0',
  success: '#10b981',
  warning: '#f59e0b',
  danger: '#ef4444',
};

// ── Status helpers ────────────────────────────────────────────────────────────
const statusConfig = {
  waiting:        { color: '#f59e0b', bg: '#fffbeb', label: 'Waiting' },
  'in-consultation': { color: '#258ec8', bg: '#eff6ff', label: 'In Consultation' },
  completed:      { color: '#10b981', bg: '#ecfdf5', label: 'Completed' },
  done:           { color: '#10b981', bg: '#ecfdf5', label: 'Completed' },
};

const getStatus = (s) => statusConfig[s] || { color: '#64748b', bg: '#f1f5f9', label: s || 'Unknown' };

// ── Info Row helper ───────────────────────────────────────────────────────────
const InfoRow = ({ icon: Icon, label, value }) =>
  value ? (
    <View style={s.infoRow}>
      <Icon size={15} color={COLORS.muted} style={s.infoIcon} />
      <Text style={s.infoLabel}>{label}: </Text>
      <Text style={s.infoValue} numberOfLines={2}>{value}</Text>
    </View>
  ) : null;

// ── Section header helper ─────────────────────────────────────────────────────
const SectionHead = ({ title, icon: Icon, color = COLORS.secondary }) => (
  <View style={s.sectionHead}>
    <Icon size={16} color={color} style={{ marginRight: 8 }} />
    <Text style={s.sectionHeadText}>{title}</Text>
  </View>
);

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════════════════════
const PatientProfile = ({ route, navigation }) => {
  const { patientId } = route.params;

  const [patient,  setPatient]  = useState(null);
  const [visits,   setVisits]   = useState([]);   // all completed visits (by phone)
  const [loading,  setLoading]  = useState(true);
  const [refresh,  setRefresh]  = useState(false);
  const [expandedVisit, setExpandedVisit] = useState(null);

  // Lightbox States
  const [lightboxIndex, setLightboxIndex] = useState(-1);
  const [lightboxImages, setLightboxImages] = useState([]);

  // ── fetch ───────────────────────────────────────────────────────────────────
  const fetchAll = useCallback(async () => {
    try {
      // 1. patient record (try patients, fallback to appointments for online bookings)
      let docSnap = await getDoc(doc(db, 'patients', patientId));
      let data;
      if (docSnap.exists()) {
        data = { id: docSnap.id, ...docSnap.data() };
      } else {
        docSnap = await getDoc(doc(db, 'appointments', patientId));
        if (docSnap.exists()) {
          const appt = docSnap.data();
          
          let formattedDate = appt.dateString || appt.date || 'No Date';
          if (formattedDate.includes('-')) {
            const parts = formattedDate.split('-');
            if (parts.length === 3) {
              formattedDate = `${parts[2]}/${parts[1]}/${parts[0]}`; // DD/MM/YYYY
            }
          }

          data = {
            id: docSnap.id,
            fullName: appt.patientName || 'Online Patient',
            regId: 'ONLINE',
            phone: appt.phone || 'N/A',
            email: appt.email || '',
            appointmentDate: formattedDate,
            appointmentTime: appt.timeSlot || 'N/A',
            doctor: appt.doctorName ? (appt.doctorName.startsWith('Dr.') ? appt.doctorName : `Dr. ${appt.doctorName}`) : 'General Doctor',
            status: appt.status === 'pending' ? 'waiting' : (appt.status || 'waiting'),
            complaint: appt.subject || 'Online Consultation Intake',
            source: 'Patient App',
            createdAt: appt.createdAt
          };
        } else {
          Alert.alert('Not Found', 'Patient profile or booking details could not be found.');
          navigation.goBack();
          return;
        }
      }
      setPatient(data);

      // 2. all visits for same phone number
      if (data.phone) {
        const q = query(collection(db, 'patients'), where('phone', '==', data.phone));
        const snap = await getDocs(q);
        const all = [];
        snap.forEach(d => all.push({ id: d.id, ...d.data() }));
        // sort newest first
        all.sort((a, b) => {
          const ta = a.createdAt?.toDate?.() ?? (a.createdAt ? new Date(a.createdAt) : 0);
          const tb = b.createdAt?.toDate?.() ?? (b.createdAt ? new Date(b.createdAt) : 0);
          return tb - ta;
        });
        setVisits(all);
      }
    } catch (e) {
      console.error('PatientProfile fetch error:', e);
    } finally {
      setLoading(false);
      setRefresh(false);
    }
  }, [patientId]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const onRefresh = () => { setRefresh(true); fetchAll(); };

  // ── loading ─────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <SafeAreaView style={s.container} edges={['top']}>
        <View style={s.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
            <ChevronLeft size={22} color={COLORS.text} />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Patient Profile</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={s.centered}>
          <ActivityIndicator size="large" color={COLORS.secondary} />
          <Text style={{ color: COLORS.muted, marginTop: 10, fontWeight: '600' }}>Loading profile…</Text>
        </View>
      </SafeAreaView>
    );
  }

  const st = getStatus(patient?.status);
  const initials = patient?.fullName
    ? patient.fullName.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase()
    : 'P';

  // collect all uploaded image URLs from this patient record
  const uploadedImages = [];
  const prescUrls = patient?.prescriptionUrls || (patient?.prescriptionUrl ? [patient.prescriptionUrl] : []);
  prescUrls.forEach((url, i) => uploadedImages.push({ url, label: prescUrls.length > 1 ? `Prescription ${i+1}` : 'Prescription' }));
  if (patient?.diagnosisDrawingUrl)  uploadedImages.push({ url: patient.diagnosisDrawingUrl, label: 'Diagnosis Drawing' });
  if (patient?.patientPhoto)         uploadedImages.push({ url: patient.patientPhoto, label: 'Patient Photo' });
  // additional images array if stored
  if (Array.isArray(patient?.uploadedImages)) {
    patient.uploadedImages.forEach((u, i) =>
      uploadedImages.push({ url: typeof u === 'string' ? u : u.url, label: u.label || `Image ${i + 1}` })
    );
  }

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      {/* ── Header ─────────────────────────────────────────── */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
          <ChevronLeft size={22} color={COLORS.text} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Patient Profile</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refresh} onRefresh={onRefresh}
            colors={[COLORS.secondary]} tintColor={COLORS.secondary} />
        }
      >

        {/* ── PROFILE HERO CARD ─────────────────────────────── */}
        <Surface style={s.heroCard}>
          {/* Avatar */}
          <View style={s.heroTop}>
            {patient?.patientPhoto ? (
              <Image source={{ uri: patient.patientPhoto }} style={s.heroAvatar} />
            ) : (
              <View style={s.heroAvatarPlaceholder}>
                <Text style={s.heroAvatarInitials}>{initials}</Text>
              </View>
            )}

            <View style={s.heroMeta}>
              <Text style={s.heroName}>{patient?.fullName}</Text>
              {patient?.regId ? (
                <Text style={s.heroRegId}>ID: {patient.regId}</Text>
              ) : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                {patient?.gender || patient?.age ? (
                  <View style={s.heroBadge}>
                    <Text style={s.heroBadgeText}>
                      {[patient?.gender, patient?.age ? `${patient.age} yrs` : null].filter(Boolean).join(' • ')}
                    </Text>
                  </View>
                ) : null}
                <View style={[s.heroBadge, { backgroundColor: st.bg }]}>
                  <Text style={[s.heroBadgeText, { color: st.color }]}>{st.label}</Text>
                </View>
                <View style={[s.heroBadge, {
                  backgroundColor: patient?.paymentStatus === 'paid' ? '#ecfdf5' : '#fef2f2'
                }]}>
                  <Text style={[s.heroBadgeText, {
                    color: patient?.paymentStatus === 'paid' ? COLORS.success : COLORS.danger
                  }]}>
                    {patient?.paymentStatus === 'paid'
                      ? `PAID ₹${patient.paymentAmount || ''}`
                      : 'UNPAID'}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          <View style={s.divider} />

          {/* Contact details */}
          <View style={s.infoGrid}>
            <InfoRow icon={Phone}     label="Phone"   value={patient?.phone} />
            <InfoRow icon={Mail}      label="Email"   value={patient?.email} />
            <InfoRow icon={MapPin}    label="Address" value={patient?.address} />
            <InfoRow icon={Calendar}  label="Appt Date"  value={patient?.appointmentDate} />
            <InfoRow icon={Clock}     label="Appt Time"  value={patient?.appointmentTime} />
            <InfoRow icon={UserCheck} label="Doctor"  value={patient?.doctor} />
            <InfoRow icon={Clipboard} label="Complaint" value={patient?.complaint} />
            <InfoRow icon={Stethoscope} label="Source" value={patient?.source} />
            {patient?.followUpDate ? (
              <InfoRow icon={Calendar} label="Follow-up" value={`${patient.followUpDate} (${patient.followUpInterval || ''})`} />
            ) : null}
          </View>
        </Surface>

        {/* ── DIAGNOSIS NOTES (current visit) ──────────────── */}
        {(patient?.diagnosisNotes || patient?.diagnosisDrawingUrl) && (
          <Surface style={s.card}>
            <SectionHead title="Diagnosis Notes" icon={FileText} color="#7c3aed" />
            {patient?.diagnosisNotes ? (
              <Text style={s.diagnosisText}>{patient.diagnosisNotes}</Text>
            ) : null}
            {patient?.diagnosisDrawingUrl ? (
              <Image
                source={{ uri: patient.diagnosisDrawingUrl }}
                style={s.diagnosisImage}
                resizeMode="contain"
              />
            ) : null}
          </Surface>
        )}

        {/* ── MEDICINES (current visit) ─────────────────────── */}
        {patient?.medicines?.length > 0 && (
          <Surface style={s.card}>
            <SectionHead title="Prescribed Medicines" icon={Clipboard} color={COLORS.success} />
            {patient.medicines.map((m, i) => (
              <View key={i} style={s.medRow}>
                <View style={s.medDot} />
                <Text style={s.medName}>{m.name}</Text>
                <Text style={s.medMeta}>{m.dosage}  ·  {m.days} days</Text>
                {m.price ? <Text style={s.medPrice}>₹{m.price}</Text> : null}
              </View>
            ))}
          </Surface>
        )}

        {/* ── UPLOADED IMAGES ────────────────────────────────── */}
        {uploadedImages.length > 0 && (
          <Surface style={s.card}>
            <SectionHead title="Uploaded Images & Files" icon={ImageIcon} color="#db2777" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 4 }}>
              {uploadedImages.map((img, i) => (
                <TouchableOpacity
                  key={i}
                  style={s.imageThumb}
                  onPress={() => {
                    setLightboxImages(uploadedImages.map(img => img.url));
                    setLightboxIndex(i);
                  }}
                >
                  <Image source={{ uri: img.url }} style={s.thumbImg} resizeMode="cover" />
                  <Text style={s.thumbLabel} numberOfLines={1}>{img.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </Surface>
        )}

        {/* ── VISIT HISTORY ─────────────────────────────────── */}
        <Surface style={s.card}>
          <SectionHead title={`Visit History (${visits.length})`} icon={Calendar} color={COLORS.primary} />

          {visits.length === 0 ? (
            <View style={s.emptyBox}>
              <AlertCircle size={28} color="#cbd5e1" />
              <Text style={s.emptyText}>No visit records found.</Text>
            </View>
          ) : (
            visits.map((visit, idx) => {
              const vst = getStatus(visit.status);
              const isExpanded = expandedVisit === visit.id;
              const isCurrentVisit = visit.id === patientId;

              // collect images for this visit
              const vImages = [];
              const vPrescUrls = visit.prescriptionUrls || (visit.prescriptionUrl ? [visit.prescriptionUrl] : []);
              vPrescUrls.forEach((url, i) => vImages.push({ url, label: vPrescUrls.length > 1 ? `Prescription ${i+1}` : 'Prescription' }));
              if (visit.diagnosisDrawingUrl) vImages.push({ url: visit.diagnosisDrawingUrl, label: 'Diagnosis Drawing' });

              return (
                <View key={visit.id} style={[s.visitItem, idx < visits.length - 1 && s.visitBorder]}>
                  {/* Visit summary row */}
                  <TouchableOpacity
                    style={s.visitSummaryRow}
                    onPress={() => setExpandedVisit(isExpanded ? null : visit.id)}
                  >
                    <View style={[s.visitDot, { backgroundColor: vst.color }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={s.visitDate}>
                        {visit.appointmentDate || 'Unknown date'}
                        {isCurrentVisit ? ' (Current)' : ''}
                      </Text>
                      <Text style={s.visitSubLine}>
                        Dr. {visit.doctor || 'Unassigned'} · {visit.branchName || 'Branch'}
                      </Text>
                    </View>
                    <View style={[s.visitStatusBadge, { backgroundColor: vst.bg }]}>
                      <Text style={[s.visitStatusText, { color: vst.color }]}>{vst.label}</Text>
                    </View>
                    <ChevronRight
                      size={16}
                      color={COLORS.muted}
                      style={{ transform: [{ rotate: isExpanded ? '90deg' : '0deg' }] }}
                    />
                  </TouchableOpacity>

                  {/* Expanded visit details */}
                  {isExpanded && (
                    <View style={s.visitExpanded}>
                      {visit.complaint ? (
                        <Text style={s.visitDetail}>
                          <Text style={s.visitDetailLabel}>Complaint: </Text>
                          {visit.complaint}
                        </Text>
                      ) : null}
                      {visit.diagnosisNotes ? (
                        <Text style={s.visitDetail}>
                          <Text style={s.visitDetailLabel}>Diagnosis: </Text>
                          {visit.diagnosisNotes}
                        </Text>
                      ) : null}
                      {visit.medicines?.length > 0 && (
                        <View style={{ marginTop: 8 }}>
                          <Text style={s.visitDetailLabel}>Medicines:</Text>
                          {visit.medicines.map((m, mi) => (
                            <Text key={mi} style={s.visitMedItem}>
                              • {m.name}  {m.dosage}  ·  {m.days} days
                            </Text>
                          ))}
                        </View>
                      )}
                      {visit.paymentStatus === 'paid' ? (
                        <Text style={s.visitDetail}>
                          <Text style={s.visitDetailLabel}>Payment: </Text>
                          ₹{visit.paymentAmount} via {visit.paymentMethod?.toUpperCase()}
                        </Text>
                      ) : null}
                      {visit.followUpDate ? (
                        <Text style={s.visitDetail}>
                          <Text style={s.visitDetailLabel}>Follow-up: </Text>
                          {visit.followUpDate}
                        </Text>
                      ) : null}

                      {/* Images inside visit */}
                      {vImages.length > 0 && (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
                          {vImages.map((img, ii) => (
                            <TouchableOpacity
                              key={ii}
                              style={s.imageThumb}
                              onPress={() => {
                                setLightboxImages(vImages.map(img => img.url));
                                setLightboxIndex(ii);
                              }}
                            >
                              <Image source={{ uri: img.url }} style={s.thumbImg} resizeMode="cover" />
                              <Text style={s.thumbLabel} numberOfLines={1}>{img.label}</Text>
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      )}

                      {/* Link to full patient file if not current visit */}
                      {!isCurrentVisit && (
                        <TouchableOpacity
                          style={s.openFileBtn}
                          onPress={() => navigation.push('PatientDetails', { patientId: visit.id })}
                        >
                          <Text style={s.openFileBtnText}>Open Full File</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                </View>
              );
            })
          )}
        </Surface>

        <View style={{ height: 50 }} />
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
      </ScrollView>
    </SafeAreaView>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  // Header
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12,
    backgroundColor: COLORS.white, borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  backBtn: { padding: 8, borderRadius: 12, backgroundColor: '#f1f5f9' },
  headerTitle: { fontSize: 17, fontWeight: '800', color: COLORS.text },
  editBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 10, backgroundColor: COLORS.secondary },
  editBtnText: { color: 'white', fontWeight: '700', fontSize: 13 },

  scroll: { padding: 16, paddingBottom: 40 },
  card: { padding: 18, borderRadius: 20, backgroundColor: COLORS.white, elevation: 2, marginBottom: 14 },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 14 },

  // Hero card
  heroCard: { padding: 18, borderRadius: 20, backgroundColor: COLORS.white, elevation: 3, marginBottom: 14 },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start' },
  heroAvatar: { width: 76, height: 76, borderRadius: 38, borderWidth: 2, borderColor: COLORS.border },
  heroAvatarPlaceholder: {
    width: 76, height: 76, borderRadius: 38,
    backgroundColor: COLORS.secondary + '18',
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 2, borderColor: COLORS.secondary + '30',
  },
  heroAvatarInitials: { fontSize: 26, fontWeight: '900', color: COLORS.secondary },
  heroMeta: { flex: 1, marginLeft: 14 },
  heroName: { fontSize: 20, fontWeight: '800', color: COLORS.text, lineHeight: 24 },
  heroRegId: { fontSize: 12, fontWeight: '700', color: COLORS.secondary, marginTop: 3 },
  heroBadge: {
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8,
    backgroundColor: '#f1f5f9',
  },
  heroBadgeText: { fontSize: 10, fontWeight: '800', color: COLORS.muted },

  // Info rows
  infoGrid: { gap: 10 },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start' },
  infoIcon: { marginRight: 8, marginTop: 1 },
  infoLabel: { fontSize: 13, fontWeight: '700', color: COLORS.muted, minWidth: 72 },
  infoValue: { flex: 1, fontSize: 13, color: COLORS.text, fontWeight: '500', lineHeight: 18 },

  // Section head
  sectionHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  sectionHeadText: { fontSize: 14, fontWeight: '800', color: COLORS.text },

  // Diagnosis
  diagnosisText: { fontSize: 14, color: COLORS.text, lineHeight: 21, marginBottom: 8 },
  diagnosisImage: { width: '100%', height: 180, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, backgroundColor: '#f8fafc' },

  // Medicines
  medRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  medDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: COLORS.secondary, marginRight: 10 },
  medName: { flex: 1, fontSize: 13, fontWeight: '700', color: COLORS.text },
  medMeta: { fontSize: 11, color: COLORS.muted, fontWeight: '600', marginRight: 8 },
  medPrice: { fontSize: 11, fontWeight: '800', color: COLORS.success },

  // Images
  imageThumb: { marginRight: 12, alignItems: 'center', width: 100 },
  thumbImg: { width: 100, height: 100, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, backgroundColor: '#f1f5f9' },
  thumbLabel: { fontSize: 10, fontWeight: '700', color: COLORS.muted, marginTop: 4, textAlign: 'center' },

  // Visit items
  visitItem: { paddingVertical: 12 },
  visitBorder: { borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  visitSummaryRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  visitDot: { width: 10, height: 10, borderRadius: 5 },
  visitDate: { fontSize: 13, fontWeight: '800', color: COLORS.text },
  visitSubLine: { fontSize: 11, color: COLORS.muted, marginTop: 2, fontWeight: '600' },
  visitStatusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  visitStatusText: { fontSize: 10, fontWeight: '800' },

  visitExpanded: { marginTop: 12, paddingLeft: 20 },
  visitDetail: { fontSize: 13, color: COLORS.text, lineHeight: 20, marginBottom: 4 },
  visitDetailLabel: { fontWeight: '700', color: COLORS.muted },
  visitMedItem: { fontSize: 12, color: COLORS.text, marginTop: 3, paddingLeft: 4 },
  openFileBtn: {
    marginTop: 12, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 10,
    backgroundColor: COLORS.secondary + '15', alignSelf: 'flex-start'
  },
  openFileBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.secondary },

  // Empty state
  emptyBox: { alignItems: 'center', paddingVertical: 20 },
  emptyText: { marginTop: 8, color: COLORS.muted, fontSize: 13, fontWeight: '600' },
});

export default PatientProfile;
