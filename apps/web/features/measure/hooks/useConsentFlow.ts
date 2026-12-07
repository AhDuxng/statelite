'use client';

import { useState } from 'react';
import type { SessionContext } from '@statelite/api-client/types';
import { readStorage, storageKeys, writeStorage } from '@/lib/storage';
import { consentVersion } from '../lib/modes';

type ConnectionType = NonNullable<SessionContext['connectionType']>;
export type Purchase = NonNullable<SessionContext['purchaseChannel']>;

interface NetworkInformationLike {
  type?: string;
}

function detectConnection(): ConnectionType | null {
  const connection = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  const type = connection?.type;
  if (type === 'wifi' || type === 'ethernet' || type === 'cellular') return type;
  return null;
}

export interface ConsentAnswers {
  connectionType: ConnectionType;
  purchaseChannel: Purchase | null;
}

export function useConsentFlow() {
  const [open, setOpen] = useState(false);
  const [showConsent, setShowConsent] = useState(false);
  const [askConnection, setAskConnection] = useState(false);
  const [askPurchase, setAskPurchase] = useState(false);
  const [connection, setConnection] = useState<'wifi' | 'ethernet' | null>(null);
  const [purchase, setPurchase] = useState<Purchase | null>(null);
  const [estimateMb, setEstimateMb] = useState<number | null>(null);
  const [pending, setPending] = useState<((answers: ConsentAnswers) => void) | null>(null);

  const begin = (onReady: (answers: ConsentAnswers) => void) => {
    const detected = detectConnection();
    const needsConsent = readStorage(storageKeys.consentVersion) !== consentVersion;
    const needsPurchase = readStorage(storageKeys.purchaseChannel) === null;
    if (!needsConsent && detected && !needsPurchase) {
      onReady({ connectionType: detected, purchaseChannel: null });
      return;
    }
    const cached = Number(readStorage(storageKeys.lastEstimateMb));
    setEstimateMb(Number.isFinite(cached) && cached > 0 ? cached : null);
    setShowConsent(needsConsent);
    setAskConnection(!detected);
    setAskPurchase(needsPurchase);
    setConnection(null);
    setPurchase(null);
    setPending(() => (answers: ConsentAnswers) => onReady({ ...answers, connectionType: detected ?? answers.connectionType }));
    setOpen(true);
  };

  const agree = () => {
    writeStorage(storageKeys.consentVersion, consentVersion);
    if (askPurchase) writeStorage(storageKeys.purchaseChannel, purchase ?? 'skip');
    setOpen(false);
    pending?.({
      connectionType: connection ?? 'unknown',
      purchaseChannel: askPurchase ? purchase ?? 'skip' : null,
    });
    setPending(null);
  };

  return {
    open,
    setOpen,
    showConsent,
    askConnection,
    askPurchase,
    connection,
    purchase,
    estimateMb,
    setConnection,
    setPurchase,
    begin,
    agree,
  };
}
