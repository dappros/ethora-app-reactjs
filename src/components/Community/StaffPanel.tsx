import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { StaffMember, communityApi } from '../../communityApi';
import { useTranslation } from '../../i18n/useTranslation';
import { apiError } from '../../utils/apiError';
import { field, secondary } from './ReviewQueue';

export function StaffPanel({ appId }: { appId: string }) {
  const { t } = useTranslation();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [email, setEmail] = useState('');

  useEffect(() => {
    communityApi.staff(appId).then(setStaff).catch(() => {});
  }, [appId]);

  const act = async (fn: () => Promise<StaffMember[]>) => {
    try {
      setStaff(await fn());
      setEmail('');
    } catch (e) {
      toast.error(apiError(e).message);
    }
  };

  return (
    <section className="max-w-[760px]">
      <h3 className="mb-1 text-sm font-semibold">{t('community.set.team')}</h3>
      <p className="mb-3 text-sm text-gray-600">{t('community.set.team.hint')}</p>
      <ul className="mb-3 divide-y divide-gray-200">
        {staff.map((m) => (
          <li key={m.id} className="flex items-center gap-3 py-2 text-sm">
            <span className="min-w-0 flex-1 truncate"><b>{m.name}</b> {m.email}</span>
            <button type="button" className={secondary} aria-label={t('community.set.team.remove').replace('{name}', m.name)} onClick={() => act(() => communityApi.removeStaff(appId, m.id))}>×</button>
          </li>
        ))}
      </ul>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void act(() => communityApi.addStaff(appId, email)); }}>
        <input className={field} type="email" required placeholder={t('community.set.team.email')} aria-label={t('community.set.team.email')} value={email} onChange={(e) => setEmail(e.target.value)} />
        <button type="submit" className={secondary}>{t('community.set.team.add')}</button>
      </form>
    </section>
  );
}
