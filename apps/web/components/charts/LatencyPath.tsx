import type { ReactNode } from 'react';
import { Disclosure } from '@/components/ui/Disclosure';
import { DeviceIcon, PopIcon, ServerIcon } from '@/components/ui/icons';

export interface LatencyPathStop {
  label: string;
  sub: string;
}

export interface LatencyPathSegment {
  label: string;
  sub: string;
  value: string;
  share: number;
}

interface LatencyPathProps {
  title: string;
  lead: string;
  stops: [LatencyPathStop, LatencyPathStop, LatencyPathStop];
  segments: [LatencyPathSegment, LatencyPathSegment];
  total: { label: string; value: string };
  unit: string;
  noteLabel: string;
  note: string;
}

const segmentColors = ['bg-primary', 'bg-scale-4'];
const minLayoutShare = 0.25;

const stopPlacement = [
  'md:col-start-1 md:justify-self-start md:justify-items-start md:-ml-5 md:text-left',
  'md:col-start-2 md:justify-self-start md:justify-items-center md:-translate-x-1/2 md:text-center',
  'md:col-start-2 md:justify-self-end md:justify-items-end md:-mr-5 md:text-right',
];

function Stop({ stop, icon, index }: { stop: LatencyPathStop; icon: ReactNode; index: number }) {
  const pop = index === 1;
  return (
    <li
      className={`relative z-10 flex items-center gap-3 md:row-span-2 md:row-start-2 md:grid md:grid-rows-subgrid md:gap-0 ${stopPlacement[index]}`}
    >
      <span
        className={`flex flex-none items-center justify-center rounded-full ring-4 ring-panel md:self-center ${
          pop ? '-ml-1 h-12 w-12 bg-deep text-white md:ml-0' : 'h-10 w-10 border-2 border-primary bg-white text-primary-text'
        }`}
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-col md:pt-2">
        <span className="text-[15px] font-medium text-ink">{stop.label}</span>
        <span className={`whitespace-nowrap text-[13px] ${pop ? 'font-medium text-deep' : 'text-text3'}`}>{stop.sub}</span>
      </span>
    </li>
  );
}

function Segment({ segment, unit, index }: { segment: LatencyPathSegment; unit: string; index: number }) {
  return (
    <li
      className={`flex items-stretch gap-4 md:row-span-2 md:row-start-1 md:grid md:grid-rows-subgrid md:gap-0 ${index === 0 ? 'md:col-start-1' : 'md:col-start-2'}`}
    >
      <span className={`ml-[17px] w-1.5 flex-none rounded-full md:row-start-2 md:ml-0 md:h-2 md:w-full md:self-center ${segmentColors[index]}`} />
      <span className="flex flex-col gap-0.5 py-4 md:row-start-1 md:items-center md:px-3 md:pb-3 md:pt-0 md:text-center">
        <span className="flex items-baseline gap-2">
          <span className="num text-[30px] font-light leading-none text-primary-text">{segment.value}</span>
          <span className="text-[15px] text-text3">{unit}</span>
          <span className="num ml-1 rounded-full bg-white px-2 py-0.5 text-[13px] font-medium text-deep ring-1 ring-line">
            {Math.round(segment.share * 100)}%
          </span>
        </span>
        <span className="mt-1.5 flex items-center gap-2 text-[15px] font-medium text-deep">
          <span aria-hidden="true" className={`h-2.5 w-2.5 flex-none rounded-full ${segmentColors[index]}`} />
          {segment.label}
        </span>
        <span className="text-[13px] text-text3">{segment.sub}</span>
      </span>
    </li>
  );
}

export function LatencyPath({ title, lead, stops, segments, total, unit, noteLabel, note }: LatencyPathProps) {
  const first = Math.min(1 - minLayoutShare, Math.max(minLayoutShare, segments[0].share));
  return (
    <section className="flex flex-col gap-6 rounded-2xl border border-line bg-panel p-5 md:gap-7 md:p-7">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div className="flex max-w-[620px] flex-col gap-1">
          <h2 className="m-0 text-[20px] font-medium text-deep">{title}</h2>
          <p className="m-0 text-[15px] text-text2">{lead}</p>
        </div>
        <p className="m-0 flex flex-col">
          <span className="text-[13px] text-text3">{total.label}</span>
          <span className="flex items-baseline gap-1.5">
            <span className="num text-[28px] font-light leading-tight text-deep">{total.value}</span>
            <span className="text-[15px] text-text3">{unit}</span>
          </span>
        </p>
      </div>
      <ol
        className="m-0 flex list-none flex-col p-0 md:grid md:grid-rows-[auto_48px_auto] md:px-5"
        style={{ gridTemplateColumns: `minmax(0, ${first}fr) minmax(0, ${1 - first}fr)` }}
      >
        <Stop stop={stops[0]} icon={<DeviceIcon />} index={0} />
        <Segment segment={segments[0]} unit={unit} index={0} />
        <Stop stop={stops[1]} icon={<PopIcon />} index={1} />
        <Segment segment={segments[1]} unit={unit} index={1} />
        <Stop stop={stops[2]} icon={<ServerIcon />} index={2} />
      </ol>
      <Disclosure label={noteLabel}>
        <p className="m-0">{note}</p>
      </Disclosure>
    </section>
  );
}
