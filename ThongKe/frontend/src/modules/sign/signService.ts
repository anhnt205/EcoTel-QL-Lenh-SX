import api from "@/config/api.config";

/** Trình ký báo cáo — máy chủ: ReportSignController (`/report-signs`). */
const BASE = "/report-signs";
const unwrap = <T,>(res: { data?: { data?: T } }): T => res.data?.data as T;

export type SignStatus = "PENDING" | "SIGNED" | "REJECTED" | "CANCELLED";

export interface Person {
  id: number;
  name: string;
  position: string | null;
  department: string | null;
}

export interface SignTask {
  ord: number;
  title: string | null;
  name: string;
  position: string | null;
  status: SignStatus;
  actedAt: string | null;
  note: string | null;
  mine: boolean;
}

export interface SignRequest {
  id: number;
  title: string;
  status: SignStatus;
  createdByName: string | null;
  createdAt: string;
  completedAt: string | null;
  createdByMe: boolean;
  /** ký theo thứ tự */
  sequential: boolean;
  /** tới lượt tôi ký */
  myTurn: boolean;
  tasks: SignTask[];
}

export interface SignDetail {
  info: SignRequest;
  html: string;
  signatures: Record<string, string>;
}

export const signService = {
  people: async (keyword: string) => unwrap<Person[]>(await api.get(`${BASE}/people`, { params: { keyword } })),
  create: async (body: { title: string; html: string; signers: { userId: number; title: string }[]; sequential: boolean }) => unwrap<SignRequest>(await api.post(BASE, body)),
  inbox: async () => unwrap<SignRequest[]>(await api.get(`${BASE}/inbox`)),
  sent: async () => unwrap<SignRequest[]>(await api.get(`${BASE}/sent`)),
  detail: async (id: number) => unwrap<SignDetail>(await api.get(`${BASE}/${id}`)),
  sign: async (id: number) => unwrap<SignRequest>(await api.post(`${BASE}/${id}/sign`)),
  reject: async (id: number, note: string) => unwrap<SignRequest>(await api.post(`${BASE}/${id}/reject`, { note })),
  cancel: async (id: number) => unwrap<SignRequest>(await api.post(`${BASE}/${id}/cancel`)),
  mySignature: async () => unwrap<{ image: string | null }>(await api.get(`${BASE}/signatures/me`)),
};
