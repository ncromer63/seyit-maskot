/** Uzun balon metnini sözcük sınırından sayfalara böler (her sayfa en çok `max` karakter). */
export function paginate(text: string, max = 90): string[] {
  const pages: string[] = [];
  let cur = '';
  for (const word of text.replace(/\s*\n\s*/g, ' \n ').split(/ +/)) {
    if (word === '\n') {
      if (cur.length > max * 0.6) { pages.push(cur.trim()); cur = ''; } else cur += '\n';
      continue;
    }
    if (cur && (cur + ' ' + word).trim().length > max) { pages.push(cur.trim()); cur = word; }
    else cur = cur ? (cur.endsWith('\n') ? cur + word : cur + ' ' + word) : word;
  }
  if (cur.trim()) pages.push(cur.trim());
  return pages.length ? pages : [''];
}
