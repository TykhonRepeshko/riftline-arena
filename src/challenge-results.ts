import { readChallengeHistory } from "./challenges.ts";
import type { ChallengeAttempt, ChallengeHistory, ChallengeId } from "./challenges.ts";

const number = new Intl.NumberFormat("en");
const sessionHistory = new Map<ChallengeId, ChallengeHistory>();
const historyKey = (id: ChallengeId) => `riftline-arena.${id}.v1`;

export function loadChallengeHistory(id: ChallengeId): ChallengeHistory {
  const pending = sessionHistory.get(id);
  if (pending) return pending;
  try {
    return readChallengeHistory(localStorage.getItem(historyKey(id)));
  } catch {
    return readChallengeHistory(null);
  }
}

export function saveChallengeAttempt(id: ChallengeId, latest: ChallengeAttempt): ChallengeHistory {
  const history = { latest, previous: loadChallengeHistory(id).latest };
  try {
    localStorage.setItem(historyKey(id), JSON.stringify(history));
    sessionHistory.delete(id);
  } catch {
    sessionHistory.set(id, history);
  }
  return history;
}

export function renderChallengeComparison(table: HTMLTableElement, history: ChallengeHistory, latestLabel: string): void {
  table.hidden = history.latest === null;
  if (!history.latest) return;
  const rows = [
    ["Result", (attempt: ChallengeAttempt) => attempt.cleared ? "Cleared" : "Failed"],
    ["Charge spent", (attempt: ChallengeAttempt) => number.format(attempt.chargeSpent)],
    ["Left sentry", (attempt: ChallengeAttempt) => `${number.format(attempt.leftHp)} HP`],
    ["Right sentry", (attempt: ChallengeAttempt) => `${number.format(attempt.rightHp)} HP`],
  ] as const;
  const head = table.createTHead();
  head.replaceChildren();
  const header = head.insertRow();
  for (const label of ["Stat", latestLabel, "Previous attempt"]) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = label;
    header.append(cell);
  }
  const body = table.tBodies[0] ?? table.createTBody();
  body.replaceChildren();
  for (const [label, value] of rows) {
    const row = body.insertRow();
    const name = document.createElement("th");
    name.scope = "row";
    name.textContent = label;
    row.append(name);
    row.insertCell().textContent = value(history.latest);
    row.insertCell().textContent = history.previous ? value(history.previous) : "—";
  }
}
