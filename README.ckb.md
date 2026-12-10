<div align="center">

# 🧠 opencode-memory-local

**بیرگەی درێژخایەن و بەتەواوی ناوخۆیی بۆ OpenCode — یاریدەدەرەکەت لە کۆتاییدا لە بیرت دەکات.**

هەموو شتێک لە فایلی سادە لەسەر کۆمپیوتەری خۆت. بێ هەور، بێ شوێنپێهەڵگرتن، بێ پەیوەندی زیادە لەگەڵ مۆدێل.

[![CI](https://github.com/pouya-nasiri-2008/opencode-memory-local/actions/workflows/ci.yml/badge.svg)](https://github.com/pouya-nasiri-2008/opencode-memory-local/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/pouya-nasiri-2008/opencode-memory-local?color=success)](https://github.com/pouya-nasiri-2008/opencode-memory-local/releases)
[![Tests](https://img.shields.io/badge/tests-21%20passing-brightgreen)](https://github.com/pouya-nasiri-2008/opencode-memory-local/tree/main/test)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[English](README.md) · [فارسی](README.fa.md) · [کوردیی سۆرانی](README.ckb.md) · [Kurdî](README.kmr.md) · [Հայերեն](README.hy.md) · [Ελληνικά](README.el.md)

</div>

---

## ✨ ئەمە چییە؟

OpenCode کاتێک گفتوگۆیەک دەبەسترێت، هەموو شتێک لەبیر دەچێت. ئەم پلاگینە **بیرگەیەکی درێژخایەن**ی پێدەدات:

- **ڕاستییەکان، هەڵبژاردنەکان، بڕیارەکان و وانەکان**ت لە بیر دەگرێت.
- **وردەکاری پڕۆژە** تەنها لەناو فایلی ئەو پڕۆژەیەدا پیشان دەدات.
- فایلێکی **تێبینییەکانی Markdown** هەڵدەگرێت کە خۆت دەتوانیت بخوێنیتەوە و دەستکاری بکەیت.
- بیرەوەرییە پەیوەندیدارەکان **بە خۆکاری** بۆ هەر گفتوگۆیەکی نوێ زیاد دەکات.

```text
تۆ:   لەبیرت بێت بۆ بڵاوکردنەوە Docker بەکار دەهێنم و وەڵامی کورت دەوست دەبێت.
AI:   پاشەکەوت کرا. ✔

— سبەینێ، گفتوگۆی نوێ —

AI:   (پێشوەخت دەزانێت: Docker، وەڵامی کورت)
```

هەموو شتێک **لەسەر ئامێری خۆت** و لە دوو شتی سادەدا پاشەکەوت دەکرێت: یەک فایلی JSON و فایلێکی `.md`.

> 💡 پلاگین تەنها «ئامراز»ە. بیرەوەرییەکان هی خۆتن — هەرگیز لە کۆمپیوتەرەکەت دەرناچن و بۆ GitHub بار ناکرێن.

## 🚀 دامەزراندن

### ئاسانترین ڕێگا (GitHub)

```sh
opencode plugin add github:pouya-nasiri-2008/opencode-memory-local
```

### لە npm

```sh
opencode plugin add opencode-memory-local
```

> 📦 بڵاوکردنەوە لە npm لە ڕێگادایە. دامەزراندن لە GitHub ئێستا کار دەکات.

### بە دەستی

پلاگینەکە زیاد بکە بۆ ڕێکخستنی OpenCode:

```jsonc title="~/.config/opencode/opencode.jsonc"
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["opencode-memory-local"]
}
```

لەگەڵ ڕێکخستنەکان:

```jsonc
{
  "plugins": [
    {
      "package": "opencode-memory-local",
      "options": {
        "maxChars": 3000,
        "autoExtract": false
      }
    }
  ]
}
```

OpenCode خۆی پلاگینەکان دووبارە بار دەکات. `/reload` بارکردنی تەواو دەکات.

**پێداویستی:** OpenCode وەشانی **V2** لەسەر Linux، macOS یان Windows. هەر ئەوەندە.

## ⚡ دەستپێکی خێرا

1. پلاگینەکە دابمەزرێنە و گفتوگۆیەک بکەرەوە.
2. شتێک بڵێ کە شایەنی بیرهێنانەوەیە: «لەبیرت بێت بە Docker بڵاو دەکەمەوە و وەڵامی کورت دەوست دەبێت.»
3. یاریدەدەر پاشەکەوتی دەکات. لە گفتوگۆی داهاتوودا پێشوەخت دەزانێت.
4. `/memory` بکە بۆ بینینی هەموو شتێک.

دەتوانیت تێبینی بە دەستی زیاد بکەیت:

```sh
mkdir -p ~/.local/share/opencode/memory/notes
printf '# تۆڕی من\n- NAS لە 192.168.1.20\n- VPN بە WireGuard\n' \
  > ~/.local/share/opencode/memory/notes/network.md
```

پاشان `/memory sync` بکە.

## 🗂 چی پاشەکەوت دەکرێت؟

| جۆر | نموونە | کەی بەکاربهێنە |
| --- | --- | --- |
| `fact` | «ناوچەی کاتی پویا Asia/Tehran ـە» | زانیاری جێگیر |
| `preference` | «وەڵامی کورتی فارسی دەوست دەبێت» | سلیقە و شێواز |
| `decision` | «لەم ڕیپۆدا pnpm بەکاربهێنە، نەک npm» | هەڵبژاردنی مانەوە |
| `lesson` | «سێرڤەری گەشەپێدان لەسەر Pi پێویستی بە `--host 0.0.0.0` هەیە» | ئەزموونی فێربوو |
| `state` | «ئێستا ماژوولی چاوەڕوانی دەگوازینەوە» | دۆخی کاتی |

هەر بیرەوەرییەک دەتوانێت **global** (هەموو پڕۆژەکان) یان **project** (تەنها یەک فایل) بێت.

## 🛠 ئامرازەکان

پلاگینەکە ناوخۆی `memory` تۆمار دەکات. مۆدێلەکان بە `memory_*` دەیبینن؛ لە Code Mode بە `tools.save`، `tools.search` و هتد.

| ئامراز | کار |
| --- | --- |
| `memory_save` | پاشەکەوتکردنی ڕاستی/هەڵبژاردن/بڕیار/وانە |
| `memory_search` | گەڕان بە وشەی سەرەکی، لەگەڵ هەڵەی نووسین |
| `memory_list` | لیستی بیرەوەرییەکان: سەرەتا پینکراوەکان |
| `memory_get` | خوێندنەوەی تەواوی بیرەوەرییەک یان تێبینییەک |
| `memory_update` | دەستکاری دەق/تاگ، پین، گۆڕینی جۆر |
| `memory_forget` | سڕینەوەی بیرەوەرییەک بە ناسنامە |
| `memory_sync` | دووبارە ئیندێکسکردنی تێبینییەکان |
| `memory_doctor` | پشکنینی تەندروستی ناوخۆیی |
| `memory_stats` | ژمارە، قەبارە و تاگەکان |
| `memory_compact` | یەکخستنی بیرەوەرییە نزیکەکان |
| `memory_extract` | دەرهێنانی ڕاستی بە مۆدێل (بەکارهێنانی تۆکن، ئارەزوومەندانە) |

## 💬 فەرمانی `/memory`

`/memory` **هیچ تۆکنی مۆدێل بەکار ناهێنێت** — تەنها پەیامێک پیشان دەدات.

```text
/memory                 لیستی هەموو + ئامار
/memory stats           ژمارە و تاگە باوەکان
/memory doctor          پشکنینی تەندروستی
/memory search <وشە>    گەڕان
/memory get <ناسنامە>   خوێندنەوەی یەک بیرەوەری/تێبینی
/memory pin <ناسنامە>   هەمیشە زیاد بکرێت
/memory unpin <ناسنامە> زیاد نەکرێت
/memory forget <ناسنامە> سڕینەوە (بۆ تێبینی فایلەکە دەستکاری بکە)
/memory compact         یەکخستنی نزیکەکان
/memory sync            ئیندێکسی نوێی تێبینییەکان
/memory extract         دەرهێنان لە دوایین پەیام (تۆکن)
```

## ⚙️ ڕێکخستن

هەموو هەڵبژاردنەکان ئارەزوومەندانەن و بنەڕەتەکان پارێزراون.

| هەڵبژاردن | بنەڕەت | مانا |
| --- | --- | --- |
| `dataDir` | فایلی داتای OpenCode + `/memory` | شوێنی `memories.json` و `backups/` |
| `notesDir` | `<dataDir>/notes` | فایلی تێبینییەکانی Markdown |
| `maxChars` | `3000` | سنووری قەبارەی لیستی زیادکراو |
| `noteIndexChars` | `600` | سنووری لیستی ناونیشانی تێبینییەکان |
| `backups` | `7` | ژمارەی پاشەکەوتی ڕۆژانە |
| `inject` | `true` | `false` = ئامرازەکان دەمێنن بەڵام زیاد ناکرێت |
| `autoExtract` | `false` | دەرهێنانی خۆکاری دوای هەر نۆرە (پەیوەندی زیادە) |
| `extractModel` | مۆدێلی ئێستا | مۆدێل بۆ `memory_extract` / `autoExtract` |

## 📍 داتاکان لەکوێن؟

| سیستەم | ڕێگا |
| --- | --- |
| Linux | `$XDG_DATA_HOME/opencode/memory` یان `~/.local/share/opencode/memory` |
| macOS | `~/Library/Application Support/opencode/memory` |
| Windows | `%LOCALAPPDATA%\opencode\memory` |

لەناویدا:

```text
memory/
├── memories.json   ← هەموو بیرەوەرییەکان
├── notes/          ← تێبینییەکانی Markdown
└── backups/        ← ڕۆژانە یەک پاشەکەوت
```

## 🗒 تێبینییەکان = ویکی کەسی تۆ

- فایلەکانی `.md` بخە ناو `notes/` (یان `memory_sync` بکە).
- هەر فایلێک دەبێتە یەک تێبینی؛ **ناوی فایل ناونیشانە**.
- تەنها **ناونیشانەکان** زیاد دەکرێن. دەقی تەواو تەنها کاتێک پێویست بێت دەخوێندرێتەوە.
- تێبینییەکە دەستکاری بکە و `/memory sync` بکە. ناسنامەکان جێگیرن (`note_…`).

## 🔒 پاراستنی تایبەتی و ئاسایش

- **١٠٠٪ ناوخۆیی.** هیچ شتێک بار ناکرێت. نە هەژمار، نە هەور، نە ئامار.
- **بێ پەیوەندی زیادە لەگەڵ مۆدێل** بە بنەڕەت (`autoExtract` داخراوە).
- **نووسینی پارێزراو.** فایلی کاتی + `fsync` + `rename`، پاشەکەوتی ڕۆژانە و چاککردنەوەی خۆکار.
- **پارێزەری نهێنی.** شتێک کە لە وشەی نهێنی، کلیلی API، JWT یان لینکی `user:pass@host` بچێت پاشەکەوت ناکرێت.
- **پاشەکەوتی JSON سادەن.** ئەگەر بیرەوەرییەکی هەستیارت سڕیەوە، پاشەکەوتییەکانیش بسڕەوە.

## ❓ پرسیارە باوەکان

**بێ ئینتەرنێت کار دەکات؟** بەڵێ. هەموو شتێک ناوخۆییە.

**گفتوگۆکان خاو دەکات؟** نەخێر. تەنها بلۆکێکی دەقی بچووک زیاد دەکات.

**لەگەڵ هەر مۆدێلێک کار دەکات؟** بەڵێ، سەربەخۆیە لە مۆدێل.

**گفتوگۆکانی ترت دەزانێت؟** نەخێر. تەنها ئەوە دەزانێت کە پاشەکەوت کراوە.

**چۆن پاشەکەوت بگرم یان بیگوازمەوە؟** هەموو فایلی `memory/` کۆپی بکە.

**چۆن لە سفرەوە دەست پێبکەم؟** `memories.json` و `notes/` بسڕەوە و OpenCode دووبارە بکەرەوە.

## 🧑‍💻 گەشەپێدان

```sh
bun install
bun test
bun run typecheck
```

- `src/core.ts` — پاشەکەوت، گەڕان، تێبینییەکان، زیادکردن
- `src/index.ts` — پەیوەندی بە OpenCode: ئامرازەکان، `/memory`
- `test/` — تاقیکردنەوەکان

بڕوانە [CONTRIBUTING.md](CONTRIBUTING.md) و [RELEASE.md](RELEASE.md).

## 📄 مۆڵەت

[MIT](LICENSE) © پویا

<div align="center">

**ئەگەر ئەم پلاگینە یارمەتیت دا، ⭐یەک لە GitHub وا دەکات ئاسانتر بیدۆزرێتەوە.**

</div>
