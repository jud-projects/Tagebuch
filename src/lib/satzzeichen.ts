import { fuegeAn, wandleSteuerwoerter } from './diktattext';

/** Ein zusammenhängend gesprochenes Stück, so wie es die Erkennung geliefert hat. */
export interface Abschnitt {
  roh: string;
  /** Davor lag eine deutliche Sprechpause. */
  pause: boolean;
}

interface Regeln {
  steuerwoerter: boolean;
  automatisch: boolean;
  /** Englisches Diktat, sonst gelten die deutschen Regeln. */
  englisch?: boolean;
  /** Das Diktat ist zu Ende, und dahinter folgt kein Text in derselben Zeile. */
  abschliessen?: boolean;
}

const menge = (s: string) => new Set(s.split(/\s+/));

/** Beginnt ein Stück so, geht der vorige Satz weiter. */
const SETZT_FORT = menge('und oder aber denn sondern weil dass obwohl sodass sowie beziehungsweise falls ob');
/** Endet ein Stück so, war es nur eine Denkpause. */
const UNFERTIG = menge(`und oder aber denn sondern weil dass obwohl wenn ob als wie bevor nachdem während
  der die den dem des ein eine einen einem einer eines kein keine keinen keinem keiner
  mein meine meinen meinem meiner dein deine deinen deinem deiner sein seine seinen seinem seiner
  ihr ihre ihren ihrem ihrer unser unsere unseren unserem unserer
  in im am zum zur vom beim ins ans für von ohne durch gegen zwischen sehr ganz ich wir er man äh ähm`);

const KOMMA_DAVOR = 'dass|weil|obwohl|sodass|sondern|wenn|falls|bevor|nachdem|ob';
/** "auch wenn", "ohne dass", "kurz bevor": Hier gehört das Komma nicht direkt vor das zweite Wort. */
const KEIN_KOMMA_NACH = menge(`und oder aber sondern denn so ohne als anstatt statt auch nur immer selbst wie außer besonders
  allem kurz lange noch gerade eben erst je sogar vor bis`);
/** Nach einer Pause leiten auch diese einen neuen Teilsatz ein. */
const KOMMA_NACH_PAUSE = new RegExp(`^(${KOMMA_DAVOR}|aber|denn)$`);

const W_FRAGE = menge('wer wen wem was wann wo wohin woher warum wieso weshalb welche welcher welches welchen');
const KEIN_VERB = menge(`ich du er sie es wir ihr man mich mir dich dir sich uns euch ihn ihm das die der den dem
  ein eine einen mein meine dein deine sein seine unser unsere für auch immer alles nicht sonst da so`);
const VERB_NACH_WIE = menge(`ist sind war waren hat haben hast habe hatte geht ging kann kannst können soll sollen sollte
  will wird werden wurde macht machen mache würde könnte muss darf heißt lange viel viele oft`);
const JA_NEIN = new RegExp(
  '^((hast|bist|kannst|willst|magst|weißt|wirst|musst|darfst|sollst|gehst|kommst|möchtest|warst|hattest) du' +
    '|(soll|sollte|kann|könnte|darf|muss) (ich|wir|man|er|sie|es)|ist das|gibt es)\\b',
);

// Englisch: Kommas nur vor "but" nach einer Pause, die deutschen Kommaregeln wären dort falsch.
const EN_SETZT_FORT = menge('and or but because although though which than');
const EN_UNFERTIG = menge(`and or but because although if when while than the a an my your our their its
  to of from with without into very really i we he she they um uh`);
const EN_FRAGE = new RegExp(
  '^((do|does|did|is|are|was|were|am|have|has|can|could|will|would|shall|should|dont|doesnt|didnt|isnt|arent|wasnt|cant|wont)' +
    ' (i|you|he|she|it|we|they|there|this|that|the|my|your|our|his|her|their)' +
    '|(what|who|where|when|why|how) (do|does|did|is|are|was|were|am|have|has|can|could|will|would|shall|should)' +
    '|(whats|whos|wheres|whens|whys|hows) \\S+|how (much|many|long|old|far|often))\\b',
);

const woerter = (s: string) => s.toLowerCase().split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean);

function istFrage(satz: string, englisch: boolean): boolean {
  if (englisch) return EN_FRAGE.test(woerter(satz).join(' ').replace(/^(and|but|or|so|well) /, ''));
  let roh = satz.trim().split(/\s+/);
  if (/^(und|aber|oder|also|na)$/i.test(roh[0])) roh = roh.slice(1);
  const [a, b] = woerter(roh.slice(0, 2).join(' '));
  if (a === 'wie') return VERB_NACH_WIE.has(b);
  // Nach einem Fragewort steht das Verb. "Wo wir waren ..." ist keine Frage, "Was für ein Tag" auch nicht.
  if (W_FRAGE.has(a) && b) return !KEIN_VERB.has(b) && (roh[1][0] === roh[1][0].toLowerCase() || a.startsWith('welch'));
  return JA_NEIN.test(`${a} ${b}`);
}

/** Setzt Punkt oder Fragezeichen, wenn das neu Gesprochene wie ein fertiger Satz aussieht. */
function schliesseSatz(text: string, beginnNeu: number, englisch: boolean): string {
  const neu = text.slice(beginnNeu);
  if (!/[\p{L}\p{N})“«]$/u.test(neu)) return text;
  const satz = neu.slice(neu.search(/[^.?!\n]*$/)).trim();
  const w = woerter(satz);
  if (w.length < 3 || (englisch ? EN_UNFERTIG : UNFERTIG).has(w.at(-1)!)) return text;
  return text + (istFrage(satz, englisch) ? '?' : '.');
}

function setzeKommas(text: string): string {
  return text.replace(new RegExp(`(\\S+) (?=(?:${KOMMA_DAVOR})(?:[\\s.,?!]|$))`, 'gi'), (ganz, davor: string) =>
    /[^\p{L}\p{N}]$/u.test(davor) || KEIN_KOMMA_NACH.has(davor.toLowerCase()) ? ganz : `${davor}, `,
  );
}

/** Baut den Text immer vollständig aus dem Gesprochenen auf. Text vor dem Diktat bleibt unverändert. */
export function baueText(davor: string, abschnitte: Abschnitt[], regeln: Regeln): { text: string; beenden: boolean } {
  const englisch = regeln.englisch ?? false;
  let text = davor;
  let beenden = false;
  for (const { roh, pause } of abschnitte) {
    const stueck = regeln.steuerwoerter ? wandleSteuerwoerter(roh, englisch) : { text: roh, beenden: false };
    beenden = stueck.beenden;
    if (!stueck.text) continue;
    if (!regeln.automatisch) {
      text = fuegeAn(text, stueck.text);
      continue;
    }
    const neu = englisch ? stueck.text : setzeKommas(stueck.text);
    // Ausdrücklich gesprochene Zeichen haben Vorrang.
    if (pause && text.length > davor.length && !/^[\n.,?!]/.test(neu)) {
      const [erstes] = woerter(neu);
      if (!(englisch ? EN_SETZT_FORT : SETZT_FORT).has(erstes)) text = schliesseSatz(text, davor.length, englisch);
      else if ((englisch ? erstes === 'but' : KOMMA_NACH_PAUSE.test(erstes)) && /[\p{L}\p{N}]$/u.test(text) && !KEIN_KOMMA_NACH.has(woerter(text.slice(-30)).at(-1)!)) text += ',';
    }
    text = fuegeAn(text, neu);
  }
  if (regeln.automatisch && regeln.abschliessen) text = schliesseSatz(text, davor.length, englisch);
  return { text, beenden };
}
