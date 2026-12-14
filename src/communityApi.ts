// The community module's API (backend modules/community).
import { httpV2 } from './http';

export type HarvestMode = 'off' | 'review' | 'auto';

export interface FeedWeights {
  member: number;
  subject: number;
  recency: number;
  popularity: number;
}

export interface CommunityTheme {
  primary: string;
  accent: string;
  headerBg: string;
  headerInk: string;
  logo: string;
  wordmark: string;
  favicon: string;
  footer: string;
  scheme: 'auto' | 'light' | 'dark';
}

export interface StaffMember {
  id: string;
  name: string;
  email: string;
}

export interface InsightTopic {
  number: number;
  slug: string;
  title: string;
  forum: string;
  asked: number;
  replies: number;
  views: number;
  week: number;
}

export interface InsightPoll {
  number: number;
  slug: string;
  title: string;
  votes: number;
  leading: string;
  open: boolean;
}

export interface CommunityInsights {
  totals: { topics: number; questions: number; replies: number; views: number };
  answered: Record<'team' | 'member' | 'ai' | 'none', number>;
  mostAsked: InsightTopic[];
  unanswered: InsightTopic[];
  active: InsightTopic[];
  // Not from a server older than polls.
  polls?: InsightPoll[];
  perForum: { forum: string; members?: number; topics: number; replies: number; views: number; week: number; unanswered: number }[];
}

export interface WebsiteLink {
  label: string;
  url: string;
}

// What "Check my address" found (backend community/addressCheck.js).
export type AddressFindingCode = 'ok' | 'unreachable' | 'redirected' | 'not_ours' | 'base_missing' | 'cached' | 'noindex' | 'injected' | 'sitemap_missing';

export interface AddressCheck {
  address: string;
  checkedAt: string;
  findings: { code: AddressFindingCode; detail?: string }[];
}

export interface CommunitySettings {
  enabled: boolean;
  title: string;
  intro: string;
  publicChats: HarvestMode;
  assistantChats: HarvestMode;
  sourceRooms: string[];
  answerAgentId: string | null;
  answerDelaySec: number;
  transcriptsIndexed: boolean;
  pagesIndexed: boolean;
  feedWeights: FeedWeights;
  showHarvestAuthors: boolean;
  theme: CommunityTheme;
  teamName: string;
  baseUrl: string;
  hosts?: string[];
  publishAiAnswers?: boolean;
  publishOpenQuestions?: boolean;
  answerOpenQuestions?: boolean;
  // Not from a server older than these.
  googleTagId?: string;
  clarityId?: string;
  siteLink?: WebsiteLink;
  links?: WebsiteLink[];
  url: string | null;
}

export interface CommunityForum {
  number: number;
  slug: string;
  title: string;
  description: string;
  parentNumber: number | null;
  pinnedRoom: string | null;
  teamOnly?: boolean;
  order: number;
  topics: number;
  members?: number;
}

export interface CommunityTopic {
  number: number;
  title: string;
  slug: string;
  forumNumber: number;
  status: 'published' | 'hidden';
  views: number;
  replies: number;
  askedCount: number;
  unanswered: boolean;
  lastActivityAt: string;
}

export interface CommunityCandidate {
  _id: string;
  sourceKind: 'public' | 'assistant' | 'gap';
  kind: 'new' | 'addition';
  targetTopic: number | null;
  target: { number: number; title: string; slug: string } | null;
  forumNumber: number | null;
  title: string;
  question: string;
  answer: string;
  answerBy: 'member' | 'team' | 'ai' | 'none';
  description: string;
  tags: string[];
  askedCount: number;
  removed?: { type: string; value: string }[];
  blockers: string[];
  createdAt: string;
  // What the answering agent already knows about it ('' = not checked), and
  // the knowledge gap it would answer.
  knowledge?: 'new' | 'partly' | 'known' | '';
  gap?: { agentId: string; id: number } | null;
}

export interface CommunityRun {
  _id: string;
  status: 'running' | 'done' | 'failed' | 'paused';
  startedAt: string;
  finishedAt: string | null;
  conversations: number;
  kept: number;
  duplicates: number;
  dropped: number;
  published: number;
  error: string;
}

export interface CommunityChoices {
  rooms: { name: string; title: string }[];
  agents: { id: string; name: string; tagged: boolean }[];
}

export interface CandidateMessage {
  id: string;
  role: 'member' | 'team' | 'ai';
  text: string;
  at: string;
}

export type SurveyKind = 'single' | 'multiple' | 'rating' | 'text';

export interface Survey {
  number: number;
  title: string;
  intro: string;
  anonymous: boolean;
  forumNumber: number | null;
  opensAt: string | null;
  closesAt: string | null;
  path: string;
  questions: { id: string; kind: SurveyKind; text: string; required: boolean; options: { id: string; text: string }[] }[];
  status: 'draft' | 'published' | 'closed';
  state: 'draft' | 'scheduled' | 'open' | 'closed';
  answers: number;
}

export interface SurveyBody {
  title: string;
  intro: string;
  opensAt: string | null;
  closesAt: string | null;
  // Not once it is published.
  anonymous?: boolean;
  forumNumber?: number | null;
  questions?: { kind: SurveyKind; text: string; required: boolean; options: string[] }[];
}

