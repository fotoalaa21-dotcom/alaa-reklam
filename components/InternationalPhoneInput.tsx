import React, { useState, useEffect } from 'react';
import { Lang } from '../types';

interface InternationalPhoneInputProps {
  value: string;
  onChange: (val: string) => void;
  lang?: Lang;
  placeholder?: string;
  className?: string;
  required?: boolean;
  disabled?: boolean;
}

const COUNTRY_CODES = [
  { code: '+90', flag: '🇹🇷', label: '🇹🇷 +90' },
  { code: '+963', flag: '🇸🇾', label: '🇸🇾 +963' },
  { code: '+966', flag: '🇸🇦', label: '🇸🇦 +966' },
  { code: '+971', flag: '🇦🇪', label: '🇦🇪 +971' },
  { code: '+965', flag: '🇰🇼', label: '🇰🇼 +965' },
  { code: '+974', flag: '🇶🇦', label: '🇶🇦 +974' },
  { code: '+968', flag: '🇴🇲', label: '🇴🇲 +968' },
  { code: '+973', flag: '🇧🇭', label: '🇧🇭 +973' },
  { code: '+962', flag: '🇯🇴', label: '🇯🇴 +962' },
  { code: '+961', flag: '🇱🇧', label: '🇱🇧 +961' },
  { code: '+20', flag: '🇪🇬', label: '🇪🇬 +20' },
  { code: '+964', flag: '🇮🇶', label: '🇮🇶 +964' },
  { code: '+49', flag: '🇩🇪', label: '🇩🇪 +49' },
  { code: '+33', flag: '🇫🇷', label: '🇫🇷 +33' },
  { code: '+44', flag: '🇬🇧', label: '🇬🇧 +44' },
  { code: '+1', flag: '🇺🇸', label: '🇺🇸 +1' },
  { code: 'custom', flag: '🌍', label: '🌍 +' },
];

export const InternationalPhoneInput: React.FC<InternationalPhoneInputProps> = ({
  value = '',
  onChange,
  lang = 'ar',
  placeholder = '5xx xxx xx xx',
  className = '',
  required = false,
  disabled = false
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
    <div className={`flex items-center rounded-xl border border-slate-200 bg-white focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100/50 transition-all overflow-hidden h-10 ${className}`} dir="ltr">
      {/* Country Code Select as integrated left prefix */}
      <select
        value={selectedCode}
        disabled={disabled}
        onChange={(e) => handleCodeChange(e.target.value)}
        className="px-2.5 bg-slate-50 hover:bg-slate-100 text-slate-800 font-bold text-xs border-r border-slate-200 h-full outline-none cursor-pointer shrink-0 font-sans focus:bg-white transition-colors disabled:opacity-50"
        title={isAr ? 'اختر رمز الدولة' : 'Ülke Kodu Seçin'}
      >
        {COUNTRY_CODES.map((c) => (
          <option key={c.code} value={c.code} className="text-slate-800 font-medium">
            {c.label}
          </option>
        ))}
      </select>

      {/* Custom Prefix input if selected custom */}
      {selectedCode === 'custom' && (
        <input
          type="text"
          disabled={disabled}
          value={customPrefix}
          onChange={(e) => handleCustomPrefixChange(e.target.value)}
          placeholder="+xxx"
          className="w-14 h-full bg-amber-50/70 text-xs font-bold text-slate-900 border-r border-slate-200 px-1.5 text-center outline-none font-mono disabled:opacity-50"
          dir="ltr"
        />
      )}

      {/* Main phone number input */}
      <input
        type="tel"
        disabled={disabled}
        required={required}
        value={numberBody}
        onChange={(e) => handleNumberChange(e.target.value)}
        placeholder={placeholder}
        className="w-full h-full bg-transparent text-xs font-semibold text-slate-800 px-3 outline-none font-mono tracking-wide placeholder:font-sans placeholder:text-slate-400 placeholder:text-xs disabled:opacity-50"
        dir="ltr"
      />
    </div>
  );
};
