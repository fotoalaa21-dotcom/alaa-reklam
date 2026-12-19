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

type ReasonKey = 'price_high' | 'missing_spec' | 'need_design' | 'just_browsing';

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
        ? Math.max(100, Math.round(lead.price * 0.75))
        : null);

    const rec = recommendProductsByBudget({
      maxBudget: effectiveBudget,
      sourceProductId: lead.productId,
      queryText: `${productName} ${note}`,
      limit: 2,
    });
    return [...rec.exactMatches, ...rec.closestAbove].slice(0, 2);
  }, [parsedBudget, selectedReason, note, lead.productId, lead.price, productName]);

  const stageCopy: Record<LeadNudgeStage, { badge: string; title: string; subtitle: string }> = {
    exit: {
      badge: tr3('مساعدة سريعة', 'Hızlı Destek', 'Quick Check-in'),
      title: tr3('خرجت بدون إتمام الطلب؟', 'Ürünü İnceleyip Çıktınız mı?', 'Left Before Ordering?'),
      subtitle: tr3(
        `لاحظنا اهتمامك بـ «${productName}». خبرنا شو اللي ما عجبك أو كم ميزانيتك لنقترح لك الأنسب فوراً:`,
        `«${productName}» ürününü incelediğinizi gördük. Neyi beğenmediğinizi veya bütçenizi yazın, hemen uygun öneri sunalım:`,
        `We noticed you checked «${productName}». Share what didn't fit or your budget so we can suggest alternatives:`
      ),
    },
    day2: {
      badge: tr3('متابعة بعد يومين', '2 Günlük Takip', '2-Day Follow-up'),
      title: tr3('لقيت حاجة تناسبك؟', 'Size Uygun Bir Şey Buldunuz mu?', 'Found What Fits You?'),
      subtitle: tr3(
        `قبل يومين شفت «${productName}». خبرنا شو المطلوب أو ميزانيتك لنجهز لك بدائل مناسبة:`,
        `2 gün önce «${productName}» ürününü incelemiştiniz. İhtiyacınızı veya bütçenizi yazın, alternatif önerelim:`,
        `2 days ago you viewed «${productName}». Share your needs or budget so we can suggest options:`
      ),
    },
    day7: {
      badge: tr3('متابعة الأسبوع', 'Haftalık Hatırlatma', '7-Day Follow-up'),
      title: tr3('ما نسينا مشروعك!', 'Projenizi Unutmadık!', 'Still Thinking About It?'),
      subtitle: tr3(
        `مر أسبوع على اهتمامك بـ «${productName}». اكتب ميزانيتك أو شو ناقصك ونقترح لك الحل فوراً:`,
        `«${productName}» ilginizin üzerinden 1 hafta geçti. Bütçenizi yazın, hemen size özel çözüm önerelim:`,
        `It has been a week since you checked «${productName}». Share your budget so we can suggest the best option:`
      ),
    },
  };

  const reasons: Array<{ key: ReasonKey; label: string }> = [
    {
      key: 'price_high',
      label: tr3('السعر أعلى من ميزانيتي', 'Fiyat bütçemin üzerinde', 'Price above budget'),
    },
    {
      key: 'missing_spec',
      label: tr3('أحتاج مقاس أو مواصفة خاصة', 'Özel ölçü / özellik lazım', 'Need custom size/specs'),
    },
    {
      key: 'need_design',
      label: tr3('ما عجبني التصميم / أحتاج تعديل', 'Tasarım uymadı / destek lazım', 'Design didn\'t fit'),
    },
    {
      key: 'just_browsing',
      label: tr3('أستكشف الأسعار فقط حالياً', 'Şimdilik sadece fiyat bakıyorum', 'Just checking prices'),
    },
  ];

  const handleOpenSimulator = () => {
    const reasonLabel = reasons.find((r) => r.key === selectedReason)?.label || '';
    const budgetPart = parsedBudget ? ` بميزانية بحدود ${parsedBudget} TL` : '';
    const notePart = note.trim() ? ` — ملاحظتي: ${note.trim()}` : '';
    const reasonPart = reasonLabel ? ` (${reasonLabel})` : '';
    const query = isAr
      ? `متابعة بخصوص منتج "${productName}"${reasonPart}${budgetPart}${notePart}. اقترح لي أفضل الخيارات المناسبة لي.`
      : `"${productName}" ürünü için takip${reasonPart}${parsedBudget ? ` (Bütçe: ${parsedBudget} TL)` : ''}${notePart}. Bana en uygun alternatifleri öner.`;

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
          'شكراً لك! وصلت ملاحظتك وميزانيتك لفريقنا وسنتواصل معك بأفضل عرض.',
          'Teşekkürler! Notunuz ve bütçeniz ekibimize ulaştı.',
          'Thank you! Our team received your preferences and budget.'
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
      className="fixed bottom-20 end-4 sm:end-6 z-[9998] w-[calc(100vw-2rem)] max-w-sm bg-white rounded-2xl border border-zinc-200 shadow-2xl p-4 sm:p-5 text-start animate-in fade-in slide-in-from-bottom-4 duration-300 max-h-[82vh] overflow-y-auto"
    >
      <div className="flex items-start justify-between gap-2.5 mb-2.5">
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

      <p className="text-[11px] font-semibold text-zinc-600 leading-relaxed mb-2.5">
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
        <div className="grid grid-cols-2 gap-1.5">
          {reasons.map((reason) => {
            const active = selectedReason === reason.key;
            return (
              <button
                key={reason.key}
                type="button"
                onClick={() => setSelectedReason(active ? null : reason.key)}
                className={`text-[10px] font-bold px-2.5 py-2 rounded-xl border text-start transition cursor-pointer leading-snug ${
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

        {/* Budget Picker (Zero-Quota Instant Matching) */}
        <div className="bg-zinc-50 border border-zinc-200/80 rounded-xl p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-extrabold text-zinc-700">
              {tr3('كم ميزانيتك المناسبة؟ (اختياري)', 'Uygun bütçeniz nedir?', 'Your target budget (optional)')}
            </span>
            <div className="flex items-center gap-1">
              {[250, 500, 1000].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setBudgetInput(String(val))}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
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
            placeholder={tr3('أو اكتب مبلغ الميزانية مثلاً: 400', 'Veya bütçe tutarı yazın: 400', 'Or enter budget amount e.g. 400')}
            className="w-full h-8 bg-white border border-zinc-200 rounded-lg px-2.5 text-[11px] text-zinc-900 placeholder:text-zinc-400 focus:border-[#ea580c] focus:outline-none tabular-nums"
          />
        </div>

        {/* Instant Zero-Quota Product Alternatives Matching Customer Budget */}
        {budgetSuggestions.length > 0 && (
          <div className="bg-[#fff7ed]/60 border border-[#fed7aa] rounded-xl p-2.5 space-y-1.5">
            <p className="text-[10px] font-black text-[#c2410c]">
              {tr3('بدائل مقترحة قريبة من طلبك وميزانيتك:', 'Bütçenize uygun önerilen alternatifler:', 'Suggested alternatives within budget:')}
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
            'شو اللي ما عجبك أو شو المواصفة اللي بدك ياها؟',
            'Neyi beğenmediniz veya hangi özelliği istersiniz?',
            'What did you dislike or what exact specs do you need?'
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

        <div className="flex items-center gap-1.5 pt-1">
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
            onClick={handleOpenSimulator}
            className="h-9 px-2.5 bg-zinc-900 hover:bg-zinc-800 text-white text-[10px] font-bold rounded-xl transition cursor-pointer shrink-0 flex items-center gap-1"
          >
            <i className="fas fa-robot text-[#ea580c]"></i>
            <span>{tr3('المحاكي الذكي', 'Akıllı Asistan', 'Simulator')}</span>
          </button>

          <button
            type="button"
            onClick={() => onClose(true)}
            title={tr3('عدم الإظهار لهذا المنتج مجدداً', 'Bu ürün için bir daha gösterme', 'Stop reminders for this item')}
            className="h-9 px-2 text-zinc-400 hover:text-zinc-600 text-[10px] font-bold rounded-xl transition cursor-pointer shrink-0"
          >
            {tr3('لا', 'Hayır', 'No')}
          </button>
        </div>
      </form>
    </div>
  );
};

export default LeadFollowUpNudge;
