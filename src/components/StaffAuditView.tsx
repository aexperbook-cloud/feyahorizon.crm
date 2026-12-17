import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { readApiJson } from '../lib/crmRules.ts';
import { auth, logOutFirebase, signInWithGoogle, testFirestoreConnection } from '../lib/firebase.ts';
import {
  loadAllCrmDataFromFirestore,
  migrateAllCrmDataToFirestore,
  type FirestoreMigrationProgress,
  type FirestoreMigrationResult,
} from '../lib/firestoreCrm.ts';
import { ROLE_LABELS } from '../lib/i18n.ts';
import type { BusinessModule, CrmDatabaseState, StaffUser, UserRole } from '../types/crm.ts';

interface StaffAuditViewProps {
  data: CrmDatabaseState;
  currentUser: StaffUser;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}

export const StaffAuditView: React.FC<StaffAuditViewProps> = ({
  data,
  currentUser,
  apiFetch,
  onRefresh,
  notify,
}) => {
  const [subTab, setSubTab] = useState<'staff' | 'audit' | 'settings'>('staff');
  const [auditPage, setAuditPage] = useState(1);
  const PAGE_SIZE = 12;

  const [showNewStaff, setShowNewStaff] = useState(false);
  const [sName, setSName] = useState('');
  const [sUser, setSUser] = useState('');
  const [sEmail, setSEmail] = useState('');
  const [sPass, setSPass] = useState('');
  const [sRole, setSRole] = useState<UserRole>('operator');
  const [sMod, setSMod] = useState<BusinessModule>('all');

  const [credStaff, setCredStaff] = useState<StaffUser | null>(null);
  const [credUsername, setCredUsername] = useState('');
  const [credPassword, setCredPassword] = useState('');
  const [credRole, setCredRole] = useState<UserRole>('operator');
  const [credModule, setCredModule] = useState<BusinessModule>('all');
  const [showCredPwd, setShowCredPwd] = useState(false);
  const [issuedBanner, setIssuedBanner] = useState<{ fullName: string; username: string; password: string } | null>(null);

  const [companyName, setCompanyName] = useState(data.settings.companyName);
  const [currency, setCurrency] = useState<'UZS' | 'USD'>(data.settings.currency);
  const [invTracking, setInvTracking] = useState(data.settings.inventoryTrackingEnabled);
  const [autoRecordCalls, setAutoRecordCalls] = useState(data.settings.autoRecordCalls !== false);

  // Cloud Firestore migration & server backup state
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(() => auth.currentUser);
  const [firestoreConnected, setFirestoreConnected] = useState<boolean | null>(null);
  const [migrating, setMigrating] = useState(false);
  const [migrationProgress, setMigrationProgress] = useState<FirestoreMigrationProgress | null>(null);
  const [migrationResult, setMigrationResult] = useState<FirestoreMigrationResult | null>(null);
  const [hydrating, setHydrating] = useState(false);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [recentBackups, setRecentBackups] = useState<{ filename: string; sizeBytes: number; createdAt: string }[]>([]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser?.emailVerified) {
        testFirestoreConnection().then(setFirestoreConnected).catch(() => setFirestoreConnected(false));
      } else {
        setFirestoreConnected(null);
      }
    });
    return () => unsub();
  }, []);

  const loadBackupsList = useCallback(async () => {
    if (currentUser.role !== 'super_admin') return;
    try {
      const resp = await apiFetch('/api/crm/backups');
      const parsed = await readApiJson<{ recentBackups?: { filename: string; sizeBytes: number; createdAt: string }[] }>(resp);
      if (parsed.ok && Array.isArray(parsed.data.recentBackups)) {
        setRecentBackups(parsed.data.recentBackups);
      }
    } catch {
      // ignore initial list failure
    }
  }, [apiFetch, currentUser.role]);

  useEffect(() => {
    if (subTab === 'settings' && currentUser.role === 'super_admin') {
      void loadBackupsList();
    }
  }, [subTab, currentUser.role, loadBackupsList]);

  const handleConnectFirebaseGoogle = async () => {
    try {
      const cred = await signInWithGoogle();
      setFirebaseUser(cred.user);
      const ok = await testFirestoreConnection();
      setFirestoreConnected(ok);
      notify(
        ok ? 'success' : 'error',
        ok
          ? `Firebase Firestore ulandi (${cred.user.email})`
          : 'Google bilan kirildi, lekin Firestore ulanishida muammo yuz berdi',
      );
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? `Google Auth xatosi: ${err.message}` : 'Google hisobiga ulanib bo‘lmadi',
      );
    }
  };

  const handleCreateServerBackup = async (label = 'manual') => {
    setCreatingBackup(true);
    try {
      const resp = await apiFetch('/api/crm/backup-local', {
        method: 'POST',
        body: JSON.stringify({ label }),
      });
      const parsed = await readApiJson<{
        backupInfo?: { filename: string };
        recentBackups?: { filename: string; sizeBytes: number; createdAt: string }[];
      }>(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'Server zaxirasi yaratilmadi');
        return false;
      }
      if (Array.isArray(parsed.data.recentBackups)) {
        setRecentBackups(parsed.data.recentBackups);
      }
      if (label === 'manual') {
        notify('success', `Zaxira nusxa yaratildi: ${parsed.data.backupInfo?.filename || 'saqlandi'}`);
      }
      return true;
    } catch {
      notify('error', 'Server zaxirasini yaratishda xatolik');
      return false;
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleMigrateToFirestore = async () => {
    if (!auth.currentUser || !auth.currentUser.emailVerified) {
      notify('error', 'Avval tasdiqlangan Google hisobingiz bilan Firebase’ga ulaning.');
      return;
    }
    setMigrating(true);
    setMigrationResult(null);
    try {
      const backedUp = await handleCreateServerBackup('pre-firestore-migrate');
      if (!backedUp) {
        return;
      }
      const res = await migrateAllCrmDataToFirestore(data, (p) => {
        setMigrationProgress(p);
      });
      setMigrationResult(res);
      setFirestoreConnected(true);
      await loadBackupsList();
      notify(
        'success',
        `Cloud Firestore’ga ko‘chirildi! Yangi: ${res.created}, yangilandi: ${res.updated}, o‘tkazib yuborildi (dublikatsiz): ${res.skipped}`,
      );
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? `Migratsiya xatosi: ${err.message}` : 'Firestore migratsiyasida xatolik yuz berdi',
      );
    } finally {
      setMigrating(false);
    }
  };

  const handleHydrateFromFirestore = async () => {
    if (!auth.currentUser || !auth.currentUser.emailVerified) {
      notify('error', 'Avval tasdiqlangan Google hisobingiz bilan Firebase’ga ulaning.');
      return;
    }
    setHydrating(true);
    try {
      await handleCreateServerBackup('pre-firestore-hydrate');
      const { snapshot, counts } = await loadAllCrmDataFromFirestore();
      const totalRead = Object.values(counts).reduce((sum, v) => sum + v, 0);
      if (totalRead === 0) {
        notify('error', 'Firestore bazasi hozircha bo‘sh. Avval «Firestore’ga ko‘chirish»ni bosing.');
        return;
      }
      const resp = await apiFetch('/api/crm/hydrate-from-firestore', {
        method: 'POST',
        body: JSON.stringify({ snapshot }),
      });
      const parsed = await readApiJson<{
        counts?: { customers: number; sales: number; tickets: number; websiteOrders: number };
      }>(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'Firestore’dan sinxronlashda xatolik');
        return;
      }
      await onRefresh();
      notify(
        'success',
        `Firestore’dan xavfsiz tiklandi (${parsed.data.counts?.customers ?? counts.customers} mijoz, ${parsed.data.counts?.sales ?? counts.sales} savdo)`,
      );
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? `Firestore o‘qish xatosi: ${err.message}` : 'Firestore’dan tiklab bo‘lmadi',
      );
    } finally {
      setHydrating(false);
    }
  };

  const generateStrongPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$';
    let out = '';
    for (let i = 0; i < 10; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const resp = await apiFetch('/api/crm/staff', {
      method: 'POST',
      body: JSON.stringify({
        fullName: sName,
        username: sUser,
        email: sEmail,
        password: sPass,
        role: sRole,
        assignedModule: sMod,
      }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Xodim yaratilmadi');
      return;
    }
    notify('success', 'Yangi xodim va login/parol saqlandi');
    setIssuedBanner({ fullName: sName, username: sUser.trim().toLowerCase(), password: sPass });
    setShowNewStaff(false);
    setSName('');
    setSUser('');
    setSEmail('');
    setSPass('');
    await onRefresh();
  };

  const openCredentialModal = (st: StaffUser) => {
    setCredStaff(st);
    setCredUsername(st.username);
    setCredPassword('');
    setCredRole(st.role);
    setCredModule(st.assignedModule);
    setShowCredPwd(false);
  };

  const handleIssueCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!credStaff) return;
    const payload: Record<string, unknown> = {
      username: credUsername.trim().toLowerCase(),
    };
    if (credPassword.trim()) {
      payload.newPassword = credPassword;
    }
    if (credStaff.id !== 'st_super') {
      payload.role = credRole;
      payload.assignedModule = credModule;
    }
    const resp = await apiFetch(`/api/crm/staff/${credStaff.id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Login va parol yangilanmadi');
      return;
    }
    if (credPassword.trim()) {
      setIssuedBanner({
        fullName: credStaff.fullName,
        username: credUsername.trim().toLowerCase(),
        password: credPassword,
      });
    }
    notify('success', `${credStaff.fullName} uchun login va parol saqlandi`);
    setCredStaff(null);
    await onRefresh();
  };

  const handleToggleStaff = async (st: StaffUser) => {
    const resp = await apiFetch(`/api/crm/staff/${st.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ active: !st.active }),
    });
    if (resp.ok) {
      notify('success', `${st.fullName} holati yangilandi`);
      await onRefresh();
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const resp = await apiFetch('/api/crm/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        companyName,
        currency,
        inventoryTrackingEnabled: invTracking,
        autoRecordCalls,
      }),
    });
    if (resp.ok) {
      notify('success', 'Tizim sozlamalari saqlandi');
      await onRefresh();
    } else {
      notify('error', 'Sozlamalar saqlanmadi');
    }
  };

  const handleDownloadBackup = async () => {
    const resp = await apiFetch('/api/crm/backup');
    const parsed = await readApiJson<{ backup?: unknown }>(resp);
    if (!parsed.ok || !parsed.data.backup) {
      notify('error', parsed.error || 'Zaxira olinmadi');
      return;
    }
    const blob = new Blob([JSON.stringify(parsed.data.backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `feya-business-crm-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('success', 'Zaxira nusxa yuklab olindi');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const backup = JSON.parse(text);
      const resp = await apiFetch('/api/crm/restore', {
        method: 'POST',
        body: JSON.stringify({ backup }),
      });
      const parsed = await readApiJson(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'Tiklashda xatolik');
        return;
      }
      notify('success', 'Ma’lumotlar bazasi muvaffaqiyatli tiklandi');
      await onRefresh();
    } catch {
      notify('error', 'Zaxira faylini o‘qib bo‘lmadi');
    }
  };

  const totalPages = Math.max(1, Math.ceil(data.auditLogs.length / PAGE_SIZE));
  const auditSlice = data.auditLogs.slice(
    (auditPage - 1) * PAGE_SIZE,
    auditPage * PAGE_SIZE,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-[#C94A7C] dark:text-pink-400" />
            Xodimlar, Rollari va Audit Nazorati
          </h1>
          <p className="mt-1 text-sm text-[#7D5A68] dark:text-pink-200/75">
            Xodimlar faqat Super Admin tomonidan berilgan login va parol orqali tizimga kiradi
          </p>
        </div>

        {currentUser.role === 'super_admin' ? (
          <button
            type="button"
            onClick={() => setShowNewStaff(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-4 py-2 text-sm font-medium text-white whitespace-nowrap self-start transition shadow-xs"
          >
            <Plus className="w-4 h-4" />
            Xodim qo‘shish (Login va Parol)
          </button>
        ) : null}
      </div>

      {issuedBanner && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs space-y-1">
            <div className="font-semibold text-emerald-900 dark:text-emerald-200">
              {issuedBanner.fullName} uchun kirish ma’lumotlari berildi:
            </div>
            <div className="font-mono text-[#2B1622] dark:text-rose-50">
              Login: <strong>{issuedBanner.username}</strong> · Parol: <strong>{issuedBanner.password}</strong>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const origin = typeof window !== 'undefined' ? window.location.origin : '';
                const shareText = `Feya Business CRM .uz kirish ma’lumotlari:\nSayt: ${origin}\nLogin: ${issuedBanner.username}\nParol: ${issuedBanner.password}`;
                navigator.clipboard
                  ?.writeText(shareText)
                  .then(() => notify('success', 'Sayt, login va parol nusxalandi'))
                  .catch(() => {});
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs font-medium text-[#2B1622] dark:text-rose-50"
            >
              <Copy className="w-3.5 h-3.5" />
              Nusxa olish
            </button>
            <button
              type="button"
              onClick={() => setIssuedBanner(null)}
              className="text-xs text-[#7D5A68] hover:text-[#2B1622] dark:text-pink-200/75 dark:hover:text-white px-2 py-1"
            >
              Yopish
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap sm:inline-flex max-w-full items-center gap-1 p-1 rounded-lg bg-[#FCE7F3] dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60">
        {(
          [
            ['staff', 'Xodimlar va rollar'],
            ['audit', 'Audit logi'],
            ['settings', 'Sozlamalar, Cloud Firestore va Zaxira'],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSubTab(k)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition ${
              subTab === k
                ? 'bg-[#C94A7C] text-white shadow-xs'
                : 'text-[#7D5A68] dark:text-pink-200/75 hover:text-[#2B1622]'
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {subTab === 'staff' && (
        <div className="space-y-4">
          {currentUser.role === 'super_admin' && (() => {
            const totalStaff = data.staff.length;
            const readyCount = data.staff.filter((s) => s.hasPassword).length;
            const waitingCount = totalStaff - readyCount;
            return (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl px-4 py-3">
                  <div className="text-[11px] font-medium text-[#7D5A68] dark:text-pink-200/75">Jami hisoblar</div>
                  <div className="mt-1 text-lg font-mono font-bold text-[#2B1622] dark:text-rose-50">{totalStaff}</div>
                </div>
                <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl px-4 py-3">
                  <div className="text-[11px] font-medium text-[#7D5A68] dark:text-pink-200/75">Login va parol berilgan</div>
                  <div className="mt-1 text-lg font-mono font-bold text-emerald-700 dark:text-emerald-400">{readyCount}</div>
                </div>
                <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl px-4 py-3">
                  <div className="text-[11px] font-medium text-[#7D5A68] dark:text-pink-200/75">Parol berilmagan</div>
                  <div className="mt-1 text-lg font-mono font-bold text-amber-600 dark:text-amber-400">{waitingCount}</div>
                </div>
              </div>
            );
          })()}

          <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-pink-200 dark:border-pink-900/60 text-xs text-[#7D5A68] dark:text-pink-200/75 bg-[#FFF5F8] dark:bg-[#12090E]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Xodim</th>
                    <th className="py-3 px-4 font-medium">Login / Email</th>
                    <th className="py-3 px-4 font-medium">Parol holati</th>
                    <th className="py-3 px-4 font-medium">Rol</th>
                    <th className="py-3 px-4 font-medium">Biriktirilgan modul</th>
                    <th className="py-3 px-4 font-medium text-right">Boshqaruv</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pink-100 dark:divide-pink-900/50">
                  {data.staff.map((st) => (
                    <tr key={st.id} className="hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30">
                      <td className="py-3 px-4 font-medium text-[#2B1622] dark:text-rose-50">
                        {st.fullName}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#7D5A68] dark:text-pink-200/75">
                        {st.username} · {st.email || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <span className={st.hasPassword ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-amber-600 dark:text-amber-400'}>
                          {st.hasPassword ? 'Parol berilgan' : 'Parol berilmagan'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#5C3A47] dark:text-pink-100">{ROLE_LABELS.uz[st.role]}</td>
                      <td className="py-3 px-4 text-xs uppercase text-[#7D5A68] dark:text-pink-200/75">
                        {st.assignedModule}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                        {currentUser.role === 'super_admin' && (
                          <button
                            type="button"
                            onClick={() => openCredentialModal(st)}
                            className={`inline-flex items-center gap-1 text-xs font-medium ${
                              !st.hasPassword
                                ? 'rounded-md bg-[#FCE7F3] dark:bg-pink-950/60 text-[#9D174D] dark:text-pink-300 px-2.5 py-1 hover:bg-pink-200/70 dark:hover:bg-pink-900/50'
                                : 'text-[#9D174D] dark:text-pink-300 hover:underline'
                            }`}
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            {st.hasPassword ? 'Login / Parolni yangilash' : 'Login / Parol berish'}
                          </button>
                        )}
                        {st.id === 'st_super' ? (
                          <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">Asosiy</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleToggleStaff(st)}
                            className={`text-xs font-medium underline ${
                              st.active ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#7D5A68] dark:text-pink-200/75'
                            }`}
                          >
                            {st.active ? 'Faol' : 'Bloklangan'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'audit' && (
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-pink-200 dark:border-pink-900/60 text-xs text-[#7D5A68] dark:text-pink-200/75 bg-[#FFF5F8] dark:bg-[#12090E]">
                <tr>
                  <th className="py-3 px-4 font-medium">Vaqt</th>
                  <th className="py-3 px-4 font-medium">Xodim</th>
                  <th className="py-3 px-4 font-medium">Amal</th>
                  <th className="py-3 px-4 font-medium">Tafsilot</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-pink-100 dark:divide-pink-900/50">
                {auditSlice.map((log) => (
                  <tr key={log.id} className="hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30">
                    <td className="py-2.5 px-4 font-mono text-xs text-[#7D5A68] dark:text-pink-200/75 whitespace-nowrap">
                      {log.createdAt.replace('T', ' ').slice(0, 19)}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium text-[#2B1622] dark:text-rose-50">
                      {log.actorName} ({ROLE_LABELS.uz[log.actorRole]})
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-[#7D5A68] dark:text-pink-200/75">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#5C3A47] dark:text-pink-100">{log.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3 border-t border-pink-200 dark:border-pink-900/60 flex items-center justify-between text-xs">
            <span className="text-[#7D5A68] dark:text-pink-200/75">
              Sahifa {auditPage} / {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={auditPage <= 1}
                onClick={() => setAuditPage((p) => p - 1)}
                className="px-3 py-1 rounded border border-pink-200 dark:border-pink-900/60 text-[#5C3A47] dark:text-pink-100 disabled:opacity-40"
              >
                Oldingi
              </button>
              <button
                type="button"
                disabled={auditPage >= totalPages}
                onClick={() => setAuditPage((p) => p + 1)}
                className="px-3 py-1 rounded border border-pink-200 dark:border-pink-900/60 text-[#5C3A47] dark:text-pink-100 disabled:opacity-40"
              >
                Keyingi
              </button>
            </div>
          </div>
        </div>
      )}

      {subTab === 'settings' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <form
              onSubmit={handleSaveSettings}
              className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 space-y-4"
            >
              <h3 className="text-base font-display font-bold text-[#2B1622] dark:text-rose-50">Umumiy tizim sozlamalari</h3>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Kompaniya nomi</label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Asosiy valyuta</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as 'UZS' | 'USD')}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                >
                  <option value="UZS">O‘zbek so‘mi (UZS)</option>
                  <option value="USD">AQSH dollari (USD)</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-sm text-[#5C3A47] dark:text-pink-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={invTracking}
                  onChange={(e) => setInvTracking(e.target.checked)}
                  className="accent-[#C94A7C]"
                />
                Sotuvda ombor qoldig‘ini avtomatik kamaytirish
              </label>
              <label className="flex items-center gap-2 text-sm text-[#5C3A47] dark:text-pink-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoRecordCalls}
                  onChange={(e) => setAutoRecordCalls(e.target.checked)}
                  className="accent-[#C94A7C]"
                />
                Operator va mijoz qo‘ng‘iroqlarini avtomatik yozib olish
              </label>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-[#C94A7C] hover:bg-[#B03968] text-white transition"
              >
                Sozlamalarni saqlash
              </button>
            </form>

            <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 space-y-4">
              <h3 className="text-base font-display font-bold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2">
                <Database className="w-4 h-4 text-[#C94A7C] dark:text-pink-400" />
                Ma’lumotlar bazasi zaxirasi va tiklash
              </h3>
              <p className="text-xs text-[#7D5A68] dark:text-pink-200/75 leading-relaxed">
                Super Admin barcha mijozlar, xizmatlar, qabullar, chiptalar, mahsulotlar va moliyaviy yozuvlarning JSON zaxira nusxasini yuklab olishi yoki tiklashi mumkin.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="inline-flex items-center gap-2 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-4 py-2 text-xs font-medium text-[#5C3A47] dark:text-pink-100 hover:bg-[#FCE7F3] dark:hover:bg-pink-950/40"
                >
                  <Download className="w-4 h-4 text-[#C94A7C]" />
                  Zaxira nusxa olish (JSON)
                </button>
                <label className="inline-flex items-center gap-2 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-4 py-2 text-xs font-medium text-[#5C3A47] dark:text-pink-100 hover:bg-[#FCE7F3] dark:hover:bg-pink-950/40 cursor-pointer">
                  <Upload className="w-4 h-4 text-[#C94A7C]" />
                  Zaxiradan tiklash
                  <input
                    type="file"
                    accept="application/json"
                    onChange={handleRestoreFile}
                    className="hidden"
                  />
                </label>
                {currentUser.role === 'super_admin' && (
                  <button
                    type="button"
                    disabled={creatingBackup}
                    onClick={() => handleCreateServerBackup('manual')}
                    className="inline-flex items-center gap-2 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-4 py-2 text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:bg-[#FCE7F3] disabled:opacity-60"
                  >
                    <HardDrive className="w-4 h-4" />
                    {creatingBackup ? 'Saqlanmoqda...' : 'Server zaxira yaratish'}
                  </button>
                )}
              </div>

              {currentUser.role === 'super_admin' && recentBackups.length > 0 && (
                <div className="pt-3 border-t border-pink-100 dark:border-pink-900/50 space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#5C3A47] dark:text-pink-200">
                    So‘nggi server zaxiralari:
                  </div>
                  <div className="max-h-28 overflow-y-auto space-y-1">
                    {recentBackups.slice(0, 5).map((b) => (
                      <div key={b.filename} className="flex items-center justify-between text-[11px] font-mono text-[#7D5A68] dark:text-pink-200/75">
                        <span className="truncate">{b.filename}</span>
                        <span className="shrink-0 ml-2">{Math.round(b.sizeBytes / 1024)} KB</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Cloud Firestore Migration & Safe Sync Panel */}
          {currentUser.role === 'super_admin' && (
            <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 space-y-4 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-display font-bold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2">
                    <Cloud className="w-5 h-5 text-[#C94A7C] dark:text-pink-400" />
                    Google Cloud Firestore Migratsiya &amp; Jonli Sinxronizatsiya (22 kolleksiya)
                  </h3>
                  <p className="text-xs text-[#7D5A68] dark:text-pink-200/75 mt-1">
                    Barcha {data.customers.length} mijoz, {data.sales.length} savdo, {data.tickets.length} avia chipta, {data.websiteOrders.length} sayt buyurtmasi, xodimlar va moliya yozuvlari dublikatsiz (ID bo‘yicha) Cloud Firestore’ga ko‘chiriladi. Migratsiyadan oldin avtomatik server zaxirasi olinadi.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {firebaseUser?.emailVerified ? (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{firebaseUser.email}</span>
                      <button
                        type="button"
                        onClick={() => logOutFirebase()}
                        className="ml-1 underline text-[11px] opacity-80 hover:opacity-100"
                      >
                        Chiqish
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleConnectFirebaseGoogle}
                      className="inline-flex items-center gap-2 rounded-lg border border-pink-300 dark:border-pink-800 bg-[#FFF5F8] dark:bg-[#12090E] px-3.5 py-2 text-xs font-semibold text-[#9D174D] dark:text-pink-200 hover:bg-[#FCE7F3]"
                    >
                      <Cloud className="w-4 h-4" />
                      Google hisobni ulash (Firebase)
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={migrating || !firebaseUser?.emailVerified}
                  onClick={handleMigrateToFirestore}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white transition"
                >
                  <CloudUpload className="w-4 h-4" />
                  {migrating ? 'Firestore’ga ko‘chirilmoqda...' : 'Firestore’ga xavfsiz ko‘chirish (Dublikatsiz)'}
                </button>

                <button
                  type="button"
                  disabled={hydrating || !firebaseUser?.emailVerified}
                  onClick={handleHydrateFromFirestore}
                  className="inline-flex items-center gap-2 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] disabled:opacity-50 px-4 py-2 text-xs font-semibold text-[#5C3A47] dark:text-pink-100 hover:bg-[#FCE7F3] dark:hover:bg-pink-950/40 transition"
                >
                  <CloudDownload className="w-4 h-4 text-[#C94A7C]" />
                  {hydrating ? 'Yuklanmoqda...' : 'Firestore’dan tiklash / sinxronlash'}
                </button>

                {firestoreConnected !== null && (
                  <span
                    className={`text-xs font-medium ${
                      firestoreConnected
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {firestoreConnected
                      ? '● Firestore bulut bazasi faol (jonli CRUD yoqilgan)'
                      : '● Firebase oflayn — lokal JSON bazasi xavfsiz ishlayapti'}
                  </span>
                )}
              </div>

              {migrating && migrationProgress && (
                <div className="rounded-xl bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200 dark:border-pink-900/60 p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-[#2B1622] dark:text-rose-50">
                    <span>
                      Bosqich {migrationProgress.step}/{migrationProgress.totalSteps}: {migrationProgress.label} ({migrationProgress.count} ta yozuv)
                    </span>
                    <span className="font-mono">
                      {Math.round((migrationProgress.step / migrationProgress.totalSteps) * 100)}%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-pink-100 dark:bg-pink-950 overflow-hidden">
                    <div
                      className="h-full bg-[#C94A7C] transition-all"
                      style={{ width: `${Math.round((migrationProgress.step / migrationProgress.totalSteps) * 100)}%` }}
                    />
                  </div>
                </div>
              )}

              {migrationResult && (
                <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3.5 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                  <div className="font-semibold">
                    Migratsiya yakunlandi ({migrationResult.completedAt.slice(0, 19).replace('T', ' ')}):
                  </div>
                  <div className="font-mono">
                    Yangi yaratildi: {migrationResult.created} · Yangilandi: {migrationResult.updated} · Dublikat o‘tkazildi: {migrationResult.skipped} · Jami: {migrationResult.totalDocs}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {showNewStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B1622]/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreateStaff}
            className="w-full max-w-md rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4 shadow-xl"
          >
            <h2 className="text-lg font-display font-bold text-[#2B1622] dark:text-rose-50">Yangi xodim va login/parol berish</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="new-staff-name" className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Ism-familiya</label>
                <input
                  id="new-staff-name"
                  type="text"
                  required
                  value={sName}
                  onChange={(e) => setSName(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label htmlFor="new-staff-username" className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Login</label>
                <input
                  id="new-staff-username"
                  type="text"
                  required
                  value={sUser}
                  onChange={(e) => setSUser(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="new-staff-email" className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Email (ixtiyoriy)</label>
                <input
                  id="new-staff-email"
                  type="email"
                  value={sEmail}
                  onChange={(e) => setSEmail(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="new-staff-pass" className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100">Parol (min 6 belgi)</label>
                  <button
                    type="button"
                    onClick={() => setSPass(generateStrongPassword())}
                    className="text-[11px] text-[#9D174D] dark:text-pink-300 hover:underline"
                  >
                    Yaratish
                  </button>
                </div>
                <input
                  id="new-staff-pass"
                  type="text"
                  required
                  minLength={6}
                  value={sPass}
                  onChange={(e) => setSPass(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="new-staff-role" className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Rol</label>
                <select
                  id="new-staff-role"
                  value={sRole}
                  onChange={(e) => setSRole(e.target.value as UserRole)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                >
                  {Object.entries(ROLE_LABELS.uz)
                    .filter(([k]) => k !== 'super_admin')
                    .map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="new-staff-module" className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Biznes moduli</label>
                <select
                  id="new-staff-module"
                  value={sMod}
                  onChange={(e) => setSMod(e.target.value as BusinessModule)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                >
                  <option value="all">Barchasi</option>
                  <option value="clinic">Beauty Clinic</option>
                  <option value="travel">Avia Kassa</option>
                  <option value="store">Cosmetics Store</option>
                  <option value="finance">Moliya</option>
                  <option value="comms">Aloqa markazi</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewStaff(false)}
                className="px-4 py-2 text-sm rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#5C3A47] dark:text-pink-100"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-[#C94A7C] hover:bg-[#B03968] text-white"
              >
                Saqlash
              </button>
            </div>
          </form>
        </div>
      )}

      {credStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B1622]/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleIssueCredentials}
            className="w-full max-w-md rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4 shadow-xl"
          >
            <div>
              <h2 className="text-lg font-display font-bold text-[#2B1622] dark:text-rose-50">Login va parol berish</h2>
              <p className="text-xs text-[#7D5A68] dark:text-pink-200/75 mt-0.5">
                Xodim: {credStaff.fullName}
              </p>
            </div>

            <div>
              <label htmlFor="cred-username" className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Login (kamida 3 ta belgi)
              </label>
              <input
                id="cred-username"
                type="text"
                required
                minLength={3}
                value={credUsername}
                onChange={(e) => setCredUsername(e.target.value)}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="cred-password" className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100">
                  Yangi parol {credStaff.hasPassword ? '(o‘zgartirish uchun kiriting)' : '(min 6 belgi)'}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setCredPassword(generateStrongPassword());
                    setShowCredPwd(true);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-[#9D174D] dark:text-pink-300 hover:underline"
                >
                  <RefreshCw className="w-3 h-3" />
                  Tasodifiy parol
                </button>
              </div>
              <div className="relative">
                <input
                  id="cred-password"
                  type={showCredPwd ? 'text' : 'password'}
                  required={!credStaff.hasPassword}
                  minLength={6}
                  value={credPassword}
                  onChange={(e) => setCredPassword(e.target.value)}
                  placeholder="Kamida 6 ta belgi"
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] pl-3 pr-10 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
                <button
                  type="button"
                  aria-label="Parolni ko‘rsatish"
                  onClick={() => setShowCredPwd((v) => !v)}
                  className="absolute right-2.5 top-2 text-[#7D5A68] hover:text-[#2B1622] dark:text-pink-200/75 dark:hover:text-white"
                >
                  {showCredPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {credStaff.id !== 'st_super' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cred-role" className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                    Rol
                  </label>
                  <select
                    id="cred-role"
                    value={credRole}
                    onChange={(e) => setCredRole(e.target.value as UserRole)}
                    className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                  >
                    {Object.entries(ROLE_LABELS.uz)
                      .filter(([k]) => k !== 'super_admin')
                      .map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="cred-mod" className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                    Biznes moduli
                  </label>
                  <select
                    id="cred-mod"
                    value={credModule}
                    onChange={(e) => setCredModule(e.target.value as BusinessModule)}
                    className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                  >
                    <option value="all">Barchasi</option>
                    <option value="clinic">Beauty Clinic</option>
                    <option value="travel">Avia Kassa</option>
                    <option value="store">Cosmetics Store</option>
                    <option value="finance">Moliya</option>
                    <option value="comms">Aloqa markazi</option>
                  </select>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCredStaff(null)}
                className="px-4 py-2 text-sm rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#5C3A47] dark:text-pink-100"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-[#C94A7C] hover:bg-[#B03968] text-white"
              >
                Berish va saqlash
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
