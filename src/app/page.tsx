'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Apple,
  Globe,
  Users,
  ReceiptText,
  CalendarRange,
  BellRing,
  Sliders,
  Moon,
  Sun,
} from 'lucide-react';
import { DICT, Lang } from '@/lib/i18n';
import { SlotsResponseDTO } from '@/lib/types';
import { CurrentGroupView } from '@/components/CurrentGroupView';
import { PaymentLedgerView } from '@/components/PaymentLedgerView';
import { AmortizationView } from '@/components/AmortizationView';
import { RemindersView } from '@/components/RemindersView';
import { SettingsView } from '@/components/SettingsView';

type TabKey = 'current' | 'ledger' | 'amortization' | 'reminders' | 'settings';

export default function HomePage() {
  const [lang, setLang] = useState<Lang>('zh');
  const [dark, setDark] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('current');

  useEffect(() => {
    const saved = localStorage.getItem('sharecar-theme');
    const isDark = saved === 'dark';
    setDark(isDark);
    document.documentElement.classList.toggle('dark', isDark);
  }, []);

  const toggleDark = () => {
    setDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      localStorage.setItem('sharecar-theme', next ? 'dark' : 'light');
      return next;
    });
  };
  const [selectedCycle, setSelectedCycle] = useState<string | null>(null);
  const selectedCycleRef = useRef<string | null>(null);
  const [data, setData] = useState<SlotsResponseDTO | null>(null);
  const [loading, setLoading] = useState(true);

  const t = DICT[lang];

  const loadData = useCallback(async (cycleOverride?: string | null) => {
    try {
      const targetCycle = cycleOverride !== undefined ? cycleOverride : selectedCycleRef.current;
      const url = targetCycle ? `/api/slots?cycle=${encodeURIComponent(targetCycle)}` : '/api/slots';
      const res = await fetch(url, { cache: 'no-store' });
      const json = await res.json();
      setData(json);
      if (json.activeCycle && !targetCycle) {
        selectedCycleRef.current = json.activeCycle;
        setSelectedCycle(json.activeCycle);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSelectCycle = useCallback((cycle: string) => {
    selectedCycleRef.current = cycle;
    setSelectedCycle(cycle);
    void loadData(cycle);
  }, [loadData]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const navItems: { key: TabKey; label: string; icon: React.ReactNode }[] = [
    { key: 'current', label: t.tabs.current, icon: <Users className="h-4 w-4" /> },
    { key: 'ledger', label: t.tabs.ledger, icon: <ReceiptText className="h-4 w-4" /> },
    { key: 'amortization', label: t.tabs.amortization, icon: <CalendarRange className="h-4 w-4" /> },
    { key: 'reminders', label: t.tabs.reminders, icon: <BellRing className="h-4 w-4" /> },
    { key: 'settings', label: t.tabs.settings, icon: <Sliders className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-sm">
              <Apple className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900">
                {t.appName}
              </h1>
              <p className="text-xs text-slate-500">{t.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {data && data.isAdmin === false && (
              <span className="rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                {lang === 'zh' ? '成员只读视图' : 'Read-Only View'}
              </span>
            )}
            <button
              onClick={toggleDark}
              title={lang === 'zh' ? '切换夜间模式' : 'Toggle Dark Mode'}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {dark ? (
                <Sun className="h-3.5 w-3.5 text-amber-400" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-slate-600" />
              )}
              {dark ? (lang === 'zh' ? '日间' : 'Light') : (lang === 'zh' ? '夜间' : 'Dark')}
            </button>
            <button
              onClick={() => setLang((prev) => (prev === 'zh' ? 'en' : 'zh'))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5 text-indigo-600" />
              {lang === 'zh' ? 'English' : '简体中文'}
            </button>
          </div>
        </div>

        {/* Navigation Tabs (Admin only; family members only see 当期拼车管理) */}
        {(!data || data.isAdmin !== false) && (
          <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 sm:px-6">
            {navItems.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => setActiveTab(item.key)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'border-slate-900 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {loading || !data ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-400">
            Loading ShareCar MY...
          </div>
        ) : data.isAdmin === false ? (
          <CurrentGroupView
            data={data}
            lang={lang}
            onRefresh={loadData}
            onSelectCycle={handleSelectCycle}
          />
        ) : (
          <>
            {activeTab === 'current' && (
              <CurrentGroupView
                data={data}
                lang={lang}
                onRefresh={loadData}
                onSelectCycle={handleSelectCycle}
              />
            )}
            {activeTab === 'ledger' && (
              <PaymentLedgerView
                slots={data.slots}
                lang={lang}
                onRefreshGroup={loadData}
              />
            )}
            {activeTab === 'amortization' && <AmortizationView lang={lang} />}
            {activeTab === 'reminders' && (
              <RemindersView lang={lang} onRefreshGroup={loadData} />
            )}
            {activeTab === 'settings' && (
              <SettingsView
                settings={data.settings}
                lang={lang}
                onSaved={loadData}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
