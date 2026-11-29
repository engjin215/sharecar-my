'use client';

import React, { use, useEffect, useState } from 'react';
import {
  Apple,
  CheckCircle2,
  Copy,
  Check,
  QrCode,
  Upload,
  Globe,
  ShieldCheck,
} from 'lucide-react';
import { Card, Badge, Button } from '@/components/ui/primitives';
import { formatRM } from '@/lib/billing';

interface PayPortalData {
  slot: {
    id: number;
    slotNumber: number;
    slotToken: string;
    nickname: string;
    role: string;
    billingPlan: string;
    periodStart: string | null;
    periodEnd: string | null;
    nextDueDate: string | null;
    amountDue: number;
    amountPaid: number;
    paymentStatus: string;
  };
  settings: {
    organizerName: string;
    organizerWhatsapp: string;
    duitNowQrUrl: string | null;
    tngQrUrl: string | null;
    collectionDueDay: number;
    appleBillingDay: number;
    houseRulesZh: string;
    houseRulesEn: string;
  } | null;
  recentTransactions: {
    id: number;
    txnCode: string;
    amount: number;
    paymentDate: string;
    paymentMethod: string;
    verificationStatus: string;
  }[];
}

export default function MemberPayPortalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const [lang, setLang] = useState<'zh' | 'en'>('zh');
  const [data, setData] = useState<PayPortalData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  // Submission form
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('DuitNow QR');
  const [referenceNo, setReferenceNo] = useState('');
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadPortal = async () => {
    const res = await fetch(`/api/pay/${token}`);
    if (!res.ok) {
      setError('Invalid or expired payment link.');
      return;
    }
    const json = (await res.json()) as PayPortalData;
    setData(json);
    setAmount(String(json.slot.amountDue || 14.15));
  };

  useEffect(() => {
    loadPortal();
  }, [token]);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setReceiptUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch(`/api/pay/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: parseFloat(amount) || 14.15,
          paymentMethod: method,
          referenceNo,
          receiptUrl,
        }),
      });
      if (res.ok) {
        setSubmitted(true);
        await loadPortal();
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <Card className="max-w-md p-8 text-center">
          <p className="text-sm font-medium text-rose-600">{error}</p>
        </Card>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 text-sm text-slate-400">
        Loading payment portal...
      </div>
    );
  }

  const { slot, settings, recentTransactions } = data;
  const refCode = `AO-S${slot.slotNumber}-${slot.nickname.replace(/\s+/g, '').toUpperCase()}`;

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="mx-auto max-w-xl space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Apple className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-slate-900">ShareCar MY</h1>
              <p className="text-xs text-slate-500">
                {lang === 'zh' ? '成员自助付款与回执上传' : 'Member Self-Service Payment'}
              </p>
            </div>
          </div>
          <button
            onClick={() => setLang((p) => (p === 'zh' ? 'en' : 'zh'))}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5" />
            {lang === 'zh' ? 'EN' : '中文'}
          </button>
        </div>

        {/* Balance Card */}
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500">
                {lang === 'zh' ? `车位 #${slot.slotNumber}` : `Slot #${slot.slotNumber}`}
              </div>
              <div className="text-lg font-bold text-slate-900">{slot.nickname}</div>
            </div>
            <Badge
              variant={
                slot.paymentStatus === 'PAID' || slot.paymentStatus === 'ORGANISER'
                  ? 'success'
                  : slot.paymentStatus === 'OVERDUE'
                    ? 'danger'
                    : 'warning'
              }
            >
              {slot.paymentStatus}
            </Badge>
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3.5 text-xs">
            <div>
              <span className="text-slate-500">
                {lang === 'zh' ? '本期应付金额' : 'Amount Due'}
              </span>
              <div className="mt-0.5 text-lg font-bold font-mono text-slate-900">
                {formatRM(slot.amountDue)}
              </div>
            </div>
            <div>
              <span className="text-slate-500">
                {lang === 'zh' ? '收款截止日' : 'Due Date'}
              </span>
              <div className="mt-0.5 text-sm font-semibold font-mono text-slate-800">
                {slot.nextDueDate || `${settings?.collectionDueDay ?? 15}th`}
              </div>
            </div>
          </div>

          {/* Copyable Payment Reference */}
          <div className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs">
            <div>
              <span className="text-slate-500">
                {lang === 'zh' ? '转账备注参考码：' : 'Payment Reference Code:'}
              </span>
              <span className="ml-1.5 font-mono font-semibold text-slate-900">{refCode}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(refCode);
                setCopiedRef(true);
                setTimeout(() => setCopiedRef(false), 1500);
              }}
              className="inline-flex items-center gap-1 text-indigo-600 font-medium cursor-pointer"
            >
              {copiedRef ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedRef ? (lang === 'zh' ? '已复制' : 'Copied') : lang === 'zh' ? '复制' : 'Copy'}
            </button>
          </div>
        </Card>

        {/* QR Codes */}
        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <QrCode className="h-4 w-4 text-emerald-600" />
            {lang === 'zh' ? '扫码付款 (DuitNow / TNG eWallet)' : 'Scan to Pay (DuitNow / TNG)'}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 p-3 text-center">
              <div className="text-xs font-medium text-slate-700 mb-2">DuitNow QR</div>
              {settings?.duitNowQrUrl ? (
                <img
                  src={settings.duitNowQrUrl}
                  alt="DuitNow QR"
                  className="mx-auto h-36 w-36 object-contain"
                />
              ) : (
                <div className="mx-auto flex h-36 w-36 items-center justify-center rounded-lg bg-slate-100 text-[11px] text-slate-400">
                  {lang === 'zh' ? '车主未上传 QR' : 'QR not uploaded'}
                </div>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 p-3 text-center">
              <div className="text-xs font-medium text-slate-700 mb-2">TNG eWallet QR</div>
              {settings?.tngQrUrl ? (
                <img
                  src={settings.tngQrUrl}
                  alt="TNG QR"
                  className="mx-auto h-36 w-36 object-contain"
                />
              ) : (
                <div className="mx-auto flex h-36 w-36 items-center justify-center rounded-lg bg-slate-100 text-[11px] text-slate-400">
                  {lang === 'zh' ? '车主未上传 QR' : 'QR not uploaded'}
                </div>
              )}
            </div>
          </div>
        </Card>

        {/* Receipt Upload Form */}
        <Card className="p-5">
          {submitted ? (
            <div className="space-y-2 py-4 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                {lang === 'zh' ? '回执已提交，等待车主对账确认！' : 'Receipt submitted for verification!'}
              </h3>
              <p className="text-xs text-slate-500">
                {lang === 'zh'
                  ? '车主核对无误后，您的状态将自动更新为「已付款」。'
                  : 'Your status will update to Paid once the organiser confirms.'}
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                {lang === 'zh' ? '上传付款回执截图' : 'Upload Payment Receipt'}
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {lang === 'zh' ? '付款金额 (RM)' : 'Amount (RM)'}
                  </label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {lang === 'zh' ? '付款方式' : 'Payment Method'}
                  </label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="DuitNow QR">DuitNow QR</option>
                    <option value="TNG eWallet">TNG eWallet</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {lang === 'zh' ? '转账流水号 (可选)' : 'Reference Number (Optional)'}
                </label>
                <input
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  placeholder="e.g. DN20261129..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono"
                />
              </div>
              <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-600 cursor-pointer hover:bg-slate-100">
                <Upload className="h-4 w-4" />
                <span>
                  {fileName || (lang === 'zh' ? '点击上传付款截图' : 'Click to upload receipt screenshot')}
                </span>
                <input type="file" accept="image/*" onChange={handleFile} className="hidden" />
              </label>
              <Button type="submit" variant="secondary" className="w-full" disabled={submitting}>
                {lang === 'zh' ? '提交付款回执' : 'Submit Payment Receipt'}
              </Button>
            </form>
          )}
        </Card>

        {/* Recent Transactions */}
        {recentTransactions.length > 0 && (
          <Card className="p-5 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <ShieldCheck className="h-4 w-4 text-slate-500" />
              {lang === 'zh' ? '近期付款记录' : 'Recent Payment History'}
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {recentTransactions.map((t) => (
                <div key={t.id} className="flex items-center justify-between py-2">
                  <div>
                    <div className="font-mono text-slate-800">{t.txnCode}</div>
                    <div className="text-[11px] text-slate-400">
                      {t.paymentDate} · {t.paymentMethod}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-semibold text-slate-900">
                      {formatRM(t.amount)}
                    </div>
                    <div className="text-[11px] text-slate-500">{t.verificationStatus}</div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
