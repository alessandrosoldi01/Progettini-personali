/* Scritture in blocco: Firestore accetta al massimo 500 operazioni per batch. Funzione pura. */

/**
 * Divide gli elementi in gruppi da scrivere ciascuno in un batch: ogni gruppo lascia posto per
 * l'eventuale aggiornamento di settings/ledger (movimenti più vecchi della finestra in diretta).
 * needsBump(gruppo) -> true se quel batch deve aggiornare anche il ledger.
 */
export function planBatches(items, needsBump, max) {
  const size = Math.max(1, (max || 500) - 1);
  const out = [];
  for (let i = 0; i < items.length; i += size) {
    const chunk = items.slice(i, i + size);
    out.push({ items: chunk, bump: !!(needsBump && needsBump(chunk)) });
  }
  return out;
}
