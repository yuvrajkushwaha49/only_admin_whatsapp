import React, { useState, useEffect, useRef } from 'react';

export const COUNTRY_CODES = [
  { code: '91', label: 'India (+91)', iso: 'IN' },
  { code: '1', label: 'USA / Canada (+1)', iso: 'US' },
  { code: '971', label: 'UAE (+971)', iso: 'AE' },
  { code: '44', label: 'United Kingdom (+44)', iso: 'GB' },
  { code: '65', label: 'Singapore (+65)', iso: 'SG' },
  { code: '61', label: 'Australia (+61)', iso: 'AU' },
  { code: '966', label: 'Saudi Arabia (+966)', iso: 'SA' },
  { code: '974', label: 'Qatar (+974)', iso: 'QA' },
  { code: '965', label: 'Kuwait (+965)', iso: 'KW' },
  { code: '968', label: 'Oman (+968)', iso: 'OM' },
  { code: '973', label: 'Bahrain (+973)', iso: 'BH' },
  { code: '49', label: 'Germany (+49)', iso: 'DE' },
  { code: '33', label: 'France (+33)', iso: 'FR' },
  { code: '39', label: 'Italy (+39)', iso: 'IT' },
  { code: '34', label: 'Spain (+34)', iso: 'ES' },
  { code: '31', label: 'Netherlands (+31)', iso: 'NL' },
  { code: '60', label: 'Malaysia (+60)', iso: 'MY' },
  { code: '62', label: 'Indonesia (+62)', iso: 'ID' },
  { code: '63', label: 'Philippines (+63)', iso: 'PH' },
  { code: '66', label: 'Thailand (+66)', iso: 'TH' },
  { code: '84', label: 'Vietnam (+84)', iso: 'VN' },
  { code: '880', label: 'Bangladesh (+880)', iso: 'BD' },
  { code: '977', label: 'Nepal (+977)', iso: 'NP' },
  { code: '94', label: 'Sri Lanka (+94)', iso: 'LK' },
  { code: '92', label: 'Pakistan (+92)', iso: 'PK' },
  { code: '81', label: 'Japan (+81)', iso: 'JP' },
  { code: '82', label: 'South Korea (+82)', iso: 'KR' },
  { code: '55', label: 'Brazil (+55)', iso: 'BR' },
  { code: '52', label: 'Mexico (+52)', iso: 'MX' },
  { code: '27', label: 'South Africa (+27)', iso: 'ZA' },
  { code: '234', label: 'Nigeria (+234)', iso: 'NG' },
  { code: '254', label: 'Kenya (+254)', iso: 'KE' },
  { code: '20', label: 'Egypt (+20)', iso: 'EG' }
];

const SORTED_COUNTRY_CODES = [...COUNTRY_CODES].sort((a, b) => b.code.length - a.code.length);

export function parsePhoneWithCountry(rawValue, fallbackCode = '91') {
  const str = String(rawValue || '').trim();
  if (!str) {
    return { countryCode: fallbackCode, localNumber: '' };
  }

  const digits = str.replace(/\D/g, '');
  if (!digits) {
    return { countryCode: fallbackCode, localNumber: '' };
  }

  if (str.startsWith('+')) {
    const matched = SORTED_COUNTRY_CODES.find((c) => digits.startsWith(c.code));
    if (matched) {
      return {
        countryCode: matched.code,
        localNumber: digits.slice(matched.code.length)
      };
    }
  }

  if (digits.length > 10) {
    const matched = SORTED_COUNTRY_CODES.find((c) => {
      if (!digits.startsWith(c.code)) return false;
      const rest = digits.slice(c.code.length);
      return rest.length >= 7 && rest.length <= 12;
    });
    if (matched) {
      return {
        countryCode: matched.code,
        localNumber: digits.slice(matched.code.length)
      };
    }
  }

  return { countryCode: fallbackCode, localNumber: digits };
}

function formatCombined(countryCode, localDigits, includePlus) {
  const cleanLocal = String(localDigits || '').replace(/\D/g, '');
  if (!cleanLocal) return '';
  return `${includePlus ? '+' : ''}${countryCode}${cleanLocal}`;
}

