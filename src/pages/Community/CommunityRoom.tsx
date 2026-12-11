// /app/community/room/:number   the topic's chat alone, shown inside the
//                               public topic page (an iframe on the same host)
// /app/community/topic/:number  where the public page sends somebody who has
//                               to sign in first: back to that page, its chat
//                               open; with ?messageId= to the message itself
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { communityApi } from '../../communityApi';
import { Loading } from '../../components/Loading';
import { secondary } from '../../components/Community/ReviewQueue';
import { env } from '../../config/env';
import { useTranslation } from '../../i18n/useTranslation';
import { apiError } from '../../utils/apiError';
import { clearReturnPath } from '../../utils/returnPath';
import { SingleRoomChat } from '../Chat';

function useJoin(number: string) {
  const [joined, setJoined] = useState<{ room: string; path: string } | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setError('');
    clearReturnPath();
    communityApi
      .joinTopic(Number(number))
      .then((r) => !cancelled && setJoined(r))
      .catch((e) => !cancelled && setError(apiError(e).message));
    return () => {
      cancelled = true;
    };
  }, [number, attempt]);
  return { joined, error, retry: useCallback(() => setAttempt((n) => n + 1), []) };
}

function Failed({ error, retry }: { error: string; retry: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="flex h-full min-h-[240px] flex-col items-center justify-center gap-3 bg-white p-6 text-center text-sm">
      <p className="font-semibold">{t('community.room.failed')}</p>
      <p className="text-gray-600">{error}</p>
      <button type="button" className={secondary} onClick={retry}>{t('community.room.retry')}</button>
    </div>
  );
}

export default function CommunityRoom() {
  const { number = '' } = useParams();
  const { joined, error, retry } = useJoin(number);
  if (error) return <Failed error={error} retry={retry} />;
  if (!joined) return <Loading />;
  return (
    <div className="h-[var(--app-height)] bg-white" data-testid="community-room">
      <SingleRoomChat roomJID={`${joined.room}@${env.VITE_XMPP_SERVICE}`} />
    </div>
  );
}

export function CommunityTopicRedirect() {
  const { number = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { joined, error, retry } = useJoin(number);
  const messageId = params.get('messageId');
  useEffect(() => {
    if (!joined) return;
    if (messageId) navigate(`/app/chat?chatId=${encodeURIComponent(joined.room)}&messageId=${encodeURIComponent(messageId)}`, { replace: true });
    else window.location.replace(`${joined.path}#chat`);
  }, [joined, messageId, navigate]);
  return error ? <Failed error={error} retry={retry} /> : <Loading />;
}
