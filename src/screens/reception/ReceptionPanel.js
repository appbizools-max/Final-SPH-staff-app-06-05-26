import React, { useState, useEffect } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, Alert, Image, Keyboard, RefreshControl, TextInput, FlatList } from 'react-native';
import { Text, Surface, Button, FAB, Searchbar, Chip, Avatar, ActivityIndicator, IconButton } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { db, auth } from '../../firebase';
import AppointmentCard from '../../components/AppointmentCard';
import { signOut } from 'firebase/auth';
import { collection, query, where, getDocs, onSnapshot } from 'firebase/firestore';
import { User, Phone, Clipboard, Calendar, Search, RefreshCw, ChevronRight, MapPin, UserCheck, Clock, CheckCircle, Home, CalendarPlus, Fingerprint, Users, LogOut, X } from 'lucide-react-native';
const COLORS = {
  primary: '#a8ce3a',      // SPH Lime Green
  secondary: '#258ec8',    // SPH Soft Blue
  success: '#10b981',      // SPH Success Green
  warning: '#f59e0b',      // Pending/Waiting Amber
  text: '#0f172a',         // Deep slate dark text
  muted: '#64748b',        // Muted grey text
  background: '#f8fafc',   // Off-white slate background
  white: '#ffffff',
  border: '#e2e8f0',       // Border line grey
};


const getAppointmentTimestamp = (dateStr, timeStr) => {
  if (!dateStr) return 0;

  let day = 1, month = 0, year = 1970;
  if (typeof dateStr === 'string' && dateStr.includes('/')) {
    const parts = dateStr.split('/');
    if (parts.length === 3) {
      day = parseInt(parts[0], 10);
      month = parseInt(parts[1], 10) - 1;
      year = parseInt(parts[2], 10);
    }
  } else if (typeof dateStr === 'string' && dateStr.includes('-')) {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        year = parseInt(parts[0], 10);
        month = parseInt(parts[1], 10) - 1;
        day = parseInt(parts[2], 10);
      } else {
        day = parseInt(parts[0], 10);
        month = parseInt(parts[1], 10) - 1;
        year = parseInt(parts[2], 10);
      }
    }
  } else {
    try {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) {
        return d.getTime();
      }
    } catch (e) { }
  }

  let hours = 0;
  let minutes = 0;
  if (typeof timeStr === 'string') {
    const cleanTime = timeStr.trim().toUpperCase();
    const isPM = cleanTime.includes('PM');
    const timeParts = cleanTime.replace(/[APM]/g, '').trim().split(':');
    if (timeParts.length >= 2) {
      let h = parseInt(timeParts[0], 10);
      const m = parseInt(timeParts[1], 10);
      if (isPM && h < 12) h += 12;
      if (!isPM && h === 12) h = 0;
      hours = h;
      minutes = m;
    }
  }

  return new Date(year, month, day, hours, minutes).getTime();
};

const isTodayOrFuture = (dateStr) => {
  if (!dateStr) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let day = 1, month = 0, year = 1970;
  if (typeof dateStr === 'string' && dateStr.includes('/')) {
    const parts = dateStr.split('/');
    if (parts.length === 3) {
      day = parseInt(parts[0], 10);
      month = parseInt(parts[1], 10) - 1;
      year = parseInt(parts[2], 10);
    }
  } else if (typeof dateStr === 'string' && dateStr.includes('-')) {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        year = parseInt(parts[0], 10);
        month = parseInt(parts[1], 10) - 1;
        day = parseInt(parts[2], 10);
      } else {
        day = parseInt(parts[0], 10);
        month = parseInt(parts[1], 10) - 1;
        year = parseInt(parts[2], 10);
      }
    }
  } else {
    try {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) {
        d.setHours(0, 0, 0, 0);
        return d.getTime() >= today.getTime();
      }
    } catch (e) { }
  }

  const apptDate = new Date(year, month, day);
  apptDate.setHours(0, 0, 0, 0);
  return apptDate.getTime() >= today.getTime();
};

