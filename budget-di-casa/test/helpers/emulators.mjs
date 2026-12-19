/* Aiuti per i test con l'Emulator Suite (mai il progetto reale).
   Progetto fittizio "demo-…": firebase-tools e gli SDK non possono raggiungere risorse vere. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const PROJECT_ID = 'demo-budget-di-casa';
export const FIRESTORE = 'http://127.0.0.1:8080';
export const AUTH = 'http://127.0.0.1:9099';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Utenti di prova (solo emulatore): uid e email finti, password casuale a ogni esecuzione. */
export function testUsers() {
  const pw = () => 'pw-' + randomUUID();
  return {
    ale: { uid: 'test-uid-ale', email: 'alessandro@example.test', password: pw() },
    giu: { uid: 'test-uid-giu', email: 'giulia@example.test', password: pw() },
    intruder: { uid: 'test-uid-intruder', email: 'estraneo@example.test', password: pw() }
  };
}

/** Il file firestore.rules del repository con i segnaposto sostituiti dagli uid di prova. */
export async function rulesWith(uidAle, uidGiu) {
  const src = await fs.readFile(path.join(root, 'firestore.rules'), 'utf8');
  if (!src.includes("'UID_ALESSANDRO'") || !src.includes("'UID_GIULIA'")) throw new Error('firestore.rules: segnaposto mancanti');
  return src.replaceAll("'UID_ALESSANDRO'", JSON.stringify(uidAle).replaceAll('"', "'")).replaceAll("'UID_GIULIA'", JSON.stringify(uidGiu).replaceAll('"', "'"));
}

export async function waitForEmulators(timeoutMs) {
  const end = Date.now() + (timeoutMs || 30000);
  for (;;) {
    try {
      const [a, b] = await Promise.all([fetch(FIRESTORE + '/'), fetch(AUTH + '/')]);
      if (a.ok && b.ok) return;
    } catch (e) { /* non ancora pronti */ }
    if (Date.now() > end) throw new Error('Emulatori Firebase non raggiungibili su 8080/9099');
    await new Promise(r => setTimeout(r, 500));
  }
}

export async function loadRules(rules) {
  const res = await fetch(FIRESTORE + '/emulator/v1/projects/' + PROJECT_ID + ':securityRules', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: rules }] } })
  });
  if (!res.ok) throw new Error('Caricamento regole fallito: ' + res.status + ' ' + await res.text());
}

export async function clearFirestore() {
  const res = await fetch(FIRESTORE + '/emulator/v1/projects/' + PROJECT_ID + '/databases/(default)/documents', { method: 'DELETE' });
  if (!res.ok) throw new Error('Pulizia Firestore fallita: ' + res.status);
}

export async function clearAuth() {
  const res = await fetch(AUTH + '/emulator/v1/projects/' + PROJECT_ID + '/accounts', { method: 'DELETE' });
  if (!res.ok) throw new Error('Pulizia Auth fallita: ' + res.status);
}

export async function createUser(u) {
  const res = await fetch(AUTH + '/identitytoolkit.googleapis.com/v1/projects/' + PROJECT_ID + '/accounts', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({ localId: u.uid, email: u.email, password: u.password })
  });
  if (!res.ok) throw new Error('Creazione utente fallita: ' + res.status + ' ' + await res.text());
}

/** Scrive un documento direttamente (senza regole), per preparare scenari particolari. */
export async function adminSet(collection, id, fields) {
  const toValue = v => {
    if (v === null) return { nullValue: null };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (Number.isInteger(v)) return { integerValue: String(v) };
    if (typeof v === 'number') return { doubleValue: v };
    if (typeof v === 'string') return { stringValue: v };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
    return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
  };
  const url = FIRESTORE + '/v1/projects/' + PROJECT_ID + '/databases/(default)/documents/' + collection + '/' + encodeURIComponent(id);
  const res = await fetch(url, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, toValue(v)])) })
  });
  if (!res.ok) throw new Error('Scrittura admin fallita: ' + res.status + ' ' + await res.text());
}

/** Legge tutti i documenti di una collezione (senza regole). */
export async function adminList(collection) {
  const res = await fetch(FIRESTORE + '/v1/projects/' + PROJECT_ID + '/databases/(default)/documents/' + collection + '?pageSize=300', { headers: { Authorization: 'Bearer owner' } });
  if (!res.ok) throw new Error('Lettura admin fallita: ' + res.status);
  const j = await res.json();
  const fromValue = v => {
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return v.doubleValue;
    if ('booleanValue' in v) return v.booleanValue;
    if ('nullValue' in v) return null;
    if ('timestampValue' in v) return v.timestampValue;
    if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromValue(x)]));
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
    return null;
  };
  return (j.documents || []).map(d => ({ id: d.name.split('/').pop(), data: Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, fromValue(v)])) }));
}

/** Elimina un documento direttamente (senza regole), per preparare scenari particolari. */
export async function adminDelete(collection, id) {
  const url = FIRESTORE + '/v1/projects/' + PROJECT_ID + '/databases/(default)/documents/' + collection + '/' + encodeURIComponent(id);
  const res = await fetch(url, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  if (!res.ok) throw new Error('Eliminazione admin fallita: ' + res.status + ' ' + await res.text());
}
