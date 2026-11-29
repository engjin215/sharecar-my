'use client';

import React, { useState } from 'react';
import { QrCode, TrendingUp, Save, Check, Trash2, Upload } from 'lucide-react';
import { Card, Button } from './ui/primitives';
import { Lang } from '@/lib/i18n';
import { AppSettingsDTO } from '@/lib/types';
import { calculatePerSeatMonthlyRate, calculatePlanAmount, formatRM } from '@/lib/billing';

const MAX_QR_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);

export function SettingsView({
  settings,
  lang,
  onSaved,
}: {
  settings: AppSettingsDTO;
  lang: Lang;
  onSaved: () => void;
}) {
  const [officialMonthlyFee, setOfficialMonthlyFee] = useState(
    String(settings.officialMonthlyFee)
  );
  const [appleBillingDay, setAppleBillingDay] = useState(String(settings.appleBillingDay));
  const [collectionDueDay, setCollectionDueDay] = useState(String(settings.collectionDueDay));
  const [icloudSoftCapGb, setIcloudSoftCapGb] = useState(String(settings.icloudSoftCapGb));
  const [organizerName, setOrganizerName] = useState(settings.organizerName);
  const [organizerWhatsapp, setOrganizerWhatsapp] = useState(settings.organizerWhatsapp);
  const [duitNowQrUrl, setDuitNowQrUrl] = useState(settings.duitNowQrUrl || '');
  const [tngQrUrl, setTngQrUrl] = useState(settings.tngQrUrl || '');
  const [houseRulesZh, setHouseRulesZh] = useState(settings.houseRulesZh);
  const [houseRulesEn, setHouseRulesEn] = useState(settings.houseRulesEn);
  const [googleSheetId, setGoogleSheetId] = useState(settings.googleSheetId || '');
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [qrUploading, setQrUploading] = useState<'duitnow' | 'tng' | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);

  const simulatedFee = parseFloat(officialMonthlyFee) || 84.9;
  const simPerSeat = calculatePerSeatMonthlyRate(simulatedFee, settings.totalSlots);
  const simQuarterly = calculatePlanAmount(simulatedFee, 'QUARTERLY', settings.totalSlots);
  const simAnnual = calculatePlanAmount(simulatedFee, 'ANNUAL', settings.totalSlots);

  const uploadQrFile = async (qrType: 'duitnow' | 'tng', file: File) => {
    setQrError(null);
    if (!ALLOWED_TYPES.has(file.type.toLowerCase())) {
      setQrError(
        lang === 'zh'
          ? '仅支持 PNG、JPG、WEBP 格式图片'
          : 'Only PNG, JPG, and WEBP images are supported.'
      );
      return;
    }
    if (file.size > MAX_QR_BYTES) {
      setQrError(
        lang === 'zh' ? '图片大小不能超过 5MB' : 'Image size must be 5MB or less.'
      );
      return;
    }

    setQrUploading(qrType);
    try {
      const formData = new FormData();
      formData.append('type', qrType);
      formData.append('file', file);

      const res = await fetch('/api/settings/qr', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        setQrError(json.error || 'Upload failed');
        return;
      }

      if (qrType === 'tng') {
        setTngQrUrl(json.url);
      } else {
        setDuitNowQrUrl(json.url);
      }
      onSaved();
    } catch {
      setQrError(lang === 'zh' ? '上传失败，请重试' : 'Upload failed, please retry.');
    } finally {
      setQrUploading(null);
    }
  };

  const uploadQrBase64 = async (qrType: 'duitnow' | 'tng', dataUrl: string) => {
    setQrError(null);
    setQrUploading(qrType);
    try {
      const res = await fetch('/api/settings/qr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: qrType, dataUrl }),
      });
      const json = await res.json();
      if (!res.ok) {
        setQrError(json.error || 'Upload failed');
        return;
      }
      if (qrType === 'tng') {
        setTngQrUrl(json.url);
      } else {
        setDuitNowQrUrl(json.url);
      }
      onSaved();
    } catch {
      setQrError(lang === 'zh' ? '上传失败，请重试' : 'Upload failed, please retry.');
    } finally {
      setQrUploading(null);
    }
  };

  const handleQrInputChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    qrType: 'duitnow' | 'tng'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void uploadQrFile(qrType, file);
    }
  };

  const handleQrPaste = (
    e: React.ClipboardEvent<HTMLDivElement>,
    qrType: 'duitnow' | 'tng'
  ) => {
    const items = e.clipboardData?.items;
    if (items) {
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void uploadQrFile(qrType, file);
            return;
          }
        }
      }
    }
    const text = e.clipboardData?.getData('text/plain')?.trim();
    if (text && text.startsWith('data:image/')) {
      e.preventDefault();
      void uploadQrBase64(qrType, text);
    }
  };

  const handleRemoveQr = async (qrType: 'duitnow' | 'tng') => {
    setQrError(null);
    setQrUploading(qrType);
    try {
      const res = await fetch(`/api/settings/qr?type=${qrType}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        if (qrType === 'tng') {
          setTngQrUrl('');
        } else {
          setDuitNowQrUrl('');
        }
        onSaved();
      }
    } finally {
      setQrUploading(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          officialMonthlyFee: simulatedFee,
          appleBillingDay: Number(appleBillingDay) || 24,
          collectionDueDay: Number(collectionDueDay) || 15,
          icloudSoftCapGb: Number(icloudSoftCapGb) || 333,
          organizerName,
          organizerWhatsapp,
          duitNowQrUrl: duitNowQrUrl || null,
          tngQrUrl: tngQrUrl || null,
          houseRulesZh,
          houseRulesEn,
          googleSheetId: googleSheetId || null,
          recalculateFuture: true,
        }),
      });
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  const renderQrCard = (
    qrType: 'duitnow' | 'tng',
    title: string,
    url: string
  ) => {
    const isBusy = qrUploading === qrType;
    return (
      <div
        tabIndex={0}
        onPaste={(e) => handleQrPaste(e, qrType)}
        className="rounded-xl border border-slate-200 p-3 text-center space-y-2.5 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
      >
        <div className="text-xs font-semibold text-slate-700">{title}</div>
        {url ? (
          <img
            src={url}
            alt={title}
            className="mx-auto h-28 w-28 rounded-lg object-contain border border-slate-100 bg-white"
          />
        ) : (
          <div className="mx-auto flex h-28 w-28 flex-col items-center justify-center rounded-lg bg-slate-50 px-2 text-[11px] text-slate-400">
            <Upload className="h-4 w-4 mb-1 text-slate-300" />
            <span>{lang === 'zh' ? '上传或粘贴图片' : 'Upload or Paste'}</span>
          </div>
        )}

        <div className="flex items-center justify-center gap-1.5">
          <label className="inline-flex items-center gap-1 cursor-pointer rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200">
            <Upload className="h-3 w-3" />
            {isBusy
              ? lang === 'zh'
                ? '上传中...'
                : 'Uploading...'
              : url
                ? lang === 'zh'
                  ? '更换'
                  : 'Replace'
                : lang === 'zh'
                  ? '上传图片'
                  : 'Upload'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={isBusy}
              onChange={(e) => handleQrInputChange(e, qrType)}
              className="hidden"
            />
          </label>

          {url && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleRemoveQr(qrType)}
              className="inline-flex items-center gap-1 cursor-pointer rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-100"
            >
              <Trash2 className="h-3 w-3" />
              {lang === 'zh' ? '移除' : 'Remove'}
            </button>
          )}
        </div>
        <div className="text-[10px] text-slate-400">
          {lang === 'zh'
            ? '支持 PNG/JPG/WEBP ≤5MB，或点击框内粘贴'
            : 'PNG/JPG/WEBP ≤5MB · click & paste'}
        </div>
      </div>
    );
  };

  return (
    <form onSubmit={handleSave} className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Dynamic Price Hike Simulator */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-indigo-600" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {lang === 'zh'
                ? '官方涨价模拟器与计费参数'
                : 'Dynamic Price Hike Simulator & Billing Rules'}
            </h3>
            <p className="text-xs text-slate-500">
              {lang === 'zh'
                ? '调整官方月费后，将自动重算未来/待收款车位费率，不影响已确认的历史流水'
                : 'Updating official monthly fee recalculates pending/future cycles without altering historical paid ledger entries'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {lang === 'zh' ? '官方月费 (RM)' : 'Official Monthly Fee (RM)'}
            </label>
            <input
              type="number"
              step="0.10"
              value={officialMonthlyFee}
              onChange={(e) => setOfficialMonthlyFee(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {lang === 'zh' ? 'iCloud 单人上限 (GB)' : 'iCloud Soft Cap (GB)'}
            </label>
            <input
              type="number"
              value={icloudSoftCapGb}
              onChange={(e) => setIcloudSoftCapGb(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {lang === 'zh' ? '成员收款截止日' : 'Member Cutoff Day'}
            </label>
            <input
              type="number"
              min={1}
              max={28}
              value={collectionDueDay}
              onChange={(e) => setCollectionDueDay(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {lang === 'zh' ? '苹果官方扣款日' : 'Apple Billing Day'}
            </label>
            <input
              type="number"
              min={1}
              max={28}
              value={appleBillingDay}
              onChange={(e) => setAppleBillingDay(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono"
            />
          </div>
        </div>

        <div className="rounded-xl bg-indigo-50/70 p-3.5 text-xs text-indigo-950 space-y-1">
          <div className="font-semibold">
            {lang === 'zh' ? '实时费率预览 (6人平摊)：' : 'Live Rate Preview (÷ 6 slots):'}
          </div>
          <div className="flex flex-wrap gap-4 font-mono">
            <span>Monthly: {formatRM(simPerSeat)}</span>
            <span>Quarterly: {formatRM(simQuarterly)}</span>
            <span>Annual: {formatRM(simAnnual)}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {lang === 'zh' ? '车主昵称' : 'Organiser Name'}
            </label>
            <input
              value={organizerName}
              onChange={(e) => setOrganizerName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {lang === 'zh' ? '车主 WhatsApp' : 'Organiser WhatsApp'}
            </label>
            <input
              value={organizerWhatsapp}
              onChange={(e) => setOrganizerWhatsapp(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Google Sheets ID ({lang === 'zh' ? '可选同步' : 'Optional Sync'})
          </label>
          <input
            value={googleSheetId}
            onChange={(e) => setGoogleSheetId(e.target.value)}
            placeholder="1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
          />
        </div>
      </Card>

      {/* QR Code & House Rules */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center gap-2">
          <QrCode className="h-5 w-5 text-emerald-600" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {lang === 'zh'
                ? '收款二维码与群规设置 (用于自助付款页)'
                : 'DuitNow / TNG QR & House Rules'}
            </h3>
            <p className="text-xs text-slate-500">
              {lang === 'zh'
                ? '上传的二维码将直接展示在成员自助付款链接 /pay/[token] 页面'
                : 'Uploaded QR codes appear on each member’s /pay/[token] self-service portal'}
            </p>
          </div>
        </div>

        {qrError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {qrError}
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          {renderQrCard('duitnow', 'DuitNow QR', duitNowQrUrl)}
          {renderQrCard('tng', 'TNG eWallet QR', tngQrUrl)}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            {lang === 'zh' ? '群规 (中文)' : 'House Rules (ZH)'}
          </label>
          <textarea
            rows={3}
            value={houseRulesZh}
            onChange={(e) => setHouseRulesZh(e.target.value)}
            className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-700"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            {lang === 'zh' ? '群规 (English)' : 'House Rules (EN)'}
          </label>
          <textarea
            rows={3}
            value={houseRulesEn}
            onChange={(e) => setHouseRulesEn(e.target.value)}
            className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-700"
          />
        </div>

        <div className="flex justify-end">
          <Button type="submit" disabled={saving}>
            {savedToast ? (
              <>
                <Check className="h-4 w-4" /> {lang === 'zh' ? '已保存并重算' : 'Saved!'}
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />{' '}
                {lang === 'zh' ? '保存设置并应用费率' : 'Save Settings'}
              </>
            )}
          </Button>
        </div>
      </Card>
    </form>
  );
}
