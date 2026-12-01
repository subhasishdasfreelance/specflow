// Plan status rules shared by the plans server and the page: which moves the user may make,
// and how a status change is saved. No node: imports, so the browser loads this file too.

// In order of importance: what needs the user first, finished work last. Cards, chips, progress bars,
// the legend and the bulk bar all follow this order.
export const STATUSES = [
  { name: "not started", label: "not started", icon: "○" },
  { name: "blocked", label: "blocked", icon: "⚠" },
  { name: "todo", label: "todo", icon: "◎" },
  { name: "doing", label: "doing", icon: "◐" },
  { name: "done", label: "done", icon: "●" },
  { name: "verified not human verified", label: "verified not human verified", icon: "✓" },
  { name: "verified", label: "verified", icon: "✔" },
  { name: "verified human skipped", label: "verified human skipped", icon: "»" },
];

// The status's place in STATUSES; unknown statuses go last.
export function statusRank(status) {
  const rank = STATUSES.findIndex((known) => known.name === status);
  return rank === -1 ? STATUSES.length : rank;
}

// The plan as an object, or null when the text is not JSON or has no items list.
export function parsePlan(text) {
  try {
    const plan = JSON.parse(text);
    return plan && Array.isArray(plan.items) ? plan : null;
  } catch {
    return null;
  }
}

// The statuses the user may move this item to. Undo moves reverse the user's own change.
export function allowedMoves(item) {
  switch (item.status) {
    case "not started":
      return [{ to: "todo" }];
    case "todo":
      return [{ to: "not started", undo: true }];
    case "done":
      return [{ to: "verified" }];
    case "verified not human verified":
      return [{ to: "verified" }, { to: "verified human skipped" }];
    case "verified":
      return [{ to: "done", undo: true }];
    case "verified human skipped":
      return [{ to: "verified not human verified", undo: true }];
    default:
      return [];
  }
}

// Apply changes ({index, text, from, to}) to the plan file text.
// Returns {text} with the new file text, or {conflict} when the file no longer matches.
export function applyChanges(text, changes) {
  const plan = parsePlan(text);
  if (!plan) return { conflict: "The plan is not valid JSON." };
  for (const change of changes) {
    const item = plan.items[change.index];
    if (!item || item.text !== change.text || item.status !== change.from) {
      return { conflict: `The plan changed: '${change.text}'.` };
    }
    if (!allowedMoves(item).some((move) => move.to === change.to)) {
      return { conflict: `'${change.text}' can't move from ${change.from} to ${change.to}.` };
    }
  }
  for (const change of changes) plan.items[change.index].status = change.to;
  return { text: JSON.stringify(plan, null, 2) + "\n" };
}

// The changes that undo a move the user just made ({index, text, from, to} each).
// An item goes back to where it came from when that move is allowed, otherwise to its undo move
// (verified can't go back to verified not human verified, so it goes back to done); items that changed meanwhile are left out.
export function undoChanges(changes, plan) {
  return changes.flatMap(({ index, text, from, to }) => {
    const item = plan.items[index];
    if (!item || item.text !== text || item.status !== to) return [];
    const moves = allowedMoves(item);
    const back = moves.some((move) => move.to === from) ? from : moves.find((move) => move.undo)?.to;
    return back ? [{ index, text, from: to, to: back }] : [];
  });
}

// The number of items per status.
export function summary(plan) {
  const counts = Object.fromEntries(STATUSES.map((status) => [status.name, 0]));
  for (const item of plan.items) {
    if (item.status in counts) counts[item.status] += 1;
  }
  return counts;
}
