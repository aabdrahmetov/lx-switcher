export type Direction = "ruToEn" | "enToRu";

const EN_TO_RU: Record<string, string> = {
  q: "й",
  w: "ц",
  e: "у",
  r: "к",
  t: "е",
  y: "н",
  u: "г",
  i: "ш",
  o: "щ",
  p: "з",
  "[": "х",
  "]": "ъ",
  a: "ф",
  s: "ы",
  d: "в",
  f: "а",
  g: "п",
  h: "р",
  j: "о",
  k: "л",
  l: "д",
  ";": "ж",
  "'": "э",
  z: "я",
  x: "ч",
  c: "с",
  v: "м",
  b: "и",
  n: "т",
  m: "ь",
  ",": "б",
  ".": "ю",
  "`": "ё",
  "{": "Х",
  "}": "Ъ",
  ":": "Ж",
  '"': "Э",
  "<": "Б",
  ">": "Ю",
  "~": "Ё",
  "@": '"',
  "#": "№",
  $: ";",
  "^": ":",
  "&": "?",
};

const RU_TO_EN: Record<string, string> = {
  й: "q",
  ц: "w",
  у: "e",
  к: "r",
  е: "t",
  н: "y",
  г: "u",
  ш: "i",
  щ: "o",
  з: "p",
  х: "[",
  ъ: "]",
  ф: "a",
  ы: "s",
  в: "d",
  а: "f",
  п: "g",
  р: "h",
  о: "j",
  л: "k",
  д: "l",
  ж: ";",
  э: "'",
  я: "z",
  ч: "x",
  с: "c",
  м: "v",
  и: "b",
  т: "n",
  ь: "m",
  б: ",",
  ю: ".",
  ё: "`",
  Х: "{",
  Ъ: "}",
  Ж: ":",
  Э: '"',
  Б: "<",
  Ю: ">",
  Ё: "~",
  '"': "@",
  "№": "#",
  ";": "$",
  ":": "^",
  "?": "&",
};

const RU_LETTERS = /[а-яё]/i;
const EN_LETTERS = /[a-z]/i;

function convertChar(char: string, map: Record<string, string>): string {
  const direct = map[char];
  if (direct) {
    return direct;
  }

  const lower = char.toLowerCase();
  const mapped = map[lower];
  if (!mapped) {
    return char;
  }

  if (char === lower) {
    return mapped;
  }

  return mapped.toUpperCase();
}

export function detectDirection(text: string): Direction {
  let ruScore = 0;
  let enScore = 0;

  for (const char of text) {
    if (RU_LETTERS.test(char)) {
      ruScore += 1;
      continue;
    }

    if (EN_LETTERS.test(char)) {
      enScore += 1;
    }
  }

  return ruScore > enScore ? "ruToEn" : "enToRu";
}

export function convertLayout(text: string, direction: Direction): string {
  const map = direction === "enToRu" ? EN_TO_RU : RU_TO_EN;

  return [...text].map((char) => convertChar(char, map)).join("");
}
