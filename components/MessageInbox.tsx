import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  ContactMessage, 
  Complaint, 
  SupportMessage, 
  Lang, 
  User 
} from '../types';
import {
  saveSupportMessage
} from '../firebaseService';
import {
  deleteContactMessageFromFirestore,
  deleteComplaintFromFirestore,
  deleteSupportMessageFromFirestore,
  batchDeleteInboxItems,
  updateComplaintInFirestore,
  updateContactMessageInFirestore
} from '../adminFirebaseService';
import { useAdminInbox } from '../context/AdminInboxContext';
import { 
  Mail, 
  AlertCircle, 
  MessageSquare, 
  Trash2, 
  Search, 
  Filter, 
  CheckSquare, 
  Square, 
  Reply, 
  Phone, 
  Send, 
  ExternalLink, 
  Clock, 
  RefreshCw, 
  CheckCircle2, 
  X, 
  Inbox, 
  MessageCircle,
  Sparkles,
  User as UserIcon,
  FileText
} from 'lucide-react';

// Arabic and Turkish normalizer for smart search
export function normalizeSearchText(text: string): string {
  if (!text) return '';
  return text
    .toLowerCase()
    // Remove Arabic diacritics
    .replace(/[\u064B-\u065F\u0670]/g, '')
    // Normalize Alefs
    .replace(/[أإآٱ]/g, 'ا')
    // Normalize Teh Marbuta
    .replace(/ة/g, 'ه')
    // Normalize Alef Maksura
    .replace(/ى/g, 'ي')
    // Remove tatweel
    .replace(/ـ/g, '')
    // Turkish lowercase normalization
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .trim();
}

// Smart text highlighter for search matches
export const HighlightMatch: React.FC<{ text: string; query: string }> = ({ text, query }) => {
  if (!query || !query.trim() || !text) {
    return <>{text}</>;
  }

  const cleanQ = query.trim();
  const words = cleanQ.split(/\s+/).filter(Boolean);
  if (words.length === 0) return <>{text}</>;

  try {
    const escapedWords = words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const regex = new RegExp(`(${escapedWords.join('|')})`, 'gi');
    const parts = text.split(regex);

    return (
      <>
        {parts.map((part, i) => {
          const isMatch = words.some(w => normalizeSearchText(part) === normalizeSearchText(w) || part.toLowerCase() === w.toLowerCase());
          return isMatch ? (
            <mark key={i} className="bg-amber-200/90 text-amber-950 font-black px-1 py-0.5 rounded shadow-2xs">
              {part}
            </mark>
          ) : (
            <React.Fragment key={i}>{part}</React.Fragment>
          );
        })}
      </>
    );
  } catch (_) {
    return <>{text}</>;
  }
};

export type InboxItemType = 'contact' | 'complaint' | 'support';

export interface UnifiedInboxItem {
  id: string;
  type: InboxItemType;
  senderName: string;
  senderEmail?: string;
  senderPhone?: string;
  subject?: string;
  content: string;
  createdAt: string;
  status: 'unread' | 'read' | 'open' | 'in_progress' | 'resolved';
  orderNumber?: string;
  orderId?: string;
  adminReply?: string;
  adminReplyAt?: string;
  original: ContactMessage | Complaint | SupportMessage;
}

interface MessageInboxProps {
  lang: Lang;
  currentUser?: User | null;
  onSelectOrder?: (orderId: string) => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const MessageInbox: React.FC<MessageInboxProps> = ({
  lang,
  currentUser,
  onSelectOrder,
  showToast = (msg) => console.log(msg)
}) => {
  // Shared Inbox State via Context
  const inbox = useAdminInbox();
  const contactMessages = inbox.contactMessages;
  const complaints = inbox.complaints;
  const supportMessages = inbox.supportMessages;
  const loading = inbox.loading;
  const inboxError = inbox.inboxError;

  // Filter & Search States
  const [activeCategory, setActiveCategory] = useState<'all' | 'contact' | 'complaint' | 'support'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<'all' | 'sender' | 'content'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'resolved'>('all');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Multi-Selection State for Batch Deletion
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set());
  const [isDeletingBatch, setIsDeletingBatch] = useState(false);
  const [isConfirmingBatchDelete, setIsConfirmingBatchDelete] = useState(false);

  // Single Item Delete Confirmation
  const [itemToDelete, setItemToDelete] = useState<UnifiedInboxItem | null>(null);
  const [isDeletingSingle, setIsDeletingSingle] = useState(false);

  // Reply Modal States
  const [replyingItem, setReplyingItem] = useState<UnifiedInboxItem | null>(null);
  const [replyText, setReplyText] = useState('');
  const [isSendingReply, setIsSendingReply] = useState(false);

