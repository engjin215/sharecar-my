import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import {
  calculatePerSeatMonthlyRate,
  calculateRemainingIcloudGb,
  formatBillingCycleRange,
  getIcloudStatus,
} from '../src/lib/billing';

export async function buildFamilySite(projectRoot: string = process.cwd()) {
  const prisma = new PrismaClient();
  try {
    const [settings, baseSlots, cycleRows, allSnapshots] = await Promise.all([
      prisma.appSettings.findUnique({ where: { id: 1 } }),
      prisma.memberSlot.findMany({ orderBy: { slotNumber: 'asc' } }),
      prisma.monthlyCycleSnapshot.findMany({
        select: { cycleMonth: true },
        distinct: ['cycleMonth'],
        orderBy: { cycleMonth: 'asc' },
      }),
      prisma.monthlyCycleSnapshot.findMany({
        orderBy: [{ cycleMonth: 'asc' }, { slotNumber: 'asc' }],
      }),
    ]);

    const appSettings = settings ?? {
      officialMonthlyFee: 84.9,
      totalSlots: 6,
      appleBillingDay: 24,
      collectionDueDay: 15,
      icloudTotalGb: 2048,
      icloudSoftCapGb: 333,
      icloudWarnGb: 300,
      duitNowQrUrl: null,
      tngQrUrl: null,
      organizerName: 'Eng Jin',
      organizerWhatsapp: '0177064078',
      houseRulesZh: '',
      houseRulesEn: '',
    };

    const docsDir = path.join(projectRoot, 'docs');
    const docsUploadsDir = path.join(docsDir, 'uploads');
    fs.mkdirSync(docsUploadsDir, { recursive: true });
    fs.writeFileSync(path.join(docsDir, '.nojekyll'), '');

    // Copy QR images from public/uploads into docs/uploads
    const publicUploadsDir = path.join(projectRoot, 'public', 'uploads');
    if (fs.existsSync(publicUploadsDir)) {
      for (const file of fs.readdirSync(publicUploadsDir)) {
        const src = path.join(publicUploadsDir, file);
        if (fs.statSync(src).isFile()) {
          fs.copyFileSync(src, path.join(docsUploadsDir, file));
        }
      }
    }

    // Copy rules PDFs from public/ into docs/
    for (const pdfName of ['rules-zh.pdf', 'rules-en.pdf']) {
      const srcPdf = path.join(projectRoot, 'public', pdfName);
      if (fs.existsSync(srcPdf)) {
        fs.copyFileSync(srcPdf, path.join(docsDir, pdfName));
      }
    }

    const mapQrToRelative = (url?: string | null) => {
      if (!url) return null;
      if (url.startsWith('/uploads/')) {
        return `.${url}`;
      }
      return url;
    };

    const availableCycles =
      cycleRows.length > 0
        ? cycleRows.map((c) => c.cycleMonth)
        : [baseSlots[0]?.periodStart || new Date().toISOString().slice(0, 7)];

    const perSeatRate = calculatePerSeatMonthlyRate(
      appSettings.officialMonthlyFee,
      appSettings.totalSlots
    );

    const cycles: Record<string, unknown> = {};
    for (const cycle of availableCycles) {
      const snaps = allSnapshots.filter((s) => s.cycleMonth === cycle);
      const snapBySlotId = new Map(snaps.map((s) => [s.slotId, s]));

      const slots = baseSlots.map((slot) => {
        const snap = snapBySlotId.get(slot.id);
        const merged = snap ?? slot;
        const periodStart = merged.periodStart || cycle;
        const periodEnd = merged.periodEnd || periodStart;
        return {
          slotNumber: slot.slotNumber,
          role: merged.role,
          nickname: merged.nickname,
          billingPlan: merged.billingPlan,
          periodStart,
          periodEnd,
          periodLabel: merged.role === 'OPEN'
            ? '—'
            : formatBillingCycleRange(periodStart, periodEnd, appSettings.appleBillingDay),
          nextDueDate: merged.nextDueDate,
          amountDue: merged.amountDue,
          amountPaid: merged.amountPaid,
          paymentStatus: merged.paymentStatus,
          icloudUsedGb: merged.icloudUsedGb,
          remainingIcloudGb: calculateRemainingIcloudGb(
            merged.icloudUsedGb,
            appSettings.icloudSoftCapGb
          ),
          icloudStatus: getIcloudStatus(
            merged.icloudUsedGb,
            appSettings.icloudWarnGb,
            appSettings.icloudSoftCapGb
          ),
        };
      });

      const occupiedSlots = slots.filter((s) => s.role !== 'OPEN').length;
      const availableSlots = Math.max(0, appSettings.totalSlots - occupiedSlots);
      const totalReceivable = slots
        .filter((s) => s.role === 'MEMBER')
        .reduce((sum, s) => sum + s.amountDue, 0);
      const totalCollected = slots
        .filter((s) => s.role === 'MEMBER')
        .reduce((sum, s) => sum + s.amountPaid, 0);
      const totalPending = Math.max(
        0,
        Math.round((totalReceivable - totalCollected) * 100) / 100
      );
      const totalIcloudUsedGb =
        Math.round(slots.reduce((sum, s) => sum + s.icloudUsedGb, 0) * 10) / 10;

      cycles[cycle] = {
        slots,
        kpis: {
          occupiedSlots,
          availableSlots,
          totalReceivable: Math.round(totalReceivable * 100) / 100,
          totalCollected: Math.round(totalCollected * 100) / 100,
          totalPending,
          totalIcloudUsedGb,
        },
      };
    }

    const payload = {
      generatedAt: new Date().toISOString(),
      perSeatRate,
      settings: {
        officialMonthlyFee: appSettings.officialMonthlyFee,
        totalSlots: appSettings.totalSlots,
        appleBillingDay: appSettings.appleBillingDay,
        collectionDueDay: appSettings.collectionDueDay,
        icloudTotalGb: appSettings.icloudTotalGb,
        icloudSoftCapGb: appSettings.icloudSoftCapGb,
        duitNowQrUrl: mapQrToRelative(appSettings.duitNowQrUrl),
        tngQrUrl: mapQrToRelative(appSettings.tngQrUrl),
        organizerName: appSettings.organizerName,
        organizerWhatsapp: appSettings.organizerWhatsapp || '0177064078',
        houseRulesZh: appSettings.houseRulesZh,
        houseRulesEn: appSettings.houseRulesEn,
      },
      availableCycles,
      defaultCycle: availableCycles[availableCycles.length - 1],
      cycles,
    };

    fs.writeFileSync(
      path.join(docsDir, 'data.json'),
      JSON.stringify(payload, null, 2),
      'utf8'
    );

    const html = `<!DOCTYPE html>
<html lang="zh">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>EngJin ShareCar MY · Apple One 家庭组看板</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    html.dark body { background-color: #0b1120; color: #f1f5f9; }
    html.dark header, html.dark .bg-white, html.dark .bg-white\\/90 { background-color: #111c2e !important; }
    html.dark .bg-slate-50 { background-color: #0f172a !important; }
    html.dark .bg-slate-100 { background-color: #1e293b !important; }
    html.dark .text-slate-900 { color: #f8fafc !important; }
    html.dark .text-slate-700, html.dark .text-slate-600, html.dark .text-slate-500 { color: #94a3b8 !important; }
    html.dark .border-slate-200, html.dark .border-slate-100 { border-color: #1e293b !important; }
    html.dark .divide-slate-100 > :not(:last-child) { border-color: #1e293b !important; }
    html.dark .bg-sky-50, html.dark .bg-sky-50\\/70 { background-color: rgba(14, 165, 233, 0.14) !important; }
    html.dark .text-sky-950, html.dark .text-sky-900 { color: #bae6fd !important; }
    html.dark .bg-amber-50 { background-color: rgba(245, 158, 11, 0.14) !important; color: #fde68a !important; }
  </style>
</head>
<body class="min-h-screen bg-slate-50 text-slate-900">
  <header class="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur-md">
    <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
      <div class="flex items-center gap-3">
        <div class="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-900 text-white font-bold text-lg"></div>
        <div>
          <h1 id="title" class="text-base font-bold text-slate-900">EngJin ShareCar MY · Apple One 家庭组</h1>
          <p id="subtitle" class="text-xs text-slate-500">当期拼车管理（只读视图）</p>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <span id="readonly-badge" class="rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">成员只读视图</span>
        <button id="theme-btn" class="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">🌙 夜间</button>
        <button id="lang-btn" class="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">English</button>
      </div>
    </div>
  </header>

  <main id="app" class="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
    <div class="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">Loading...</div>
  </main>

  <!-- Payment Modal -->
  <div id="pay-modal" class="fixed inset-0 z-50 hidden items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]">
    <div class="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <h3 id="modal-title" class="text-sm font-bold text-slate-900">扫码付款</h3>
        <button id="modal-close" class="rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 cursor-pointer">✕</button>
      </div>
      <div id="modal-body" class="space-y-3 text-xs"></div>
    </div>
  </div>

  <script>
    const COLORS = ['bg-indigo-500', 'bg-emerald-500', 'bg-amber-500', 'bg-sky-500', 'bg-rose-500', 'bg-violet-500'];
    const I18N = {
      zh: {
        title: 'EngJin ShareCar MY · Apple One 家庭组',
        subtitle: '当期拼车管理（成员只读视图）',
        badge: '成员只读视图',
        toggle: 'English',
        kpiFee: '官方月费 / 单人车费',
        kpiSeats: '车位占用情况',
        kpiCash: '当期已收 / 应收',
        kpiIcloud: 'iCloud+ 2TB 空间',
        pending: '待收',
        open: '空位待招',
        occupied: '已占',
        swipeHint: '点击月份或左右滑动切换账单周期',
        cols: ['车位', '成员', '付款周期', '当前周期', '应收', '实付', '状态', 'iCloud 已用', '付款'],
        plans: { MONTHLY: '月付 (1月)', QUARTERLY: '季付 (3月)', HALF_YEARLY: '半年付 (6月)', ANNUAL: '年付 (12月)' },
        statuses: { ORGANISER: '车主自用', PAID: '已付款', PENDING: '待收款', OVERDUE: '已逾期', OPEN: '空位待招' },
        payBtn: '去付款',
        updated: '最后更新于',
        contactPrefix: '如有任何疑问，请联系车主 WhatsApp：',
        rulesLabel: '查看《马区 Apple One Premier 家庭组拼车规则 (PDF)》',
        rulesHref: './rules-zh.pdf',
        memberGuideTitle: '💡 成员付款指南',
        memberGuideSteps: [
          '点击自己那一行的「去付款」，使用 DuitNow QR 或 TNG eWallet 扫码转账（可备注参考码）。',
          '转账成功后，请将付款截图通过 WhatsApp 发给车主（0177064078）。',
          '车主核对入账并同步后，你的状态将更新为「已付款」。',
        ],
        sendWaBtn: '发送付款截图给车主 (WhatsApp)',
      },
      en: {
        title: 'EngJin ShareCar MY · Apple One Family',
        subtitle: 'Current Group Dashboard (Read-Only)',
        badge: 'Read-Only View',
        toggle: '简体中文',
        kpiFee: 'Official Fee / Per Seat',
        kpiSeats: 'Active Seats',
        kpiCash: 'Collected / Receivable',
        kpiIcloud: 'iCloud+ 2TB Pool',
        pending: 'Pending',
        open: 'Open',
        occupied: 'Occupied',
        swipeHint: 'Click a month or swipe left/right to switch cycles',
        cols: ['Slot', 'Member', 'Plan', 'Period', 'Due', 'Paid', 'Status', 'iCloud Used', 'Pay'],
        plans: { MONTHLY: 'Monthly (1m)', QUARTERLY: 'Quarterly (3m)', HALF_YEARLY: 'Half-Yearly (6m)', ANNUAL: 'Annual (12m)' },
        statuses: { ORGANISER: 'Organiser', PAID: 'Paid', PENDING: 'Pending', OVERDUE: 'Overdue', OPEN: 'Open' },
        payBtn: 'Pay',
        updated: 'Last updated',
        contactPrefix: 'Questions? Contact Organiser via WhatsApp: ',
        rulesLabel: 'View Malaysia Apple One Premier Sharing Rules (PDF)',
        rulesHref: './rules-en.pdf',
        memberGuideTitle: '💡 How to Pay & Update Status',
        memberGuideSteps: [
          'Click "Pay" on your row and scan the DuitNow QR or TNG eWallet QR (include the Ref Code).',
          'After transferring, send your receipt screenshot to the Organiser via WhatsApp (0177064078).',
          'Once verified and synced by the Organiser, your status will update to Paid.',
        ],
        sendWaBtn: 'Send Receipt to Organiser (WhatsApp)',
      }
    };

    let state = { data: null, lang: 'zh', cycle: null, touchX: null };
    const rm = (v) => 'RM ' + Number(v || 0).toFixed(2);

    function statusBadge(st, t) {
      const cls = st === 'ORGANISER' ? 'bg-sky-50 text-sky-700 border-sky-200'
        : st === 'PAID' ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
        : st === 'OVERDUE' ? 'bg-rose-50 text-rose-700 border-rose-200'
        : st === 'PENDING' ? 'bg-amber-50 text-amber-700 border-amber-200'
        : 'bg-white text-slate-500 border-slate-200';
      return '<span class="inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ' + cls + '">' + (t.statuses[st] || st) + '</span>';
    }

    function openPayModal(slot) {
      const s = state.data.settings;
      const t = I18N[state.lang];
      const ref = 'AO-S' + slot.slotNumber + '-' + slot.nickname.replace(/\\s+/g, '').toUpperCase();
      const waPhone = String(s.organizerWhatsapp || '0177064078').replace(/^0/, '60').replace(/[^\\d]/g, '');
      const waMsg = encodeURIComponent(
        state.lang === 'zh'
          ? 'Hi 车主，我是 #' + slot.slotNumber + ' ' + slot.nickname + '，已转账 ' + rm(slot.amountDue) + '（参考码：' + ref + '），附上付款截图！'
          : 'Hi Organiser, I am #' + slot.slotNumber + ' ' + slot.nickname + '. Paid ' + rm(slot.amountDue) + ' (Ref: ' + ref + '), attaching receipt!'
      );
      document.getElementById('modal-title').textContent = '#' + slot.slotNumber + ' ' + slot.nickname + ' · ' + rm(slot.amountDue);
      document.getElementById('modal-body').innerHTML = \`
        <div class="rounded-xl bg-slate-50 p-3 flex justify-between">
          <div><div class="text-slate-500">\${state.lang === 'zh' ? '应付金额' : 'Amount Due'}</div><div class="text-base font-bold font-mono">\${rm(slot.amountDue)}</div></div>
          <div class="text-right"><div class="text-slate-500">\${state.lang === 'zh' ? '参考备注码' : 'Ref Code'}</div><div class="font-mono font-semibold">\${ref}</div></div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div class="rounded-xl border border-slate-200 p-2.5 text-center">
            <div class="font-semibold mb-1.5">DuitNow QR</div>
            \${s.duitNowQrUrl ? '<img src="' + s.duitNowQrUrl + '" class="mx-auto h-36 w-36 object-contain" />' : '<div class="py-10 text-slate-400">No QR</div>'}
          </div>
          <div class="rounded-xl border border-slate-200 p-2.5 text-center">
            <div class="font-semibold mb-1.5">TNG eWallet QR</div>
            \${s.tngQrUrl ? '<img src="' + s.tngQrUrl + '" class="mx-auto h-36 w-36 object-contain" />' : '<div class="py-10 text-slate-400">No QR</div>'}
          </div>
        </div>
        <div class="rounded-xl bg-sky-50 p-3 text-sky-900 space-y-1">
          <div class="font-semibold">\${t.memberGuideTitle}</div>
          <ol class="list-decimal list-inside space-y-0.5">\${t.memberGuideSteps.map(x => '<li>' + x + '</li>').join('')}</ol>
        </div>
        <a href="https://wa.me/\${waPhone}?text=\${waMsg}" target="_blank" rel="noopener noreferrer" class="block w-full rounded-xl bg-emerald-600 py-2.5 text-center font-semibold text-white hover:bg-emerald-700">\${t.sendWaBtn}</a>
        <div class="rounded-xl bg-amber-50 p-3 text-amber-900 whitespace-pre-line">\${state.lang === 'zh' ? s.houseRulesZh : s.houseRulesEn}</div>
      \`;
      const modal = document.getElementById('pay-modal');
      modal.classList.remove('hidden');
      modal.classList.add('flex');
    }

    function render() {
      const { data, lang, cycle } = state;
      if (!data) return;
      const t = I18N[lang];
      document.getElementById('title').textContent = t.title;
      document.getElementById('subtitle').textContent = t.subtitle;
      document.getElementById('readonly-badge').textContent = t.badge;
      document.getElementById('lang-btn').textContent = t.toggle;

      const cData = data.cycles[cycle];
      const s = data.settings;
      const idx = data.availableCycles.indexOf(cycle);

      const segs = cData.slots.filter(x => x.icloudUsedGb > 0).map((x, i) => {
        const pct = Math.min(100, (x.icloudUsedGb / s.icloudTotalGb) * 100);
        return '<div style="width:' + pct + '%" class="' + COLORS[i % COLORS.length] + ' h-full" title="' + x.nickname + ': ' + x.icloudUsedGb + ' GB"></div>';
      }).join('');

      const pills = data.availableCycles.map(c =>
        '<button data-cycle="' + c + '" class="cycle-pill rounded-xl px-3 py-1.5 text-xs font-mono font-semibold cursor-pointer ' +
        (c === cycle ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200') + '">' + c + '</button>'
      ).join('');

      const rows = cData.slots.map(slot => {
        const isOpen = slot.role === 'OPEN';
        return '<tr class="' + (isOpen ? 'bg-slate-50/40 text-slate-400' : 'hover:bg-slate-50/60') + '">' +
          '<td class="px-4 py-3 font-mono text-xs font-semibold">#' + slot.slotNumber + '</td>' +
          '<td class="px-4 py-3"><div class="font-medium text-slate-900">' + slot.nickname + '</div></td>' +
          '<td class="px-4 py-3 text-xs">' + (isOpen ? '—' : (t.plans[slot.billingPlan] || slot.billingPlan)) + '</td>' +
          '<td class="px-4 py-3 text-xs font-mono whitespace-nowrap">' + slot.periodLabel + '</td>' +
          '<td class="px-4 py-3 text-right font-mono text-xs font-semibold">' + (isOpen ? '—' : rm(slot.amountDue)) + '</td>' +
          '<td class="px-4 py-3 text-right font-mono text-xs font-semibold text-emerald-700">' + (isOpen ? '—' : rm(slot.amountPaid)) + '</td>' +
          '<td class="px-4 py-3">' + statusBadge(slot.paymentStatus, t) + '</td>' +
          '<td class="px-4 py-3 text-xs font-mono">' + (isOpen ? '—' : slot.icloudUsedGb + ' GB') + '</td>' +
          '<td class="px-4 py-3 text-right">' + (slot.role === 'MEMBER' ? '<button data-pay="' + slot.slotNumber + '" class="pay-btn rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer">' + t.payBtn + '</button>' : '—') + '</td>' +
        '</tr>';
      }).join('');

      document.getElementById('app').innerHTML = \`
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div class="text-xs font-medium text-slate-500">\${t.kpiFee}</div>
            <div class="mt-2 text-2xl font-bold">\${rm(s.officialMonthlyFee)}</div>
            <div class="mt-1 text-xs font-medium text-emerald-700">\${rm(data.perSeatRate)} / mo</div>
          </div>
          <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div class="text-xs font-medium text-slate-500">\${t.kpiSeats}</div>
            <div class="mt-2 text-2xl font-bold">\${cData.kpis.occupiedSlots} / \${s.totalSlots}</div>
            <div class="mt-1 text-xs text-amber-600">\${cData.kpis.availableSlots} \${t.open}</div>
          </div>
          <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div class="text-xs font-medium text-slate-500">\${t.kpiCash}</div>
            <div class="mt-2 text-2xl font-bold">\${rm(cData.kpis.totalCollected)} <span class="text-xs font-normal text-slate-400">/ \${rm(cData.kpis.totalReceivable)}</span></div>
            <div class="mt-1 text-xs text-slate-600">\${t.pending}: <span class="font-semibold">\${rm(cData.kpis.totalPending)}</span></div>
          </div>
          <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div class="text-xs font-medium text-slate-500">\${t.kpiIcloud}</div>
            <div class="mt-2 text-2xl font-bold">\${cData.kpis.totalIcloudUsedGb} GB <span class="text-xs font-normal text-slate-400">/ \${s.icloudTotalGb} GB</span></div>
            <div class="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">\${segs}</div>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div class="flex items-center gap-2">
            <button id="prev-cycle" \${idx <= 0 ? 'disabled' : ''} class="rounded-lg border border-slate-200 px-2.5 py-1 text-xs disabled:opacity-30 cursor-pointer">‹</button>
            <div class="flex items-center gap-1.5 overflow-x-auto">\${pills}</div>
            <button id="next-cycle" \${idx >= data.availableCycles.length - 1 ? 'disabled' : ''} class="rounded-lg border border-slate-200 px-2.5 py-1 text-xs disabled:opacity-30 cursor-pointer">›</button>
          </div>
          <span class="text-[11px] text-slate-400">\${t.swipeHint}</span>
        </div>

        <div id="roster-card" class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead class="bg-slate-50 text-xs font-semibold text-slate-500">
                <tr>\${t.cols.map((c, i) => '<th class="px-4 py-3 ' + (i === 4 || i === 5 || i === 8 ? 'text-right' : '') + '">' + c + '</th>').join('')}</tr>
              </thead>
              <tbody class="divide-y divide-slate-100">\${rows}</tbody>
            </table>
          </div>
        </div>
        <div class="rounded-2xl border border-sky-200/80 bg-sky-50/70 px-4 py-3 text-xs text-sky-950">
          <div class="font-semibold mb-1">\${t.memberGuideTitle}</div>
          <ol class="list-decimal list-inside space-y-0.5 text-sky-900">\${t.memberGuideSteps.map(x => '<li>' + x + '</li>').join('')}</ol>
        </div>
        <div class="text-center text-[11px] text-slate-400 space-y-1.5">
          <div>\${t.updated}: \${new Date(data.generatedAt).toLocaleString()}</div>
          <div>
            <a href="\${t.rulesHref}" target="_blank" rel="noopener noreferrer" class="font-medium text-indigo-600 hover:underline">📄 \${t.rulesLabel}</a>
          </div>
          <div>\${t.contactPrefix}<a href="https://wa.me/\${String(s.organizerWhatsapp || '0177064078').replace(/^0/, '60').replace(/[^\\d]/g, '')}" target="_blank" rel="noopener noreferrer" class="font-medium text-emerald-600 hover:underline">\${s.organizerWhatsapp || '0177064078'}</a></div>
        </div>
      \`;

      document.querySelectorAll('.cycle-pill').forEach(btn => {
        btn.onclick = () => { state.cycle = btn.dataset.cycle; render(); };
      });
      document.getElementById('prev-cycle').onclick = () => { if (idx > 0) { state.cycle = data.availableCycles[idx - 1]; render(); } };
      document.getElementById('next-cycle').onclick = () => { if (idx < data.availableCycles.length - 1) { state.cycle = data.availableCycles[idx + 1]; render(); } };
      document.querySelectorAll('.pay-btn').forEach(btn => {
        btn.onclick = () => {
          const sn = Number(btn.dataset.pay);
          const slot = cData.slots.find(x => x.slotNumber === sn);
          if (slot) openPayModal(slot);
        };
      });
      const card = document.getElementById('roster-card');
      card.ontouchstart = (e) => { state.touchX = e.touches[0].clientX; };
      card.ontouchend = (e) => {
        if (state.touchX === null) return;
        const delta = e.changedTouches[0].clientX - state.touchX;
        state.touchX = null;
        if (delta > 60 && idx > 0) { state.cycle = data.availableCycles[idx - 1]; render(); }
        else if (delta < -60 && idx < data.availableCycles.length - 1) { state.cycle = data.availableCycles[idx + 1]; render(); }
      };
    }

    document.getElementById('lang-btn').onclick = () => { state.lang = state.lang === 'zh' ? 'en' : 'zh'; render(); };
    const themeBtn = document.getElementById('theme-btn');
    function applyTheme(isDark) {
      document.documentElement.classList.toggle('dark', isDark);
      themeBtn.textContent = isDark ? (state.lang === 'zh' ? '☀️ 日间' : '☀️ Light') : (state.lang === 'zh' ? '🌙 夜间' : '🌙 Dark');
    }
    applyTheme(localStorage.getItem('sharecar-theme') === 'dark');
    themeBtn.onclick = () => {
      const next = !document.documentElement.classList.contains('dark');
      localStorage.setItem('sharecar-theme', next ? 'dark' : 'light');
      applyTheme(next);
    };
    document.getElementById('modal-close').onclick = () => { document.getElementById('pay-modal').classList.add('hidden'); };
    document.getElementById('pay-modal').onclick = (e) => { if (e.target.id === 'pay-modal') e.target.classList.add('hidden'); };

    fetch('./data.json?t=' + Date.now()).then(r => r.json()).then(d => {
      state.data = d;
      state.cycle = d.defaultCycle;
      render();
    });
  </script>
</body>
</html>`;

    fs.writeFileSync(path.join(docsDir, 'index.html'), html, 'utf8');
    return { docsDir, availableCycles, defaultCycle: payload.defaultCycle };
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  buildFamilySite()
    .then((res) => console.log('Built static family site in docs/:', res))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
