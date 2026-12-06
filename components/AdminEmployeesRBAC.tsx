import React, { useState, useEffect } from 'react';
import { Lang, Employee, EmployeeRole, AdminRole } from '../types';
import { CONTACT_INFO } from '../constants';
import { ALL_PERMISSIONS, AdminPermission } from '../utils/permissions';
import {
  listenToEmployees,
  saveEmployeeToFirestore,
  deleteEmployeeFromFirestore
} from '../adminFirebaseService';
import { auth } from '../firebase';
import { AdminRBACSecurityTester } from './AdminRBACSecurityTester';

interface AdminEmployeesRBACProps {
  lang: Lang;
  currentRole: EmployeeRole;
  onSwitchRole?: (role: EmployeeRole) => void;
}

const DEFAULT_EMPLOYEES: Employee[] = [
  {
    id: 'emp_1',
    name: 'علاء المدير العام',
    email: 'fotoalaa21@gmail.com',
    role: 'super_admin',
    department: 'الإدارة العامة والتنفيذية',
    phone: CONTACT_INFO.phone,
    telegramChatId: '5452246348',
    isActive: true,
    createdAt: new Date().toISOString()
  },
  {
    id: 'emp_2',
    name: 'م. أحمد المصمم والإنتاج',
    email: 'design@alaareklam.com',
    role: 'designer',
    department: 'قسم التصميم والإنتاج والمطبعة',
    phone: '+90 530 000 00 01',
    telegramChatId: '',
    isActive: true,
    createdAt: new Date().toISOString()
  },
  {
    id: 'emp_3',
    name: 'سارة مسؤولة المبيعات والكاشير',
    email: 'sales@alaareklam.com',
    role: 'sales',
    department: 'المبيعات وخدمة العملاء وPOS',
    phone: '+90 530 000 00 03',
    telegramChatId: '',
    isActive: true,
    createdAt: new Date().toISOString()
  },
  {
    id: 'emp_4',
    name: 'محمود مسؤول المالية والحسابات',
    email: 'finance@alaareklam.com',
    role: 'finance',
    department: 'الإدارة المالية والفواتير',
    phone: '+90 530 000 00 04',
    telegramChatId: '',
    isActive: true,
    createdAt: new Date().toISOString()
  }
];

