import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { SupportMessage, Complaint, ContactMessage } from '../types';
import {
  listenToAllSupportMessages,
  listenToAllComplaints,
  listenToContactMessages,
  listenToAdminNotificationState,
  saveAdminNotificationState
} from '../adminFirebaseService';
import { auth } from '../firebase';
import { triggerNewSupportAlert } from '../utils/adminAlerts';

export interface InboxError {
  code: string;
  message: string;
  collectionName: string;
}

interface AdminInboxContextType {
  supportMessages: SupportMessage[];
  complaints: Complaint[];
  contactMessages: ContactMessage[];
  setSupportMessages: React.Dispatch<React.SetStateAction<SupportMessage[]>>;
  setComplaints: React.Dispatch<React.SetStateAction<Complaint[]>>;
  setContactMessages: React.Dispatch<React.SetStateAction<ContactMessage[]>>;
  readIds: string[];
  inboxError: InboxError | null;
  loading: boolean;
  retryListeners: () => void;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: (ids: string[]) => Promise<void>;
  clearError: () => void;
}

const AdminInboxContext = createContext<AdminInboxContextType>({
  supportMessages: [],
  complaints: [],
  contactMessages: [],
  setSupportMessages: () => {},
  setComplaints: () => {},
  setContactMessages: () => {},
  readIds: [],
  inboxError: null,
  loading: true,
  retryListeners: () => {},
  markAsRead: async () => {},
  markAllAsRead: async () => {},
  clearError: () => {}
});

