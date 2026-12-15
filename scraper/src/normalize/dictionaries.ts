/**
 * У JS `\b` працює лише з ASCII, тож для кирилиці замінюємо його
 * на Unicode-межі слова і вмикаємо прапор `u`.
 */
export function u(re: RegExp): RegExp {
  const src = re.source.replace(/\\b(?=([\p{L}\p{N}\[(])|)/gu, (_m, next) =>
    next ? '(?<![\\p{L}\\p{N}])' : '(?![\\p{L}\\p{N}])',
  );
  return new RegExp(src, re.flags.includes('u') ? re.flags : re.flags + 'u');
}

/** Базові матеріали. Порядок важливий: специфічніші — раніше. */
export const MATERIALS: { key: string; re: RegExp }[] = [
  { key: 'PC-ABS', re: u(/\bpc[\s-]?abs\b/i) },
  { key: 'PLA+', re: u(/\bpla\s?(\+|plus|pro\b)|\bпла\s?\+/i) },
  { key: 'PLA', re: u(/\bpla\b|\bпла\b/i) },
  { key: 'PETG', re: u(/\bpe?tg\b|\bco[\s-]?pet\b|\bпетг\b|\bpetg/i) },
  { key: 'PET', re: u(/\bpet\b|\bпэт\b|\bпет\b/i) },
  { key: 'ABS+', re: u(/\babs\s?(\+|plus)|\bабс\s?\+/i) },
  { key: 'ABS', re: u(/\babs\b|\bабс\b/i) },
  { key: 'ASA', re: u(/\basa\b/i) },
  { key: 'HIPS', re: u(/\bhips\b/i) },
  { key: 'TPU', re: u(/\btpu\b|\bтпу\b|\bflex\b|\bфлекс/i) },
  { key: 'TPE', re: u(/\btpe\b/i) },
  { key: 'PA', re: u(/\bpa\s?(6|12|66|ht)?\b|\bpaht\b|\bnylon\b|\bнейлон|\bнайлон|\bполіамід|\bполиамид/i) },
  { key: 'PPA', re: u(/\bppa\b/i) },
  { key: 'PC', re: u(/\bpc\b|\bполікарбонат|\bполикарбонат/i) },
  { key: 'PP', re: u(/\bpp\b|\bполіпропілен|\bполипропилен/i) },
  { key: 'PVA', re: u(/\bpva\b/i) },
  { key: 'PVB', re: u(/\bpvb\b/i) },
  { key: 'PEEK', re: u(/\bpeek\b/i) },
  { key: 'PPS', re: u(/\bpps\b/i) },
];

/** Модифікатори / наповнювачі / ефекти */
export const TAGS: { key: string; re: RegExp }[] = [
  { key: 'CF', re: u(/[\s-]cf\b|carbon|карбон|вуглевол|углевол/i) },
  { key: 'GF', re: u(/[\s-]gf\b|glass fib|скловол|стекловол/i) },
  { key: 'Silk', re: u(/\bsilk\b|шовк|шелк/i) },
  { key: 'Matte', re: u(/\bmatt?e?\b|матов/i) },
  { key: 'Glow', re: u(/\bglow\b|\bluminous\b|світиться|светится|люмінес|люминес|фосфор/i) },
  { key: 'Marble', re: u(/\bmarble\b|мармур|мрамор/i) },
  { key: 'Wood', re: u(/\bwood\b|дерев|древес/i) },
  { key: 'Metal', re: u(/\bmetal(lic)?\b|металік|металл?ик/i) },
  { key: 'Sparkle', re: u(/\bsparkle\b|\bgalaxy\b|\bglitter\b|блиск|блест/i) },
  { key: 'Rainbow', re: u(/\brainbow\b|\bmulti[\s-]?colou?r|\bdual[\s-]?colou?r|\btri[\s-]?colou?r|веселк|радуг|градієнт|градиент|багатокольор|многоцвет/i) },
  { key: 'Translucent', re: u(/\btranslucent\b|\btransparent\b|прозор|прозрач|напівпрозор|полупрозрач/i) },
  { key: 'HS', re: u(/\bhigh[\s-]?speed\b|\bhs\b|\bhyper\b|високошвидк|высокоскорост/i) },
  { key: 'Tough', re: u(/\btough\b|ударостійк|ударопроч/i) },
];

/** Відомі бренди. Ключ — як показуємо, re — як шукаємо. */
export const BRANDS: { name: string; re: RegExp }[] = [
  { name: 'Bambu Lab', re: u(/bambu\s?lab|\bbambu\b/i) },
  { name: 'Creality', re: u(/creality|hyper\s?pla|\bcr-?pla/i) },
  { name: 'eSUN', re: u(/\besun\b|есан/i) },
  { name: 'SUNLU', re: u(/\bsunlu\b|санлу/i) },
  { name: 'Elegoo', re: u(/\belegoo\b/i) },
  { name: 'Kingroon', re: u(/\bkingroon\b/i) },
  { name: 'Polymaker', re: u(/\bpoly(maker|lite|terra)\b/i) },
  { name: 'Prusament', re: u(/\bprusament\b|\bprusa\b/i) },
  { name: 'Anycubic', re: u(/\banycubic\b/i) },
  { name: 'Jayo', re: u(/\bjayo\b/i) },
  { name: 'Geeetech', re: u(/\bgeeetech\b/i) },
  { name: 'Eryone', re: u(/\beryone\b/i) },
  { name: 'Overture', re: u(/\boverture\b/i) },
  { name: 'Gembird', re: u(/\bgembird\b/i) },
  { name: 'Tinmorry', re: u(/\btinmorry\b/i) },
  { name: 'Kexcelled', re: u(/\bkexcelled\b/i) },
  { name: 'Fiberlogy', re: u(/\bfiberlogy\b/i) },
  { name: 'Spectrum', re: u(/\bspectrum\b/i) },
  { name: 'Devil Design', re: u(/devil\s?design/i) },
  { name: 'Rosa3D', re: u(/\brosa\s?3d\b/i) },
  { name: 'AzureFilm', re: u(/\bazure\s?film\b/i) },
  { name: 'Flashforge', re: u(/\bflash\s?forge\b/i) },
  { name: 'QIDI', re: u(/\bqidi\b/i) },
  { name: 'Snapmaker', re: u(/\bsnapmaker\b/i) },
  { name: 'Sovol', re: u(/\bsovol\b/i) },
  { name: 'Voxelab', re: u(/\bvoxelab\b/i) },
  { name: 'Ziro', re: u(/\bziro\b/i) },
  { name: 'Yousu', re: u(/\byousu\b/i) },
  { name: 'Deeplee', re: u(/\bdeeplee\b/i) },
  { name: 'Artillery', re: u(/\bartillery\b/i) },
  { name: 'DSF', re: u(/\bdsf\b/i) },
  { name: 'Anker', re: u(/\banker\s?make\b|\banker\b/i) },
  // Українські виробники
  { name: 'Monofilament', re: u(/mono\s?filament|монофіламент|монофиламент/i) },
  { name: 'Plexiwire', re: u(/plexi\s?wire|плексівайр|плексивайр/i) },
  { name: 'LBL', re: u(/\blbl\b/i) },
  { name: 'FAINYI', re: u(/\bfainyi\b|файн(ий|ый)/i) },
  { name: 'Tiraplast', re: u(/tiraplast|тірапласт|тирапласт/i) },
  { name: '3DBRO', re: u(/\b3d\s?bro\b/i) },
  { name: '3Dplast', re: u(/\b3d\s?plast\b|3дпласт/i) },
  { name: 'DASplast', re: u(/\bdas\s?plast\b/i) },
  { name: 'DRUKAR', re: u(/\bdrukar\b|друкар/i) },
  { name: 'MechLab', re: u(/mech\s?lab/i) },
  { name: 'SkyWire', re: u(/sky\s?wire/i) },
  { name: 'BOZE', re: u(/\bboze\b/i) },
  { name: 'Polydream', re: u(/polydream/i) },
  { name: 'U3DF', re: u(/\bu3df\b/i) },
  { name: 'Pochatok', re: u(/pochatok|початок/i) },
  { name: 'TECHFIL', re: u(/techfil/i) },
  { name: '333 Print', re: u(/\b333\s?print\b/i) },
];

/** Кольори: ключ → назва українською, HEX і шаблони (UA/RU/EN). */
export const COLORS: { key: string; name: string; hex: string; re: RegExp }[] = [
  { key: 'transparent', name: 'Прозорий', hex: '#e8eef2', re: u(/прозор|прозрач|\bclear\b|\btransparent\b/i) },
  { key: 'mix', name: 'Мікс / перехідний', hex: '#a1a1aa', re: u(/перехідн|переходн|випадков|случайн|асорті|ассорти|\bmix(ed)?\b/i) },
  { key: 'natural', name: 'Натуральний', hex: '#efe9da', re: u(/натурал|\bnatural\b|\bnature\b|нефарбован|неокраш|без барвник|без красител/i) },
  { key: 'black', name: 'Чорний', hex: '#141414', re: u(/чорн|черн|\bblack\b|\bblk\b/i) },
  { key: 'white', name: 'Білий', hex: '#f7f7f5', re: u(/біл(ий|а|ого)|бел(ый|ая|ого)|\bwhite\b/i) },
  { key: 'gray', name: 'Сірий', hex: '#8a8d91', re: u(/сір|сер(ый|ая|ого)|\bgr[ae]y\b|графіт|графит|\bgraphite\b|\bash\b/i) },
  { key: 'silver', name: 'Сріблястий', hex: '#c0c3c7', re: u(/срібл|серебр|\bsilver\b/i) },
  { key: 'gold', name: 'Золотий', hex: '#d4a937', re: u(/золот|\bgold\b/i) },
  { key: 'bronze', name: 'Бронзовий', hex: '#a0703c', re: u(/бронз|\bbronze\b/i) },
  { key: 'copper', name: 'Мідний', hex: '#b8673d', re: u(/мідн|медн|\bcopper\b/i) },
  { key: 'red', name: 'Червоний', hex: '#d32f2f', re: u(/червон|красн|\bred\b|бордо|\bburgundy\b|вишн|\bcherry\b/i) },
  { key: 'orange', name: 'Помаранчевий', hex: '#f57c00', re: u(/помаранч|оранж|\borange\b/i) },
  { key: 'yellow', name: 'Жовтий', hex: '#fbc02d', re: u(/жовт|желт|\byellow\b|лимон|\blemon\b/i) },
  { key: 'green', name: 'Зелений', hex: '#2e9d4f', re: u(/зелен|\bgreen\b|олив|\bolive\b|салат|\blime\b|хакі|хаки|\bkhaki\b|м['’ʼ]?ят|\bmint\b|лайм|трав['’ʼ]?ян|травян|\bgrass\b|смарагд|изумруд|\bemerald\b/i) },
  { key: 'turquoise', name: 'Бірюзовий', hex: '#1ab0a8', re: u(/бірюз|бирюз|\bturquoise\b|\bteal\b|\bcyan\b|морськ.{0,3}хвил|морск.{0,3}волн/i) },
  { key: 'lightblue', name: 'Блакитний', hex: '#5fb4e8', re: u(/блакит|голуб|\blight\s?blue\b|\bsky\s?blue\b|\bice\b/i) },
  { key: 'blue', name: 'Синій', hex: '#1e56c8', re: u(/син(ій|ий|я|ього|его)|\bblue\b|\bnavy\b|\bcobalt\b|кобальт|ультрамарин/i) },
  { key: 'purple', name: 'Фіолетовий', hex: '#7b3fbf', re: u(/фіолет|фиолет|\bpurple\b|\bviolet\b|лаванд|\blavender\b|бузков|сирен/i) },
  { key: 'pink', name: 'Рожевий', hex: '#ec6fa6', re: u(/рожев|розов|\bpink\b|\bsakura\b|\bmagenta\b|пурпур|фукс/i) },
  { key: 'brown', name: 'Коричневий', hex: '#7a4e2d', re: u(/коричн|\bbrown\b|шоколад|\bchocolate\b|кав(а|ов)|коф|\bcoffee\b|каштан|\bchestnut\b|капучин|\bcappuccino\b|латте|\blatte\b|мокко|\bmocha\b|\bwalnut\b|горіх|орех/i) },
  { key: 'beige', name: 'Бежевий', hex: '#d9c4a0', re: u(/беж|\bbeige\b|пісоч|песоч|\bsand\b|тілесн|телесн|\bskin\b|койот|\bcoyote\b|\btan\b|кремов|\bcream\b|слонов|\bivory\b/i) },
];
