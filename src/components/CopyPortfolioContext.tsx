'use client';

import { useEffect, useRef, useState } from 'react';
import { Bot, Check } from 'lucide-react';
import type { MarketData } from '@/lib/market';
import { currentSnapshot, type Portfolio } from '@/lib/portfolio';
import { portfolioContext } from '@/lib/portfolio-context';
import { referenceFor, stockPositions, type History } from '@/lib/stock-simulation';
import { loadPriceHistory } from '@/lib/supabase';

export default function CopyPortfolioContext({ data, market }: { data: Portfolio; market: MarketData }) {
  const [status, setStatus] = useState('');
  const [manualText, setManualText] = useState('');
  const request = useRef<AbortController | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const textArea = useRef<HTMLTextAreaElement>(null);
  const copied = status === 'Contexte copié';

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setStatus(''), 4000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setStatus('Préparation…');
    const symbols = stockPositions(currentSnapshot(data)?.positions ?? []).flatMap(position => {
      const symbol = referenceFor(position);
      return symbol ? [symbol] : [];
    });
    const history: Promise<History | null> = symbols.length
      ? loadPriceHistory(symbols, controller.signal).catch(() => null)
      : Promise.resolve({});
    const markdown = history.then(prices => {
      controller.signal.throwIfAborted();
      return portfolioContext(data, market, prices);
    });
    // Safari exige que write() démarre pendant le clic, avant la lecture des cours.
    try {
      if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new ClipboardItem({
          'text/plain': markdown.then(text => new Blob([text], { type: 'text/plain' })),
        })]);
      } else {
        const text = await markdown;
        if (!navigator.clipboard?.writeText) throw new Error('Presse-papiers indisponible');
        await navigator.clipboard.writeText(text);
      }
      if (!controller.signal.aborted) setStatus('Contexte copié');
    } catch {
      try {
        const text = await markdown;
        if (controller.signal.aborted) return;
        setManualText(text);
        setStatus('');
        dialog.current?.showModal();
      } catch {
        if (!controller.signal.aborted) setStatus('Impossible de préparer le contexte.');
      }
    } finally {
      request.current = null;
    }
  }

  const preparing = status === 'Préparation…';
  const Icon = copied ? Check : Bot;
  return <>
    <button type="button" className="sync-market-button context-copy-button" title="Copier le contexte pour un chatbot IA" disabled={market.loading || preparing} aria-busy={preparing} onClick={() => void copy()}>
      <Icon size={15} className="lime" aria-hidden="true" />
      {preparing ? status : 'Copier le contexte'}
    </button>
    <span className="context-copy-announcement" role="status">{status}</span>
    {status && !preparing && !copied && <span aria-hidden="true">{status}</span>}
    <dialog className="context-copy-dialog panel" ref={dialog} aria-label="Copier le contexte manuellement" onClose={() => setManualText('')}>
      <h2>Copier le contexte manuellement</h2>
      <p>La copie automatique est indisponible. Sélectionne le texte pour le copier.</p>
      <textarea ref={textArea} value={manualText} aria-label="Contexte patrimonial Markdown" readOnly rows={12} />
      <div className="actions">
        <button type="button" className="button secondary" onClick={() => { textArea.current?.focus(); textArea.current?.select(); }}>Tout sélectionner</button>
        <button type="button" className="button" onClick={() => dialog.current?.close()}>Fermer</button>
      </div>
    </dialog>
  </>;
}
