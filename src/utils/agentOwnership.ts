import { ModelAgent } from '../models';

// Flow submissions are the owner's private data: the API answers 403 to anyone
// else, so the dashboard must not ask for them (platform templates and public
// catalogue agents are readable, but not owned).
export function isOwnAgent(
  agent: Pick<ModelAgent, 'ownerId' | 'ownerAppId'> | null | undefined,
  userId: string | undefined,
  appIds: string[]
) {
  if (!agent) return false;
  if (userId && String(agent.ownerId) === String(userId)) return true;
  return !!agent.ownerAppId && appIds.includes(String(agent.ownerAppId));
}
