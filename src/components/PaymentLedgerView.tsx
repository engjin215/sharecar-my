'use client';

import React, { useEffect, useState } from 'react';
import {
  ScanText,
  CheckCircle2,
  AlertCircle,
  Download,
  Plus,
  Trash2,
  Eye,
  Upload,
} from 'lucide-react';
import { Card, Badge, Button, Modal } from './ui/primitives';
import { DICT, Lang } from '@/lib/i18n';
import { MemberSlotDTO, PaymentTransactionDTO } from '@/lib/types';
import { BillingPlan, formatRM } from '@/lib/billing';

export function PaymentLedgerView({
  slots,
  lang,
  onRefreshGroup,
}: {
  slots: MemberSlotDTO[];
  lang: Lang;
  onRefreshGroup: () => void;
}) {
  const t = DICT[lang];
  const [transactions, setTransactions] = useState<PaymentTransactionDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewReceipt, setPreviewReceipt] = useState<string | null>(null);

  // OCR Helper state
  const [ocrText, setOcrText] = useState('');
  const [ocrFileName, setOcrFileName] = useState('');
  const [ocrImageUrl, setOcrImageUrl] = useState<string | null>(null);
  const [ocrResult, setOcrResult] = useState<{
    parsed: {
      amount: number | null;
      date: string | null;
      time: string | null;
      referenceNo: string | null;
      method: string;
    };
    matchedSlot: {
      id: number;
      slotNumber: number;
      nickname: string;
      amountDue: number;
      billingPlan: string;
    } | null;
  } | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<number>(0);
  const [ocrAmount, setOcrAmount] = useState('');
  const [ocrDate, setOcrDate] = useState(new Date().toISOString().slice(0, 10));
  const [ocrMethod, setOcrMethod] = useState('DuitNow QR');
  const [ocrRef, setOcrRef] = useState('');
  const [ocrPlan, setOcrPlan] = useState<BillingPlan>('MONTHLY');
  const [ocrPeriodStart, setOcrPeriodStart] = useState(new Date().toISOString().slice(0, 7));

  const loadTransactions = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/transactions');
      const json = await res.json();
      setTransactions(json.transactions || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTransactions();
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOcrFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setOcrImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRunOcr = async () => {
    const res = await fetch('/api/ocr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: ocrText,
        fileName: ocrFileName,
        imageDataUrl: ocrImageUrl,
      }),
    });
    const json = await res.json();
    setOcrResult(json);
    if (json.parsed?.amount) setOcrAmount(String(json.parsed.amount));
    if (json.parsed?.date) setOcrDate(json.parsed.date);
    if (json.parsed?.method) setOcrMethod(json.parsed.method);
    if (json.parsed?.referenceNo) setOcrRef(json.parsed.referenceNo);
    if (json.matchedSlot?.id) {
      setSelectedSlotId(json.matchedSlot.id);
      setOcrPlan((json.matchedSlot.billingPlan as BillingPlan) || 'MONTHLY');
    } else {
      const firstMember = slots.find((s) => s.role === 'MEMBER');
      if (firstMember) setSelectedSlotId(firstMember.id);
    }
  };

  const handleConfirmOcrPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlotId) return;
    await fetch('/api/transactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slotId: selectedSlotId,
        billingPlan: ocrPlan,
        periodStart: ocrPeriodStart,
        amount: parseFloat(ocrAmount) || 14.15,
        paymentMethod: ocrMethod,
        paymentDate: ocrDate,
        referenceNo: ocrRef,
        receiptUrl: ocrImageUrl,
        ocrExtractedJson: ocrResult?.parsed ?? null,
        verificationStatus: 'VERIFIED',
      }),
    });
    setOcrText('');
    setOcrFileName('');
    setOcrImageUrl(null);
    setOcrResult(null);
    await loadTransactions();
    onRefreshGroup();
  };

  const handleUpdateStatus = async (id: number, status: 'VERIFIED' | 'ANOMALY') => {
    await fetch(`/api/transactions/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ verificationStatus: status }),
    });
    await loadTransactions();
    onRefreshGroup();
  };

  const handleDelete = async (id: number) => {
    await fetch(`/api/transactions/${id}`, { method: 'DELETE' });
    await loadTransactions();
  };

  const activeSlots = slots.filter((s) => s.role !== 'OPEN');

  return (
    <div className="space-y-6">
      {/* Receipt OCR & Quick Record Card */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <ScanText className="h-5 w-5 text-indigo-600" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {lang === 'zh'
                  ? '智能回执识别与快速入账 (TNG eWallet / DuitNow OCR)'
                  : 'Automated Receipt Parser & Quick Record (TNG / DuitNow)'}
              </h3>
              <p className="text-xs text-slate-500">
                {lang === 'zh'
                  ? '上传转账截图或粘贴回执文本，自动提取金额、时间与流水号并匹配待收款成员'
                  : 'Upload a TNG/DuitNow screenshot or paste receipt text to extract RM amount, date, and Ref ID'}
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setOcrText(
                'Touch n Go eWallet\nPayment Successful\nAmount: RM 42.45\nDate: 29/11/2026 11:20 AM\nReference No: TNG202611298841'
              )
            }
          >
            {lang === 'zh' ? '填入示例回执' : 'Load Sample Receipt'}
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-3 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer">
              <Upload className="h-4 w-4 text-slate-500" />
              <span>
                {ocrFileName
                  ? ocrFileName
                  : lang === 'zh'
                    ? '上传 TNG / DuitNow 截图'
                    : 'Upload TNG / DuitNow Receipt Image'}
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            <textarea
              rows={4}
              value={ocrText}
              onChange={(e) => setOcrText(e.target.value)}
              placeholder={
                lang === 'zh'
                  ? '在此粘贴转账回执文字（例如：RM 42.45, 29/11/2026, Ref: DN20261129...）'
                  : 'Paste receipt text here (e.g. RM 42.45, 29/11/2026, Ref: DN20261129...)'
              }
              className="w-full rounded-xl border border-slate-200 p-3 text-xs text-slate-700"
            />

            <Button type="button" onClick={handleRunOcr} className="w-full">
              <ScanText className="h-4 w-4" />
              {lang === 'zh' ? '解析回执并自动匹配成员' : 'Parse Receipt & Auto-Match'}
            </Button>
          </div>

          <form onSubmit={handleConfirmOcrPayment} className="space-y-3 rounded-xl bg-slate-50 p-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {lang === 'zh' ? '匹配车位成员' : 'Member Slot'}
                </label>
                <select
                  value={selectedSlotId || (activeSlots[0]?.id ?? '')}
                  onChange={(e) => setSelectedSlotId(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                >
                  {activeSlots.map((s) => (
                    <option key={s.id} value={s.id}>
                      #{s.slotNumber} {s.nickname} ({formatRM(s.amountDue)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {t.table.plan}
                </label>
                <select
                  value={ocrPlan}
                  onChange={(e) => setOcrPlan(e.target.value as BillingPlan)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="MONTHLY">{t.plans.MONTHLY}</option>
                  <option value="QUARTERLY">{t.plans.QUARTERLY}</option>
                  <option value="HALF_YEARLY">{t.plans.HALF_YEARLY}</option>
                  <option value="ANNUAL">{t.plans.ANNUAL}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {lang === 'zh' ? '实付金额 (RM)' : 'Amount (RM)'}
                </label>
                <input
                  required
                  type="number"
                  step="0.01"
                  value={ocrAmount}
                  onChange={(e) => setOcrAmount(e.target.value)}
                  placeholder="14.15"
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {lang === 'zh' ? '起始月份 (摊销)' : 'Start Month'}
                </label>
                <input
                  required
                  type="month"
                  value={ocrPeriodStart}
                  onChange={(e) => setOcrPeriodStart(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {lang === 'zh' ? '付款方式' : 'Method'}
                </label>
                <select
                  value={ocrMethod}
                  onChange={(e) => setOcrMethod(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="DuitNow QR">DuitNow QR</option>
                  <option value="TNG eWallet">TNG eWallet</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {lang === 'zh' ? '流水号 (Ref)' : 'Reference No'}
                </label>
                <input
                  value={ocrRef}
                  onChange={(e) => setOcrRef(e.target.value)}
                  placeholder="DN2026..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
            </div>
            <Button type="submit" variant="secondary" className="w-full">
              <Plus className="h-4 w-4" />
              {lang === 'zh' ? '一键确认收款并自动摊销' : 'Confirm Payment & Auto-Amortize'}
            </Button>
          </form>
        </div>
      </Card>

      {/* Transaction Audit Log */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">{t.tabs.ledger}</h2>
          <a
            href="/api/export/sheets?tab=ledger&format=csv"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            {t.actions.exportCsv}
          </a>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/80 text-xs font-semibold text-slate-500">
              <tr>
                <th className="px-4 py-3">TXN ID</th>
                <th className="px-4 py-3">{t.table.nickname}</th>
                <th className="px-4 py-3">{t.table.period}</th>
                <th className="px-4 py-3 text-right">{t.table.amountPaid}</th>
                <th className="px-4 py-3">{t.table.method}</th>
                <th className="px-4 py-3">{lang === 'zh' ? '付款日期' : 'Date'}</th>
                <th className="px-4 py-3">{lang === 'zh' ? '对账状态' : 'Verification'}</th>
                <th className="px-4 py-3 text-right">{t.table.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-xs text-slate-400">
                    Loading...
                  </td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-xs text-slate-400">
                    No transactions recorded yet.
                  </td>
                </tr>
              ) : (
                transactions.map((txn) => (
                  <tr key={txn.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      {txn.txnCode}
                      {txn.referenceNo && (
                        <div className="text-[10px] text-slate-400">Ref: {txn.referenceNo}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{txn.memberName}</td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-600">
                      {txn.billingCycle}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-emerald-700">
                      {formatRM(txn.amount)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{txn.paymentMethod}</td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-600">
                      {txn.paymentDate}
                    </td>
                    <td className="px-4 py-3">
                      {txn.verificationStatus === 'VERIFIED' && (
                        <Badge variant="success">{t.verifyStatuses.VERIFIED}</Badge>
                      )}
                      {txn.verificationStatus === 'PENDING_REVIEW' && (
                        <Badge variant="warning">{t.verifyStatuses.PENDING_REVIEW}</Badge>
                      )}
                      {txn.verificationStatus === 'ANOMALY' && (
                        <Badge variant="danger">{t.verifyStatuses.ANOMALY}</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {txn.receiptUrl && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setPreviewReceipt(txn.receiptUrl!)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {txn.verificationStatus !== 'VERIFIED' && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleUpdateStatus(txn.id, 'VERIFIED')}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {txn.verificationStatus !== 'ANOMALY' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleUpdateStatus(txn.id, 'ANOMALY')}
                          >
                            <AlertCircle className="h-3.5 w-3.5 text-amber-500" />
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDelete(txn.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={Boolean(previewReceipt)}
        onClose={() => setPreviewReceipt(null)}
        title={lang === 'zh' ? '转账回执截图' : 'Receipt Screenshot'}
      >
        {previewReceipt && (
          <img
            src={previewReceipt}
            alt="Receipt"
            className="max-h-[65vh] w-full rounded-xl object-contain"
          />
        )}
      </Modal>
    </div>
  );
}
