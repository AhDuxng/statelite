import { ConsentSheet } from './components/ConsentSheet';
import { UsageWarnDialog } from './components/UsageWarnDialog';
import type { MeasureGate } from './hooks/useMeasureGate';

export function MeasureDialogs({ gate: { consent, warn } }: { gate: MeasureGate }) {
  return (
    <>
      <ConsentSheet
        open={consent.open}
        onOpenChange={consent.setOpen}
        showConsent={consent.showConsent}
        askConnection={consent.askConnection}
        askPurchase={consent.askPurchase}
        connection={consent.connection}
        purchase={consent.purchase}
        estimateMb={consent.estimateMb}
        onConnectionChange={consent.setConnection}
        onPurchaseChange={consent.setPurchase}
        onAgree={consent.agree}
      />
      <UsageWarnDialog open={warn.open} limitGb={warn.limitGb} onCancel={warn.cancel} onContinue={warn.confirm} />
    </>
  );
}
