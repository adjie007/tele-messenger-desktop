import type {LangPackString} from '@layer';
import ar from './ar';
import de from './de';
import es from './es';
import fa from './fa';
import fr from './fr';
import id from './id';
import it from './it';
import ko from './ko';
import ms from './ms';
import nl from './nl';
import ptBr from './pt-br';
import ru from './ru';
import tr from './tr';
import uk from './uk';

// Telegram's language packs do not know the strings this app adds, so they are translated here. English is lang.ts.
export const TRANSLATIONS: Record<string, Record<string, string>> = {
  ar, de, es, fa, fr, id, it, ko, ms, nl, 'pt-br': ptBr, ru, tr, uk
};

export function translationCode(langCode: string): string | undefined {
  if(!langCode) return undefined;
  const code = langCode.toLowerCase();
  if(TRANSLATIONS[code]) return code;
  const base = code.split('-')[0];
  if(base === 'pt') return 'pt-br';
  return TRANSLATIONS[base] ? base : undefined;
}

export function applyTranslations(strings: LangPackString[], langCode: string) {
  const translations = TRANSLATIONS[translationCode(langCode)!];
  if(!translations) return strings;

  const places = new Map(strings.map((string, index) => [string.key, index]));
  for(const key in translations) {
    const string = {_: 'langPackString' as const, key, value: translations[key]};
    const index = places.get(key);
    if(index === undefined) strings.push(string);
    else strings[index] = string;
  }

  return strings;
}