export default function CountryPhoneInput({
  value = '',
  onChange,
  defaultCountryCode = '91',
  includePlus = false,
  placeholder = '9876543210',
  required = false,
  autoFocus = false,
  disabled = false,
  size = '',
  showWhatsAppIcon = true,
  onlyIndia = false
}) {
  const effectiveDefaultCode = onlyIndia ? '91' : defaultCountryCode;
  const availableCodes = onlyIndia
    ? COUNTRY_CODES.filter((c) => c.code === '91')
    : COUNTRY_CODES;

  const initial = parsePhoneWithCountry(value, effectiveDefaultCode);
  const [selectedCode, setSelectedCode] = useState(onlyIndia ? '91' : initial.countryCode);
  const [localNumber, setLocalNumber] = useState(initial.localNumber);
  const lastEmittedValueRef = useRef(value);

  const emitValue = (code, localDigits) => {
    const formatted = formatCombined(code, localDigits, includePlus);
    lastEmittedValueRef.current = formatted;
    onChange?.(formatted);
  };

  useEffect(() => {
    if (value === lastEmittedValueRef.current && (!onlyIndia || selectedCode === '91')) {
      return;
    }
    lastEmittedValueRef.current = value;
    if (!value) {
      setLocalNumber('');
      if (onlyIndia) setSelectedCode('91');
      return;
    }
    const parsed = parsePhoneWithCountry(value, onlyIndia ? '91' : (selectedCode || effectiveDefaultCode));
    setSelectedCode(onlyIndia ? '91' : parsed.countryCode);
    setLocalNumber(parsed.localNumber);
  }, [value, onlyIndia]);

  const handleCountryChange = (newCode) => {
    const resolved = onlyIndia ? '91' : newCode;
    setSelectedCode(resolved);
    if (localNumber) {
      emitValue(resolved, localNumber);
    }
  };

  const handlePhoneChange = (e) => {
    const raw = e.target.value;

    // Handle full pasted E.164 values such as "+91 98765 43210" or "+971 50 123 4567"
    if (raw.trim().startsWith('+')) {
      const parsed = parsePhoneWithCountry(raw, onlyIndia ? '91' : selectedCode);
      const code = onlyIndia ? '91' : parsed.countryCode;
      setSelectedCode(code);
      setLocalNumber(parsed.localNumber);
      emitValue(code, parsed.localNumber);
      return;
    }

    let digits = raw.replace(/\D/g, '');
    const activeCode = onlyIndia ? '91' : selectedCode;

    // Strip leading trunk 0 on Indian/local pastes like 09876543210
    if (activeCode === '91' && digits.length === 11 && digits.startsWith('0')) {
      digits = digits.slice(1);
    }

    // Strip duplicate country prefix if user pasted 919876543210 while India (+91) is selected
    if (activeCode === '91' && digits.length === 12 && digits.startsWith('91')) {
      digits = digits.slice(2);
    }

    setLocalNumber(digits);
    emitValue(activeCode, digits);
  };

  return (
    <div className={`input-group ${size === 'sm' ? 'input-group-sm' : ''}`}>
      {showWhatsAppIcon && (
        <span className="input-group-text bg-light border-end-0">
          <i className="bi bi-whatsapp text-success"></i>
        </span>
      )}
      {onlyIndia ? (
        <span
          className="input-group-text bg-light fw-medium text-dark"
          style={{ whiteSpace: 'nowrap' }}
        >
          India (+91)
        </span>
      ) : (
        <select
          className="form-select bg-light fw-medium text-dark"
          style={{ maxWidth: size === 'sm' ? '155px' : '180px', flex: '0 0 auto' }}
          value={selectedCode}
          onChange={(e) => handleCountryChange(e.target.value)}
          disabled={disabled}
          aria-label="Country code"
        >
          {availableCodes.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
      )}
      <input
        type="tel"
        className="form-control"
        placeholder={placeholder}
        value={localNumber}
        onChange={handlePhoneChange}
        required={required}
        autoFocus={autoFocus}
        disabled={disabled}
      />
    </div>
  );
}