  // 2. Unify all messages into a consistent searchable format
  const unifiedItems: UnifiedInboxItem[] = useMemo(() => {
    const list: UnifiedInboxItem[] = [];

    // Contact form messages
    contactMessages.forEach((cm) => {
      list.push({
        id: cm.id,
        type: 'contact',
        senderName: cm.name || (lang === 'ar' ? 'زائر للموقع' : 'Web Ziyaretçisi'),
        senderEmail: cm.email,
        senderPhone: cm.phone,
        subject: cm.subject || (lang === 'ar' ? 'رسالة تواصل من الموقع' : 'İletişim Mesajı'),
        content: cm.message,
        createdAt: cm.createdAt || new Date().toISOString(),
        status: cm.status === 'read' ? 'read' : cm.status === 'replied' ? 'resolved' : 'unread',
        original: cm
      });
    });

    // Customer complaints
    complaints.forEach((cmp) => {
      list.push({
        id: cmp.id,
        type: 'complaint',
        senderName: cmp.customerName || cmp.userName || (lang === 'ar' ? 'عميل' : 'Müşteri'),
        senderEmail: cmp.customerEmail,
        senderPhone: cmp.userPhone,
        subject: cmp.subject || (lang === 'ar' ? 'تذكرة شكوى / بلاغ' : 'Şikayet Talebi'),
        content: cmp.message || cmp.details || '',
        createdAt: cmp.createdAt || new Date().toISOString(),
        status: cmp.status === 'resolved' ? 'resolved' : cmp.status === 'in_progress' ? 'in_progress' : 'open',
        orderNumber: cmp.orderNumber,
        orderId: cmp.orderId,
        adminReply: cmp.adminReply,
        adminReplyAt: cmp.adminReplyAt,
        original: cmp
      });
    });

    // Live Support messages (only customer initiated to admin)
    supportMessages
      .filter((sm) => sm.recipientId === 'admin' && sm.senderId !== 'admin' && (sm as any).sender !== 'admin')
      .forEach((sm) => {
        list.push({
          id: sm.id,
          type: 'support',
          senderName: sm.senderName || (lang === 'ar' ? 'مستخدم الدعم' : 'Destek Kullanıcısı'),
          senderEmail: sm.recipientId === 'admin' ? sm.senderId : undefined,
          subject: lang === 'ar' ? 'رسالة محادثة مباشرة' : 'Canlı Destek Mesajı',
          content: sm.text || (sm as any).message || '',
          createdAt: sm.timestamp || new Date().toISOString(),
          status: sm.read ? 'read' : 'unread',
          original: sm
        });
      });

    // Sort newest first
    return list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  }, [contactMessages, complaints, supportMessages, lang]);

  // 3. Filtered items based on Category, Search query, and Status
  const filteredItems = useMemo(() => {
    return unifiedItems.filter((item) => {
      // Category filter
      if (activeCategory !== 'all' && item.type !== activeCategory) {
        return false;
      }

      // Status filter
      if (statusFilter === 'pending') {
        if (item.status === 'resolved' || item.status === 'read') return false;
      } else if (statusFilter === 'resolved') {
        if (item.status !== 'resolved' && item.status !== 'read') return false;
      }

      // Smart search keyword filter with Arabic/Turkish normalization & instant real-time update
      if (searchQuery.trim()) {
        const rawTokens = searchQuery.trim().split(/\s+/).filter(Boolean);
        const normTokens = rawTokens.map(t => normalizeSearchText(t));

        const normName = normalizeSearchText(item.senderName || '');
        const normContent = normalizeSearchText(item.content || '');
        const normSubject = normalizeSearchText(item.subject || '');
        const rawPhone = (item.senderPhone || '').toLowerCase();
        const rawEmail = (item.senderEmail || '').toLowerCase();
        const rawOrder = (item.orderNumber || '').toLowerCase();

        if (searchScope === 'sender') {
          // Filter strictly by sender name or contact details
          return normTokens.every(tok => 
            normName.includes(tok) || 
            rawPhone.includes(tok) || 
            rawEmail.includes(tok)
          );
        }

        if (searchScope === 'content') {
          // Filter strictly by message content or subject
          return normTokens.every(tok => 
            normContent.includes(tok) || 
            normSubject.includes(tok)
          );
        }

        // Default 'all' scope: sender name, subject, content, phone, email, order number
        return normTokens.every(tok => 
          normName.includes(tok) ||
          normContent.includes(tok) ||
          normSubject.includes(tok) ||
          rawPhone.includes(tok) ||
          rawEmail.includes(tok) ||
          rawOrder.includes(tok)
        );
      }

      return true;
    });
  }, [unifiedItems, activeCategory, statusFilter, searchQuery, searchScope]);

  // Counts for Badges
  const counts = useMemo(() => {
    return {
      all: unifiedItems.length,
      contact: unifiedItems.filter(i => i.type === 'contact').length,
      complaint: unifiedItems.filter(i => i.type === 'complaint').length,
      support: unifiedItems.filter(i => i.type === 'support').length,
      pending: unifiedItems.filter(i => i.status === 'open' || i.status === 'unread' || i.status === 'in_progress').length
    };
  }, [unifiedItems]);

  // 4. Selection Handlers
  const handleToggleSelectItem = (id: string) => {
    setSelectedItemIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    if (selectedItemIds.size === filteredItems.length && filteredItems.length > 0) {
      setSelectedItemIds(new Set());
    } else {
      setSelectedItemIds(new Set(filteredItems.map(i => i.id)));
    }
  };

  const handleClearSelection = () => {
    setSelectedItemIds(new Set());
  };

