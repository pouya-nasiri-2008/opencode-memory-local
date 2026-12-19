<div align="center">

# 🧠 opencode-memory-local

**بیرگەیەکی درێژخایەن بۆ OpenCode — بە تەواوی لەسەر ئامێری خۆت.**

یاریدەدەرەکەت چیتر شتە گرنگەکانت لەبیر ناکات: ناوت، کارەکەت، بڕیارەکانت و ئەو وانانەی فێریان بوویت.

[![CI](https://github.com/pouya-nasiri-2008/opencode-memory-local/actions/workflows/ci.yml/badge.svg)](https://github.com/pouya-nasiri-2008/opencode-memory-local/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/pouya-nasiri-2008/opencode-memory-local?color=success)](https://github.com/pouya-nasiri-2008/opencode-memory-local/releases)
[![Tests](https://img.shields.io/badge/tests-226%20passing-brightgreen)](https://github.com/pouya-nasiri-2008/opencode-memory-local/tree/main/test)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[English](README.md) · [کوردیی سۆرانی](README.ckb.md) · [Kurdî](README.kmr.md) · [Հայերեն](README.hy.md) · [Ελληνικά](README.el.md)

</div>

---

> **بە کورتی:** ئەمە پلاگینێکە بۆ OpenCode کە شتە گرنگەکانت لەبیر دەگرێت و لە هەر دانیشتنێکی نوێدا بۆت دەگەڕێنێتەوە. بیرەوەرییەکان لە SQLite و تێبینییەکانت لە Markdown لەسەر ئامێری خۆت دەمێنن؛ هیچ هاوکاتکردنێکی هەوری نییە.

## ئەمە بۆ چییە؟

OpenCode کاتێک دانیشتنێک تەواو دەبێت، هەموو شتێک لەبیر دەکات. ئەم پلاگینە وای لێ دەکات کە:

- شتە گرنگەکانت لەبیر بێت — ناو، کار، حەز، بڕیار و ئەو وانانەی فێریان بوویت.
- زانیارییەکانی پڕۆژەیەک تەنها لەناو خۆی ئەو پڕۆژەیەدا ببینێت.
- فایلێکی تێبینی هەڵبگرێت کە خۆت دەتوانی بخوێنیتەوە و دەستکاری بکەیت.
- لە هەر دانیشتنێکی نوێدا، ئەو شتانەی پێویستن بە خۆی بۆت بهێنێتەوە.

بۆ نموونە:

```text
تۆ:  لەبیرت بێت بە Docker بڵاو دەکەمەوە و وەڵامی کورت دەوێت.
AI:  پاشەکەوت کرا ✔

— سبەی، دانیشتنێکی نوێ —

AI:  (پێشتر دەزانێت: Docker، وەڵامی کورت)
```

زانیارییە چالاکەکانت لە فایلێکی SQLite (`memories.sqlite`) هەڵدەگیرێن و تێبینییەکانت فایلە Markdown ـن؛ پاشەکەوت و export ـەکان JSON ـی سادەن.

> 💡 بیرەوەرییە هەڵگیراوەکان لەسەر ئەم ئامێرە دەمێنن. ئەگەر auto-extraction چالاک بێت، پەیامی کۆتایی بۆ مۆدێلی ڕێکخراوت دەنێردرێت؛ هیچ شتێک بۆ GitHub upload ناکرێت.

## چۆن دایدەمەزرێنم؟

### ئاسانترین ڕێگا (GitHub)

```sh
opencode plugin add github:pouya-nasiri-2008/opencode-memory-local
```

### بە دەستی

پلاگینەکە بۆ ڕێکخستنی OpenCode زیاد بکە:

```jsonc title="~/.config/opencode/opencode.jsonc"
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["github:pouya-nasiri-2008/opencode-memory-local#main"]
}
```

لەگەڵ ڕێکخستن (ئەم نموونەیە دەرهێنانی خۆکار ناچالاک دەکات):

```jsonc
{
  "plugins": [
    {
      "package": "github:pouya-nasiri-2008/opencode-memory-local#main",
      "options": {
        "maxChars": 3000,
        "autoExtract": false
      }
    }
  ]
}
```

OpenCode خۆی پلاگینەکان نوێ دەکاتەوە. `/reload` هەموو شتێک لە نوێوە بار دەکات.

**پێویستییەکان:** تەنها OpenCode **V2**، لەسەر Linux، macOS یان Windows.

### لابردن (Uninstall)

```sh
opencode plugin remove github:pouya-nasiri-2008/opencode-memory-local#main
```

پاشان OpenCode دووبارە دەستپێبکەرەوە. بیرەوەرییەکانت لە فۆڵدەری داتادا دەمێننەوە هەتا خۆت نیسڕیتەوە.

## خێرا دەست پێبکە

1. پلاگینەکە دابمەزرێنە و دانیشتنێک بکەرەوە.
2. شتێکی گرنگ بڵێ: «لەبیرت بێت بە Docker بڵاو دەکەمەوە و وەڵامی کورت دەوێت.»
3. یاریدەدەر پاشەکەوتی دەکات و لە دانیشتنی داهاتوودا پێشتر دەزانێت.
4. `/memory` بنووسە بۆ بینینی هەموو شتێک کە هەڵگیراوە.

**دەرهێنانی خۆکار:** بە بنەڕەت چالاکە و کاتێک شێشن idle دەبێت، پەیامی کۆتایی بۆ مۆدێلی ڕێکخراوت دەنێرێت. ئەنجامەکان کاندیدان و تا پشتڕاستکردنەوە چالاک نابن؛ `/memory review list` بۆ پێداچوونەوە و `confirm` یان `reject` بۆ بڕیار. بۆ نەکردنی بانگی زیادە، `autoExtract: false` دابنێ.

دەتوانی بە دەستی تێبینی زیاد بکەیت:

```sh
mkdir -p ~/.local/share/opencode/memory/notes
printf '# تۆڕی من\n- NAS لە 192.168.1.20\n- VPN بە WireGuard\n' \
  > ~/.local/share/opencode/memory/notes/network.md
```

دواتر `/memory sync` بنووسە.

## چی لەبیر دەگیرێت؟

| جۆر | نموونە | کەی بەکاری بهێنە |
| --- | --- | --- |
| `fact` | «ناوچەی کاتی پویا Asia/Tehran ـە» | زانیارییەکی جێگیر |
| `preference` | «وەڵامی کورتی فارسی دەوێت» | حەز و شێواز |
| `decision` | «لەم ڕیپۆدا pnpm بەکاربهێنە، نەک npm» | بڕیارێکی مانەوە |
| `lesson` | «سێرڤەری گەشەپێدان لەسەر Pi پێویستی بە `--host 0.0.0.0` هەیە» | وانەیەکی فێربوو |
| `state` | «ئێستا ماژوولی چاوەڕوانی دەگوازینەوە» | دۆخێکی کاتی |

هەر بیرەوەرییەک دەتوانێت **global** بێت (بۆ هەموو پڕۆژەکان) یان **project** (تەنها بۆ یەک پڕۆژە).

## ئامرازەکان

پلاگینەکە ناوێکی تایبەت بە ناوی `memory` تۆمار دەکات. مۆدێلەکان بە `memory_*` دەیبینن؛ لە Code Mode بە `tools.save`، `tools.search` و هتد.

| ئامراز | کارەکەی |
| --- | --- |
| `memory_save` | ڕاستی، حەز، بڕیار یان وانە پاشەکەوت دەکات |
| `memory_search` | بە وشەی سەرەکی دەگەڕێت، هەڵەی نووسینیش دەگوازێتەوە |
| `memory_list` | لیستی بیرەوەرییەکان: سەرەتا ئەوانەی پین کراون |
| `memory_get` | بیرەوەرییەک یان تێبینییەک بە تەواوی دەخوێنێتەوە |
| `memory_update` | دەق، تاگ، جۆر یان پین دەگۆڕێت |
| `memory_forget` | بیرەوەرییەک بە ناسنامە دەسڕێتەوە |
| `memory_sync` | تێبینییەکان لە نوێوە ئیندێکس دەکات |
| `memory_doctor` | پشکنینی تەندروستی: دووبارەبوونەوە، فایلی ونبوو |
| `memory_stats` | ژمارە، قەبارە و تاگەکان |
| `memory_compact` | بیرەوەرییە نزیکەکان یەک دەخات |
| `memory_extract` | بە مۆدێل ڕاستییەکان دەردەهێنێت و وەک کاندیدا دایاندەنێت (تۆکن) |
| `memory_review` | کاندیداکان دەبینێت، پشتڕاستیان دەکاتەوە یان ڕەتیان دەکاتەوە |

## فەرمانی `/memory`

`/memory` هیچ تۆکنێکی مۆدێل بەکار ناهێنێت — تەنها پەیامێک پیشان دەدات.

```text
/memory                 هەموو شتێک + ئامار
/memory stats           ژمارە و تاگە باوەکان
/memory doctor          پشکنینی تەندروستی
/memory search <وشە>    گەڕان
/memory get <ناسنامە>   خوێندنەوەی یەک بیرەوەری/تێبینی
/memory pin <ناسنامە>   هەمیشە زیاد بکرێت
/memory unpin <ناسنامە> چیتر زیاد نەکرێت
/memory forget <ناسنامە> سڕینەوە (بۆ تێبینی، فایلەکە دەستکاری بکە)
/memory compact         نزیکەکان یەک بخە
/memory sync            تێبینییەکان نوێ بکەرەوە
/memory extract         لە دوایین پەیام دەربهێنە (تۆکن)
/memory review list     کاندیداکانی دەرهێنراو ببینە
/memory review confirm <id>   کاندیدا چالاک بکە
/memory review reject <id>    کاندیدا ڕەت بکەرەوە
/memory cloud status    دۆخی هەوری: provider/دۆخ/auto/دوایین sync/ناکۆکییەکان
/memory cloud sync      هێنان + یەکخستنی سێ-قۆڵی + ناردن
/memory cloud login     بە گووگڵ بچۆژوورەوە (لە براوزەردا)
```

## ☁️ هاوکاتکردنی هەوری ئارەزوومەندانە (فرە ئامێر)

بە بنەڕەت داخراوە؛ هەڵگرتنەوە لوکال هەمیشە سەرچاوەی ڕاستەقینەیە. دوو ڕێگا هەیە، یەکێکیان هەڵبژێرە:

- **فۆڵدەری هاوکاتکراو (بێ چوونەژوورەوە):** ئۆپشنی `"syncFolder"` دابنێ بۆ فۆڵدەرێک کە بە Google Drive desktop یان OneDrive یان Dropbox دەهاوکاتکرێت.
- **چوونەژوورەوە بە گووگڵ:** OAuth clientـێک لە Google Cloud Console دروست بکە (Drive API چالاک بکە؛ جۆری **TVs and Limited Input devices**)، پاشان `"googleClientId"` / `"googleClientSecret"` دابنێ (یان گۆڕاوەکانی `OPENCODE_MEMORY_GOOGLE_CLIENT_ID` / `OPENCODE_MEMORY_GOOGLE_CLIENT_SECRET`) و `/memory cloud login` بنووسە. دەستڕاگەیشتن سنووردارە بۆ فۆڵدەرە نادیارەکەی پلاگینەکە (`drive.appdata`) — نەک Gmail و نەک فایلەکانی ترت، و هیچ هەژمارێکی نوێی پلاگین دروست نابێت.

فەرمانەکان: `/memory cloud login|folder|status|sync|push|pull|auto on|off|logout|purge|private setup|private join <key>|private off`.

**تایبەتی بە ڕاستی:** دۆخی ئاسایی snapshotـێکی JSONـی ئاساییە لە فۆڵدەرە تایبەتەکەی Driveـی خۆتدا؛ بە هەژماری گووگڵت، TLS و پێوانەی Drive دەپارێزرێت — گووگڵ لە ڕووی تەکنیکییەوە دەتوانێت بیخوێنێتەوە. بۆ پێوانەی سەر-بە-سەر (E2EE) دۆخی تایبەت بەکاربهێنە: `/memory cloud private setup` کلیڵی دەرهێنان دروست دەکات (تەنها جارێک پیشان دەدرێت — بیپارێزە)، ئامێرەکانی تر بە `/memory cloud private join <key>` دادەبەسترێن. لە دۆخی تایبەتدا گووگڵ تەنها ciphertext دەبینێت، بەڵام لەدەستدانی کلیڵەکە واتە لەدەستدانی هەورییەکە.

## ڕێکخستن

هەموو ڕێکخستنەکان ئارەزوومەندانەن. ئاگاداربە: `autoExtract` بە بنەڕەت چالاکە؛ بۆ نەکردنی بانگی زیادەی مۆدێل `false`ی بکە.

| ڕێکخستن | بنەڕەت | مانا |
| --- | --- | --- |
| `dataDir` | فایلی داتای OpenCode + `/memory` | شوێنی `memories.sqlite`، فایلی گواستنەوەی JSON ـی کۆن و `backups/` |
| `notesDir` | `<dataDir>/notes` | فایلی تێبینییەکان |
| `maxChars` | `3000` | ئەندازەی لیستی زیادکراو |
| `noteIndexChars` | `600` | ئەندازەی لیستی ناونیشانی تێبینییەکان |
| `backups` | `7` | ژمارەی پاشەکەوتی ڕۆژانە |
| `inject` | `true` | `false` = ئامرازەکان دەمێنن بەڵام هیچ زیاد ناکرێت |
| `autoExtract` | `true` | دوای idleبوونی شێشن، پەیامی کۆتایی بۆ مۆدێلی ڕێکخراو دەنێرێت بۆ دەرهێنان؛ کاندیدا پاشەکەوت دەکرێت، ڕاستەوخۆ چالاک نابێت. `false` بکە بۆ ناچالاککردن. |
| `extractModel` | مۆدێلی ئێستا | مۆدێل بۆ `memory_extract` / `autoExtract` |

## داتاکانم لە کوێن؟

| سیستەم | ڕێگا |
| --- | --- |
| Linux | `$XDG_DATA_HOME/opencode/memory` یان `~/.local/share/opencode/memory` |
| macOS | `~/Library/Application Support/opencode/memory` |
| Windows | `%LOCALAPPDATA%\opencode\memory` |

لەناویدا:

```text
memory/
├── memories.sqlite ← بیرەوەرییە چالاکەکان و کاندیداکان
├── notes/          ← تێبینییەکانت (Markdown)
└── backups/        ← وێنەی JSON ـی ڕۆژانە
```

## تێبینییەکان = ویکیی خۆت

- فایلەکانی `.md` بخە ناو `notes/` (یان `memory_sync` بکە).
- هەر فایلێک دەبێتە یەک تێبینی؛ **ناوی فایل ناونیشانە**.
- تەنها **ناونیشانەکان** زیاد دەکرێن. دەقی تەواو تەنها کاتێک دەخوێندرێتەوە کە پێویست بێت.
- تێبینییەکە دەستکاری بکە و `/memory sync` بنووسە. ناسنامەکان جێگیرن (`note_…`).

## تایبەتی و ئاسایش

- **هەڵگرتنەوە لوکالە؛ syncی هەوری تەنها بە هەڵبژاردنتە.** SQLite، تێبینی و backup ـەکان لەسەر ئامێری خۆتن مادام خۆت هاوکاتکردنی هەوری چالاک نەکەیت (syncFolder یان چوونەژوورەوەی گووگڵ). telemetry هەرگیز نییە.
- **دەرهێنانی خۆکار بە بنەڕەت چالاکە.** کاتێک شێشن idle دەبێت، پەیامی کۆتایی بۆ مۆدێلی ڕێکخراوت دەنێردرێت؛ secret guard، dedupe و سنووری بانگ هەیە. `autoExtract: false` بکە بۆ داخستنی. گەڕان و ranking لوکالن و بانگی مۆدێل ناکەن.
- **نووسین پارێزراوە.** SQLite transaction، پاشەکەوتی JSON ـی ڕۆژانە و چاککردنەوەی خۆکار.
- **پارێزەری نهێنی.** ئەو شتانەی لە وشەی نهێنی، کلیلی API، JWT یان لینکی `user:pass@host` دەچن پاشەکەوت ناکرێن.
- **پاشەکەوتییەکان JSON ی سادەن.** ئەگەر بیرەوەرییەکی هەستیارت سڕیەوە، پاشەکەوتییەکانیش بسڕەوە.

## پرسیارە باوەکان

**بێ ئینتەرنێت کار دەکات؟** هەڵگرتنەوە، گەڕان و context بەڵێ؛ دەرهێنانی خۆکار پێویستی بە مۆدێلی ڕێکخراوە. `autoExtract: false` بکە ئەگەر ناتەوێت بانگی زیادە بکرێت.

**OpenCode خاو دەکات؟** نەخێر، تەنها دەقێکی بچووک زیاد دەکات.

**لەگەڵ هەموو مۆدێلەکان کار دەکات؟** بەڵێ، بەستراوە بە هیچ مۆدێلێک نییە.

**دانیشتنەکانی ترم دەبینێت؟** نەخێر، تەنها ئەوە دەزانێت کە پاشەکەوت کراوە.

**چۆن پاشەکەوت بکەم یان بیگوازمەوە؟** هەموو فایلی `memory/` کۆپی بکە.

**چۆن لە سەرەتاوە دەست پێبکەم؟** `memories.sqlite` (و هەر `memories.json` ـێکی کۆن) و `notes/` بسڕەوە و OpenCode لە نوێوە بکەرەوە.

## بۆ گەشەپێدەران

```sh
bun install
bun test
bun run typecheck
```

- `src/core.ts` — پاشەکەوت، گەڕان، تێبینی، زیادکردن
- `src/index.ts` — پەیوەندی بە OpenCode: ئامرازەکان، `/memory`
- `test/` — تاقیکردنەوەکان

سەیری [CONTRIBUTING.md](CONTRIBUTING.md) و [RELEASE.md](RELEASE.md) بکە.

## مۆڵەتنامە

[MIT](LICENSE) © پویا

<div align="center">

**ئەگەر ئەم پلاگینە کەڵکیت لێ بینی، یەک ⭐ لە GitHub یارمەتیی خەڵکی تر دەدات بۆ دۆزینەوەی.**

</div>
