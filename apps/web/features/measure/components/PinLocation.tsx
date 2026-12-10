import type { RefObject } from 'react';
import type { ProvinceOption } from '../lib/provinceOptions';

export interface PinLabels {
  h1: string;
  back: string;
  why: string;
  coords: string;
  place: string;
  confirm: string;
  gps: string;
  mapAria: string;
  zoomHint: string;
  provinceOnly: string;
  provincePlaceholder: string;
  provinceConfirm: string;
  provinceNote: string;
}

interface PinLocationProps {
  labels: PinLabels;
  mapRef: RefObject<HTMLDivElement | null>;
  coordsText: string;
  placeText: string | null;
  warning: string | null;
  zoomedEnough: boolean;
  provinceOptions: ProvinceOption[];
  chosenProvince: string;
  onChooseProvince: (code: string) => void;
  onConfirmProvince: () => void;
  onConfirm: () => void;
  onRetryGps: () => void;
  onSkip: () => void;
}

export function PinLocation({
  labels,
  mapRef,
  coordsText,
  placeText,
  warning,
  zoomedEnough,
  provinceOptions,
  chosenProvince,
  onChooseProvince,
  onConfirmProvince,
  onConfirm,
  onRetryGps,
  onSkip,
}: PinLocationProps) {
  return (
    <div className="fixed inset-0 z-40 animate-fade-in bg-sea" role="dialog" aria-modal="true" aria-labelledby="pinTitle">
      <div className="absolute inset-0">
        <div ref={mapRef} className="h-full w-full" role="application" aria-label={labels.mapAria} />
      </div>
      <header className="absolute left-3 right-3 top-3 flex h-14 items-center gap-1 rounded-xl bg-white px-2 shadow-[0_6px_18px_-8px_rgba(11,20,24,0.3)]">
        <h1 id="pinTitle" className="m-0 flex-1 pl-2 font-display text-[20px] font-medium uppercase tracking-[0.02em] text-primary-text">
          {labels.h1}
        </h1>
        <button type="button" onClick={onSkip} className="h-11 rounded-lg border-0 bg-white/80 px-3 text-primary-text hover:bg-white hover:text-deep">
          {labels.back}
        </button>
      </header>
      <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 -ml-[75px] -mt-[75px] h-[150px] w-[150px] rounded-full border-[1.5px] border-dashed border-primary-text bg-[rgba(57,172,182,0.16)]" />
      <svg aria-hidden="true" width="36" height="48" viewBox="0 0 36 48" className="pointer-events-none absolute left-1/2 top-1/2 -ml-[18px] -mt-[46px]">
        <path d="M18 46s16-15.5 16-28A16 16 0 002 18c0 12.5 16 28 16 28z" fill="#155E65" />
        <circle cx="18" cy="18" r="6" fill="#39ACB6" />
      </svg>
      <section className="absolute inset-x-0 bottom-0 mx-auto flex max-w-[520px] animate-sheet-in flex-col gap-3.5 rounded-t-[20px] bg-white px-6 pb-6 pt-5 shadow-[0_-10px_28px_-12px_rgba(11,20,24,0.35)]">
        <p className="m-0 text-[15px] text-text2">{labels.why}</p>
        {!zoomedEnough ? <p className="m-0 text-[13px] text-muted">{labels.zoomHint}</p> : null}
        <div className="flex justify-between gap-3 rounded-[10px] bg-panel px-3.5 py-3 text-[14px]">
          <span className="text-muted">{labels.coords}</span>
          <span className="num text-primary-text">{coordsText}</span>
        </div>
        {placeText !== null ? (
          <div className="flex justify-between gap-3 rounded-[10px] bg-panel px-3.5 py-3 text-[14px]">
            <span className="text-muted">{labels.place}</span>
            <span className="text-right text-primary-text">{placeText}</span>
          </div>
        ) : null}
        {warning ? (
          <p className="m-0 text-[13px] text-danger" role="status">
            {warning}
          </p>
        ) : null}
        <button type="button" onClick={onConfirm} className="h-[52px] rounded-[10px] border-0 bg-primary text-[17px] font-medium text-ink hover:bg-primary-hover active:scale-[0.98] disabled:opacity-50">
          {labels.confirm}
        </button>
        <button type="button" onClick={onRetryGps} className="h-11 rounded-[10px] border border-primary bg-white text-primary-text hover:bg-select hover:text-deep">
          {labels.gps}
        </button>
        {provinceOptions.length > 0 ? (
          <div className="flex flex-col gap-2 border-t border-line-soft pt-3.5">
            <label htmlFor="pinProvince" className="text-[14px] text-text2">
              {labels.provinceOnly}
            </label>
            <div className="flex gap-2">
              <select
                id="pinProvince"
                value={chosenProvince}
                onChange={(event) => onChooseProvince(event.target.value)}
                className="h-11 min-w-0 flex-1 rounded-[10px] border border-line bg-white px-3 text-[15px] text-ink"
              >
                <option value="">{labels.provincePlaceholder}</option>
                {provinceOptions.map((option) => (
                  <option key={option.code} value={option.code}>
                    {option.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={onConfirmProvince}
                disabled={!chosenProvince}
                className="h-11 shrink-0 rounded-[10px] border border-primary bg-white px-4 text-primary-text hover:bg-select hover:text-deep disabled:opacity-50"
              >
                {labels.provinceConfirm}
              </button>
            </div>
            <p className="m-0 text-[13px] text-muted">{labels.provinceNote}</p>
          </div>
        ) : null}
      </section>
    </div>
  );
}
