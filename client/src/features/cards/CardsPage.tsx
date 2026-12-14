import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { PageHeader, Tabs } from '../../components/ui';
import { GenerateTab } from './GenerateTab';
import { HistoryTab } from './HistoryTab';

type TabId = 'generate' | 'history';

export default function CardsPage() {
  const location = useLocation();
  const state = location.state as { studentIds?: string[]; schoolId?: string; tab?: TabId } | null;
  const preselected = state?.studentIds ?? [];
  const [tab, setTab] = useState<TabId>(state?.tab ?? 'generate');

  return (
    <>
      <PageHeader title="Print cards" description="Follow the steps, then download your file." />
      <Tabs<TabId> active={tab} onChange={setTab} tabs={[{ id: 'generate', label: 'New print' }, { id: 'history', label: 'Downloads' }]} />
      {tab === 'generate' ? <GenerateTab initialSelection={preselected} initialSchoolId={state?.schoolId} onQueued={() => setTab('history')} /> : <HistoryTab />}
    </>
  );
}
