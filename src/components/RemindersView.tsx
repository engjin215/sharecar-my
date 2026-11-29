'use client';

import React, { useEffect, useState } from 'react';
import {
  BellRing,
  MessageCircle,
  Sparkles,
  Copy,
  Check,
  RefreshCw,
} from 'lucide-react';
import { Card, Badge, Button } from './ui/primitives';
import { Lang } from '@/lib/i18n';
import { formatRM } from '@/lib/billing';

interface Candidate {
  slotId: number;
  slotNumber: number;
  nickname: string;
  whatsapp: string | null;
  type: string;
  amountDue: number;
  nextDueDate: string | null;
  icloudUsedGb: number;
  severity: 'info' | 'warning' | 'danger';
  messageZh: string;
  messageEn: string;
  whatsappUrlZh: string | null;
  whatsappUrlEn: string | null;
}

export function RemindersView({
  lang,
  onRefreshGroup,
}: {
  lang: Lang;
  onRefreshGroup: () => void;
}) {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [recruitmentPost, setRecruitmentPost] = useState<{
    occupiedCount: number;
    openCount: number;
    zh: string;
    en: string;
  } | null>(null);
  const [lastCronRunAt, setLastCronRunAt] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [runningCron, setRunningCron] = useState(false);

  const loadReminders = async () => {
    const res = await fetch('/api/reminders');
    const json = await res.json();
    setCandidates(json.candidates || []);
    setRecruitmentPost(json.recruitmentPost || null);
    setLastCronRunAt(json.lastCronRunAt || null);
  };

  useEffect(() => {
    loadReminders();
  }, []);

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleRunCron = async () => {
    setRunningCron(true);
    try {
      await fetch('/api/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'run_cron' }),
      });
      await loadReminders();
      onRefreshGroup();
    } finally {
      setRunningCron(false);
    }
  };

  const handleLogReminder = async (c: Candidate) => {
    await fetch('/api/reminders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'log',
        slotId: c.slotId,
        type: c.type,
        channel: 'WHATSAPP',
        message: lang === 'zh' ? c.messageZh : c.messageEn,
      }),
    });
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Left: Automated Reminder Center */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BellRing className="h-5 w-5 text-amber-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {lang === 'zh'
                  ? '自动催款与 iCloud 容量预警中心'
                  : 'Automated Reminder & iCloud Alert Center'}
              </h3>
              <p className="text-xs text-slate-500">
                {lang === 'zh'
                  ? '每月 12日（提前3天）/ 15日（截止）/ 18日（逾期）自动检测'
                  : 'Daily cron checks 12th (3d before), 15th (due), 18th (overdue) & >300GB'}
              </p>
            </div>
          </div>
          <Button size="sm" variant="outline" onClick={handleRunCron} disabled={runningCron}>
            <RefreshCw className={`h-3.5 w-3.5 ${runningCron ? 'animate-spin' : ''}`} />
            {lang === 'zh' ? '立即巡检' : 'Run Check Now'}
          </Button>
        </div>

        {lastCronRunAt && (
          <div className="text-[11px] text-slate-400">
            Last check: {new Date(lastCronRunAt).toLocaleString()}
          </div>
        )}

        {candidates.length === 0 ? (
          <div className="rounded-xl bg-emerald-50 p-4 text-xs text-emerald-700">
            {lang === 'zh'
              ? '当前所有成员均已付款且 iCloud 容量健康，无需催款！'
              : 'All members are paid up and iCloud usage is healthy!'}
          </div>
        ) : (
          <div className="space-y-3">
            {candidates.map((c, idx) => {
              const msg = lang === 'zh' ? c.messageZh : c.messageEn;
              const waUrl = lang === 'zh' ? c.whatsappUrlZh : c.whatsappUrlEn;
              return (
                <div
                  key={`${c.slotId}-${c.type}-${idx}`}
                  className="rounded-xl border border-slate-200 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-slate-900">
                        #{c.slotNumber} {c.nickname}
                      </span>
                      <Badge
                        variant={
                          c.severity === 'danger'
                            ? 'danger'
                            : c.severity === 'warning'
                              ? 'warning'
                              : 'info'
                        }
                      >
                        {c.type}
                      </Badge>
                    </div>
                    <span className="text-xs font-mono text-slate-600">
                      {c.type.startsWith('ICLOUD')
                        ? `${c.icloudUsedGb} GB`
                        : formatRM(c.amountDue)}
                    </span>
                  </div>

                  <p className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700 leading-relaxed">
                    {msg}
                  </p>

                  <div className="flex items-center justify-end gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => copyText(`rem-${idx}`, msg)}
                    >
                      {copiedKey === `rem-${idx}` ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          {lang === 'zh' ? '已复制' : 'Copied'}
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          {lang === 'zh' ? '复制话术' : 'Copy Text'}
                        </>
                      )}
                    </Button>
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => handleLogReminder(c)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        {lang === 'zh' ? '一键 WhatsApp 发送' : 'Send via WhatsApp'}
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Right: Dynamic Xiaohongshu Recruitment Post Generator */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-rose-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {lang === 'zh'
                  ? '小红书动态招租文案生成器'
                  : 'Xiaohongshu Dynamic Recruitment Post'}
              </h3>
              <p className="text-xs text-slate-500">
                {recruitmentPost
                  ? lang === 'zh'
                    ? `当前车位状态：${recruitmentPost.occupiedCount}=${recruitmentPost.openCount}（自动同步空位数）`
                    : `Current ratio: ${recruitmentPost.occupiedCount}=${recruitmentPost.openCount} (${recruitmentPost.openCount} open)`
                  : ''}
              </p>
            </div>
          </div>

          {recruitmentPost && (
            <Button
              size="sm"
              variant="primary"
              onClick={() =>
                copyText(
                  'xhs-post',
                  lang === 'zh' ? recruitmentPost.zh : recruitmentPost.en
                )
              }
            >
              {copiedKey === 'xhs-post' ? (
                <>
                  <Check className="h-3.5 w-3.5" /> {lang === 'zh' ? '已复制' : 'Copied'}
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> {lang === 'zh' ? '复制招租文案' : 'Copy Post'}
                </>
              )}
            </Button>
          )}
        </div>

        <textarea
          readOnly
          rows={13}
          value={
            recruitmentPost
              ? lang === 'zh'
                ? recruitmentPost.zh
                : recruitmentPost.en
              : ''
          }
          className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 leading-relaxed"
        />
      </Card>
    </div>
  );
}
