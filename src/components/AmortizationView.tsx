'use client';

import React, { useEffect, useState } from 'react';
import { Download, CalendarRange } from 'lucide-react';
import { Card } from './ui/primitives';
import { DICT, Lang } from '@/lib/i18n';
import { formatRM } from '@/lib/billing';

interface AmortizationResponse {
  year: string;
  months: string[];
  officialMonthlyFee: number;
  rows: {
    slotId: number;
    slotNumber: number;
    nickname: string;
    role: string;
    monthly: Record<string, number>;
    rowTotal: number;
  }[];
  monthlyCollected: Record<string, number>;
  monthlySubsidy: Record<string, number>;
  totals: {
    annualOfficialTotal: number;
    annualCollectedTotal: number;
    annualSubsidyTotal: number;
  };
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function AmortizationView({ lang }: { lang: Lang }) {
  const t = DICT[lang];
  const [year, setYear] = useState('2026');
  const [matrix, setMatrix] = useState<AmortizationResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/amortization?year=${year}`)
      .then((r) => r.json())
      .then((json) => {
        if (active) setMatrix(json);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [year]);

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <CalendarRange className="h-5 w-5 text-indigo-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {t.tabs.amortization} ({year})
              </h2>
              <p className="text-xs text-slate-500">
                {lang === 'zh'
                  ? '季付/半年付/年付收款将自动按月摊销至对应月份，并自动计算车主空位补贴成本'
                  : 'Multi-month upfront payments are automatically amortized across their covered months, highlighting vacant seat subsidy'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="2025">2025</option>
              <option value="2026">2026</option>
              <option value="2027">2027</option>
            </select>
            <a
              href={`/api/export/sheets?tab=amortization&year=${year}&format=csv`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              {t.actions.exportCsv}
            </a>
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading || !matrix ? (
            <div className="p-8 text-center text-xs text-slate-400">Loading matrix...</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 font-semibold text-slate-500">
                <tr>
                  <th className="sticky left-0 bg-slate-50 px-4 py-3 min-w-[140px]">
                    {t.table.slot} / {t.table.nickname}
                  </th>
                  {matrix.months.map((ym, idx) => (
                    <th key={ym} className="px-3 py-3 text-right font-mono">
                      {MONTH_LABELS[idx]}
                    </th>
                  ))}
                  <th className="px-4 py-3 text-right font-semibold text-slate-700">
                    {lang === 'zh' ? '年度合计' : 'Total'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {matrix.rows.map((row) => (
                  <tr key={row.slotId} className="hover:bg-slate-50/60">
                    <td className="sticky left-0 bg-white px-4 py-3 font-medium text-slate-900">
                      #{row.slotNumber} {row.nickname}
                    </td>
                    {matrix.months.map((ym) => {
                      const val = row.monthly[ym] || 0;
                      return (
                        <td
                          key={ym}
                          className={`px-3 py-3 text-right font-mono ${
                            val > 0 ? 'text-emerald-700 font-medium' : 'text-slate-300'
                          }`}
                        >
                          {val > 0 ? val.toFixed(2) : '—'}
                        </td>
                      );
                    })}
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                      {formatRM(row.rowTotal)}
                    </td>
                  </tr>
                ))}

                {/* Total Collected */}
                <tr className="bg-emerald-50/60 font-semibold text-emerald-900">
                  <td className="sticky left-0 bg-emerald-50/90 px-4 py-3">
                    {lang === 'zh' ? '月度已收摊销合计' : 'Total Collected'}
                  </td>
                  {matrix.months.map((ym) => (
                    <td key={ym} className="px-3 py-3 text-right font-mono">
                      {(matrix.monthlyCollected[ym] || 0).toFixed(2)}
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right font-mono">
                    {formatRM(matrix.totals.annualCollectedTotal)}
                  </td>
                </tr>

                {/* Official Apple Fee */}
                <tr className="bg-slate-50/70 text-slate-600">
                  <td className="sticky left-0 bg-slate-50 px-4 py-3">
                    {lang === 'zh' ? '苹果官方扣款' : 'Apple Official Fee'}
                  </td>
                  {matrix.months.map((ym) => (
                    <td key={ym} className="px-3 py-3 text-right font-mono">
                      {matrix.officialMonthlyFee.toFixed(2)}
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right font-mono font-medium">
                    {formatRM(matrix.totals.annualOfficialTotal)}
                  </td>
                </tr>

                {/* Vacant Seat Subsidy */}
                <tr className="bg-amber-50/70 font-semibold text-amber-900">
                  <td className="sticky left-0 bg-amber-50/95 px-4 py-3">
                    {lang === 'zh' ? '空位补贴 (车主净垫付)' : 'Vacant Seat Subsidy'}
                  </td>
                  {matrix.months.map((ym) => (
                    <td key={ym} className="px-3 py-3 text-right font-mono text-rose-700">
                      {(matrix.monthlySubsidy[ym] || 0).toFixed(2)}
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right font-mono text-rose-700">
                    {formatRM(matrix.totals.annualSubsidyTotal)}
                  </td>
                </tr>
              </tbody>
            </table>
          )}
        </div>
      </Card>
    </div>
  );
}