export const AdminEmployeesRBAC: React.FC<AdminEmployeesRBACProps> = ({ lang, currentRole, onSwitchRole }) => {
  const isAr = lang === 'ar';
  const [employees, setEmployees] = useState<Employee[]>(DEFAULT_EMPLOYEES);
  const [loading, setLoading] = useState<boolean>(true);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<'employees' | 'security_tester'>('employees');

  const syncTelegramStaffToBackend = async (staffList: Employee[]) => {
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) return;
      await fetch('/api/admin/sync-telegram-staff', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({
          employees: staffList.map((emp) => ({
            id: emp.id,
            name: emp.name,
            email: emp.email,
            phone: emp.phone || '',
            telegramChatId: (emp.telegramChatId || '').trim(),
            role: emp.role,
            department: emp.department || '',
            isActive: Boolean(emp.isActive)
          }))
        })
      });
    } catch {
      // Non-fatal background sync
    }
  };

  useEffect(() => {
    const unsub = listenToEmployees((list) => {
      const effectiveList = list && list.length > 0 ? list : DEFAULT_EMPLOYEES;
      setEmployees(effectiveList);
      setLoading(false);
      void syncTelegramStaffToBackend(effectiveList);
    });
    return () => unsub();
  }, []);

  const handleOpenAdd = () => {
    setEditingEmployee({
      id: `emp_${Date.now()}`,
      name: '',
      email: '',
      role: 'sales',
      department: '',
      phone: '',
      telegramChatId: '',
      isActive: true,
      createdAt: new Date().toISOString()
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmployee || !editingEmployee.name || !editingEmployee.email) return;
    setSaving(true);
    try {
      const cleanedEmployee: Employee = {
        ...editingEmployee,
        telegramChatId: (editingEmployee.telegramChatId || '').trim()
      };
      // 1. Save to Firestore
      await saveEmployeeToFirestore(cleanedEmployee);

      // 2. Sync Custom Claims & Telegram Bot Staff Directory on backend API
      const updatedList = employees.some((emp) => emp.id === cleanedEmployee.id)
        ? employees.map((emp) => (emp.id === cleanedEmployee.id ? cleanedEmployee : emp))
        : [...employees, cleanedEmployee];
      void syncTelegramStaffToBackend(updatedList);

      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (idToken) {
          await fetch('/api/admin/set-user-role', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${idToken}`
            },
            body: JSON.stringify({
              email: cleanedEmployee.email.trim().toLowerCase(),
              role: cleanedEmployee.role
            })
          });
        }
      } catch (claimsErr) {
        console.warn("Could not sync custom claims immediately:", claimsErr);
      }

      setSaveError(null);
      setIsModalOpen(false);
      setEditingEmployee(null);
    } catch (err) {
      console.error("Error saving employee:", err);
      setSaveError(isAr ? 'فشل حفظ بيانات الموظف' : 'Çalışan kaydedilemedi');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(isAr ? 'هل أنت متأكد من حذف هذا الموظف؟' : 'Bu çalışanı silmek istediğinize emin misiniz?')) return;
    try {
      await deleteEmployeeFromFirestore(id);
      const remaining = employees.filter((emp) => emp.id !== id);
      void syncTelegramStaffToBackend(remaining);
    } catch (err) {
      console.error("Error deleting employee:", err);
    }
  };

  const getRoleBadge = (role: EmployeeRole | string) => {
    switch (role) {
      case 'super_admin':
      case 'admin':
      case 'Admin':
        return <span className="px-2.5 py-1 rounded-full text-xs font-black bg-rose-100 text-rose-800 border border-rose-200">👑 {isAr ? 'مدير عام (Super Admin)' : 'Genel Müdür'}</span>;
      case 'sales':
      case 'Sales':
        return <span className="px-2.5 py-1 rounded-full text-xs font-black bg-emerald-100 text-emerald-800 border border-emerald-200">💼 {isAr ? 'المبيعات والكاشير (Sales)' : 'Satış & Kasa'}</span>;
      case 'production':
      case 'printer':
      case 'designer':
      case 'Printer':
      case 'Designer':
        return <span className="px-2.5 py-1 rounded-full text-xs font-black bg-brand-soft text-brand-strong border border-brand-border">🏭 {isAr ? 'الإنتاج والمطبعة (Production)' : 'Üretim & Baskı'}</span>;
      case 'finance':
        return <span className="px-2.5 py-1 rounded-full text-xs font-black bg-amber-100 text-amber-800 border border-amber-200">💰 {isAr ? 'المالية والحسابات (Finance)' : 'Finans & Muhasebe'}</span>;
      case 'support':
        return <span className="px-2.5 py-1 rounded-full text-xs font-black bg-blue-100 text-blue-700 border border-blue-200">🎧 {isAr ? 'الدعم وخدمة العملاء (Support)' : 'Müşteri Desteği'}</span>;
      case 'content_manager':
        return <span className="px-2.5 py-1 rounded-full text-xs font-black bg-blue-50 text-blue-700 border border-blue-200">📝 {isAr ? 'مدير المحتوى والمنتجات (Content)' : 'İçerik Yöneticisi'}</span>;
      case 'warehouse':
        return <span className="px-2.5 py-1 rounded-full text-xs font-black bg-amber-100 text-amber-800 border border-amber-200">📦 {isAr ? 'المستودع والمخزون (Warehouse)' : 'Depo & Sevkiyat'}</span>;
      case 'viewer':
        return <span className="px-2.5 py-1 rounded-full text-xs font-black bg-slate-100 text-slate-700 border border-slate-200">👁️ {isAr ? 'مشاهد فقط (Viewer)' : 'Görüntüleyici'}</span>;
      default:
        return <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-800">{role}</span>;
    }
  };

  return (
    <div className="space-y-6 font-sans text-start pb-12">
      {/* Header Card */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-brand"></span>
            <h2 className="text-xl font-black text-slate-900">
              {isAr ? '👥 إدارة الموظفين والصلاحيات (Employees & RBAC)' : '👥 Çalışanlar ve Yetki Yönetimi (RBAC)'}
            </h2>
          </div>
          <p className="text-xs text-slate-500 max-w-2xl">
            {isAr 
              ? 'تحديد صلاحيات الوصول حسب الدور: المدير العام، المصمم، مسؤول المطبعة، ومسؤول المبيعات.' 
              : 'Rol bazlı erişim kontrolü: Yönetici, Tasarımcı, Baskı Operatörü ve Satış Sorumlusu yetkilendirmesi.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto justify-end">
          <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setSubTab('employees')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                subTab === 'employees' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <i className="fas fa-users"></i>
              <span>{isAr ? 'فريق العمل' : 'Çalışanlar'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('security_tester')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                subTab === 'security_tester' ? 'bg-indigo-600 text-white shadow-xs' : 'text-indigo-600 hover:text-indigo-800'
              }`}
            >
              <i className="fas fa-shield-alt"></i>
              <span>{isAr ? '🛡️ فحص واختبار الصلاحيات الفعلي' : '🛡️ Canlı Yetki Testi'}</span>
            </button>
          </div>

          {subTab === 'employees' && (
            <button
              type="button"
              onClick={handleOpenAdd}
              className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-black flex items-center gap-2 cursor-pointer transition shadow-xs"
            >
              <i className="fas fa-user-plus"></i>
              <span>{isAr ? 'إضافة موظف جديد' : 'Yeni Çalışan Ekle'}</span>
            </button>
          )}
        </div>
      </div>

      {subTab === 'security_tester' ? (
        <AdminRBACSecurityTester lang={lang} onSimulateRole={onSwitchRole} />
      ) : (
        <>
          {/* Role Access Matrix Info */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-rose-50/70 border border-rose-200/80 rounded-2xl space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-black text-rose-900">
            <i className="fas fa-crown text-rose-600"></i>
            <span>{isAr ? 'المدير العام (Admin)' : 'Yönetici'}</span>
          </div>
          <p className="text-[11px] text-rose-700 font-medium">
            {isAr ? 'وصول شامل لجميع الأقسام: المالية، الموظفين، المنتجات، والعمليات.' : 'Tüm sisteme tam erişim ve yönetici yetkisi.'}
          </p>
        </div>

        <div className="p-4 bg-purple-50/70 border border-purple-200/80 rounded-2xl space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-black text-purple-900">
            <i className="fas fa-paint-brush text-purple-600"></i>
            <span>{isAr ? 'المصمم (Designer)' : 'Tasarımcı'}</span>
          </div>
          <p className="text-[11px] text-purple-700 font-medium">
            {isAr ? 'لوحة الورشة (Kanban)، ملفات الطباعة، ومعرض الأعمال والتدقيق.' : 'Kanban panosu, baskı dosyaları ve portföy galerisi.'}
          </p>
        </div>

        <div className="p-4 bg-blue-50/70 border border-blue-200/80 rounded-2xl space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-black text-slate-900">
            <i className="fas fa-print text-blue-600"></i>
            <span>{isAr ? 'مسؤول المطبعة (Printer)' : 'Baskı Sorumlusu'}</span>
          </div>
          <p className="text-[11px] text-blue-700 font-medium">
            {isAr ? 'مراحل الإنتاج والطباعة، تتبع التصنيع، وتحديث حالة الطلبات.' : 'Üretim aşamaları, baskı kuyruğu ve durum güncellemeleri.'}
          </p>
        </div>

        <div className="p-4 bg-emerald-50/70 border border-emerald-200/80 rounded-2xl space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-black text-emerald-900">
            <i className="fas fa-cash-register text-emerald-600"></i>
            <span>{isAr ? 'المبيعات والكاشير (Sales)' : 'Satış & Kasa'}</span>
          </div>
          <p className="text-[11px] text-emerald-700 font-medium">
            {isAr ? 'طلبات العملاء، الفواتير، الكاشير (POS)، والدردشة والدعم.' : 'Siparişler, faturalar, POS kasa ve müşteri sohbetleri.'}
          </p>
        </div>
      </div>

      {/* Employees Table */}
      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden">
        <div className="p-4 bg-slate-50/70 border-b border-slate-200/80 flex items-center justify-between">
          <h3 className="text-xs font-black text-slate-800">
            {isAr ? `فريق العمل المسجل (${employees.length} موظف)` : `Kayıtlı Çalışanlar (${employees.length})`}
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-100 text-slate-600 font-bold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="p-3.5 text-start">{isAr ? 'الموظف' : 'Çalışan'}</th>
                <th className="p-3.5 text-start">{isAr ? 'القسم' : 'Departman'}</th>
                <th className="p-3.5 text-start">{isAr ? 'الدور والصلاحية' : 'Rol / Yetki'}</th>
                <th className="p-3.5 text-start">{isAr ? 'الهاتف' : 'Telefon'}</th>
                <th className="p-3.5 text-start">{isAr ? 'معرّف تيليجرام (Chat ID)' : 'Telegram Chat ID'}</th>
                <th className="p-3.5 text-start">{isAr ? 'الحالة' : 'Durum'}</th>
                <th className="p-3.5 text-end">{isAr ? 'الإجراءات' : 'İşlemler'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {employees.map((emp) => (
                <tr key={emp.id} className="hover:bg-slate-50/80 transition">
                  <td className="p-3.5">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 font-black text-xs flex items-center justify-center shrink-0">
                        {emp.name.charAt(0)}
                      </div>
                      <div>
                        <span className="font-bold text-slate-900 block">{emp.name}</span>
                        <span className="text-[11px] text-slate-400 font-mono">{emp.email}</span>
                      </div>
                    </div>
                  </td>
                  <td className="p-3.5 text-slate-600 font-medium">{emp.department || '-'}</td>
                  <td className="p-3.5">{getRoleBadge(emp.role)}</td>
                  <td className="p-3.5 text-slate-600 font-mono text-[11px]">{emp.phone || '-'}</td>
                  <td className="p-3.5">
                    {emp.telegramChatId ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-sky-50 text-sky-700 border border-sky-200">
                        <i className="fab fa-telegram-plane"></i>
                        {emp.telegramChatId}
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400">{isAr ? 'غير مربوط' : 'Bağlı değil'}</span>
                    )}
                  </td>
                  <td className="p-3.5">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${emp.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                      {emp.isActive ? (isAr ? 'نشط' : 'Aktif') : (isAr ? 'معطل' : 'Pasif')}
                    </span>
                  </td>
                  <td className="p-3.5 text-end">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingEmployee(emp);
                          setIsModalOpen(true);
                        }}
                        className="p-1.5 text-slate-500 hover:text-blue-600 rounded-lg hover:bg-slate-100 transition cursor-pointer"
                        title={isAr ? 'تعديل' : 'Düzenle'}
                      >
                        <i className="fas fa-edit"></i>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(emp.id)}
                        className="p-1.5 text-slate-500 hover:text-rose-600 rounded-lg hover:bg-slate-100 transition cursor-pointer"
                        title={isAr ? 'حذف' : 'Sil'}
                      >
                        <i className="fas fa-trash-alt"></i>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      </>
      )}

      {/* Employee Modal */}
      {isModalOpen && editingEmployee && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 text-start max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900">
                {editingEmployee.name ? (isAr ? 'تعديل بيانات موظف' : 'Çalışanı Düzenle') : (isAr ? 'إضافة موظف جديد' : 'Yeni Çalışan')}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <i className="fas fa-times text-sm"></i>
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5 text-xs">
              <div>
                <label className="text-slate-700 font-bold block mb-1">{isAr ? 'اسم الموظف' : 'Ad Soyad'}</label>
                <input
                  type="text"
                  required
                  value={editingEmployee.name}
                  onChange={(e) => setEditingEmployee({ ...editingEmployee, name: e.target.value })}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-xl focus:border-purple-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-slate-700 font-bold block mb-1">{isAr ? 'البريد الإلكتروني (لدخول لوحة الإدارة)' : 'E-posta'}</label>
                <input
                  type="email"
                  required
                  value={editingEmployee.email}
                  onChange={(e) => setEditingEmployee({ ...editingEmployee, email: e.target.value })}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-xl focus:border-purple-500 focus:outline-none font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-700 font-bold block mb-1">{isAr ? 'الدور والصلاحية' : 'Rol / Yetki'}</label>
                  <select
                    value={editingEmployee.role}
                    onChange={(e) => setEditingEmployee({ ...editingEmployee, role: e.target.value as EmployeeRole })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:border-purple-500 focus:outline-none bg-white font-bold"
                  >
                    <option value="super_admin">👑 {isAr ? 'مدير عام (Super Admin)' : 'Genel Müdür'}</option>
                    <option value="sales">💼 {isAr ? 'موظف مبيعات (Sales)' : 'Satış'}</option>
                    <option value="cashier">💼 {isAr ? 'كاشير ومبيعات (Cashier / POS)' : 'Kasiyer & POS'}</option>
                    <option value="designer">🎨 {isAr ? 'مصمم جرافيك (Designer)' : 'Tasarımcı'}</option>
                    <option value="production">🏭 {isAr ? 'مسؤول المطبعة والإنتاج (Production)' : 'Üretim & Baskı'}</option>
                    <option value="support">🎧 {isAr ? 'دعم فني وخدمة عملاء (Support)' : 'Müşteri Hizmetleri'}</option>
                    <option value="finance">💰 {isAr ? 'المالية والحسابات (Finance)' : 'Finans & Muhasebe'}</option>
                    <option value="content_manager">📝 {isAr ? 'إدارة المنتجات والمحتوى (Content)' : 'İçerik Yöneticisi'}</option>
                    <option value="warehouse">📦 {isAr ? 'المستودع والمخزون (Warehouse)' : 'Depo & Lojistik'}</option>
                    <option value="viewer">👁️ {isAr ? 'مشاهد فقط (Viewer)' : 'Görüntüleyici'}</option>
                  </select>
                </div>

                <div>
                  <label className="text-slate-700 font-bold block mb-1">{isAr ? 'الهاتف' : 'Telefon'}</label>
                  <input
                    type="text"
                    value={editingEmployee.phone || ''}
                    onChange={(e) => setEditingEmployee({ ...editingEmployee, phone: e.target.value })}
                    className="w-full px-3.5 py-2 border border-slate-300 rounded-xl focus:border-purple-500 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-700 font-bold block mb-1 flex items-center justify-between">
                  <span><i className="fab fa-telegram-plane text-sky-600 me-1"></i>{isAr ? 'معرّف تيليجرام الموظف (Telegram Chat ID)' : 'Telegram Chat ID'}</span>
                  <span className="text-[10px] text-slate-400 font-normal">{isAr ? 'يرسل الموظف /myid في البوت لمعرفة رقمه' : 'Botta /myid yazarak öğrenilir'}</span>
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={editingEmployee.telegramChatId || ''}
                  onChange={(e) => setEditingEmployee({ ...editingEmployee, telegramChatId: e.target.value })}
                  placeholder="مثال: 5452246348"
                  className="w-full px-3.5 py-2 border border-sky-200 bg-sky-50/40 rounded-xl focus:border-sky-500 focus:outline-none font-mono"
                />
              </div>

              <div>
                <label className="text-slate-700 font-bold block mb-1">{isAr ? 'القسم / الإدارة' : 'Departman'}</label>
                <input
                  type="text"
                  value={editingEmployee.department || ''}
                  onChange={(e) => setEditingEmployee({ ...editingEmployee, department: e.target.value })}
                  placeholder={isAr ? 'مثال: قسم الليزر والطباعة' : 'Örn: Lazer Departmanı'}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-xl focus:border-purple-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-slate-800 font-extrabold block mb-1.5 text-xs">
                  {isAr ? 'الصلاحيات التفصيلية المخصصة (Permissions):' : 'Özel Detaylı Yetkiler (Permissions):'}
                </label>
                <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-200">
                  {ALL_PERMISSIONS.map(p => {
                    const currentPerms: string[] = Array.isArray((editingEmployee as any).permissions)
                      ? (editingEmployee as any).permissions
                      : ALL_PERMISSIONS.map(item => item.id);
                    const isChecked = currentPerms.includes(p.id);

                    return (
                      <label key={p.id} className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer font-bold select-none">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            let updated = [...currentPerms];
                            if (e.target.checked) {
                              if (!updated.includes(p.id)) updated.push(p.id);
                            } else {
                              updated = updated.filter(id => id !== p.id);
                            }
                            setEditingEmployee({ ...editingEmployee, permissions: updated as any });
                          }}
                          className="rounded border-slate-300 text-purple-600 focus:ring-purple-500"
                        />
                        <span title={p.descAr}>{isAr ? p.labelAr : p.labelTr}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="isActive"
                  checked={editingEmployee.isActive}
                  onChange={(e) => setEditingEmployee({ ...editingEmployee, isActive: e.target.checked })}
                  className="rounded border-slate-300 text-purple-600 focus:ring-purple-500"
                />
                <label htmlFor="isActive" className="text-slate-700 font-bold cursor-pointer">
                  {isAr ? 'حساب نشط ومفعل' : 'Hesap Aktif'}
                </label>
              </div>

              {saveError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-800 px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2">
                  <span>⚠️ {saveError}</span>
                  <button type="button" onClick={() => setSaveError(null)} className="text-rose-500 hover:text-rose-700 cursor-pointer">✕</button>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setSaveError(null);
                    setIsModalOpen(false);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-bold cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'İptal'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-black cursor-pointer shadow-xs disabled:opacity-50"
                >
                  {saving ? (isAr ? 'جاري الحفظ...' : 'Kaydediliyor...') : (isAr ? 'حفظ البيانات' : 'Kaydet')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
export default AdminEmployeesRBAC;
