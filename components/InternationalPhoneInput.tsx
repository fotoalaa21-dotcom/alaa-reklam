import React, { useState, useEffect } from 'react';

interface InternationalPhoneInputProps {
  value: string;
  onChange: (val: string) => void;
  lang?: 'ar' | 'tr';
  placeholder?: string;
  className?: string;
  required?: boolean;
}

const COUNTRY_CODES = [
  { code: '+90', labelAr: 'تركيا 🇹🇷 (+90)', labelTr: 'Türkiye 🇹🇷 (+90)' },
  { code: '+963', labelAr: 'سوريا 🇸🇾 (+963)', labelTr: 'Suriye 🇸🇾 (+963)' },
  { code: '+966', labelAr: 'السعودية 🇸🇦 (+966)', labelTr: 'Suudi Arabistan 🇸🇦 (+966)' },
  { code: '+971', labelAr: 'الإمارات 🇦🇪 (+971)', labelTr: 'BAE 🇦🇪 (+971)' },
  { code: '+965', labelAr: 'الكويت 🇰🇼 (+965)', labelTr: 'Kuveyt 🇰🇼 (+965)' },
  { code: '+974', labelAr: 'قطر 🇶🇦 (+974)', labelTr: 'Katar 🇶🇦 (+974)' },
  { code: '+968', labelAr: 'عُمان 🇴🇲 (+968)', labelTr: 'Umman 🇴🇲 (+968)' },
  { code: '+973', labelAr: 'البحرين 🇧🇭 (+973)', labelTr: 'Bahreyn 🇧🇭 (+973)' },
  { code: '+962', labelAr: 'الأردن 🇯🇴 (+962)', labelTr: 'Ürdün 🇯🇴 (+962)' },
  { code: '+961', labelAr: 'لبنان 🇱🇧 (+961)', labelTr: 'Lübnan 🇱🇧 (+961)' },
  { code: '+20', labelAr: 'مصر 🇪🇬 (+20)', labelTr: 'Mısır 🇪🇬 (+20)' },
  { code: '+964', labelAr: 'العراق 🇮🇶 (+964)', labelTr: 'Irak 🇮🇶 (+964)' },
  { code: '+49', labelAr: 'ألمانيا 🇩🇪 (+49)', labelTr: 'Almanya 🇩🇪 (+49)' },
  { code: '+33', labelAr: 'فرنسا 🇫🇷 (+33)', labelTr: 'Fransa 🇫🇷 (+33)' },
  { code: '+44', labelAr: 'المملكة المتحدة 🇬🇧 (+44)', labelTr: 'İngiltere 🇬🇧 (+44)' },
  { code: '+1', labelAr: 'أمريكا / كندا 🇺🇸 (+1)', labelTr: 'ABD / Kanada 🇺🇸 (+1)' },
  { code: 'custom', labelAr: 'رمز دولي مخصص 🌍', labelTr: 'Özel Uluslararası Kod 🌍' },
];

export const InternationalPhoneInput: React.FC<InternationalPhoneInputProps> = ({
  value = '',
  onChange,
  lang = 'ar',
  placeholder = '5xx xxx xx xx',
  className = '',
  required = false
}) => {
  const isAr = lang === 'ar';

  // Extract selected code & rest of number
  const matchCode = COUNTRY_CODES.find(c => c.code !== 'custom' && value.startsWith(c.code));
  const initialCode = matchCode ? matchCode.code : (value.startsWith('+') ? 'custom' : '+90');
  
  const [selectedCode, setSelectedCode] = useState<string>(initialCode);
  const [customPrefix, setCustomPrefix] = useState<string>(
    initialCode === 'custom' && value.startsWith('+') ? value.split(' ')[0] || '+' : '+'
  );

  const getNumberBody = (val: string, code: string) => {
    if (code === 'custom') {
      return val.replace(/^\+\d*\s?/, '');
    }
    return val.replace(code, '').trim();
  };

  const [numberBody, setNumberBody] = useState<string>(getNumberBody(value, initialCode));

  useEffect(() => {
    const match = COUNTRY_CODES.find(c => c.code !== 'custom' && value.startsWith(c.code));
    if (match) {
      setSelectedCode(match.code);
      setNumberBody(value.replace(match.code, '').trim());
    } else if (value.startsWith('+')) {
      setSelectedCode('custom');
      const parts = value.split(' ');
      setCustomPrefix(parts[0] || '+');
      setNumberBody(parts.slice(1).join(' ') || '');
    } else {
      setNumberBody(value);
    }
  }, [value]);

  const handleCodeChange = (newCode: string) => {
    setSelectedCode(newCode);
    if (newCode === 'custom') {
      const full = `${customPrefix} ${numberBody}`.trim();
      onChange(full);
    } else {
      const full = `${newCode} ${numberBody}`.trim();
      onChange(full);
    }
  };

  const handleNumberChange = (rawNum: string) => {
    const cleanNum = rawNum.replace(/[^\d\s-]/g, '');
    setNumberBody(cleanNum);
    const prefix = selectedCode === 'custom' ? customPrefix : selectedCode;
    onChange(`${prefix} ${cleanNum}`.trim());
  };

  const handleCustomPrefixChange = (rawPrefix: string) => {
    let pfx = rawPrefix;
    if (!pfx.startsWith('+')) pfx = '+' + pfx;
    setCustomPrefix(pfx);
    onChange(`${pfx} ${numberBody}`.trim());
  };

  return (
    <div className={`flex items-center rounded-xl border border-slate-200 bg-white focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all overflow-hidden h-10 ${className}`} dir="ltr">
      {/* Country Code Select as integrated left prefix */}
      <select
        value={selectedCode}
        onChange={(e) => handleCodeChange(e.target.value)}
        className="px-2 bg-slate-50 text-slate-800 font-extrabold text-xs border-r border-slate-200 h-full outline-none cursor-pointer shrink-0 font-mono focus:bg-slate-100 transition-colors"
        title={isAr ? 'اختر مفتاح الدولة' : 'Ülke Kodu Seçin'}
      >
        {COUNTRY_CODES.map((c) => (
          <option key={c.code} value={c.code}>
            {isAr ? c.labelAr : c.labelTr}
          </option>
        ))}
      </select>

      {/* Custom Prefix input if selected custom */}
      {selectedCode === 'custom' && (
        <input
          type="text"
          value={customPrefix}
          onChange={(e) => handleCustomPrefixChange(e.target.value)}
          placeholder="+xxx"
          className="w-16 h-full bg-amber-50 text-xs font-black text-slate-900 border-r border-slate-200 px-2 text-center outline-none font-mono"
          dir="ltr"
        />
      )}

      {/* Main phone number input */}
      <input
        type="tel"
        required={required}
        value={numberBody}
        onChange={(e) => handleNumberChange(e.target.value)}
        placeholder={placeholder}
        className="w-full h-full bg-transparent text-xs md:text-sm font-bold text-slate-800 px-3 outline-none font-mono tracking-wide"
        dir="ltr"
      />
    </div>
  );
};
