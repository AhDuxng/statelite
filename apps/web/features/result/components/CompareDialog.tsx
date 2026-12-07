import type { ReactNode } from 'react';
import { Dialog } from '@/components/ui/Dialog';
import { Segmented } from '@/components/ui/Segmented';

export type CompareMetric = 'dl' | 'ul' | 'rtt';
export type CompareScope = 'province' | 'vn';

interface CompareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  labels: {
    title: string;
    close: string;
    metricAria: string;
    scopeAria: string;
    tabDl: string;
    tabUl: string;
    tabRtt: string;
    scopeProvince: string;
    scopeNation: string;
    note: string;
  };
  metric: CompareMetric;
  scope: CompareScope;
  onMetricChange: (metric: CompareMetric) => void;
  onScopeChange: (scope: CompareScope) => void;
  basis: string | null;
  fallback: string | null;
  record: string | null;
  statusText: string | null;
  bars: ReactNode;
}

export function CompareDialog(props: CompareDialogProps) {
  const { labels } = props;
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange} title={labels.title} closeLabel={labels.close} maxWidth={640}>
      <div className="flex flex-col gap-5 overflow-y-auto px-6 py-5">
        <div className="flex flex-wrap gap-3">
          <Segmented
            label={labels.metricAria}
            value={props.metric}
            onChange={props.onMetricChange}
            options={[
              { value: 'dl', label: labels.tabDl },
              { value: 'ul', label: labels.tabUl },
              { value: 'rtt', label: labels.tabRtt },
            ]}
          />
          <Segmented
            label={labels.scopeAria}
            value={props.scope}
            onChange={props.onScopeChange}
            size="sm"
            options={[
              { value: 'province', label: labels.scopeProvince },
              { value: 'vn', label: labels.scopeNation },
            ]}
          />
        </div>
        {props.basis ? <p className="m-0 text-[14px] text-text3">{props.basis}</p> : null}
        {props.fallback ? <p className="m-0 text-[14px] text-text2">{props.fallback}</p> : null}
        {props.statusText ? <p className="m-0 text-[15px] text-muted">{props.statusText}</p> : props.bars}
        {props.record ? <p className="m-0 rounded-lg bg-panel px-4 py-3 text-[14px] text-text2">{props.record}</p> : null}
        <p className="m-0 text-[13px] text-muted">{labels.note}</p>
      </div>
    </Dialog>
  );
}
