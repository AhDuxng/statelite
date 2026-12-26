import type { ReactNode } from 'react';
import { ArrowIcon } from '@/components/ui/icons';
import { pageContainer, primaryButton } from '@/components/ui/buttonStyles';
import { Link } from '@/i18n/navigation';
import { StepPicture } from './StepPicture';

export interface GuideStep {
  number: 1 | 2 | 3 | 4;
  title: string;
  text: string;
}

export interface GuideMetric {
  name: string;
  meaning: string;
  better: string;
}

export interface GuideLink {
  href: string;
  label: string;
  text: string;
}

interface GuideViewProps {
  labels: { h1: string; lead: string; cta: string; stepsAria: string; startLabel: string; readH: string; moreH: string };
  steps: GuideStep[];
  metrics: GuideMetric[];
  links: GuideLink[];
  contact: ReactNode;
}

export function GuideView({ labels, steps, metrics, links, contact }: GuideViewProps) {
  return (
    <main className={`${pageContainer} flex animate-fade-up flex-col gap-12 py-10 md:py-14`}>
      <header className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-2">
          <h1 className="title-display m-0 text-[32px] md:text-[40px]">{labels.h1}</h1>
          <p className="m-0 text-[18px] text-text2">{labels.lead}</p>
        </div>
        <Link href="/" className={`${primaryButton} w-full sm:w-auto`}>
          {labels.cta}
        </Link>
      </header>
      <ol aria-label={labels.stepsAria} className="m-0 grid list-none gap-x-6 gap-y-6 p-0 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((step) => (
          <li key={step.number} className="flex items-center gap-4 sm:flex-col sm:items-stretch">
            <StepPicture step={step.number} startLabel={labels.startLabel} />
            <div className="flex min-w-0 flex-col gap-1">
              <h2 className="m-0 text-[18px] font-medium text-deep">
                <span className="num mr-1.5 text-primary-text">{step.number}.</span>
                {step.title}
              </h2>
              <p className="m-0 text-[15px] leading-relaxed text-text2">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="flex flex-col gap-2">
          <h2 className="m-0 text-[22px] font-medium text-deep">{labels.readH}</h2>
          <dl className="m-0">
            {metrics.map((metric) => (
              <div
                key={metric.name}
                className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-0.5 border-b border-line py-3 sm:grid-cols-[170px_1fr_auto]"
              >
                <dt className="text-[16px] font-medium text-ink">{metric.name}</dt>
                <dd className="order-3 col-span-2 m-0 text-[15px] text-text2 sm:order-none sm:col-span-1">{metric.meaning}</dd>
                <dd className="m-0 text-right text-[14px] text-primary-text">{metric.better}</dd>
              </div>
            ))}
          </dl>
        </section>
        <div className="flex flex-col gap-10">
          <section className="flex flex-col gap-2">
            <h2 className="m-0 text-[22px] font-medium text-deep">{labels.moreH}</h2>
            <ul className="m-0 list-none p-0">
              {links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="group flex items-center gap-3 border-b border-line py-3">
                    <span className="min-w-[88px] font-medium">{link.label}</span>
                    <span className="flex-1 text-[15px] text-text2">{link.text}</span>
                    <span className="transition-transform duration-200 group-hover:translate-x-0.5">
                      <ArrowIcon />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          {contact}
        </div>
      </div>
    </main>
  );
}
