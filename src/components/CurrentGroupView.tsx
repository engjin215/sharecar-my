'use client';

import React, { useRef, useState } from 'react';
import {
  Users,
  Wallet,
  HardDrive,
  Sparkles,
  UserPlus,
  ArrowLeftRight,
  CheckCircle2,
  Link2,
  Copy,
  Check,
  AlertTriangle,
  Download,
  UserMinus,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  UploadCloud,
} from 'lucide-react';
import { Card, Badge, Button, Modal } from './ui/primitives';
import { DICT, Lang } from '@/lib/i18n';
import { MemberSlotDTO, SlotsResponseDTO } from '@/lib/types';
import {
  BillingPlan,
  addMonthsToYearMonth,
  calculatePlanAmount,
  calculateProratedAmount,
  formatBillingCycleRange,
  formatRM,
} from '@/lib/billing';

const SLOT_COLORS = [
  'bg-indigo-500',
  'bg-emerald-500',
  'bg-amber-500',
  'bg-sky-500',
  'bg-rose-500',
  'bg-violet-500',
];

export function CurrentGroupView({
  data,
  lang,
  onRefresh,
  onSelectCycle,
}: {
  data: SlotsResponseDTO;
  lang: Lang;
  onRefresh: () => void;
  onSelectCycle: (cycle: string) => void;
}) {
  const t = DICT[lang];
  const { settings, perSeatRate, slots, kpis, activeCycle, availableCycles } = data;
  const isAdmin = data.isAdmin !== false;
  const currentCycleIndex = availableCycles.indexOf(activeCycle);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [onboardSlot, setOnboardSlot] = useState<MemberSlotDTO | null>(null);
  const [transferSlot, setTransferSlot] = useState<MemberSlotDTO | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [rollingOver, setRollingOver] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishMsg, setPublishMsg] = useState<string | null>(null);
  const [icloudModalOpen, setIcloudModalOpen] = useState(false);
  const [icloudRawText, setIcloudRawText] = useState('');
  const [icloudImageFile, setIcloudImageFile] = useState<File | null>(null);
  const [icloudImagePreview, setIcloudImagePreview] = useState<string | null>(null);
  const [icloudAutoPublish, setIcloudAutoPublish] = useState(true);
  const [icloudSyncing, setIcloudSyncing] = useState(false);
  const [icloudSyncError, setIcloudSyncError] = useState<string | null>(null);
  const pendingPatchRef = useRef<Promise<void>>(Promise.resolve());

  const handleSelectIcloudImage = (file: File) => {
    setIcloudImageFile(file);
    setIcloudSyncError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setIcloudImagePreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleBatchIcloudSync = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!icloudImageFile && !icloudRawText.trim()) {
      setIcloudSyncError(
        lang === 'zh' ? '请上传截图或粘贴文字' : 'Please upload a screenshot or paste text.'
      );
      return;
    }
    setIcloudSyncError(null);
    setIcloudSyncing(true);
    try {
      let res: Response;
      if (icloudImageFile) {
        const formData = new FormData();
        formData.append('file', icloudImageFile);
        formData.append('cycleMonth', activeCycle);
        formData.append('publish', String(icloudAutoPublish));
        res = await fetch('/api/slots/icloud', {
          method: 'POST',
          body: formData,
        });
      } else {
        res = await fetch('/api/slots/icloud', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: icloudRawText,
            cycleMonth: activeCycle,
            publish: icloudAutoPublish,
          }),
        });
      }
      const json = await res.json();
      if (!res.ok) {
        setIcloudSyncError(json.error || 'Sync failed');
        return;
      }
      setIcloudModalOpen(false);
      setIcloudRawText('');
      setIcloudImageFile(null);
      setIcloudImagePreview(null);
      setPublishMsg(
        lang === 'zh'
          ? `已更新 ${json.updatedCount} 位成员 iCloud 用量${json.published ? '并同步到 GitHub！' : '。'}`
          : `Updated ${json.updatedCount} members' iCloud usage${json.published ? ' & pushed to GitHub!' : '.'}`
      );
      setTimeout(() => setPublishMsg(null), 5000);
      onRefresh();
    } finally {
      setIcloudSyncing(false);
    }
  };

  const handlePublishGithub = async () => {
    setPublishing(true);
    setPublishMsg(null);
    try {
      // Blur active input (e.g. iCloud GB) so onBlur saves before publishing
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      // Wait a tick for onBlur to enqueue its PATCH, then await all in-flight PATCHes
      await new Promise((r) => setTimeout(r, 50));
      await pendingPatchRef.current;

      const res = await fetch('/api/publish', { method: 'POST' });
      const json = await res.json();
      setPublishMsg(json.message || json.error || 'Done');
      setTimeout(() => setPublishMsg(null), 4000);
    } finally {
      setPublishing(false);
    }
  };

  const handleRolloverNextMonth = async () => {
    const msg =
      lang === 'zh'
        ? '确定要开启下个月账单周期吗？月付及已到期的成员将进入下个月并重置为「待收款」，季付/年付仍在有效期内的成员将保留「已付款」。'
        : 'Advance to the next billing month? Monthly/expired members will roll to the next month as Pending, while multi-month paid members stay Paid.';
    if (!window.confirm(msg)) return;
    setRollingOver(true);
    try {
      const res = await fetch('/api/slots/rollover', { method: 'POST' });
      const json = await res.json();
      if (json.targetMonth) {
        onSelectCycle(json.targetMonth);
      } else {
        onRefresh();
      }
    } finally {
      setRollingOver(false);
    }
  };

  // Onboard form state
  const [obNickname, setObNickname] = useState('');
  const [obEmail, setObEmail] = useState('');
  const [obWhatsapp, setObWhatsapp] = useState('+60');
  const [obXhs, setObXhs] = useState('');
  const [obJoinDate, setObJoinDate] = useState(new Date().toISOString().slice(0, 10));
  const [obPlan, setObPlan] = useState<BillingPlan>('QUARTERLY');
  const [obProrated, setObProrated] = useState(false);
  const [obMethod, setObMethod] = useState('DuitNow QR');

  // Transfer form state
  const [trNickname, setTrNickname] = useState('');
  const [trEmail, setTrEmail] = useState('');
  const [trWhatsapp, setTrWhatsapp] = useState('+60');
  const [trXhs, setTrXhs] = useState('');

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleInlinePatch = async (slotId: number, patch: Record<string, unknown>) => {
    setBusyId(slotId);
    const req = (async () => {
      try {
        await fetch(`/api/slots/${slotId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...patch, cycleMonth: activeCycle }),
        });
        onRefresh();
      } finally {
        setBusyId(null);
      }
    })();
    pendingPatchRef.current = pendingPatchRef.current.then(() => req, () => req);
    await req;
  };

  const handleMarkPaid = async (slot: MemberSlotDTO) => {
    setBusyId(slot.id);
    try {
      await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slotId: slot.id,
          billingPlan: slot.billingPlan,
          periodStart: slot.periodStart || new Date().toISOString().slice(0, 7),
          amount: slot.amountDue || perSeatRate,
          paymentMethod: slot.paymentMethod || 'DuitNow QR',
          verificationStatus: 'VERIFIED',
        }),
      });
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleVacate = async (slot: MemberSlotDTO) => {
    setBusyId(slot.id);
    try {
      await fetch(`/api/slots/${slot.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'vacate' }),
      });
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleOnboardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onboardSlot) return;
    setBusyId(onboardSlot.id);
    try {
      await fetch(`/api/slots/${onboardSlot.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'onboard',
          nickname: obNickname,
          appleIdEmail: obEmail,
          whatsapp: obWhatsapp,
          xiaohongshuId: obXhs,
          joinDate: obJoinDate,
          billingPlan: obPlan,
          prorated: obProrated,
          paymentMethod: obMethod,
        }),
      });
      setOnboardSlot(null);
      setObNickname('');
      setObEmail('');
      setObWhatsapp('+60');
      setObXhs('');
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferSlot) return;
    setBusyId(transferSlot.id);
    try {
      await fetch(`/api/slots/${transferSlot.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'transfer',
          nickname: trNickname,
          appleIdEmail: trEmail,
          whatsapp: trWhatsapp,
          xiaohongshuId: trXhs,
        }),
      });
      setTransferSlot(null);
      setTrNickname('');
      setTrEmail('');
      setTrWhatsapp('+60');
      setTrXhs('');
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const statusBadge = (status: MemberSlotDTO['paymentStatus']) => {
    switch (status) {
      case 'ORGANISER':
        return <Badge variant="info">{t.statuses.ORGANISER}</Badge>;
      case 'PAID':
        return <Badge variant="success">{t.statuses.PAID}</Badge>;
      case 'PENDING':
        return <Badge variant="warning">{t.statuses.PENDING}</Badge>;
      case 'OVERDUE':
        return <Badge variant="danger">{t.statuses.OVERDUE}</Badge>;
      default:
        return <Badge variant="outline">{t.statuses.OPEN}</Badge>;
    }
  };

  const computedOnboardFee = obProrated
    ? calculateProratedAmount(settings.officialMonthlyFee, obJoinDate, settings.totalSlots)
    : calculatePlanAmount(settings.officialMonthlyFee, obPlan, settings.totalSlots);

  const welcomeMessage = onboardSlot
    ? lang === 'zh'
      ? `欢迎 ${obNickname || '新成员'} 加入 Apple One Premier (MY) 家庭组（车位 #${onboardSlot.slotNumber}）！\n本期方案：${t.plans[obPlan]}，应收：${formatRM(computedOnboardFee)}\n专属付款链接：${typeof window !== 'undefined' ? window.location.origin : ''}/pay/${onboardSlot.slotToken}\n\n【群规 / House Rules】\n${settings.houseRulesZh}`
      : `Welcome ${obNickname || 'Member'} to our Apple One Premier (MY) Family Group (Slot #${onboardSlot.slotNumber})!\nPlan: ${t.plans[obPlan]} | Amount Due: ${formatRM(computedOnboardFee)}\nYour Payment Portal: ${typeof window !== 'undefined' ? window.location.origin : ''}/pay/${onboardSlot.slotToken}\n\n[House Rules]\n${settings.houseRulesEn}`
    : '';

  return (
    <div className="space-y-6">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              {t.kpi.officialPlan}
            </span>
            <Sparkles className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {formatRM(settings.officialMonthlyFee)}
            </span>
            <span className="text-xs text-slate-500">/ mo</span>
          </div>
          <p className="mt-1 text-xs text-emerald-700 font-medium">
            {formatRM(perSeatRate)} {t.kpi.perSeat} (÷ {settings.totalSlots})
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              {t.kpi.activeSeats}
            </span>
            <Users className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {kpis.occupiedSlots} / {settings.totalSlots}
            </span>
            <span className="text-xs text-slate-500">{t.kpi.occupied}</span>
          </div>
          <p className="mt-1 text-xs text-amber-600 font-medium">
            {kpis.availableSlots} {t.kpi.available}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              {t.kpi.cycleCashflow}
            </span>
            <Wallet className="h-4 w-4 text-sky-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {formatRM(kpis.totalCollected)}
            </span>
            <span className="text-xs text-slate-500">/ {formatRM(kpis.totalReceivable)}</span>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            {t.kpi.pending}:{' '}
            <span className={kpis.totalPending > 0 ? 'font-semibold text-rose-600' : 'font-semibold text-emerald-600'}>
              {formatRM(kpis.totalPending)}
            </span>
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              {t.kpi.icloudHealth}
            </span>
            <HardDrive className="h-4 w-4 text-violet-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {kpis.totalIcloudUsedGb} GB
            </span>
            <span className="text-xs text-slate-500">/ {settings.icloudTotalGb} GB</span>
          </div>
          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 flex">
            {slots
              .filter((s) => s.icloudUsedGb > 0)
              .map((s, idx) => {
                const pct = Math.min(100, (s.icloudUsedGb / settings.icloudTotalGb) * 100);
                return (
                  <div
                    key={s.id}
                    title={`${s.nickname}: ${s.icloudUsedGb} GB`}
                    style={{ width: `${pct}%` }}
                    className={`${SLOT_COLORS[idx % SLOT_COLORS.length]} h-full transition-all`}
                  />
                );
              })}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">{t.kpi.softCapNote}</p>
        </Card>
      </div>

      {/* Monthly Cycle Pager (Swipe Left/Right across Months) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={currentCycleIndex <= 0}
            onClick={() =>
              currentCycleIndex > 0 && onSelectCycle(availableCycles[currentCycleIndex - 1])
            }
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
            title={lang === 'zh' ? '上个月' : 'Previous Month'}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {availableCycles.map((cycle) => {
              const isActive = cycle === activeCycle;
              return (
                <button
                  key={cycle}
                  type="button"
                  onClick={() => onSelectCycle(cycle)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-mono font-semibold transition cursor-pointer ${
                    isActive
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {cycle}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={currentCycleIndex < 0 || currentCycleIndex >= availableCycles.length - 1}
            onClick={() =>
              currentCycleIndex < availableCycles.length - 1 &&
              onSelectCycle(availableCycles[currentCycleIndex + 1])
            }
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
            title={lang === 'zh' ? '下个月' : 'Next Month'}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <span className="text-[11px] text-slate-400">
          {lang === 'zh'
            ? '支持左右滑动或点击月份切换历史/当期账单'
            : 'Swipe left/right or click a month to view past & current cycles'}
        </span>
      </div>

      {/* Roster Table Header */}
      {publishMsg && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs text-indigo-800">
          {publishMsg}
        </div>
      )}
      {isAdmin && (
        <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/60 px-4 py-3 text-xs text-emerald-950">
          <div className="font-semibold mb-1">
            {lang === 'zh' ? '📋 车主日常操作指南' : '📋 Organiser Quick Guide'}
          </div>
          <ol className="list-decimal list-inside space-y-0.5 text-emerald-900">
            <li>
              {lang === 'zh'
                ? '收到成员 WhatsApp 转账截图后：点对应成员的「一键收款」（或去「历史季度收款流水」上传截图入账）。'
                : 'When a member sends a payment receipt on WhatsApp: click "Mark Paid" on their row (or record with screenshot in Payment Ledger).'}
            </li>
            <li>
              {lang === 'zh'
                ? '每月更新 iCloud 用量：点右上角「批量更新 iCloud」上传或粘贴截图即可自动识别。'
                : 'To update iCloud+ usage: click "Sync iCloud" and upload or paste the Family Storage screenshot.'}
            </li>
            <li>
              {lang === 'zh'
                ? '最后点击「发布到 GitHub」，等待约 30–60 秒，家人只读网页即同步更新。'
                : 'Click "Publish to GitHub" to sync the read-only family page (updates in ~30–60s).'}
            </li>
          </ol>
        </div>
      )}
      <Card className="overflow-hidden">
        <div
          onTouchStart={(e) => setTouchStartX(e.touches[0].clientX)}
          onTouchEnd={(e) => {
            if (touchStartX === null) return;
            const delta = e.changedTouches[0].clientX - touchStartX;
            setTouchStartX(null);
            if (delta > 60 && currentCycleIndex > 0) {
              onSelectCycle(availableCycles[currentCycleIndex - 1]);
            } else if (delta < -60 && currentCycleIndex < availableCycles.length - 1) {
              onSelectCycle(availableCycles[currentCycleIndex + 1]);
            }
          }}
        >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{t.tabs.current}</h2>
            <p className="text-xs text-slate-500">
              {lang === 'zh'
                ? `每月 ${settings.collectionDueDay} 日收款截止 · ${settings.appleBillingDay} 日苹果官方自动扣款`
                : `Collection cutoff: ${settings.collectionDueDay}th · Apple auto-debit: ${settings.appleBillingDay}th`}
            </p>
          </div>
          {isAdmin && (
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setIcloudSyncError(null);
                  setIcloudModalOpen(true);
                }}
              >
                <HardDrive className="h-3.5 w-3.5 text-violet-600" />
                {lang === 'zh' ? '批量更新 iCloud' : 'Sync iCloud'}
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={publishing}
                onClick={handlePublishGithub}
              >
                <UploadCloud className="h-3.5 w-3.5" />
                {publishing
                  ? lang === 'zh'
                    ? '发布中...'
                    : 'Publishing...'
                  : lang === 'zh'
                    ? '发布到 GitHub'
                    : 'Publish to GitHub'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={rollingOver}
                onClick={handleRolloverNextMonth}
              >
                <CalendarPlus className="h-3.5 w-3.5 text-indigo-600" />
                {rollingOver
                  ? lang === 'zh'
                    ? '切换中...'
                    : 'Rolling...'
                  : lang === 'zh'
                    ? '开启下月账单'
                    : 'Next Billing Cycle'}
              </Button>
              <a
                href="/api/export/sheets?tab=current&format=csv"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                {t.actions.exportCsv}
              </a>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/80 text-xs font-semibold text-slate-500">
              <tr>
                <th className="px-4 py-3">{t.table.slot}</th>
                <th className="px-4 py-3">{t.table.nickname}</th>
                <th className="px-4 py-3">{t.table.contact}</th>
                <th className="px-4 py-3">{t.table.plan}</th>
                <th className="px-4 py-3">{t.table.period}</th>
                <th className="px-4 py-3 text-right">{t.table.amountDue}</th>
                <th className="px-4 py-3 text-right">{t.table.amountPaid}</th>
                <th className="px-4 py-3">{t.table.status}</th>
                <th className="px-4 py-3">{t.table.icloudUsed}</th>
                <th className="px-4 py-3 text-right">{t.table.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {slots.map((slot) => {
                const isOpen = slot.role === 'OPEN';
                return (
                  <tr
                    key={slot.id}
                    className={
                      isOpen
                        ? 'bg-slate-50/40 text-slate-500'
                        : 'hover:bg-slate-50/60 transition-colors'
                    }
                  >
                    <td className="px-4 py-3.5 font-mono text-xs font-semibold text-slate-700">
                      #{slot.slotNumber}
                      <div className="mt-0.5 text-[10px] font-sans font-normal text-slate-400">
                        {t.roles[slot.role]}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="font-medium text-slate-900">{slot.nickname}</div>
                      <div className="text-xs text-slate-400">
                        {slot.appleIdEmail || (isOpen ? '—' : 'No Apple ID')}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-xs">
                      {isOpen ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <div className="space-y-0.5">
                          <div className="text-slate-700">{slot.whatsapp || '—'}</div>
                          {slot.xiaohongshuId && (
                            <div className="text-rose-500">XHS: {slot.xiaohongshuId}</div>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3.5">
                      {isOpen ? (
                        '—'
                      ) : isAdmin ? (
                        <select
                          value={slot.billingPlan}
                          disabled={busyId === slot.id}
                          onChange={(e) =>
                            handleInlinePatch(slot.id, { billingPlan: e.target.value })
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                        >
                          <option value="MONTHLY">{t.plans.MONTHLY}</option>
                          <option value="QUARTERLY">{t.plans.QUARTERLY}</option>
                          <option value="HALF_YEARLY">{t.plans.HALF_YEARLY}</option>
                          <option value="ANNUAL">{t.plans.ANNUAL}</option>
                        </select>
                      ) : (
                        <span className="text-xs text-slate-700">
                          {t.plans[slot.billingPlan]}
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 text-xs font-mono text-slate-600 whitespace-nowrap">
                      <div>
                        {slot.periodStart
                          ? formatBillingCycleRange(
                              slot.periodStart,
                              slot.periodEnd || slot.periodStart,
                              settings.appleBillingDay
                            )
                          : '—'}
                      </div>
                      {isAdmin && !isOpen && slot.periodStart && (
                        <div className="mt-1 inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busyId === slot.id}
                            title={lang === 'zh' ? '上个月' : 'Previous Month'}
                            onClick={() =>
                              handleInlinePatch(slot.id, {
                                periodStart: addMonthsToYearMonth(slot.periodStart!, -1),
                              })
                            }
                            className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                          >
                            ‹
                          </button>
                          <select
                            value={slot.periodStart}
                            disabled={busyId === slot.id}
                            onChange={(e) =>
                              handleInlinePatch(slot.id, { periodStart: e.target.value })
                            }
                            className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-mono text-slate-700 cursor-pointer"
                          >
                            {Array.from({ length: 16 }, (_, i) =>
                              addMonthsToYearMonth(slot.periodStart!, i - 3)
                            ).map((ym) => (
                              <option key={ym} value={ym}>
                                {ym}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={busyId === slot.id}
                            title={lang === 'zh' ? '下个月' : 'Next Month'}
                            onClick={() =>
                              handleInlinePatch(slot.id, {
                                periodStart: addMonthsToYearMonth(slot.periodStart!, 1),
                              })
                            }
                            className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                          >
                            ›
                          </button>
                        </div>
                      )}
                      {slot.nextDueDate && (
                        <div className="mt-0.5 text-[10px] text-slate-400">
                          Due: {slot.nextDueDate}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold text-slate-800">
                      {isOpen ? '—' : formatRM(slot.amountDue)}
                    </td>

                    <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold text-emerald-700">
                      {isOpen ? '—' : formatRM(slot.amountPaid)}
                    </td>

                    <td className="px-4 py-3.5">
                      {isAdmin && slot.role === 'MEMBER' ? (
                        <select
                          value={slot.paymentStatus}
                          disabled={busyId === slot.id}
                          onChange={(e) =>
                            handleInlinePatch(slot.id, { paymentStatus: e.target.value })
                          }
                          className={`rounded-full border px-2.5 py-1 text-xs font-medium cursor-pointer focus:outline-none ${
                            slot.paymentStatus === 'PAID'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : slot.paymentStatus === 'OVERDUE'
                                ? 'border-rose-200 bg-rose-50 text-rose-700'
                                : 'border-amber-200 bg-amber-50 text-amber-700'
                          }`}
                        >
                          <option value="PAID">{t.statuses.PAID}</option>
                          <option value="PENDING">{t.statuses.PENDING}</option>
                          <option value="OVERDUE">{t.statuses.OVERDUE}</option>
                        </select>
                      ) : (
                        statusBadge(slot.paymentStatus)
                      )}
                    </td>

                    <td className="px-4 py-3.5">
                      {isOpen ? (
                        '—'
                      ) : (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            {isAdmin ? (
                              <input
                                key={`${slot.id}-${activeCycle}-${slot.icloudUsedGb}`}
                                type="number"
                                step="0.1"
                                defaultValue={slot.icloudUsedGb}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.currentTarget.blur();
                                  }
                                }}
                                onBlur={(e) => {
                                  const val = parseFloat(e.target.value);
                                  if (!Number.isNaN(val) && val !== slot.icloudUsedGb) {
                                    handleInlinePatch(slot.id, { icloudUsedGb: val });
                                  }
                                }}
                                className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-xs font-mono text-slate-800"
                              />
                            ) : (
                              <span className="text-xs font-mono text-slate-800">
                                {slot.icloudUsedGb}
                              </span>
                            )}
                            <span className="text-xs text-slate-400">GB</span>
                            {slot.icloudStatus === 'OVERLIMIT' && (
                              <span title="Over 333 GB soft cap">
                                <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                              </span>
                            )}
                            {slot.icloudStatus === 'WARNING' && (
                              <span title="Above 300 GB warning">
                                <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                              </span>
                            )}
                          </div>
                          <div
                            className={`text-[11px] ${
                              slot.remainingIcloudGb < 0 ? 'text-rose-600 font-medium' : 'text-slate-400'
                            }`}
                          >
                            {t.table.icloudRemaining}: {slot.remainingIcloudGb} GB
                          </div>
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3.5 text-right">
                      {!isAdmin ? (
                        slot.role === 'MEMBER' ? (
                          <a
                            href={`/pay/${slot.slotToken}`}
                            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                          >
                            {lang === 'zh' ? '去付款' : 'Pay'}
                          </a>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )
                      ) : (
                        <div className="flex items-center justify-end gap-1.5">
                        {isOpen ? (
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => setOnboardSlot(slot)}
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            {t.actions.onboard}
                          </Button>
                        ) : (
                          <>
                            {slot.role === 'MEMBER' && slot.paymentStatus !== 'PAID' && (
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busyId === slot.id}
                                onClick={() => handleMarkPaid(slot)}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {t.actions.markPaid}
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="outline"
                              title={t.actions.copyPayLink}
                              onClick={() =>
                                copyText(
                                  `pay-${slot.id}`,
                                  `${window.location.origin}/pay/${slot.slotToken}`
                                )
                              }
                            >
                              {copiedId === `pay-${slot.id}` ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Link2 className="h-3.5 w-3.5" />
                              )}
                            </Button>
                            {slot.role === 'MEMBER' && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  title={t.actions.transfer}
                                  onClick={() => setTransferSlot(slot)}
                                >
                                  <ArrowLeftRight className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  title={t.actions.vacate}
                                  disabled={busyId === slot.id}
                                  onClick={() => handleVacate(slot)}
                                >
                                  <UserMinus className="h-3.5 w-3.5 text-rose-500" />
                                </Button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </div>
      </Card>

      {/* Onboard Member Modal */}
      <Modal
        open={Boolean(onboardSlot)}
        onClose={() => setOnboardSlot(null)}
        title={
          onboardSlot
            ? `${t.actions.onboard} — #${onboardSlot.slotNumber}`
            : t.actions.onboard
        }
      >
        <form onSubmit={handleOnboardSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.table.nickname} *
              </label>
              <input
                required
                value={obNickname}
                onChange={(e) => setObNickname(e.target.value)}
                placeholder="e.g. XiaoMing"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.table.appleId}
              </label>
              <input
                type="email"
                value={obEmail}
                onChange={(e) => setObEmail(e.target.value)}
                placeholder="name@icloud.com"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                WhatsApp
              </label>
              <input
                value={obWhatsapp}
                onChange={(e) => setObWhatsapp(e.target.value)}
                placeholder="+60123456789"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Xiaohongshu ID
              </label>
              <input
                value={obXhs}
                onChange={(e) => setObXhs(e.target.value)}
                placeholder="xhs_id"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.table.joinDate}
              </label>
              <input
                type="date"
                value={obJoinDate}
                onChange={(e) => setObJoinDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.table.plan}
              </label>
              <select
                value={obPlan}
                onChange={(e) => setObPlan(e.target.value as BillingPlan)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="MONTHLY">{t.plans.MONTHLY}</option>
                <option value="QUARTERLY">{t.plans.QUARTERLY}</option>
                <option value="HALF_YEARLY">{t.plans.HALF_YEARLY}</option>
                <option value="ANNUAL">{t.plans.ANNUAL}</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={obProrated}
                onChange={(e) => setObProrated(e.target.checked)}
                className="rounded"
              />
              {lang === 'zh' ? '按首月剩余天数折算 (Prorated)' : 'Prorate first month'}
            </label>
            <div className="text-sm font-bold text-slate-900">
              {formatRM(computedOnboardFee)}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-medium text-slate-600">
                {lang === 'zh' ? '欢迎消息与群规预览' : 'Welcome Message & House Rules'}
              </span>
              <button
                type="button"
                onClick={() => copyText('welcome', welcomeMessage)}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer"
              >
                {copiedId === 'welcome' ? (
                  <>
                    <Check className="h-3 w-3" /> {t.actions.copied}
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> {lang === 'zh' ? '复制欢迎语' : 'Copy Welcome'}
                  </>
                )}
              </button>
            </div>
            <textarea
              readOnly
              rows={5}
              value={welcomeMessage}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOnboardSlot(null)}>
              {t.actions.cancel}
            </Button>
            <Button type="submit" disabled={busyId !== null}>
              {t.actions.confirm}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Transfer / Replace Slot Modal */}
      <Modal
        open={Boolean(transferSlot)}
        onClose={() => setTransferSlot(null)}
        title={
          transferSlot
            ? `${t.actions.transfer} — #${transferSlot.slotNumber} (${transferSlot.nickname})`
            : t.actions.transfer
        }
      >
        <form onSubmit={handleTransferSubmit} className="space-y-4">
          <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
            {lang === 'zh'
              ? '换人转让将保留原车位剩余已付月份与账单周期，仅替换新成员的 Apple ID 与联系方式。'
              : 'Transferring keeps the existing paid months and billing cycle while updating the Apple ID and contact info.'}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.table.nickname} *
              </label>
              <input
                required
                value={trNickname}
                onChange={(e) => setTrNickname(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.table.appleId} *
              </label>
              <input
                required
                type="email"
                value={trEmail}
                onChange={(e) => setTrEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                WhatsApp
              </label>
              <input
                value={trWhatsapp}
                onChange={(e) => setTrWhatsapp(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Xiaohongshu ID
              </label>
              <input
                value={trXhs}
                onChange={(e) => setTrXhs(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setTransferSlot(null)}>
              {t.actions.cancel}
            </Button>
            <Button type="submit" disabled={busyId !== null}>
              {t.actions.confirm}
            </Button>
          </div>
        </form>
      </Modal>
      {/* Batch iCloud Import Modal */}
      <Modal
        open={icloudModalOpen}
        onClose={() => setIcloudModalOpen(false)}
        title={lang === 'zh' ? '批量更新 iCloud+ 空间用量' : 'Batch Sync iCloud+ Storage'}
      >
        <form
          onSubmit={handleBatchIcloudSync}
          onPaste={(e) => {
            const items = e.clipboardData?.items;
            if (!items) return;
            for (const item of Array.from(items)) {
              if (item.type.startsWith('image/')) {
                const file = item.getAsFile();
                if (file) {
                  e.preventDefault();
                  handleSelectIcloudImage(file);
                  return;
                }
              }
            }
          }}
          className="space-y-4"
        >
          <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 leading-relaxed">
            {lang === 'zh'
              ? '方式 1：直接上传或粘贴 (Cmd+V)「家人共享 → iCloud+ 用量」截图（系统内置 OCR 自动识别）。\n方式 2：直接粘贴截图复制出来的文字。'
              : 'Option 1: Upload or paste (Cmd+V) your Apple Family Storage screenshot (macOS Vision OCR).\nOption 2: Paste copied Live Text below.'}
          </p>
          {icloudSyncError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {icloudSyncError}
            </div>
          )}

          {/* Screenshot Upload / Paste Area */}
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3 text-center space-y-2">
            {icloudImagePreview ? (
              <div className="space-y-2">
                <img
                  src={icloudImagePreview}
                  alt="iCloud Storage Screenshot"
                  className="mx-auto max-h-40 rounded-lg object-contain border border-slate-200 bg-white"
                />
                <div className="flex items-center justify-center gap-2 text-xs">
                  <span className="text-slate-600 truncate max-w-[200px]">
                    {icloudImageFile?.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIcloudImageFile(null);
                      setIcloudImagePreview(null);
                    }}
                    className="text-rose-600 font-medium hover:underline cursor-pointer"
                  >
                    {lang === 'zh' ? '移除截图' : 'Remove'}
                  </button>
                </div>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center gap-1 py-2 text-xs font-medium text-slate-600 cursor-pointer">
                <UploadCloud className="h-5 w-5 text-indigo-500" />
                <span>
                  {lang === 'zh'
                    ? '点击上传 iCloud 用量截图（或按 Cmd+V 直接粘贴截图）'
                    : 'Click to upload screenshot (or press Cmd+V to paste)'}
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) handleSelectIcloudImage(file);
                  }}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {!icloudImageFile && (
            <textarea
              rows={5}
              value={icloudRawText}
              onChange={(e) => setIcloudRawText(e.target.value)}
              placeholder={`Eng Jin 99 GB\nZi Yee 27.6 GB\nVincent 72.6 GB\nGwooi Hanml 213.4 GB\nWinson 0 GB\nNicole 91.9 GB`}
              className="w-full rounded-xl border border-slate-200 p-3 text-xs font-mono text-slate-700"
            />
          )}

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={icloudAutoPublish}
              onChange={(e) => setIcloudAutoPublish(e.target.checked)}
              className="rounded"
            />
            {lang === 'zh'
              ? '更新后立即自动同步到 GitHub Pages（家人只读页）'
              : 'Auto-publish to GitHub Pages immediately after saving'}
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => setIcloudModalOpen(false)}>
              {t.actions.cancel}
            </Button>
            <Button type="submit" disabled={icloudSyncing}>
              {icloudSyncing
                ? lang === 'zh'
                  ? '识别并同步中...'
                  : 'Recognizing & Syncing...'
                : lang === 'zh'
                  ? '识别并更新'
                  : 'Parse & Sync'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