export const AdminInboxProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [supportMessages, setSupportMessages] = useState<SupportMessage[]>([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [contactMessages, setContactMessages] = useState<ContactMessage[]>([]);
  const knownSupportIdsRef = useRef<Set<string> | null>(null);
  const [readIds, setReadIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('alaa_admin_read_notifications') || '[]');
    } catch {
      return [];
    }
  });
  const [inboxError, setInboxError] = useState<InboxError | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [listenTrigger, setListenTrigger] = useState<number>(0);

  const retryListeners = useCallback(() => {
    setInboxError(null);
    setLoading(true);
    setListenTrigger((prev) => prev + 1);
  }, []);

  const clearError = useCallback(() => {
    setInboxError(null);
  }, []);

  // Listen to Firestore admin_notification_state via onAuthStateChanged so it works even if auth initializes asynchronously
  useEffect(() => {
    let unsubState: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (unsubState) {
        unsubState();
        unsubState = null;
      }
      if (!user) {
        setReadIds([]);
        return;
      }

      unsubState = listenToAdminNotificationState(
        user.uid,
        (cloudReadIds) => {
          if (Array.isArray(cloudReadIds) && cloudReadIds.length > 0) {
            setReadIds((prev) => {
              const merged = Array.from(new Set([...prev, ...cloudReadIds])).slice(-500);
              try {
                localStorage.setItem('alaa_admin_read_notifications', JSON.stringify(merged));
              } catch (_) {}
              return merged;
            });
          }
        },
        (err) => {
          console.warn('Could not sync cloud admin notification state:', err);
        }
      );
    });

    return () => {
      unsubAuth();
      if (unsubState) unsubState();
    };
  }, []);

  // Main subscriptions to support, complaints, contact (gated on Firebase Auth readiness)
  useEffect(() => {
    let mounted = true;
    let unsubSupport: (() => void) | null = null;
    let unsubComplaints: (() => void) | null = null;
    let unsubContact: (() => void) | null = null;

    const cleanupListeners = () => {
      if (unsubSupport) { try { unsubSupport(); } catch (_) {} unsubSupport = null; }
      if (unsubComplaints) { try { unsubComplaints(); } catch (_) {} unsubComplaints = null; }
      if (unsubContact) { try { unsubContact(); } catch (_) {} unsubContact = null; }
    };

    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      cleanupListeners();
      if (!mounted) return;

      if (!fbUser) {
        knownSupportIdsRef.current = null;
        setSupportMessages([]);
        setComplaints([]);
        setContactMessages([]);
        setInboxError(null);
        setLoading(false);
        return;
      }

      setInboxError(null);
      setLoading(true);

      unsubSupport = listenToAllSupportMessages(
        (msgs) => {
          if (!mounted) return;
          if (knownSupportIdsRef.current === null) {
            knownSupportIdsRef.current = new Set(msgs.map((m) => m.id));
          } else {
            const newMsgs = msgs.filter((m) => !knownSupportIdsRef.current!.has(m.id));
            newMsgs.forEach((newMsg) => {
              knownSupportIdsRef.current!.add(newMsg.id);
              if (newMsg.recipientId === 'admin' && newMsg.senderId !== 'admin' && (newMsg as any).sender !== 'admin') {
                triggerNewSupportAlert(newMsg).catch((err) =>
                  console.error('Error triggering support alert:', err)
                );
              }
            });
          }
          setSupportMessages(msgs);
          setInboxError((prev) => (prev?.collectionName.includes('support_messages') ? null : prev));
          setLoading(false);
        },
        (err) => {
          if (!mounted) return;
          console.warn('Support messages listener error:', err);
          setInboxError({
            code: err.code || 'unknown',
            message: err.message || 'Error loading support messages',
            collectionName: 'رسائل الدعم الفني (support_messages)'
          });
          setLoading(false);
        }
      );

      unsubComplaints = listenToAllComplaints(
        (cmps) => {
          if (!mounted) return;
          setComplaints(cmps);
          setInboxError((prev) => (prev?.collectionName.includes('complaints') ? null : prev));
          setLoading(false);
        },
        (err) => {
          if (!mounted) return;
          console.warn('Complaints listener error:', err);
          setInboxError({
            code: err.code || 'unknown',
            message: err.message || 'Error loading complaints',
            collectionName: 'الشكاوى والتذاكر (complaints)'
          });
          setLoading(false);
        }
      );

      unsubContact = listenToContactMessages(
        (cMsgs) => {
          if (!mounted) return;
          setContactMessages(cMsgs);
          setInboxError((prev) => (prev?.collectionName.includes('contact_messages') ? null : prev));
          setLoading(false);
        },
        (err) => {
          if (!mounted) return;
          console.warn('Contact messages listener error:', err);
          setInboxError({
            code: err.code || 'unknown',
            message: err.message || 'Error loading contact messages',
            collectionName: 'رسائل اتصل بنا (contact_messages)'
          });
          setLoading(false);
        }
      );
    });

    return () => {
      mounted = false;
      unsubAuth();
      cleanupListeners();
    };
  }, [listenTrigger]);

  const markAsRead = useCallback(async (id: string) => {
    setReadIds((prev) => {
      if (prev.includes(id)) return prev;
      const updated = [...prev, id].slice(-500);
      try {
        localStorage.setItem('alaa_admin_read_notifications', JSON.stringify(updated));
      } catch (_) {}

      const user = auth.currentUser;
      if (user) {
        saveAdminNotificationState(user.uid, updated).catch((err) => {
          console.warn('Failed to sync notification state to cloud:', err);
        });
      }
      return updated;
    });
  }, []);

  const markAllAsRead = useCallback(async (idsToMark: string[]) => {
    setReadIds((prev) => {
      const merged = Array.from(new Set([...prev, ...idsToMark])).slice(-500);
      try {
        localStorage.setItem('alaa_admin_read_notifications', JSON.stringify(merged));
      } catch (_) {}

      const user = auth.currentUser;
      if (user) {
        saveAdminNotificationState(user.uid, merged).catch((err) => {
          console.warn('Failed to sync all notifications state to cloud:', err);
        });
      }
      return merged;
    });
  }, []);

  return (
    <AdminInboxContext.Provider
      value={{
        supportMessages,
        complaints,
        contactMessages,
        setSupportMessages,
        setComplaints,
        setContactMessages,
        readIds,
        inboxError,
        loading,
        retryListeners,
        markAsRead,
        markAllAsRead,
        clearError
      }}
    >
      {children}
    </AdminInboxContext.Provider>
  );
};

export const useAdminInbox = () => useContext(AdminInboxContext);