  // 5. Individual Delete
  const handleConfirmSingleDelete = async () => {
    if (!itemToDelete) return;
    setIsDeletingSingle(true);
    try {
      if (itemToDelete.type === 'contact') {
        await deleteContactMessageFromFirestore(itemToDelete.id);
      } else if (itemToDelete.type === 'complaint') {
        await deleteComplaintFromFirestore(itemToDelete.id);
      } else {
        await deleteSupportMessageFromFirestore(itemToDelete.id);
      }

      setSelectedItemIds(prev => {
        const next = new Set(prev);
        next.delete(itemToDelete.id);
        return next;
      });

      showToast(
        lang === 'ar' ? '🗑️ تم حذف الرسالة بنجاح ومزامنة السجل.' : '🗑️ Mesaj başarıyla silindi.',
        'success'
      );
      setItemToDelete(null);
    } catch (err: any) {
      console.error('Error deleting inbox item:', err);
      showToast(
        lang === 'ar' ? `❌ فشل حذف الرسالة: ${err.message}` : `❌ Mesaj silinemedi: ${err.message}`,
        'error'
      );
    } finally {
      setIsDeletingSingle(false);
    }
  };

  // 6. Batch Delete
  const handleConfirmBatchDelete = async () => {
    if (selectedItemIds.size === 0) return;
    setIsDeletingBatch(true);
    try {
      const toDelete = unifiedItems
        .filter(item => selectedItemIds.has(item.id))
        .map(item => ({ id: item.id, type: item.type }));

      const deletedCount = await batchDeleteInboxItems(toDelete);

      showToast(
        lang === 'ar' ? `🗑️ تم الحذف الجماعي لـ (${deletedCount}) رسالة بنجاح!` : `🗑️ Toplu olarak ${deletedCount} mesaj silindi!`,
        'success'
      );
      setSelectedItemIds(new Set());
      setIsConfirmingBatchDelete(false);
    } catch (err: any) {
      console.error('Error batch deleting inbox items:', err);
      showToast(
        lang === 'ar' ? `❌ فشل الحذف الجماعي: ${err.message}` : `❌ Toplu silme başarısız: ${err.message}`,
        'error'
      );
    } finally {
      setIsDeletingBatch(false);
    }
  };

  // 7. Status Toggle & Quick Actions
  const handleToggleStatus = async (item: UnifiedInboxItem) => {
    try {
      if (item.type === 'complaint') {
        const nextStatus = item.status === 'resolved' ? 'open' : 'resolved';
        await updateComplaintInFirestore(item.id, { status: nextStatus });
        showToast(
          lang === 'ar' ? (nextStatus === 'resolved' ? '✅ تم تمييز التذكرة كـ "محلولة"' : '🔄 تم إعادة فتح التذكرة') : 'Durum güncellendi',
          'success'
        );
      } else if (item.type === 'contact') {
        const nextStatus = item.status === 'read' || item.status === 'resolved' ? 'unread' : 'read';
        await updateContactMessageInFirestore(item.id, { status: nextStatus });
        showToast(
          lang === 'ar' ? (nextStatus === 'read' ? '👁️ تم تمييز الرسالة كمقروءة' : '📩 تم تمييز الرسالة كغير مقروءة') : 'Okundu durumu güncellendi',
          'success'
        );
      }
    } catch (err: any) {
      console.error('Error updating status:', err);
      showToast(lang === 'ar' ? 'فشل تحديث الحالة' : 'Güncelleme başarısız', 'error');
    }
  };

  // 8. Submit Admin Reply
  const handleSendReply = async () => {
    if (!replyingItem || !replyText.trim()) return;
    setIsSendingReply(true);
    try {
      if (replyingItem.type === 'complaint') {
        await updateComplaintInFirestore(replyingItem.id, {
          adminReply: replyText.trim(),
          adminReplyAt: new Date().toISOString(),
          status: 'resolved'
        });
        showToast(
          lang === 'ar' ? '✅ تم إرسال الرد واعتماد حل التذكرة بنجاح!' : '✅ Yanıt başarıyla iletildi ve şikayet çözüldü!',
          'success'
        );
      } else if (replyingItem.type === 'contact') {
        await updateContactMessageInFirestore(replyingItem.id, {
          status: 'replied'
        });
        showToast(
          lang === 'ar' ? '✅ تم تسجيل الرد على رسالة التواصل' : '✅ İletişim yanıtı kaydedildi',
          'success'
        );
      } else {
        // Direct support message reply
        const originalMsg = replyingItem.original as SupportMessage;
        const targetUserId = originalMsg.userId || originalMsg.senderId;
        const newMsg: SupportMessage = {
          id: `admin_reply_${Date.now()}`,
          userId: targetUserId,
          senderId: currentUser?.id || 'admin',
          senderName: currentUser?.name || 'مدير النظام (علاء)',
          recipientId: originalMsg.senderId,
          text: replyText.trim(),
          timestamp: new Date().toISOString(),
          read: false
        };
        await saveSupportMessage(newMsg);
        showToast(
          lang === 'ar' ? '💬 تم إرسال الرد المباشر للعميل' : '💬 Canlı yanıt gönderildi',
          'success'
        );
      }

      setReplyingItem(null);
      setReplyText('');
    } catch (err: any) {
      console.error('Error sending reply:', err);
      showToast(
        lang === 'ar' ? `❌ فشل إرسال الرد: ${err.message}` : `❌ Yanıt gönderilemedi: ${err.message}`,
        'error'
      );
    } finally {
      setIsSendingReply(false);
    }
  };

