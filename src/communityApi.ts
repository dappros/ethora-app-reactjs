// The community module's API (backend modules/community).
import { httpV2 } from './http';

export type HarvestMode = 'off' | 'review' | 'auto';

export interface FeedWeights {
  member: number;
  subject: number;
  recency: number;
  popularity: number;
}

export interface FeedItem {
  number: number;
  title: string;
  path: string;
  forum: string;
  tags: string[];
  text: string;
  answered: boolean;
  replies: number;
  views: number;
  askedCount: number;
  unanswered: boolean;
  lastActivityAt: string;
  reason: { kind: string; text?: string; count?: number };
}

export interface CommunityFeedResult {
  title: string;
  personal: boolean;
  hasHistory: boolean;
  items: FeedItem[];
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
  url: string | null;
}

export interface CommunityForum {
  number: number;
  slug: string;
  title: string;
  description: string;
  parentNumber: number | null;
  pinnedRoom: string | null;
  order: number;
  topics: number;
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
  sourceKind: 'public' | 'assistant';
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

type R<T> = { result: T };
const base = (appId: string) => `/apps/${encodeURIComponent(appId)}/community`;
const unwrap = <T>(p: Promise<{ data: R<T> }>): Promise<T> => p.then((r) => r.data.result);

export const communityApi = {
  settings: (appId: string) => unwrap(httpV2.get<R<CommunitySettings>>(`${base(appId)}/settings`)),
  saveSettings: (appId: string, patch: Partial<CommunitySettings>) => unwrap(httpV2.put<R<CommunitySettings>>(`${base(appId)}/settings`, patch)),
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
  runs: (appId: string) => unwrap(httpV2.get<R<CommunityRun[]>>(`${base(appId)}/runs`)),

  // Members of the App the session belongs to.
  memberForums: () => unwrap(httpV2.get<R<{ enabled: boolean; title?: string; forums: { number: number; title: string; parentNumber: number | null }[] }>>('/community/forums')),
  feed: () => unwrap(httpV2.get<R<CommunityFeedResult>>('/community/feed')),
  setPersonalFeed: (personal: boolean) => unwrap(httpV2.put<R<{ personal: boolean }>>('/community/feed', { personal })),
  createTopic: (body: { title: string; body: string; forumNumber: number }) => unwrap(httpV2.post<R<{ number: number; path: string; room: string }>>('/community/topics', body)),
  joinTopic: (n: number) => unwrap(httpV2.post<R<{ number: number; title: string; path: string; room: string }>>(`/community/topics/${n}/join`)),
};
