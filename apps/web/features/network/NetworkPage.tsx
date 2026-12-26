import { getTranslations } from 'next-intl/server';
import type { Network, NetworkChange } from '@statelite/api-client/types';
import { formatDate, formatDateTime, formatNumber } from '@/lib/format';
import { popCity } from '@/lib/latencyPath';
import { serverGet } from '@/lib/serverApi';
import { NetworkView, type ChangeDayGroup, type ChangeItem } from './components/NetworkView';
import { groupByDay, groupByPlace, placeLabel, splitRecent, summarizeNetwork, type ChangeDay } from './lib/networkView';

const recentChangeCount = 8;

export async function loadNetwork(): Promise<Network | null> {
  return (await serverGet<Network>('/v1/network')).data;
}

export async function NetworkPage({ network, locale }: { network: Network; locale: string }) {
  const t = await getTranslations('network');
  const pathT = await getTranslations('latencyPath');
  const common = await getTranslations('common');
  const dash = common('dash');
  const summary = summarizeNetwork(network.prefixes);
  const popLabel = (pop: string | null | undefined) => {
    if (!pop) return dash;
    const city = popCity(pop);
    return city ? `${pop} (${pathT(`popCities.${city}`)})` : pop;
  };
  const where = (city: string | null | undefined, region: string | null | undefined, pop: string | null | undefined) => {
    const parts = [placeLabel(city, region), pop ? t('wherePop', { pop: popLabel(pop) }) : null].filter(Boolean);
    return parts.length > 0 ? parts.join(' - ') : t('whereUnknown');
  };
  const detail = (change: NetworkChange) =>
    change.kind === 'changed'
      ? t('changedDetail', {
          from: where(change.prevCity, change.prevRegion, change.prevPop),
          to: where(change.city, change.region, change.pop),
        })
      : where(change.city, change.region, change.pop);
  const kindLabel: Record<ChangeItem['kind'], string> = { added: t('kindAdded'), removed: t('kindRemoved'), changed: t('kindChanged') };
  const tracked = network.trackedSince ? formatDate(network.trackedSince, locale) : null;
  const meta = [
    network.snapshotAt ? t('updated', { time: formatDateTime(network.snapshotAt, locale) }) : null,
    tracked ? t('trackedSince', { date: tracked }) : null,
  ]
    .filter(Boolean)
    .join(' - ');
  const { recent, older } = splitRecent(groupByDay(network.changes, (iso) => formatDate(iso, locale)), recentChangeCount);
  const olderCount = older.reduce((sum, day) => sum + day.changes.length, 0);
  const dayGroup = (group: ChangeDay): ChangeDayGroup => ({
    day: group.day,
    items: group.changes.map((change) => ({
      key: `${change.observedAt}-${change.kind}-${change.prefix}`,
      kind: change.kind,
      kindLabel: kindLabel[change.kind],
      prefix: change.prefix,
      detail: detail(change),
    })),
  });
  return (
    <NetworkView
      labels={{
        title: t('h1'),
        lead: t('lead'),
        meta,
        statsAria: t('statsAria'),
        changesTitle: t('changesH'),
        changesEmpty: tracked ? t('changesEmpty', { date: tracked }) : t('changesEmptyNoDate'),
        changesOlder: t('changesOlder', { count: olderCount }),
        prefixesTitle: t('prefixesH'),
        prefixesEmpty: t('prefixesEmpty'),
        prefixesHint: tracked ? t('prefixesHint', { date: tracked }) : null,
        note: t('note'),
      }}
      stats={[
        { label: t('statV4'), value: formatNumber(summary.ipv4, locale, 0) },
        { label: t('statV6'), value: formatNumber(summary.ipv6, locale, 0) },
        { label: t('statPops'), value: summary.pops.length > 0 ? summary.pops.join(', ') : dash },
        { label: t('statPlaces'), value: formatNumber(summary.places, locale, 0) },
      ]}
      recentChanges={recent.map(dayGroup)}
      olderChanges={older.map(dayGroup)}
      places={groupByPlace(network.prefixes).map((group) => ({
        place: group.place ?? t('whereUnknown'),
        count: t('prefixCount', { count: group.prefixes.length }),
        pop: group.pops.length > 0 ? group.pops.map(popLabel).join(', ') : null,
        prefixes: group.prefixes.map((prefix) => ({
          prefix: prefix.prefix,
          since: prefix.firstSeen && !prefix.baseline ? t('since', { date: formatDate(prefix.firstSeen, locale) }) : null,
        })),
      }))}
    />
  );
}