  return (
    <div className="space-y-6 text-start font-['Cairo']">
      {/* ⚠️ Critical Real-Time Error Alert Banner */}
      {inboxError && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 text-rose-900 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-md animate-fade-in">
          <div className="flex items-center gap-3">
            <span className="text-2xl">⚠️</span>
            <div>
              <p className="font-black text-sm">
                {lang === 'ar' 
                  ? `تعذّر تحميل ${inboxError.collectionName}: (${inboxError.code})`
                  : `${inboxError.collectionName} yüklenemedi: (${inboxError.code})`}
              </p>
              <p className="text-xs text-rose-700 mt-0.5">
                {inboxError.code === 'permission-denied'
                  ? (lang === 'ar'
                      ? 'حسابك لا يملك صلاحية الموظف (Custom Claims). سجّل الخروج ثم الدخول من جديد.'
                      : 'Hesabınız personel yetkisine (Custom Claims) sahip değil. Lütfen çıkış yapıp tekrar giriş yapın.')
                  : inboxError.message}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={inbox.retryListeners}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs rounded-xl transition shadow-xs cursor-pointer shrink-0"
          >
            {lang === 'ar' ? 'إعادة المحاولة 🔄' : 'Tekrar Dene 🔄'}
          </button>
        </div>
      )}

