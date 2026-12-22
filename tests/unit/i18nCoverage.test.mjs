import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Every UI string in English must exist in every shipped language, with the
// same placeholders, and must not be left as the English text. All
// dictionaries were complete in fr and es on 16 Nov 2026; keep them
// so. The languages in i18n/locales/*.json are held to the same rules.

const LANGS = ['fr', 'es'];
const dir = new URL('../../src/i18n/translations/', import.meta.url);
const files = readdirSync(fileURLToPath(dir)).filter((f) => f.endsWith('.ts') && f !== 'index.ts');
const dicts = Object.fromEntries(
  await Promise.all(files.map(async (f) => [f.replace(/\.ts$/, ''), Object.values(await import(new URL(f, dir)))[0]]))
);

// Values that are the same in English on purpose: the heartbeat schedule
// example (the ai-service parser reads English keywords) and words spelled
// the same in French.
const SAME_AS_ENGLISH_OK = new Set([
  'agentPanels.heartbeatSchedulePlaceholder',
  'evidence.counts.messages',
  'userSettingsAi.statusVia',
]);

const placeholders = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(' ');
// An English sentence: two or more lowercase words of three letters or more,
// not a URL or a file path.
const looksLikeEnglishText = (s) => !/[/\\]/.test(s) && (String(s).match(/\b[a-z]{3,}\b/g) || []).length >= 2;

test('every dictionary has every English key in every language, placeholders intact', () => {
  for (const [name, d] of Object.entries(dicts)) {
    for (const lang of LANGS) {
      const missing = Object.keys(d.en).filter((k) => !(k in (d[lang] || {})));
      assert.deepEqual(missing, [], `${name}.ts: English keys missing in ${lang}`);
      for (const [k, v] of Object.entries(d[lang])) {
        assert.ok(k in d.en, `${name}.ts: ${lang} has ${k}, which English does not`);
        assert.equal(placeholders(v), placeholders(d.en[k]), `${name}.ts ${lang} ${k}: placeholders differ from English`);
      }
    }
  }
});

test('no translation is left as the English sentence', () => {
  const left = [];
  for (const [name, d] of Object.entries(dicts)) {
    for (const lang of LANGS) {
      for (const [k, v] of Object.entries(d[lang])) {
        if (v === d.en[k] && looksLikeEnglishText(v) && !SAME_AS_ENGLISH_OK.has(k)) left.push(`${name}.ts ${lang} ${k}: ${v}`);
      }
    }
  }
  assert.deepEqual(left, []);
});

const localesDir = new URL('../../src/i18n/locales/', import.meta.url);
const locales = Object.fromEntries(
  readdirSync(fileURLToPath(localesDir)).map((f) => [f.replace(/\.json$/, ''), JSON.parse(readFileSync(new URL(f, localesDir), 'utf8'))])
);
const english = Object.assign({}, ...Object.values(dicts).map((d) => d.en));

function checkAgainst(en, table, name) {
  assert.deepEqual(Object.keys(en).filter((k) => !(k in table)), [], `${name}: English keys missing`);
  assert.deepEqual(Object.keys(table).filter((k) => !(k in en)), [], `${name}: keys English does not have`);
  for (const [k, v] of Object.entries(en)) {
    assert.equal(placeholders(table[k]), placeholders(v), `${name} ${k}: placeholders differ from English`);
  }
}

test('every offered language has a dictionary, and every dictionary is offered', async () => {
  const { UI_LANGUAGE_OPTIONS } = await import(new URL('../../src/constants/languageOptionsConstants.ts', import.meta.url));
  assert.deepEqual(
    UI_LANGUAGE_OPTIONS.map((l) => l.id.split('-')[0]).sort(),
    ['en', ...LANGS, ...Object.keys(locales)].sort()
  );
});

test('every downloaded language is complete and translated', () => {
  for (const [lang, { ui }] of Object.entries(locales)) {
    checkAgainst(english, ui, `${lang}.json`);
    const left = Object.entries(ui).filter(([k, v]) => v === english[k] && looksLikeEnglishText(v) && !SAME_AS_ENGLISH_OK.has(k));
    assert.deepEqual(left, [], `${lang}.json: left in English`);
  }
});

// The chat's captions ship with the chat component: every language offered here
// must have a table there.
test('the installed chat component has captions for every offered language', async () => {
  const { UI_LANGUAGE_OPTIONS } = await import(new URL('../../src/constants/languageOptionsConstants.ts', import.meta.url));
  const dist = fileURLToPath(new URL('../../node_modules/@ethora/chat-component/dist/', import.meta.url));
  const main = readdirSync(dist).filter((f) => /^main.*\.js$/.test(f)).map((f) => readFileSync(dist + f, 'utf8')).join('\n');
  const tables = main.match(/"tabs\.chats":/g) ?? [];
  assert.ok(tables.length >= UI_LANGUAGE_OPTIONS.length, `only ${tables.length} caption tables in the chat component`);
  for (const { id } of UI_LANGUAGE_OPTIONS) assert.ok(main.includes(`"${id}"`), `${id} is not a language of the chat component`);
});
