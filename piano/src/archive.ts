import {
  fields,
  legacyKey,
  validate,
  type RecordTake,
  type Snapshot,
} from "./takes";

const key = "aria.takes.v2";
export const maxBytes = 16 * 1024 * 1024;
const storageLimit = 4 * 1024 * 1024;
const maxRows = 5000;
export type Entry = { take: RecordTake; imported: boolean };
export type Archive = {
  entries: Entry[];
  unavailable: number;
  blocked: boolean;
};

function parse(text: string) {
  if (text.length > maxBytes || new Blob([text]).size > maxBytes)
    throw Error("Backup exceeds 16 MB.");
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw Error("Couldn’t read this JSON. Choose an Aria backup.");
  }
}
function list(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length > maxRows)
    throw Error("Unsupported history size or format.");
  return value;
}

// Only called on validated, shallow records. JSON property order should
// neither create false conflicts nor collapse genuinely repeated v1 takes.
function canonical(t: RecordTake) {
  return JSON.stringify(t, (_, obj) =>
    obj && typeof obj === "object" && !Array.isArray(obj)
      ? Object.fromEntries(
          Object.keys(obj)
            .sort()
            .map((k) => [k, obj[k]]),
        )
      : obj,
  );
}

export function readArchive(): Archive {
  const archive: Archive = { entries: [], unavailable: 0, blocked: false };
  for (const namespace of [legacyKey, key]) {
    try {
      const raw = localStorage.getItem(namespace);
      if (raw === null) continue;
      for (const row of list(parse(raw))) {
        try {
          if (namespace === legacyKey) {
            const take = validate(row);
            if (take.version !== 1) throw Error();
            archive.entries.push({ take, imported: false });
          } else {
            fields(row, "take imported");
            if (typeof row.imported !== "boolean") throw Error();
            const take = validate(row.take);
            if (take.version === 1 && !row.imported) throw Error();
            archive.entries.push({ take, imported: row.imported });
          }
        } catch {
          archive.unavailable++;
          if (namespace === key) archive.blocked = true;
        }
      }
    } catch {
      archive.unavailable++;
      if (namespace === key) archive.blocked = true;
    }
  }
  return archive;
}

function commit(archive: Archive, added: Entry[]) {
  if (archive.blocked)
    throw Error("History is unavailable. Existing data was left in place.");
  const all = archive.entries
    .filter((e) => e.take.version === 2 || e.imported)
    .concat(added);
  const text = JSON.stringify(all);
  if (
    text.length > storageLimit ||
    archive.entries.length + added.length > maxRows
  )
    throw Error("History is full. Back up your takes before clearing space.");
  try {
    localStorage.setItem(key, text);
  } catch {
    throw Error(
      "Storage unavailable or full. Back up your takes before leaving.",
    );
  }
}

export function saveTake(take: Snapshot) {
  try {
    const archive = readArchive();
    commit(archive, [{ take: validate(take), imported: false }]);
    return true;
  } catch {
    return false;
  }
}

export function clearTakes() {
  localStorage.removeItem(key);
  localStorage.removeItem(legacyKey);
}

export function backup(takes: RecordTake[]) {
  const text = JSON.stringify({
    format: "aria.history",
    version: 1,
    takes: list(takes).map(validate),
  });
  if (new Blob([text]).size > maxBytes) throw Error("Backup exceeds 16 MB.");
  return text;
}

export function decode(text: string) {
  const data = parse(text);
  fields(data, "format version takes");
  if (data.format !== "aria.history" || data.version !== 1)
    throw Error("Choose a supported Aria history backup.");
  return list(data.takes).map(validate);
}

export function restore(takes: RecordTake[], apply = false) {
  // Re-read at confirmation so takes saved after preview are included.
  const archive = readArchive();
  if (archive.blocked || archive.unavailable)
    throw Error(
      "Resolve unavailable history before importing. Nothing changed.",
    );
  const ids = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const { take } of archive.entries) {
    const signature = canonical(take);
    if (take.version === 2) ids.set(take.id, signature);
    else counts.set(signature, (counts.get(signature) ?? 0) + 1);
  }
  const added: Entry[] = [];
  for (const row of list(takes)) {
    const take = validate(row);
    const signature = canonical(take);
    if (take.version === 2) {
      const existing = ids.get(take.id);
      if (existing && existing !== signature)
        throw Error("A take has conflicting versions. Nothing was imported.");
      if (existing) continue;
      ids.set(take.id, signature);
    } else {
      const remaining = counts.get(signature) ?? 0;
      if (remaining) {
        counts.set(signature, remaining - 1);
        continue;
      }
    }
    added.push({ take, imported: true });
  }
  if (apply && added.length) commit(archive, added);
  return { added: added.length, skipped: takes.length - added.length };
}