      {/* 🏷️ Top Header and Quick Overview */}
      <div className="bg-white border border-slate-200/80 rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-orange-50 border border-orange-100 text-orange-600 flex items-center justify-center text-xl shadow-2xs">
            <Inbox className="w-6 h-6 text-orange-600" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-black text-slate-900">
                {lang === 'ar' ? 'صندوق الرسائل والشكاوى المستلمة' : 'Gelen Mesajlar ve Destek Talepleri'}
              </h2>
              {counts.pending > 0 && (
                <span className="bg-rose-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full animate-pulse">
                  {counts.pending} {lang === 'ar' ? 'جديد / معلق' : 'Bekleyen'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'ar' 
                ? 'إدارة فورية لكافة رسائل نموذج التواصل، تذاكر الشكاوى، والمحادثات المباشرة مع مزامنة لحظية في Firebase.' 
                : 'İletişim formu mesajları, müşteri şikayetleri ve canlı destek taleplerini tek merkezden yönetin.'}
            </p>
          </div>
        </div>

        {/* Global Stats Counter */}
        <div className="flex items-center gap-2 self-start md:self-auto bg-slate-50 p-1.5 rounded-2xl border border-slate-200/60">
          <span className="px-3 py-1 rounded-xl bg-white border border-slate-200/60 text-xs font-bold text-slate-700 shadow-2xs flex items-center gap-1.5">
            <Mail className="w-3.5 h-3.5 text-blue-500" />
            <span>{counts.contact}</span>
            <span className="text-[10px] text-slate-400">{lang === 'ar' ? 'تواصل' : 'İletişim'}</span>
          </span>
          <span className="px-3 py-1 rounded-xl bg-white border border-slate-200/60 text-xs font-bold text-slate-700 shadow-2xs flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
            <span>{counts.complaint}</span>
            <span className="text-[10px] text-slate-400">{lang === 'ar' ? 'شكاوى' : 'Şikayet'}</span>
          </span>
          <span className="px-3 py-1 rounded-xl bg-white border border-slate-200/60 text-xs font-bold text-slate-700 shadow-2xs flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5 text-amber-500" />
            <span>{counts.support}</span>
            <span className="text-[10px] text-slate-400">{lang === 'ar' ? 'دعم' : 'Destek'}</span>
          </span>
        </div>
      </div>

      {/* 🧭 Tabs, Search Bar and Filter Controls */}
      <div className="bg-white border border-slate-200/80 rounded-3xl p-4 sm:p-5 shadow-xs space-y-4">
        {/* Category Selector Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none border-b border-slate-100">
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className={`px-4 py-2.5 rounded-2xl text-xs font-black transition cursor-pointer flex items-center gap-2 shrink-0 ${
              activeCategory === 'all'
                ? 'bg-orange-500 text-white shadow-xs shadow-orange-500/20'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Inbox className="w-4 h-4" />
            <span>{lang === 'ar' ? 'كافة الرسائل' : 'Tümü'}</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${activeCategory === 'all' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
              {counts.all}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveCategory('contact')}
            className={`px-4 py-2.5 rounded-2xl text-xs font-black transition cursor-pointer flex items-center gap-2 shrink-0 ${
              activeCategory === 'contact'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Mail className="w-4 h-4 text-blue-300" />
            <span>{lang === 'ar' ? 'رسائل التواصل السريع' : 'İletişim Mesajları'}</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${activeCategory === 'contact' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
              {counts.contact}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveCategory('complaint')}
            className={`px-4 py-2.5 rounded-2xl text-xs font-black transition cursor-pointer flex items-center gap-2 shrink-0 ${
              activeCategory === 'complaint'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <AlertCircle className="w-4 h-4 text-rose-300" />
            <span>{lang === 'ar' ? 'تذاكر الشكاوى والبلاغات' : 'Şikayet Talepleri'}</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${activeCategory === 'complaint' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
              {counts.complaint}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveCategory('support')}
            className={`px-4 py-2.5 rounded-2xl text-xs font-black transition cursor-pointer flex items-center gap-2 shrink-0 ${
              activeCategory === 'support'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="w-4 h-4 text-amber-300" />
            <span>{lang === 'ar' ? 'محادثات الدعم المباشر' : 'Canlı Destek'}</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${activeCategory === 'support' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
              {counts.support}
            </span>
          </button>
        </div>

        {/* 🔍 Smart Search Bar & Filter Controls */}
        <div className="space-y-3 pt-1">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            {/* Search Box with Smart Glow and Clear Button */}
            <div className="relative flex-1">
              <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center gap-1 text-slate-400 pointer-events-none rtl:right-3.5 rtl:left-auto ltr:left-3.5 ltr:right-auto">
                <Search className={`w-4 h-4 transition-colors ${searchQuery ? 'text-orange-500' : 'text-slate-400'}`} />
                {searchQuery && <Sparkles className="w-3 h-3 text-amber-500 animate-pulse" />}
              </div>
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  searchScope === 'sender'
                    ? (lang === 'ar' ? '🔍 ابحث فوراً باسم المرسل أو الهاتف أو البريد...' : '🔍 Gönderen adı, e-posta veya telefon ile anlık ara...')
                    : searchScope === 'content'
                    ? (lang === 'ar' ? '📝 ابحث في محتوى الرسالة، الشكوى، أو الموضوع...' : '📝 Mesaj metni veya konuda anlık ara...')
                    : (lang === 'ar' ? '⚡ ابحث لحظياً باسم المرسل، نص الرسالة، الهاتف، أو رقم الطلب...' : '⚡ Gönderen adı, mesaj metni, telefon veya sipariş no ile ara...')
                }
                className="w-full text-xs font-medium bg-slate-50 border border-slate-200 rounded-2xl pe-12 ps-10 py-3 focus:bg-white focus:border-orange-500 focus:ring-4 focus:ring-orange-500/10 focus:outline-none transition-all shadow-2xs placeholder:text-slate-400 rtl:pr-12 rtl:pl-10 ltr:pl-12 ltr:pr-10"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 bg-slate-200/60 hover:bg-slate-200 rounded-full text-xs p-1 rtl:left-3 rtl:right-auto ltr:right-3 ltr:left-auto transition cursor-pointer"
                  title={lang === 'ar' ? 'مسح البحث' : 'Aramayı Temizle'}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Status Segmented Buttons */}
            <div className="flex items-center gap-1.5 bg-slate-100/80 p-1 rounded-2xl shrink-0 self-start md:self-auto">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  statusFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-2xs font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'ar' ? 'الكل' : 'Tümü'}
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('pending')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                  statusFilter === 'pending'
                    ? 'bg-white text-rose-600 shadow-2xs font-black'
                    : 'text-slate-600 hover:text-rose-600'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></span>
                <span>{lang === 'ar' ? 'معلق / غير مقروء' : 'Bekleyenler'}</span>
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('resolved')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                  statusFilter === 'resolved'
                    ? 'bg-white text-emerald-600 shadow-2xs font-black'
                    : 'text-slate-600 hover:text-emerald-600'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                <span>{lang === 'ar' ? 'تم الرد / محلول' : 'Çözülenler'}</span>
              </button>
            </div>
          </div>

          {/* 🎯 Smart Search Scope Filters & Live Stats */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 text-xs">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                <Filter className="w-3 h-3" />
                <span>{lang === 'ar' ? 'نطاق البحث:' : 'Arama Kapsamı:'}</span>
              </span>

              <button
                type="button"
                onClick={() => setSearchScope('all')}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                  searchScope === 'all'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {lang === 'ar' ? 'الكل (شامل)' : 'Tüm Alanlar'}
              </button>

              <button
                type="button"
                onClick={() => setSearchScope('sender')}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition cursor-pointer flex items-center gap-1 ${
                  searchScope === 'sender'
                    ? 'bg-orange-500 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <UserIcon className="w-3 h-3" />
                <span>{lang === 'ar' ? 'اسم المرسل فقط' : 'Sadece Gönderen'}</span>
              </button>

              <button
                type="button"
                onClick={() => setSearchScope('content')}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition cursor-pointer flex items-center gap-1 ${
                  searchScope === 'content'
                    ? 'bg-orange-500 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <FileText className="w-3 h-3" />
                <span>{lang === 'ar' ? 'محتوى الرسالة فقط' : 'Sadece Mesaj Metni'}</span>
              </button>
            </div>

            {/* Live Search Feedback Pill */}
            {searchQuery.trim() && (
              <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 text-amber-900 px-2.5 py-1 rounded-xl text-[11px] font-bold animate-fade-in">
                <span>
                  {lang === 'ar'
                    ? `عثرنا على ${filteredItems.length} رسالة مطابقة`
                    : `${filteredItems.length} eşleşen mesaj bulundu`}
                </span>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-amber-700 hover:text-amber-950 underline cursor-pointer text-[10px]"
                >
                  {lang === 'ar' ? 'إلغاء التصفية' : 'Sıfırla'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ⚡ Sticky Bulk Operations Action Bar (Shows when items are selected) */}
      {selectedItemIds.size > 0 && (
        <div className="bg-slate-900 text-white p-4 rounded-3xl shadow-xl border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 animate-fade-in sticky top-24 z-30">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-orange-500 text-white flex items-center justify-center font-mono font-black text-xs">
              {selectedItemIds.size}
            </div>
            <div>
              <span className="text-xs font-black block">
                {lang === 'ar' ? `تم تحديد (${selectedItemIds.size}) رسالة / شكوى` : `${selectedItemIds.size} mesaj seçildi`}
              </span>
              <span className="text-[11px] text-slate-400">
                {lang === 'ar' ? 'يمكنك حذف العناصر المحددة دفعة واحدة من Firebase' : 'Seçilen öğeleri tek tıkla silebilirsiniz'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={handleClearSelection}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition cursor-pointer"
            >
              {lang === 'ar' ? 'إلغاء التحديد' : 'Seçimi Temizle'}
            </button>
            <button
              type="button"
              onClick={() => setIsConfirmingBatchDelete(true)}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
            >
              <Trash2 className="w-4 h-4" />
              <span>{lang === 'ar' ? `حذف المحدد (${selectedItemIds.size})` : `Seçilenleri Sil (${selectedItemIds.size})`}</span>
            </button>
          </div>
        </div>
      )}

      {/* 📋 Messages List Header Controls */}
      <div className="flex items-center justify-between px-2">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleSelectAllVisible}
            className="text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center gap-2 cursor-pointer transition select-none"
          >
            {selectedItemIds.size === filteredItems.length && filteredItems.length > 0 ? (
              <CheckSquare className="w-4 h-4 text-orange-500" />
            ) : (
              <Square className="w-4 h-4 text-slate-400" />
            )}
            <span>
              {selectedItemIds.size === filteredItems.length && filteredItems.length > 0
                ? (lang === 'ar' ? 'إلغاء تحديد الكل' : 'Tüm Seçimi Kaldır')
                : (lang === 'ar' ? 'تحديد كل المعروض' : 'Tümünü Seç')}
            </span>
          </button>
        </div>

        <span className="text-xs text-slate-400 font-bold font-mono">
          {filteredItems.length} {lang === 'ar' ? 'رسالة معروضة' : 'Mesaj'}
        </span>
      </div>

      {/* 📭 Messages Feed / Cards */}
      <div className="space-y-3.5">
        {loading ? (
          <div className="p-16 text-center bg-white border border-slate-200/80 rounded-3xl space-y-3">
            <RefreshCw className="w-8 h-8 text-orange-500 animate-spin mx-auto" />
            <p className="text-xs font-bold text-slate-600">{lang === 'ar' ? 'جارٍ مزامنة الرسائل من Firebase...' : 'Mesajlar senkronize ediliyor...'}</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-16 text-center bg-white border border-slate-200/80 rounded-3xl space-y-3">
            <div className="w-16 h-16 rounded-full bg-slate-50 text-slate-300 flex items-center justify-center mx-auto text-2xl border border-dashed border-slate-200">
              <Inbox className="w-8 h-8" />
            </div>
            <h4 className="text-sm font-black text-slate-800">
              {searchQuery.trim()
                ? (lang === 'ar' ? `لا توجد نتائج تطابق بحثك: "${searchQuery}"` : 'Eşleşen mesaj bulunamadı')
                : (lang === 'ar' ? 'صندوق الرسائل والشكاوى فارغ حالياً' : 'Gelen kutusu şu anda boş')}
            </h4>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              {lang === 'ar'
                ? 'أي رسالة تواصل جديدة من العملاء أو شكوى على طلب ستصلك هنا مباشرة مع إشعار فوري.'
                : 'Yeni gelen tüm iletişim mesajları ve şikayetler anında burada listelenir.'}
            </p>
          </div>
        ) : (
          filteredItems.map((item) => {
            const isSelected = selectedItemIds.has(item.id);

            return (
              <div
                key={item.id}
                className={`bg-white border rounded-3xl p-5 sm:p-6 transition-all space-y-3 shadow-2xs ${
                  isSelected
                    ? 'border-orange-400 ring-2 ring-orange-400/20 bg-orange-50/10'
                    : item.status === 'open' || item.status === 'unread'
                    ? 'border-slate-300 hover:border-slate-400 bg-white'
                    : 'border-slate-200/80 hover:border-slate-300 bg-white/80'
                }`}
              >
                {/* Row Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-3">
                    {/* Selection Checkbox */}
                    <button
                      type="button"
                      onClick={() => handleToggleSelectItem(item.id)}
                      className="text-slate-400 hover:text-orange-500 cursor-pointer p-0.5"
                    >
                      {isSelected ? (
                        <CheckSquare className="w-5 h-5 text-orange-500" />
                      ) : (
                        <Square className="w-5 h-5 text-slate-300" />
                      )}
                    </button>

                    {/* Type Badge */}
                    {item.type === 'complaint' ? (
                      <span className="px-2.5 py-1 rounded-xl text-[10px] font-black bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1.5 shrink-0">
                        <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                        <span>{lang === 'ar' ? 'تذكرة شكوى' : 'Şikayet'}</span>
                      </span>
                    ) : item.type === 'contact' ? (
                      <span className="px-2.5 py-1 rounded-xl text-[10px] font-black bg-blue-50 text-blue-700 border border-blue-200 flex items-center gap-1.5 shrink-0">
                        <Mail className="w-3.5 h-3.5 text-blue-600" />
                        <span>{lang === 'ar' ? 'رسالة تواصل' : 'İletişim'}</span>
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-xl text-[10px] font-black bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1.5 shrink-0">
                        <MessageSquare className="w-3.5 h-3.5 text-amber-600" />
                        <span>{lang === 'ar' ? 'محادثة دعم' : 'Canlı Destek'}</span>
                      </span>
                    )}

                    {/* Sender Info */}
                    <div className="flex items-center gap-2">
                      <h3 className="text-xs sm:text-sm font-black text-slate-900">
                        <HighlightMatch text={item.senderName} query={searchQuery} />
                      </h3>
                      {item.orderNumber && (
                        <button
                          type="button"
                          onClick={() => onSelectOrder && item.orderId && onSelectOrder(item.orderId)}
                          className="px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold bg-slate-100 hover:bg-orange-100 text-slate-700 hover:text-orange-700 transition flex items-center gap-1 cursor-pointer"
                          title={lang === 'ar' ? 'عرض تفاصيل الطلب المرتبط' : 'Sipariş detayını görüntüle'}
                        >
                          <span>{lang === 'ar' ? 'طلب #' : 'Sipariş #'}<HighlightMatch text={item.orderNumber} query={searchQuery} /></span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Status & Timestamp */}
                  <div className="flex items-center gap-2.5 self-end sm:self-auto">
                    {/* Status Pill */}
                    {item.status === 'resolved' ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        <span>{lang === 'ar' ? 'تم الحل / الرد' : 'Çözüldü'}</span>
                      </span>
                    ) : item.status === 'in_progress' ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1">
                        <Clock className="w-3 h-3 text-amber-600" />
                        <span>{lang === 'ar' ? 'قيد المتابعة' : 'İşlemde'}</span>
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-600 animate-pulse"></span>
                        <span>{lang === 'ar' ? 'جديد / معلق' : 'Bekliyor'}</span>
                      </span>
                    )}

                    {/* Time */}
                    <span className="text-[11px] text-slate-400 font-mono flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {item.createdAt ? new Date(item.createdAt).toLocaleString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'tr-TR', { dateStyle: 'short', timeStyle: 'short' }) : ''}
                    </span>
                  </div>
                </div>

                {/* Subject & Message Content */}
                <div className="space-y-2">
                  {item.subject && (
                    <h4 className="text-xs sm:text-sm font-black text-slate-800">
                      <HighlightMatch text={item.subject} query={searchQuery} />
                    </h4>
                  )}
                  <div className="p-3.5 bg-slate-50/70 border border-slate-100 rounded-2xl text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                    {item.content ? (
                      <HighlightMatch text={item.content} query={searchQuery} />
                    ) : (
                      <span className="text-slate-400">{lang === 'ar' ? '(لا يوجد نص للرسالة)' : '(Boş mesaj)'}</span>
                    )}
                  </div>

                  {/* Previous Admin Reply Display */}
                  {item.adminReply && (
                    <div className="p-3 bg-emerald-50/80 border border-emerald-200/80 rounded-2xl text-xs space-y-1">
                      <div className="flex items-center justify-between text-emerald-800 text-[10px] font-black">
                        <span className="flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>{lang === 'ar' ? 'رد الإدارة المعتمد:' : 'Yönetici Yanıtı:'}</span>
                        </span>
                        {item.adminReplyAt && (
                          <span className="font-mono text-emerald-600">
                            {new Date(item.adminReplyAt).toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'tr-TR')}
                          </span>
                        )}
                      </div>
                      <p className="text-emerald-950 font-medium leading-relaxed">
                        <HighlightMatch text={item.adminReply} query={searchQuery} />
                      </p>
                    </div>
                  )}
                </div>

                {/* Contact Coordinates & Action Buttons */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  {/* Sender Contacts Details */}
                  <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500">
                    {item.senderPhone && (
                      <div className="flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded-lg font-mono text-[11px] text-slate-700">
                        <Phone className="w-3 h-3 text-slate-400" />
                        <span dir="ltr">{item.senderPhone}</span>
                      </div>
                    )}
                    {item.senderEmail && (
                      <div className="flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded-lg font-mono text-[11px] text-slate-700">
                        <Mail className="w-3 h-3 text-slate-400" />
                        <span>{item.senderEmail}</span>
                      </div>
                    )}
                  </div>

                  {/* Action Buttons: WhatsApp, Call, Reply, Status Toggle, Single Delete */}
                  <div className="flex items-center gap-1.5 flex-wrap self-end sm:self-auto">
                    {/* WhatsApp Direct Link */}
                    {item.senderPhone && (
                      <a
                        href={`https://wa.me/${item.senderPhone.replace(/[^0-9]/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold transition flex items-center gap-1 border border-emerald-200/80 cursor-pointer"
                        title={lang === 'ar' ? 'محادثة واتساب مباشرة' : 'WhatsApp İle Yaz'}
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="hidden sm:inline">WhatsApp</span>
                      </a>
                    )}

                    {/* Quick Reply Button */}
                    <button
                      type="button"
                      onClick={() => {
                        setReplyingItem(item);
                        setReplyText(item.adminReply || '');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition flex items-center gap-1.5 cursor-pointer shadow-2xs active:scale-95"
                    >
                      <Reply className="w-3.5 h-3.5 text-orange-400" />
                      <span>{lang === 'ar' ? 'الرد ✉️' : 'Yanıtla'}</span>
                    </button>

                    {/* Toggle Read / Resolved Status */}
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(item)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border ${
                        item.status === 'resolved' || item.status === 'read'
                          ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                      }`}
                    >
                      {item.status === 'resolved' || item.status === 'read'
                        ? (lang === 'ar' ? 'إعادة الفتح' : 'Yeniden Aç')
                        : (lang === 'ar' ? 'تم الحل ✓' : 'Çözüldü Olarak İşaretle')}
                    </button>

                    {/* Individual Delete Button */}
                    <button
                      type="button"
                      onClick={() => setItemToDelete(item)}
                      className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs transition cursor-pointer border border-rose-200/80 active:scale-95"
                      title={lang === 'ar' ? 'حذف هذه الرسالة من Firebase' : 'Bu mesajı sil'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* 🛑 Confirmation Modal for Single Item Delete */}
      {itemToDelete && (
        <div className="fixed inset-0 z-[999999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4 animate-scale-up text-start">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center text-xl border border-rose-100">
              <Trash2 className="w-6 h-6 text-rose-600" />
            </div>

            <div>
              <h3 className="font-black text-sm text-slate-900">
                {lang === 'ar' ? 'تأكيد حذف الرسالة من قاعدة البيانات' : 'Mesajı Silme Onayı'}
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                {lang === 'ar' 
                  ? `هل أنت متأكد من حذف رسالة العميل (${itemToDelete.senderName}) نهائياً من Firebase؟ هذا الإجراء فوري ولا يمكن التراجع عنه.` 
                  : `"${itemToDelete.senderName}" isimli kullanıcıdan gelen mesajı kalıcı olarak silmek istediğinizden emin misiniz?`}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setItemToDelete(null)}
                disabled={isDeletingSingle}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'İptal'}
              </button>
              <button
                type="button"
                onClick={handleConfirmSingleDelete}
                disabled={isDeletingSingle}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black transition flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
              >
                {isDeletingSingle ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>{isDeletingSingle ? (lang === 'ar' ? 'جارٍ الحذف...' : 'Siliniyor...') : (lang === 'ar' ? 'نعم، حذف الرسالة' : 'Evet, Sil')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🛑 Confirmation Modal for Batch Deletion */}
      {isConfirmingBatchDelete && (
        <div className="fixed inset-0 z-[999999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4 animate-scale-up text-start">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center text-xl border border-rose-100">
              <Trash2 className="w-6 h-6 text-rose-600" />
            </div>

            <div>
              <h3 className="font-black text-sm text-slate-900">
                {lang === 'ar' ? 'تأكيد الحذف الجماعي للرسائل' : 'Toplu Silme Onayı'}
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                {lang === 'ar' 
                  ? `أنت على وشك حذف (${selectedItemIds.size}) رسائل / شكاوى محددة نهائياً من Firebase عبر دفعة واحدة (writeBatch). هل تريد بالتأكيد المتابعة؟` 
                  : `Seçilen ${selectedItemIds.size} mesaj Firebase üzerinden kalıcı olarak silinecektir. Devam etmek istiyor musunuz?`}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsConfirmingBatchDelete(false)}
                disabled={isDeletingBatch}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'İptal'}
              </button>
              <button
                type="button"
                onClick={handleConfirmBatchDelete}
                disabled={isDeletingBatch}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black transition flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
              >
                {isDeletingBatch ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>{isDeletingBatch ? (lang === 'ar' ? 'جارٍ الحذف الجماعي...' : 'Siliniyor...') : (lang === 'ar' ? `تأكيد حذف (${selectedItemIds.size})` : `Onayla (${selectedItemIds.size})`)}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ✉️ Quick Reply Modal */}
      {replyingItem && (
        <div className="fixed inset-0 z-[999999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 space-y-4 animate-scale-up text-start">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Reply className="w-5 h-5 text-orange-500" />
                <h3 className="font-black text-sm text-slate-900">
                  {lang === 'ar' ? `الرد على ${replyingItem.senderName}` : `${replyingItem.senderName} için Yanıt`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReplyingItem(null)}
                className="text-slate-400 hover:text-slate-600 text-xs p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Original message quote */}
            <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200/70 text-xs text-slate-600 max-h-24 overflow-y-auto">
              <span className="font-bold text-slate-800 block text-[10px] mb-1">
                {lang === 'ar' ? 'نص رسالة العميل:' : 'Müşteri Mesajı:'}
              </span>
              <p className="line-clamp-3">{replyingItem.content}</p>
            </div>

            {/* Textarea for reply */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 block">
                {lang === 'ar' ? 'اكتب رد الإدارة الرسمي هنا:' : 'Resmi Yönetici Yanıtı:'}
              </label>
              <textarea
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={lang === 'ar' ? 'أهلاً بك، تم مراجعة طلبك وسيتم اتخاذ اللازم فوراً...' : 'Merhaba, talebiniz incelendi...'}
                rows={4}
                className="w-full text-xs p-3.5 bg-slate-50 border border-slate-200 rounded-2xl focus:bg-white focus:border-orange-500 focus:outline-none transition leading-relaxed"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <span className="text-[10px] text-slate-400">
                {lang === 'ar' ? 'سيتم حفظ الرد وتحديث حالة الرسالة كـ "محلولة" في Firebase' : 'Yanıt kaydedilecek ve durum güncellenecek'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReplyingItem(null)}
                  disabled={isSendingReply}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                >
                  {lang === 'ar' ? 'إلغاء' : 'İptal'}
                </button>
                <button
                  type="button"
                  onClick={handleSendReply}
                  disabled={isSendingReply || !replyText.trim()}
                  className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white text-xs font-black transition flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
                >
                  {isSendingReply ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>{isSendingReply ? (lang === 'ar' ? 'جارٍ الإرسال...' : 'Gönderiliyor...') : (lang === 'ar' ? 'إرسال الرد' : 'Yanıtı Gönder')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MessageInbox;
