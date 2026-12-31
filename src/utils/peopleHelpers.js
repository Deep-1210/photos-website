/**
 * People tags come from each Drive file's description, on a line such as:
 *   People: Ravi, Anita Shah
 * "Person:" and "With:" also work, and names can be separated by commas, semicolons, "&" or "and".
 */
const LABEL_LINE = /^\s*(?:people|person|persons|with)\s*[:\-–]\s*(.+)$/i;
const NAME_SEPARATOR = /\s*(?:,|;|\/|&|\+|\band\b)\s*/i;
const MAX_NAME_LENGTH = 60;

/** Stable, URL-friendly key for a name: "Anita  Shah" → "anita-shah". */
export function personKey(name) {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

/** Clean up a list of names: trim, collapse spaces, drop "@", remove duplicates (case-insensitive). */
export function normalizeNames(names) {
  const result = [];
  const seen = new Set();
  for (const raw of names) {
    const name = String(raw || '').replace(/^[@#]/, '').replace(/\s+/g, ' ').trim();
    const key = name && personKey(name);
    if (!key || name.length > MAX_NAME_LENGTH || seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  return result;
}

/** Split what an editor typed ("Ravi, Anita & Meera") into names. */
export function splitNames(text) {
  return normalizeNames(String(text || '').split(NAME_SEPARATOR));
}

/**
 * Replace the "People:" line in a description, keeping every other line as it was.
 * With no names, the line is removed. Extra "People:" lines are merged into one.
 */
export function replacePeopleLine(description, names) {
  const peopleLine = names.length ? `People: ${names.join(', ')}` : null;
  const output = [];
  let replaced = false;
  for (const line of String(description || '').split(/\r?\n/)) {
    if (LABEL_LINE.test(line)) {
      if (!replaced && peopleLine) output.push(peopleLine);
      replaced = true;
    } else {
      output.push(line);
    }
  }
  if (!replaced && peopleLine) {
    while (output.length && !output[output.length - 1].trim()) output.pop();
    output.push(peopleLine);
  }
  while (output.length && !output[output.length - 1].trim()) output.pop();
  return output.join('\n');
}

/** Names tagged in a Drive description, de-duplicated (case-insensitive), in the order written. */
export function parsePeople(description) {
  if (!description) return [];
  const names = [];
  const seen = new Set();
  for (const line of description.split(/\r?\n/)) {
    const match = LABEL_LINE.exec(line);
    if (!match) continue;
    for (const raw of match[1].split(NAME_SEPARATOR)) {
      const name = raw.replace(/^[@#]/, '').replace(/\s+/g, ' ').trim();
      const key = name && personKey(name);
      if (!key || name.length > MAX_NAME_LENGTH || seen.has(key)) continue;
      seen.add(key);
      names.push(name);
    }
  }
  return names;
}

/**
 * One entry per tagged person, most-photographed first.
 * The displayed name is the spelling used most often across their photos.
 * `photos` is expected newest-first, so the first image seen becomes the cover.
 */
export function buildPeople(photos) {
  const people = new Map();
  for (const photo of photos) {
    if (!photo.people?.length) continue;
    photo.people.forEach((name, i) => {
      const key = photo.peopleKeys[i];
      let person = people.get(key);
      if (!person) {
        person = { id: key, spellings: new Map(), count: 0, photoCount: 0, videoCount: 0, cover: null, latest: null, earliest: null };
        people.set(key, person);
      }
      person.spellings.set(name, (person.spellings.get(name) || 0) + 1);
      person.count += 1;
      if (photo.isVideo) person.videoCount += 1;
      else person.photoCount += 1;
      if (!person.cover || (person.cover.isVideo && !photo.isVideo)) person.cover = photo;
      const date = photo.displayDate;
      if (date) {
        if (!person.latest || date > person.latest) person.latest = date;
        if (!person.earliest || date < person.earliest) person.earliest = date;
      }
    });
  }
  return [...people.values()]
    .map(({ spellings, ...person }) => ({
      ...person,
      name: [...spellings.entries()].sort((a, b) => b[1] - a[1])[0][0],
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
