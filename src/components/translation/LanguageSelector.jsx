"use client";

import { VOICE_LANGUAGES } from "@/lib/speech";

export default function LanguageSelector({ value, onChange, disabled = false }) {
  return (
    <label className="flex flex-col gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
      Translate To
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-200 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-[#F8FAFC] outline-none transition focus:border-cyan-400 disabled:opacity-40"
      >
        {VOICE_LANGUAGES.map((language) => (
          <option key={language.code} value={language.code} className="bg-white dark:bg-[#151D2E] text-slate-900 dark:text-[#F8FAFC]">
            {language.name}
          </option>
        ))}
      </select>
    </label>
  );
}