// Shares and the participation are in percent.
export interface SurveyResults {
  answers: number;
  members: number;
  participation: number | null;
  // Too few answers to an anonymous survey: only their number is shown.
  hidden: boolean;
  questions: {
    id: string;
    kind: SurveyKind;
    text: string;
    answered: number;
    options?: { id: string; text: string; count: number; share: number }[];
    average?: number | null;
    values?: { value: number; count: number; share: number }[];
    texts?: { text: string; by?: string }[];
  }[];
}

// This install's API, where a website's proxy sends the community's pages.
export function apiOrigin(): string {
  return new URL(String(httpV2.defaults.baseURL || '/v2'), window.location.origin).origin;
}

type R<T> = { result: T };
const base = (appId: string) => `/apps/${encodeURIComponent(appId)}/community`;
const unwrap = <T>(p: Promise<{ data: R<T> }>): Promise<T> => p.then((r) => r.data.result);

export const communityApi = {
  settings: (appId: string) => unwrap(httpV2.get<R<CommunitySettings>>(`${base(appId)}/settings`)),
  saveSettings: (appId: string, patch: Partial<CommunitySettings>) => unwrap(httpV2.put<R<CommunitySettings>>(`${base(appId)}/settings`, patch)),
  checkAddress: (appId: string) => unwrap(httpV2.post<R<AddressCheck>>(`${base(appId)}/check-address`)),
  choices: (appId: string) => unwrap(httpV2.get<R<CommunityChoices>>(`${base(appId)}/choices`)),
  forums: (appId: string) => unwrap(httpV2.get<R<CommunityForum[]>>(`${base(appId)}/forums`)),
  addForum: (appId: string, body: Partial<CommunityForum>) => unwrap(httpV2.post<R<CommunityForum>>(`${base(appId)}/forums`, body)),
  saveForum: (appId: string, n: number, body: Partial<CommunityForum>) => unwrap(httpV2.patch<R<CommunityForum>>(`${base(appId)}/forums/${n}`, body)),
  deleteForum: (appId: string, n: number) => httpV2.delete(`${base(appId)}/forums/${n}`),
  topics: (appId: string) => unwrap(httpV2.get<R<CommunityTopic[]>>(`${base(appId)}/topics`)),
  saveTopic: (appId: string, n: number, body: Partial<CommunityTopic>) => unwrap(httpV2.patch<R<CommunityTopic>>(`${base(appId)}/topics/${n}`, body)),
  candidates: (appId: string) => unwrap(httpV2.get<R<{ total: number; items: CommunityCandidate[] }>>(`${base(appId)}/candidates`)),
  candidateMessages: (appId: string, id: string) => unwrap(httpV2.get<R<CandidateMessage[]>>(`${base(appId)}/candidates/${id}/conversation`)),
  saveCandidate: (appId: string, id: string, body: Partial<CommunityCandidate>) => unwrap(httpV2.patch<R<CommunityCandidate>>(`${base(appId)}/candidates/${id}`, body)),
  publish: (appId: string, id: string, force: boolean) => unwrap(httpV2.post<R<{ number: number; title: string; url: string }>>(`${base(appId)}/candidates/${id}/publish`, { force })),
  reject: (appId: string, id: string) => httpV2.post(`${base(appId)}/candidates/${id}/reject`),
  merge: (appId: string, id: string, topic: number) => httpV2.post(`${base(appId)}/candidates/${id}/merge`, { topic }),
  run: (appId: string) => httpV2.post(`${base(appId)}/harvest/run`),
  insights: (appId: string) => unwrap(httpV2.get<R<CommunityInsights>>(`${base(appId)}/insights`)),
  staff: (appId: string) => unwrap(httpV2.get<R<StaffMember[]>>(`${base(appId)}/staff`)),
  addStaff: (appId: string, email: string) => unwrap(httpV2.post<R<StaffMember[]>>(`${base(appId)}/staff`, { email })),
  removeStaff: (appId: string, id: string) => unwrap(httpV2.delete<R<StaffMember[]>>(`${base(appId)}/staff/${id}`)),
  surveys: (appId: string) => unwrap(httpV2.get<R<Survey[]>>(`${base(appId)}/surveys`)),
  addSurvey: (appId: string, body: SurveyBody) => unwrap(httpV2.post<R<Survey>>(`${base(appId)}/surveys`, body)),
  saveSurvey: (appId: string, n: number, body: SurveyBody) => unwrap(httpV2.patch<R<Survey>>(`${base(appId)}/surveys/${n}`, body)),
  publishSurvey: (appId: string, n: number) => unwrap(httpV2.post<R<Survey>>(`${base(appId)}/surveys/${n}/publish`)),
  closeSurvey: (appId: string, n: number) => unwrap(httpV2.post<R<Survey>>(`${base(appId)}/surveys/${n}/close`)),
  deleteSurvey: (appId: string, n: number) => httpV2.delete(`${base(appId)}/surveys/${n}`),
  surveyResults: (appId: string, n: number) => unwrap(httpV2.get<R<SurveyResults>>(`${base(appId)}/surveys/${n}/results`)),
  surveyCsv: (appId: string, n: number) => httpV2.get<Blob>(`${base(appId)}/surveys/${n}/results.csv`, { responseType: 'blob' }).then((r) => r.data),
  runs: (appId: string) => unwrap(httpV2.get<R<CommunityRun[]>>(`${base(appId)}/runs`)),

  // Whether the App of this session has a community, and where.
  member: () => unwrap(httpV2.get<R<{ enabled: boolean; url?: string | null }>>('/community/forums')),
};
