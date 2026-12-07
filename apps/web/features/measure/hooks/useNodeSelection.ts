'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { ApiNode, NodeList } from '@statelite/api-client/types';
import { fetchJson } from '@/lib/apiClient';
import { median } from '../lib/modes';

const pingCount = 5;
const pingBudgetMs = 3000;

async function pingNode(node: ApiNode, deadline: number): Promise<number | null> {
  const samples: number[] = [];
  for (let i = 0; i < pingCount && performance.now() < deadline; i++) {
    const started = performance.now();
    try {
      const remaining = Math.max(200, deadline - started);
      await fetch(`${node.pingUrl}?r=${Math.random().toString(36).slice(2)}`, {
        cache: 'no-store',
        mode: 'cors',
        signal: AbortSignal.timeout(remaining),
      });
      samples.push(performance.now() - started);
    } catch {
      return samples.length > 0 ? median(samples) : null;
    }
  }
  return median(samples);
}

export type SelectionMode = 'auto' | 'manual';

export function useNodeSelection(preferredNodeId: string | null) {
  const nodesQuery = useQuery({
    queryKey: ['nodes'],
    queryFn: () => fetchJson<NodeList>('/v1/nodes'),
    staleTime: 60_000,
  });
  const nodes = nodesQuery.data?.nodes;
  const [rtts, setRtts] = useState<Record<string, number | null>>({});
  const [pinging, setPinging] = useState(false);
  const [manualId, setManualId] = useState<string | null>(preferredNodeId);

  useEffect(() => {
    if (!nodes || nodes.length === 0) return;
    let cancelled = false;
    const deadline = performance.now() + pingBudgetMs;
    setPinging(true);
    void Promise.all(
      nodes
        .filter((node) => node.status !== 'soon')
        .map(async (node) => [node.id, await pingNode(node, deadline)] as const),
    ).then((entries) => {
      if (cancelled) return;
      setRtts(Object.fromEntries(entries));
      setPinging(false);
    });
    return () => {
      cancelled = true;
    };
  }, [nodes]);

  const usable = (nodes ?? []).filter((node) => node.status === 'ready');
  const autoNode =
    usable
      .slice()
      .sort((a, b) => (rtts[a.id] ?? Number.POSITIVE_INFINITY) - (rtts[b.id] ?? Number.POSITIVE_INFINITY))[0] ?? null;
  const manualNode = manualId ? (nodes ?? []).find((node) => node.id === manualId && node.status !== 'soon') ?? null : null;
  const selectedNode = manualNode ?? autoNode;

  return {
    nodes: nodes ?? [],
    loading: nodesQuery.isPending,
    failed: nodesQuery.isError,
    pinging,
    rtts,
    selectedNode,
    selectionMode: (manualNode ? 'manual' : 'auto') as SelectionMode,
    choose: (nodeId: string | null) => setManualId(nodeId),
  };
}
