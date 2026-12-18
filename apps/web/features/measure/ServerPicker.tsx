'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { ApiNode } from '@statelite/api-client/types';
import { useMarkerMap } from '@/features/map/hooks/useMarkerMap';
import { formatMs } from '@/lib/format';
import { NodeMap } from './components/NodeMap';
import { ServerPickerDialog } from './components/ServerPickerDialog';
import type { SelectionMode } from './hooks/useNodeSelection';

interface ServerPickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nodes: ApiNode[];
  rtts: Record<string, number | null>;
  pinging: boolean;
  selectedId: string | null;
  selectionMode: SelectionMode;
  onChoose: (nodeId: string | null) => void;
}

function NodeMapContainer({ nodes, activeId }: { nodes: ApiNode[]; activeId: string | null }) {
  const t = useTranslations('serverPicker');
  const mapT = useTranslations('map');
  const markers = nodes.flatMap((node) =>
    typeof node.lat === 'number' && typeof node.lon === 'number'
      ? [{ id: node.id, lat: node.lat, lon: node.lon, label: node.name, active: node.id === activeId }]
      : [],
  );
  const mapRef = useMarkerMap(true, markers, { bienDong: mapT('bienDong'), hoangSa: mapT('hoangSa'), truongSa: mapT('truongSa'), vietnam: mapT('vietnam') });
  return <NodeMap mapRef={mapRef} label={t('mapAria')} />;
}

function PickerBody(props: ServerPickerProps) {
  const locale = useLocale();
  const [mode, setMode] = useState<SelectionMode>(props.selectionMode);
  const [draftId, setDraftId] = useState<string | null>(props.selectedId);
  const rttText = (nodeId: string) => {
    const rtt = props.rtts[nodeId];
    if (rtt === undefined && props.pinging) return '...';
    return formatMs(rtt ?? null, locale);
  };
  return (
    <ServerPickerDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      nodes={props.nodes}
      rttText={rttText}
      mode={mode}
      draftId={draftId}
      onModeChange={setMode}
      onDraftChange={(nodeId) => {
        setMode('manual');
        setDraftId(nodeId);
      }}
      onConfirm={() => {
        props.onChoose(mode === 'auto' ? null : draftId);
        props.onOpenChange(false);
      }}
      mapNode={<NodeMapContainer nodes={props.nodes} activeId={draftId} />}
    />
  );
}

export function ServerPicker(props: ServerPickerProps) {
  return props.open ? <PickerBody {...props} /> : null;
}
