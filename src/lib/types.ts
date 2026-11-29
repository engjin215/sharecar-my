export interface AppSettingsDTO {
  id: number;
  officialMonthlyFee: number;
  totalSlots: number;
  appleBillingDay: number;
  collectionDueDay: number;
  reminderDay1: number;
  reminderDay2: number;
  reminderDay3: number;
  icloudTotalGb: number;
  icloudSoftCapGb: number;
  icloudWarnGb: number;
  duitNowQrUrl?: string | null;
  tngQrUrl?: string | null;
  organizerName: string;
  organizerWhatsapp: string;
  houseRulesZh: string;
  houseRulesEn: string;
  googleSheetId?: string | null;
  googleSyncEnabled: boolean;
  lastCronRunAt?: string | null;
}

export interface MemberSlotDTO {
  id: number;
  slotNumber: number;
  slotToken: string;
  role: 'ORGANISER' | 'MEMBER' | 'OPEN';
  nickname: string;
  appleIdEmail?: string | null;
  whatsapp?: string | null;
  xiaohongshuId?: string | null;
  joinDate?: string | null;
  billingPlan: 'MONTHLY' | 'QUARTERLY' | 'HALF_YEARLY' | 'ANNUAL';
  periodStart?: string | null;
  periodEnd?: string | null;
  nextDueDate?: string | null;
  amountDue: number;
  amountPaid: number;
  paymentStatus: 'ORGANISER' | 'PAID' | 'PENDING' | 'OVERDUE' | 'OPEN';
  paymentMethod?: string | null;
  icloudUsedGb: number;
  remainingIcloudGb: number;
  icloudStatus: 'OK' | 'WARNING' | 'OVERLIMIT';
  notes?: string | null;
}

export interface SlotsResponseDTO {
  isAdmin?: boolean;
  settings: AppSettingsDTO;
  perSeatRate: number;
  activeCycle: string;
  availableCycles: string[];
  slots: MemberSlotDTO[];
  kpis: {
    occupiedSlots: number;
    availableSlots: number;
    totalReceivable: number;
    totalCollected: number;
    totalPending: number;
    totalIcloudUsedGb: number;
  };
}

export interface PaymentTransactionDTO {
  id: number;
  txnCode: string;
  slotId: number;
  memberName: string;
  billingCycle: string;
  billingPlan: string;
  periodStart: string;
  periodEnd: string;
  amount: number;
  paymentMethod: string;
  paymentDate: string;
  referenceNo?: string | null;
  receiptUrl?: string | null;
  ocrExtractedJson?: string | null;
  verificationStatus: 'VERIFIED' | 'PENDING_REVIEW' | 'ANOMALY';
  createdAt: string;
  slot?: {
    slotNumber: number;
    nickname: string;
    role: string;
  };
}
