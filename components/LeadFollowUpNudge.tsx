import React, { useMemo, useState } from 'react';
import { Lang, User } from '../types';
import { auth } from '../firebase';
import { ActiveLeadNudge, LeadNudgeStage } from '../hooks/useLeadFollowUpNudge';
import { recommendProductsByBudget, extractBudgetFromText } from '../utils/budgetRecommender';
import { getProductDefaultImage } from '../utils/productImageHelper';
import { toLatinDigits } from '../utils/localeFormat';

interface LeadFollowUpNudgeProps {
  lang: Lang;
  currentUser: User | null;
  nudge: ActiveLeadNudge;
  onClose: (permanent?: boolean) => void;
  onSubmitted: (productId: string) => void;
  onReopenProduct: (productId: string) => void;
  showToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

type ReasonKey = 'price_high' | 'missing_spec' | 'just_browsing';

function computeBudgetPresets(price: number): number[] {
  if (!Number.isFinite(price) || price <= 0) return [250, 500, 1000];
  const step = price >= 500 ? 50 : price >= 100 ? 10 : 5;
  const round = (val: number) => Math.max(step, Math.round(val / step) * step);
  const raw = [round(price * 0.7), round(price * 0.8), round(price * 0.9)];
  return Array.from(new Set(raw));
}

export const LeadFollowUpNudge: React.FC<LeadFollowUpNudgeProps> = ({
  lang,
  currentUser,
  nudge,
  onClose,
  onSubmitted,
  onReopenProduct,
  showToast,
}) => {
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const tr3 = (ar: string, tr: string, en: string) => (isAr ? ar : isEn ? en : tr);

  const [selectedReason, setSelectedReason] = useState<ReasonKey | null>(null);
  const [budgetInput, setBudgetInput] = useState<string>('');
  const [note, setNote] = useState('');
  const [contactValue, setContactValue] = useState(
    currentUser?.phone || currentUser?.email || ''
  );
  const [isSending, setIsSending] = useState(false);

  const { lead, stage } = nudge;
  const productName = isAr ? lead.nameAr : (lead.nameTr || lead.nameAr);

  const budgetPresets = useMemo(() => computeBudgetPresets(lead.price), [lead.price]);

  const parsedBudget = useMemo(() => {
    const clean = Number(toLatinDigits(budgetInput).replace(/[^\d.]/g, ''));
    if (Number.isFinite(clean) && clean >= 20) return clean;
    return extractBudgetFromText(note);
  }, [budgetInput, note]);

  const budgetSuggestions = useMemo(() => {
    if (!parsedBudget && selectedReason !== 'price_high' && !note.trim()) return [];
    const effectiveBudget =
      parsedBudget ||
      (selectedReason === 'price_high' && lead.price > 0
        ? budgetPresets[0]
        : null);

    const rec = recommendProductsByBudget({
      maxBudget: effectiveBudget,
      sourceProductId: lead.productId,
      queryText: `${productName} ${note}`,
      limit: 2,
    });
    return [...rec.exactMatches, ...rec.closestAbove].slice(0, 2);
  }, [parsedBudget, selectedReason, note, lead.productId, lead.price, budgetPresets, productName]);

  const stageCopy: Record<LeadNudgeStage, { badge: string; title: string; subtitle: string }> = {
    exit: {
      badge: tr3('عرض على كيفك', 'Sana Özel', 'Quick Help'),
      title: tr3('لحظة قبل ما تروح 👋', 'Gitmeden bir saniye 👋', 'Wait before you go 👋'),
      subtitle: tr3(
        'قلّي شو خلّاك تتردّد، وبظبّطلك عرض على كيفك.',
        'Aklına takılanı yaz, bütçene göre hemen güzel bir teklif ayarlayalım.',
        'Tell me what held you back and I’ll tailor the best offer for you.'
      ),
    },
    day2: {
      badge: tr3('لسه عم تفكّر؟', 'Hâlâ düşünüyor musun?', 'Still deciding?'),
      title: tr3('رجعنا نسأل عنك 👋', 'Aklımızda kaldın 👋', 'Checking back in 👋'),
      subtitle: tr3(
        'قلّي شو اللي مناسبك، وبظبّطلك بديل مرتّب على قدّ ميزانيتك.',
        'Nasıl bir şey aradığını yaz, bütçene en uygun seçeneği bulalım.',
        'Tell me what you need and I’ll find the right fit for your budget.'
      ),
    },
    day7: {
      badge: tr3('ما نسيناك', 'Seni unutmadık', 'Still here to help'),
      title: tr3('لسه مشروعك ببالنا 👋', 'Projen hâlâ aklımızda 👋', 'Still thinking about it?'),
      subtitle: tr3(
        'اكتبلي ميزانيتك أو طلبك، ومنشوفلك أحلى خيار بدون أي تعقيد.',
        'Bütçeni veya isteğini yaz, en uygun alternatifi hemen çıkaralım.',
        'Share your budget or idea and we’ll find the best option easily.'
      ),
    },
  };

  const reasons: Array<{ key: ReasonKey; label: string }> = [
    {
      key: 'price_high',
      label: tr3('السعر', 'Fiyat', 'Price'),
    },
    {
      key: 'missing_spec',
      label: tr3('مواصفة خاصة', 'Özel ölçü', 'Custom spec'),
    },
    {
      key: 'just_browsing',
      label: tr3('بس عم شوف', 'Sadece bakıyorum', 'Just looking'),
    },
  ];

  const handleOpenAdvisor = () => {
    const reasonLabel = reasons.find((r) => r.key === selectedReason)?.label || '';
    const budgetPart = parsedBudget ? ` بميزانية بحدود ${parsedBudget} TL` : '';
    const notePart = note.trim() ? ` — ملاحظتي: ${note.trim()}` : '';
    const reasonPart = reasonLabel ? ` (${reasonLabel})` : '';
    const query = isAr
      ? `متابعة بخصوص منتج "${productName}"${lead.price > 0 ? ` (سعره ${lead.price} TL)` : ''}${reasonPart}${budgetPart}${notePart}. ساعدني ألاقي أنسب خيار أو بديل أوفر.`
      : `"${productName}" ürünü için destek${lead.price > 0 ? ` (Fiyat: ${lead.price} TL)` : ''}${reasonPart}${parsedBudget ? ` (Bütçe: ${parsedBudget} TL)` : ''}${notePart}. Bana en uygun veya daha ekonomik alternatifi öner.`;

    onClose(false);
    window.dispatchEvent(new CustomEvent('alaa-open-ai-chat', { detail: { initialQuery: query } }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReason && !note.trim() && !parsedBudget) {
      showToast(
        tr3(
          'اختر سبباً سريعاً أو حدد ميزانيتك / طلبك',
          'Lütfen bir neden seçin veya bütçenizi/talebinizi yazın',
          'Please pick a reason or enter your budget/request'
        ),
        'info'
      );
      return;
    }

    setIsSending(true);
    try {
      const reasonLabel = reasons.find((r) => r.key === selectedReason)?.label || '';
      const rawContact = contactValue.trim();
      const isEmailContact = rawContact.includes('@');
      const resolvedEmail = isEmailContact ? rawContact : (currentUser?.email || '');
      const resolvedPhone = !isEmailContact && rawContact ? rawContact : (currentUser?.phone || '');
      const resolvedName =
        `${currentUser?.name || ''} ${currentUser?.lastName || ''}`.trim() ||
        tr3('زائر مهتم بمنتج', 'İlgilenen Ziyaretçi', 'Interested Visitor');

      const stageTag =
        stage === 'exit'
          ? 'خروج من المنتج بدون شراء'
          : stage === 'day2'
          ? 'متابعة تلقائية بعد يومين'
          : 'متابعة تلقائية بعد أسبوع';

      const compiledMessage = [
        `📌 المرحلة: ${stageTag}`,
        `🛍️ المنتج: ${productName} (ID: ${lead.productId})${lead.price > 0 ? ` — ${lead.price} TRY` : ''}`,
        reasonLabel ? `❓ سبب عدم الشراء / الملاحظة: ${reasonLabel}` : '',
        parsedBudget ? `💰 الميزانية المطلوبة: ${parsedBudget} TRY` : '',
        note.trim() ? `💬 شو اللي بدو ياه الزبون: ${note.trim()}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (auth.currentUser) {
        try {
          headers['Authorization'] = `Bearer ${await auth.currentUser.getIdToken()}`;
        } catch {}
      }

      const res = await fetch('/api/contact-submit', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: resolvedName,
          email: resolvedEmail,
          phone: resolvedPhone,
          subject: `متابعة عميل محتمل (${stageTag}): ${productName}`.slice(0, 190),
          message: compiledMessage,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || 'Request failed');
      }

      showToast(
        tr3(
          'وصلت رسالتك يا غالي! فريقنا بيدرس طلبك وبيردّ عليك بأحلى عرض.',
          'Teşekkürler! Notunuz ve bütçeniz ekibimize ulaştı.',
          'Got it! Our team will reach out with the best offer.'
        ),
        'success'
      );
      onSubmitted(lead.productId);
    } catch (err: any) {
      showToast(
        err?.message ||
          tr3('تعذر الإرسال حالياً، حاول مرة أخرى.', 'Şu anda gönderilemedi, lütfen tekrar deneyin.', 'Could not send right now.'),
        'error'
      );
    } finally {
      setIsSending(false);
    }
  };

  const copy = stageCopy[stage];

  return (
    <div
      role="dialog"
      aria-label={copy.title}
      className="fixed bottom-4 sm:bottom-6 end-4 sm:end-6 z-[9998] w-[calc(100vw-2rem)] max-w-sm bg-white rounded-2xl border border-zinc-200 shadow-2xl p-4 sm:p-5 text-start animate-in fade-in slide-in-from-bottom-4 duration-300 max-h-[82vh] overflow-y-auto"
    >
      <div className="flex items-start justify-between gap-2.5 mb-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {lead.image ? (
            <img
              src={lead.image}
              alt={productName}
              className="w-11 h-11 rounded-xl object-cover border border-zinc-200 shrink-0 bg-zinc-50"
            />
          ) : (
            <div className="w-11 h-11 rounded-xl bg-[#fff7ed] border border-[#fed7aa] text-[#ea580c] flex items-center justify-center shrink-0">
              <i className="fas fa-bell text-base"></i>
            </div>
          )}
          <div className="min-w-0">
            <span className="inline-block bg-[#fff7ed] text-[#c2410c] border border-[#fed7aa] text-[10px] font-extrabold px-2 py-0.5 rounded-lg mb-1">
              {copy.badge}
            </span>
            <h4 className="text-xs font-black text-zinc-900 truncate">{copy.title}</h4>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onClose(false)}
          aria-label={tr3('إغلاق', 'Kapat', 'Close')}
          className="text-zinc-400 hover:text-zinc-700 p-1 rounded-lg transition cursor-pointer shrink-0"
        >
          <i className="fas fa-times text-xs"></i>
        </button>
      </div>

      <p className="text-[11px] font-semibold text-zinc-600 leading-relaxed mb-2.5 line-clamp-2">
        {copy.subtitle}
      </p>

      {lead.price > 0 && (
        <div className="flex items-center justify-between bg-zinc-50 border border-zinc-200/80 rounded-xl px-3 py-1.5 mb-2.5 text-[11px]">
          <span className="font-bold text-zinc-700 truncate pe-2">{productName}</span>
          <bdi dir="ltr" className="font-black text-[#ea580c] shrink-0 tabular-nums">
            {lead.price} TRY
          </bdi>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-2.5">
        <div className="grid grid-cols-3 gap-1.5">
          {reasons.map((reason) => {
            const active = selectedReason === reason.key;
            return (
              <button
                key={reason.key}
                type="button"
                onClick={() => setSelectedReason(active ? null : reason.key)}
                className={`text-[10px] font-bold px-2 py-2 rounded-xl border text-center transition cursor-pointer leading-snug ${
                  active
                    ? 'bg-[#fff7ed] border-[#ea580c] text-[#c2410c] shadow-2xs'
                    : 'bg-zinc-50 border-zinc-200 text-zinc-700 hover:border-zinc-300'
                }`}
              >
                {reason.label}
              </button>
            );
          })}
        </div>

        {/* Dynamic Budget Picker (70% / 80% / 90% of product price) */}
        <div className="bg-zinc-50 border border-zinc-200/80 rounded-xl p-2.5 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-[10px] font-extrabold text-zinc-700">
              {tr3('قدّيش ميزانيتك؟ (اختياري)', 'Bütçen ne kadar? (opsiyonel)', 'Your budget? (optional)')}
            </span>
            <div className="flex items-center gap-1 flex-wrap">
              {budgetPresets.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setBudgetInput(String(val))}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition cursor-pointer tabular-nums ${
                    budgetInput === String(val)
                      ? 'bg-[#ea580c] text-white border-[#ea580c]'
                      : 'bg-white text-zinc-700 border-zinc-200 hover:border-[#ea580c]'
                  }`}
                >
                  <bdi dir="ltr">{val} TL</bdi>
                </button>
              ))}
            </div>
          </div>
          <input
            type="text"
            inputMode="decimal"
            value={budgetInput}
            onChange={(e) => setBudgetInput(e.target.value)}
            placeholder={tr3(
              `أو اكتب المبلغ اللي بيناسبك، مثلاً: ${budgetPresets[1]}`,
              `Veya tutar yazın, örn: ${budgetPresets[1]}`,
              `Or enter amount, e.g. ${budgetPresets[1]}`
            )}
            className="w-full h-8 bg-white border border-zinc-200 rounded-lg px-2.5 text-[11px] text-zinc-900 placeholder:text-zinc-400 focus:border-[#ea580c] focus:outline-none tabular-nums"
          />
        </div>

        {/* Instant Zero-Quota Product Alternatives Matching Customer Budget */}
        {budgetSuggestions.length > 0 && (
          <div className="bg-[#fff7ed]/60 border border-[#fed7aa] rounded-xl p-2.5 space-y-1.5">
            <p className="text-[10px] font-black text-[#c2410c]">
              {tr3('خيارات أوفر وقريبة على ميزانيتك:', 'Bütçene yakın alternatifler:', 'Alternatives closer to your budget:')}
            </p>
            <div className="space-y-1.5">
              {budgetSuggestions.map((alt) => {
                const altName = isAr ? alt.nameAr : (alt.nameTr || alt.nameAr);
                return (
                  <div
                    key={alt.id}
                    className="flex items-center justify-between gap-2 bg-white border border-[#fed7aa]/70 rounded-lg p-1.5"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={getProductDefaultImage(alt)}
                        alt={altName}
                        className="w-8 h-8 rounded-md object-cover shrink-0 border border-zinc-200"
                      />
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold text-zinc-900 truncate">{altName}</p>
                        <bdi dir="ltr" className="text-[10px] font-black text-[#ea580c] tabular-nums">
                          {alt.price} TRY
                        </bdi>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onReopenProduct(alt.id)}
                      className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 text-white text-[10px] font-bold rounded-lg shrink-0 cursor-pointer transition"
                    >
                      {tr3('عرض', 'Gör', 'View')}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <textarea
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={tr3(
            'احكيلي شو ببالك أو شو المواصفة اللي بدك ياها...',
            'Aklındakini veya istediğin ölçüyü yaz...',
            'Tell me what you have in mind...'
          )}
          className="w-full bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-2 text-[11px] text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:border-[#ea580c] focus:outline-none transition resize-none"
        />

        {!currentUser?.phone && !currentUser?.email && (
          <input
            type="text"
            value={contactValue}
            onChange={(e) => setContactValue(e.target.value)}
            inputMode="tel"
            enterKeyHint="send"
            placeholder={tr3(
              'رقم هاتف / واتساب أو إيميل للرد عليك (اختياري)',
              'Dönüş için telefon veya e-posta (isteğe bağlı)',
              'Phone / WhatsApp or email for reply (optional)'
            )}
            className="w-full h-9 bg-zinc-50 border border-zinc-200 rounded-xl px-3 text-[11px] text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:border-[#ea580c] focus:outline-none transition"
          />
        )}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={isSending}
            className="flex-1 h-9 bg-[#ea580c] hover:bg-[#c2410c] disabled:opacity-60 text-white text-[11px] font-black rounded-xl transition cursor-pointer flex items-center justify-center gap-1.5 shadow-sm"
          >
            {isSending ? (
              <i className="fas fa-spinner fa-spin text-xs"></i>
            ) : (
              <i className="fas fa-paper-plane text-[10px]"></i>
            )}
            <span>{tr3('إرسال للإدارة', 'İlet', 'Send')}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAdvisor}
            className="h-9 px-3 bg-zinc-900 hover:bg-zinc-800 text-white text-[10px] font-bold rounded-xl transition cursor-pointer shrink-0 flex items-center gap-1.5"
          >
            <i className="fas fa-robot text-[#ea580c]"></i>
            <span>{tr3('مستشار المبيعات', 'Satış Danışmanı', 'Sales Advisor')}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

export default LeadFollowUpNudge;
