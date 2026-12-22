import React, { useId } from 'react';
import { Globe, Languages } from 'lucide-react';
import {
  translateUi,
  UI_LANGUAGES,
  type UiLanguageCode,
} from '../i18n/translations';

interface LanguageTranslateControlProps {
  language: UiLanguageCode;
  translateEnabled: boolean;
  onLanguageChange: (lang: UiLanguageCode) => void;
  onTranslateEnabledChange: (enabled: boolean) => void;
  compact?: boolean;
  showTranslateRadio?: boolean;
}

export const LanguageTranslateControl: React.FC<LanguageTranslateControlProps> = ({
  language,
  translateEnabled,
  onLanguageChange,
  onTranslateEnabledChange,
  compact = false,
  showTranslateRadio = true,
}) => {
  const radioGroupName = useId();

  return (
    <div
      className={
        compact
          ? 'flex flex-wrap items-center gap-1.5'
          : 'rounded-lg bg-[#0B0C0E] border border-white/[0.08] px-2.5 py-2 space-y-1.5'
      }
    >
      {/* Language Selector */}
      <div className="flex items-center justify-between gap-1.5">
        <label className="inline-flex items-center gap-1 text-[10px] font-medium text-[#9CA3AF] shrink-0">
          <Globe className="w-3 h-3 text-[#E08E45]" />
          <span>{translateUi(language, 'lang.label')}</span>
        </label>
        <select
          value={language}
          onChange={(e) => onLanguageChange(e.target.value as UiLanguageCode)}
          aria-label={translateUi(language, 'lang.label')}
          className="rounded bg-[#141720] border border-white/12 px-1.5 py-0.5 text-[11px] font-medium text-[#F3F4F6] focus:outline-none focus:border-[#E08E45] cursor-pointer max-w-[136px]"
        >
          {UI_LANGUAGES.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.nativeName} ({opt.shortLabel})
            </option>
          ))}
        </select>
      </div>

      {/* Translate Other Users' Messages Radio Buttons (On / Off) */}
      {showTranslateRadio && (
        <fieldset
          className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]"
          aria-label={translateUi(language, 'lang.translateMessages')}
        >
          <span className="inline-flex items-center gap-1 text-[10px] text-[#9CA3AF] truncate">
            <Languages className="w-3 h-3 text-cyan-400 shrink-0" />
            <span className="truncate">{translateUi(language, 'lang.translateMessages')}</span>
          </span>
          <div className="flex items-center gap-2 shrink-0 text-[10px]">
            <label className="inline-flex items-center gap-1 cursor-pointer select-none">
              <input
                type="radio"
                name={`translate-msgs-${radioGroupName}`}
                checked={translateEnabled}
                onChange={() => onTranslateEnabledChange(true)}
                className="accent-cyan-400 w-3 h-3 cursor-pointer"
              />
              <span className={translateEnabled ? 'text-cyan-300 font-semibold' : 'text-[#9CA3AF]'}>
                {translateUi(language, 'lang.translateOn')}
              </span>
            </label>
            <label className="inline-flex items-center gap-1 cursor-pointer select-none">
              <input
                type="radio"
                name={`translate-msgs-${radioGroupName}`}
                checked={!translateEnabled}
                onChange={() => onTranslateEnabledChange(false)}
                className="accent-[#E08E45] w-3 h-3 cursor-pointer"
              />
              <span className={!translateEnabled ? 'text-[#F3F4F6] font-semibold' : 'text-[#9CA3AF]'}>
                {translateUi(language, 'lang.translateOff')}
              </span>
            </label>
          </div>
        </fieldset>
      )}
    </div>
  );
};