const ReceptionPanel = ({ navigation, setActiveTab, activeTab, mode = 'all' }) => {
  const { userData } = useAuth();
  const [internalMode, setInternalMode] = useState(mode);
  const [activePackageMobiles, setActivePackageMobiles] = useState(new Set());

  useEffect(() => {
    const q = query(collection(db, 'package_members'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const mobiles = new Set();
      const today = new Date().toISOString().split('T')[0];
      snapshot.forEach(doc => {
        const data = doc.data();
        if (today >= data.startDate && today <= data.endDate) {
          mobiles.add(data.patientMobile);
        }
      });
      setActivePackageMobiles(mobiles);
    }, (error) => {
      console.error("Error listening to package members in reception panel: ", error);
    });

    return () => unsubscribe();
  }, []);
  const [loading, setLoading] = useState(false);
  // Real-time lists for local instant search matching
  const [allPatients, setAllPatients] = useState([]);
  const [filteredPatients, setFilteredPatients] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchApplied, setIsSearchApplied] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  // Dynamic status counters
  const [stats, setStats] = useState({
    total: 0,
    waiting: 0,
    completed: 0
  });
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = React.useCallback(async () => {
    setRefreshing(true);
    try {
      await fetchAllPatients(true);
    } catch (e) {
      console.error("Refresh error:", e);
    } finally {
      setRefreshing(false);
    }
  }, [userData]);

  // Monitor virtual keyboard
  useEffect(() => {
    const showSubscription = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hideSubscription = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (e) {
      console.error("Logout error:", e);
    }
  };

  // Fetch patient bookings under active branch (Consolidated walk-in & online appointments)
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const fetchAllPatients = (forceLoading = false) => {
    setRefreshTrigger(prev => prev + 1);
  };
  useEffect(() => {
    if (!userData?.branchId) {
      return;
    }

    setLoading(true);

    const branchVariations = new Set();
    branchVariations.add(userData.branchId);
    if (userData.branchName) branchVariations.add(userData.branchName);

    const checkAndAdd = (name) => {
      if (!name) return;
      const lower = name.toLowerCase();
      if (lower.includes('kphb')) {
        branchVariations.add('KPHB');
        branchVariations.add('KPHB Branch');
      } else if (lower.includes('chnr') || lower.includes('chandanagar') || lower.includes('chandnagar')) {
        branchVariations.add('CHNR');
        branchVariations.add('CHNR Branch');
        branchVariations.add('Chandanagar');
        branchVariations.add('CHANDNAGAR');
      } else if (lower.includes('dsnr') || lower.includes('dilsukhnagar') || lower.includes('dilshuknagar')) {
        branchVariations.add('DSNR');
        branchVariations.add('DSNR Branch');
        branchVariations.add('Dilsukhnagar');
        branchVariations.add('Dilshuknagar');
        branchVariations.add('Dilshuknagar(DSNR)');
      } else if (lower.includes('nallagandla')) {
        branchVariations.add('Nallagandla');
        branchVariations.add('Nallagandla Branch');
      }
    };

    checkAndAdd(userData.branchId);
    checkAndAdd(userData.branchName);
    const branchNames = Array.from(branchVariations);

    const normalizeBranch = (branch) => {
      if (!branch) return '';
      const str = branch.toLowerCase().trim();
      if (str.includes('kphb')) return 'kphb';
      if (str.includes('chnr') || str.includes('chandanagar') || str.includes('chandnagar')) return 'chnr';
      if (str.includes('dsnr') || str.includes('dilsukhnagar') || str.includes('dilshuknagar')) return 'dsnr';
      if (str.includes('nallagandla')) return 'nallagandla';
      return str.replace(/\s*branch\s*/i, '').trim();
    };

    const isTodayDate = (dateStr) => {
      if (!dateStr) return false;
      const today = new Date();
      const tDay = today.getDate();
      const tMonth = today.getMonth();
      const tYear = today.getFullYear();
      if (typeof dateStr === 'string' && dateStr.includes('/')) {
        const parts = dateStr.split('/');
        if (parts.length === 3) {
          if (parts[0].length === 4) { return parseInt(parts[0], 10) === tYear && parseInt(parts[1], 10) - 1 === tMonth && parseInt(parts[2], 10) === tDay; }
          else { return parseInt(parts[2], 10) === tYear && parseInt(parts[1], 10) - 1 === tMonth && parseInt(parts[0], 10) === tDay; }
        }
      }
      if (typeof dateStr === 'string' && dateStr.includes('-')) {
        const parts = dateStr.split('-');
        if (parts.length === 3) {
          if (parts[0].length === 4) { return parseInt(parts[0], 10) === tYear && parseInt(parts[1], 10) - 1 === tMonth && parseInt(parts[2], 10) === tDay; }
          else { return parseInt(parts[2], 10) === tYear && parseInt(parts[1], 10) - 1 === tMonth && parseInt(parts[0], 10) === tDay; }
        }
      }
      try { const parsed = new Date(dateStr); if (!isNaN(parsed.getTime())) { return parsed.getDate() === tDay && parsed.getMonth() === tMonth && parsed.getFullYear() === tYear; } } catch (e) { }
      return false;
    };

    const isTodayOrPastDate = (dateStr) => {
      if (!dateStr) return true; // fallback
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      let d = null;
      if (typeof dateStr === 'string' && dateStr.includes('/')) {
        const parts = dateStr.split('/');
        if (parts.length === 3) {
          if (parts[0].length === 4) { d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10)); }
          else { d = new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10)); }
        }
      } else if (typeof dateStr === 'string' && dateStr.includes('-')) {
        const parts = dateStr.split('-');
        if (parts.length === 3) {
          if (parts[0].length === 4) { d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10)); }
          else { d = new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10)); }
        }
      } else {
        try { d = new Date(dateStr); } catch (e) { }
      }

      if (d && !isNaN(d.getTime())) {
        d.setHours(0, 0, 0, 0);
        return d.getTime() <= today.getTime();
      }
      return true;
    };

    let walkins = [];
    let onlineBookings = [];

    const processAndMerge = () => {
      const combined = [...walkins, ...onlineBookings];

      // Sort in-memory date-wise: earliest scheduled date & time first
      const sortedData = combined.sort((a, b) => {
        const timeA = getAppointmentTimestamp(a.appointmentDate, a.appointmentTime);
        const timeB = getAppointmentTimestamp(b.appointmentDate, b.appointmentTime);
        if (timeA !== timeB) {
          return timeA - timeB;
        }
        const createA = (a.createdAt && typeof a.createdAt.toDate === 'function') ? a.createdAt.toDate() : (a.createdAt ? new Date(a.createdAt) : 0);
        const createB = (b.createdAt && typeof b.createdAt.toDate === 'function') ? b.createdAt.toDate() : (b.createdAt ? new Date(b.createdAt) : 0);
        return createA - createB;
      });

      const targetPatients = sortedData.filter(patient => {
        if (internalMode === 'rescheduled') {
          return patient.isRescheduled === true;
        } else {
          // Unified list: show both completed and active queue appointments for today/past dates
          return isTodayOrPastDate(patient.appointmentDate);
        }
      });

      if (internalMode === 'rescheduled') {
        targetPatients.sort((a, b) => {
          const timeA = getAppointmentTimestamp(a.appointmentDate, a.appointmentTime);
          const timeB = getAppointmentTimestamp(b.appointmentDate, b.appointmentTime);
          return timeA - timeB;
        });
      }

      setAllPatients(targetPatients);
      setFilteredPatients(targetPatients);

      // Stats
      const totalCount = sortedData.length;
      const waitingCount = sortedData.filter(p => p.status === 'waiting' || p.status === 'pending' || p.status === 'confirmed').length;
      const completedCount = sortedData.filter(p => p.status === 'completed' || p.status === 'done').length;

      setStats({
        total: totalCount,
        waiting: waitingCount,
        completed: completedCount
      });
      setLoading(false);
    };

    // 1. Listen to walk-ins from 'patients'
    const qPatients = query(
      collection(db, 'patients'),
      where('branchId', 'in', branchNames)
    );
    const unsubPatients = onSnapshot(qPatients, (snapshot) => {
      walkins = snapshot.docs.map(doc => ({ id: doc.id, _type: 'walkin', ...doc.data() }));
      processAndMerge();
    }, (error) => {
      console.error("Error listening to branch patients: ", error);
      setLoading(false);
    });

    // 2. Listen to online appointments from 'appointments'
    const qAllAppts = query(
      collection(db, 'appointments'),
      where('branchId', 'in', branchNames)
    );
    const unsubAppts = onSnapshot(qAllAppts, (snapshot) => {
      onlineBookings = [];
      snapshot.forEach(doc => {
        const appt = doc.data();
        const normApptBranchId = normalizeBranch(appt.branchId);
        const normApptBranchName = normalizeBranch(appt.branchName);
        
        let matchBranch = false;
        for (const b of branchNames) {
          const normB = normalizeBranch(b);
          if (b === appt.branchId || b === appt.branchName || (normB && (normB === normApptBranchId || normB === normApptBranchName))) {
            matchBranch = true;
            break;
          }
        }

        if (matchBranch || !userData?.branchId) {
          let formattedDate = appt.dateString || appt.date || 'No Date';
          if (typeof formattedDate === 'string' && formattedDate.includes('T')) {
            formattedDate = formattedDate.split('T')[0];
          }
          if (typeof formattedDate === 'string' && formattedDate.includes('-')) {
            const parts = formattedDate.split('-');
            if (parts.length === 3) {
              if (parts[0].length === 4) {
                formattedDate = `${parts[2]}/${parts[1]}/${parts[0]}`; // YYYY-MM-DD -> DD/MM/YYYY
              }
            }
          }

          onlineBookings.push({
            id: doc.id,
            _type: 'online',
            fullName: appt.patientName || appt.fullName || 'Online Patient',
            regId: 'ONLINE',
            phone: appt.phone || appt.patientPhone || 'N/A',
            email: appt.email || '',
            appointmentDate: formattedDate,
            appointmentTime: appt.timeSlot || 'N/A',
            doctor: appt.doctorName ? (appt.doctorName.startsWith('Dr.') ? appt.doctorName : `Dr. ${appt.doctorName}`) : 'General Doctor',
            status: appt.status === 'pending' ? 'waiting' : (appt.status || 'waiting'),
            createdAt: appt.createdAt || appt.bookedAt || null,
            ...appt
          });
        }
      });
      processAndMerge();
    }, (error) => {
      console.error("Error listening to branch appointments: ", error);
      setLoading(false);
    });

    return () => {
      unsubPatients();
      unsubAppts();
    };
  }, [userData, internalMode, refreshTrigger]);

  // Real-time search filter tracking text updates
  const handleLiveSearch = (text) => {
    setSearchQuery(text);
    if (!text.trim()) {
      setFilteredPatients(allPatients);
    }
  };

  // Global historical deep search on Firebase matching phone numbers or names
  const handleSearchClick = async () => {
    if (!searchQuery.trim()) {
      setFilteredPatients(allPatients);
      return;
    }

    setLoading(true);
    try {
      const currentBranchId = userData?.branchId;
      if (!currentBranchId) return;

      // Fetch all branch records to filter without complex indexes
      const q = query(
        collection(db, 'patients'),
        where('branchId', '==', currentBranchId)
      );

      const snap = await getDocs(q);
      const data = [];
      snap.forEach(doc => {
        data.push({ id: doc.id, ...doc.data() });
      });

      // Sort search results from recent to old
      const sortedData = data.sort((a, b) => {
        const timeA = (a.createdAt && typeof a.createdAt.toDate === 'function') ? a.createdAt.toDate() : (a.createdAt ? new Date(a.createdAt) : 0);
        const timeB = (b.createdAt && typeof b.createdAt.toDate === 'function') ? b.createdAt.toDate() : (b.createdAt ? new Date(b.createdAt) : 0);
        return timeB - timeA;
      });

      const queryLower = searchQuery.toLowerCase().trim();
      const filtered = sortedData.filter(patient => {
        const nameMatch = patient.fullName?.toLowerCase().includes(queryLower);
        const phoneMatch = patient.phone?.toLowerCase().includes(queryLower);
        const regIdMatch = patient.regId?.toLowerCase().includes(queryLower);
        const doctorMatch = patient.doctor?.toLowerCase().includes(queryLower);
        return nameMatch || phoneMatch || regIdMatch || doctorMatch;
      });

      setFilteredPatients(filtered);
      setIsSearchApplied(true); // Search filter successfully loaded and applied globally!
    } catch (e) {
      console.error("Firebase global deep search error:", e);
    } finally {
      setLoading(false);
    }
  };

  // Reset search filter and load default 5-day active queue list
  const handleClearFilter = () => {
    setSearchQuery('');
    setIsSearchApplied(false);
    setFilteredPatients(allPatients);
  };

  // Modern Clinical Status Chip Color picker
  const getStatusStyle = (status) => {
    switch (status?.toLowerCase()) {
      case 'completed':
      case 'done':
        return { bg: '#eff6ff', border: '#bfdbfe', text: '#2563eb', label: 'Done' };
      case 'in-consultation':
      case 'consulting':
        return { bg: '#fef3c7', border: '#fde68a', text: '#d97706', label: 'Consulting' };
      case 'waiting':
      case 'pending':
      default:
        return { bg: '#ecfdf5', border: '#a7f3d0', text: '#059669', label: 'Waiting' };
    }
  };

  const PatientCard = ({ patient }) => {
    const statusInfo = getStatusStyle(patient.status);

    // Generate initials for avatar
    const initials = patient.fullName
      ? patient.fullName.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase()
      : 'P';

    return (
      <Surface style={styles.patientCard}>
        <View style={styles.cardHeader}>
          {/* Circular patient avatar */}
          <Avatar.Text
            size={44}
            label={initials}
            style={{ backgroundColor: COLORS.secondary + '15' }}
            labelStyle={{ color: COLORS.secondary, fontWeight: '800', fontSize: 13 }}
          />

          <View style={{ flex: 1, marginLeft: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              <Text style={styles.patientName}>{patient.fullName}</Text>
              {patient._type === 'online' ? (
                <View style={styles.onlineBadge}>
                  <Text style={styles.onlineBadgeText}>ONLINE</Text>
                </View>
              ) : (
                patient.regId ? (
                  <Text style={styles.patientRegId}> ({patient.regId})</Text>
                ) : null
              )}
              {activePackageMobiles.has(patient.phone) && (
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

            <View style={styles.infoRow}>
              <Phone size={11} color={COLORS.muted} style={{ marginRight: 4 }} />
              <Text style={styles.patientInfoText}>{patient.phone}</Text>
              {patient.email ? (
                <>
                  <Text style={styles.patientInfoDot}> • </Text>
                  <Text style={styles.patientInfoText} numberOfLines={1}>{patient.email}</Text>
                </>
              ) : null}
            </View>
          </View>

          <TouchableOpacity
            style={styles.viewDetailsArrow}
            onPress={() => navigation.navigate('PatientProfile', { patientId: patient.id })}
          >
            <ChevronRight size={18} color={COLORS.muted} />
          </TouchableOpacity>
        </View>

        {/* Footer Details Tag Chips Row */}
        <View style={styles.cardFooter}>
          <View style={styles.metaChipRow}>
            <View style={styles.tagChipStyle}>
              <Calendar size={12} color={COLORS.muted} style={{ marginRight: 4 }} />
              <Text style={styles.tagChipText}>{patient.appointmentDate || 'No Date'}</Text>
            </View>
            <View style={styles.tagChipStyle}>
              <UserCheck size={12} color={COLORS.muted} style={{ marginRight: 4 }} />
              <Text style={styles.tagChipText} numberOfLines={1}>{patient.doctor || 'General Doctor'}</Text>
            </View>
          </View>

          {/* Dynamic Status Badge matching mockup details */}
          <View style={[styles.statusBadge, { backgroundColor: statusInfo.bg, borderColor: statusInfo.border }]}>
            <Text style={[styles.statusBadgeText, { color: statusInfo.text }]}>{statusInfo.label}</Text>
          </View>
        </View>
      </Surface>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* HEADER W/ QUICK REFRESH ACTION */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Patient Queue</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3 }}>
            <MapPin size={11} color={COLORS.primary} style={{ marginRight: 4 }} />
            <Text style={styles.headerSubtitle}>{userData?.branchName || 'Clinic Branch'}</Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <TouchableOpacity style={styles.refreshBtnCircle} onPress={fetchAllPatients}>
            <RefreshCw size={15} color={COLORS.secondary} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.profileBtnCircle}>
            <User size={16} color="white" />
          </TouchableOpacity>
        </View>
      </View>

      {/* STATS COUNT MINI BAR CARD */}
      <View style={styles.statsBar}>
        <Surface style={[styles.statBoxContainer, { borderLeftColor: COLORS.secondary, borderLeftWidth: 3 }]}>
          <Text style={styles.statBoxVal}>{stats.total}</Text>
          <Text style={styles.statBoxLabel}>Today</Text>
        </Surface>
        <Surface style={[styles.statBoxContainer, { borderLeftColor: COLORS.warning, borderLeftWidth: 3 }]}>
          <Text style={[styles.statBoxVal, { color: COLORS.warning }]}>{stats.waiting}</Text>
          <Text style={styles.statBoxLabel}>Pending</Text>
        </Surface>
        <Surface style={[styles.statBoxContainer, { borderLeftColor: COLORS.success, borderLeftWidth: 3 }]}>
          <Text style={[styles.statBoxVal, { color: COLORS.success }]}>{stats.completed}</Text>
          <Text style={styles.statBoxLabel}>Completed</Text>
        </Surface>
      </View>



      {/* PREMIUM OUTLINED SEARCH BAR */}
      <View style={styles.searchContainer}>
        <View style={[styles.searchBarWrapper, isSearchApplied && styles.searchBarWrapperActive]}>
          <Search size={18} color={isSearchApplied ? COLORS.secondary : '#94a3b8'} style={{ marginRight: 6 }} />
          <TextInput
            placeholder="Search name, phone, or doctor..."
            placeholderTextColor="#94a3b8"
            value={searchQuery}
            onChangeText={handleLiveSearch}
            onSubmitEditing={handleSearchClick}
            style={styles.searchFieldInput}
            returnKeyType="search"
          />
          {searchQuery ? (
            <TouchableOpacity onPress={handleClearFilter} style={styles.clearSearchBtn}>
              <X size={16} color="#64748b" />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={[
              styles.searchSubmitBtn,
              searchQuery.trim() ? styles.searchSubmitBtnActive : styles.searchSubmitBtnDisabled
            ]}
            onPress={handleSearchClick}
            disabled={!searchQuery.trim()}
          >
            <Text style={[
              styles.searchSubmitBtnText,
              searchQuery.trim() ? styles.searchSubmitBtnTextActive : styles.searchSubmitBtnTextDisabled
            ]}>
              Go
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* LIVE PATIENT LISTING */}
      <View style={{ flex: 1 }}>
        <View style={[styles.sectionHeaderRow, { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 }]}>
          <Text style={styles.sectionHeadingText}>
            {isSearchApplied ? `Search Results (${filteredPatients.length})` : `All Registrations (${allPatients.length})`}
          </Text>
        </View>

        {loading ? (
          <ActivityIndicator color={COLORS.secondary} style={{ marginTop: 40 }} />
        ) : filteredPatients.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Clipboard size={44} color={COLORS.border} />
            <Text style={styles.emptyText}>No matching patient records found.</Text>
          </View>
        ) : (
          <FlatList
            data={filteredPatients}
            keyExtractor={item => item.id}
            renderItem={({ item }) => item._type === 'online' ? <AppointmentCard appointment={item} onRefresh={fetchAllPatients} /> : <PatientCard patient={item} />}
            contentContainerStyle={styles.contentScroll}
            showsVerticalScrollIndicator={false}
            initialNumToRender={8}
            maxToRenderPerBatch={10}
            windowSize={5}
            removeClippedSubviews={true}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                colors={[COLORS.secondary]}
                tintColor={COLORS.secondary}
              />
            }
            ListFooterComponent={<View style={{ height: 110 }} />}
          />
        )}
      </View>


    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },

  // Header Style
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9'
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text, letterSpacing: -0.2 },
  headerSubtitle: { fontSize: 11, color: COLORS.muted, fontWeight: '600' },
  refreshBtnCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#f0f7ff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileBtnCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.secondary,
    justifyContent: 'center',
    alignItems: 'center'
  },

  // Stats Counters Row - Smaller and more compact matching user requests
  statsBar: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginTop: 10 },
  statBoxContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: COLORS.white,
    elevation: 2,
    shadowColor: 'rgba(0,0,0,0.02)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  statBoxVal: { fontSize: 13, fontWeight: '900', color: COLORS.text, marginRight: 5 },
  statBoxLabel: { fontSize: 9, color: COLORS.muted, fontWeight: '700', textTransform: 'uppercase' },

  // Segmented Control
  segmentedControl: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 14,
    backgroundColor: '#f1f5f9',
    borderRadius: 12,
    padding: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 10,
  },
  segmentBtnActive: {
    backgroundColor: COLORS.white,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  segmentBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748b',
  },
  segmentBtnTextActive: {
    color: '#0f172a',
    fontWeight: '700',
  },

  // Outlined Searchbar Wrapper w/ Action Button
  searchContainer: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4, backgroundColor: COLORS.background },
  searchBarWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 16,
    backgroundColor: COLORS.white,
    height: 46,
    paddingLeft: 12,
    paddingRight: 6,
  },
  searchBarWrapperActive: {
    borderColor: COLORS.secondary,
    backgroundColor: '#f8fafc',
  },
  searchFieldInput: {
    flex: 1,
    fontSize: 13,
    color: COLORS.text,
    fontWeight: '500',
    height: '100%',
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  clearSearchBtn: {
    padding: 6,
    marginRight: 4,
  },
  searchSubmitBtn: {
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchSubmitBtnActive: {
    backgroundColor: COLORS.secondary,
  },
  searchSubmitBtnDisabled: {
    backgroundColor: '#f1f5f9',
  },
  searchSubmitBtnText: {
    fontSize: 11,
    fontWeight: '800',
  },
  searchSubmitBtnTextActive: {
    color: '#ffffff',
  },
  searchSubmitBtnTextDisabled: {
    color: '#94a3b8',
  },

  // Patient scroll list view
  contentScroll: { paddingHorizontal: 16, paddingTop: 14 },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionHeadingText: { fontSize: 13, fontWeight: '800', color: COLORS.text, letterSpacing: -0.1 },

  // High-fidelity Patient Cards styles
  patientCard: {
    padding: 16,
    borderRadius: 20,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: '#f1f5f9',
    marginBottom: 12,
    elevation: 1,
    shadowColor: 'rgba(0,0,0,0.01)',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.5,
    shadowRadius: 4,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center' },
  patientName: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  patientRegId: { fontSize: 12, color: COLORS.secondary, fontWeight: '600' },
  infoRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  patientInfoText: { fontSize: 11, color: COLORS.muted, fontWeight: '500' },
  patientInfoDot: { fontSize: 11, color: '#cbd5e1' },
  viewDetailsArrow: { padding: 4, marginLeft: 4 },

  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9'
  },
  metaChipRow: { flexDirection: 'row', gap: 6 },
  tagChipStyle: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  tagChipText: { fontSize: 10, color: COLORS.muted, fontWeight: '600', maxWidth: 90 },

  // Status Badge styles
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1
  },
  statusBadgeText: { fontSize: 10, fontWeight: '800' },

  emptyContainer: { alignItems: 'center', marginTop: 60 },
  emptyText: { marginTop: 12, color: COLORS.muted, fontSize: 13, fontWeight: '600' },

  // FAB placed above universal simulated tab bar
  fab: {
    position: 'absolute',
    margin: 16,
    right: 0,
    bottom: 105,
    backgroundColor: COLORS.primary,
    borderRadius: 16
  },

  // Simulated bottom nav tab styling matching dashboard
  bottomNav: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 90,
    backgroundColor: COLORS.white,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingBottom: 20,
    elevation: 20,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -10 },
    shadowOpacity: 0.05,
    shadowRadius: 10
  },
  navItem: { alignItems: 'center', justifyContent: 'center' },
  navText: { fontSize: 10, fontWeight: '700', color: COLORS.muted },
  punchNavCircle: { alignItems: 'center', marginTop: -40 },
  punchCircleInner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#4f46e5',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 10,
    shadowColor: '#4f46e5',
    shadowOffset: { width: 0, height: 4 },
  },
  onlineBadge: {
    backgroundColor: '#eff6ff',
    borderColor: '#bfdbfe',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  onlineBadgeText: {
    color: '#1e40af',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
});

export default ReceptionPanel;