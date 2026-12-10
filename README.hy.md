<div align="center">

# 🧠 opencode-memory-local

**Տեղային (local-first) երկարաժամկետ հիշողություն OpenCode-ի համար — քո օգնականը վերջապես հիշում է քեզ։**

Ամեն ինչ պարզ ֆայլերում՝ քո համակարգչում։ Առանց ամպի, առանց հսկողության, առանց լրացուցիչ մոդելային կանչերի։

[![CI](https://github.com/pouya-nasiri-2008/opencode-memory-local/actions/workflows/ci.yml/badge.svg)](https://github.com/pouya-nasiri-2008/opencode-memory-local/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/pouya-nasiri-2008/opencode-memory-local?color=success)](https://github.com/pouya-nasiri-2008/opencode-memory-local/releases)
[![Tests](https://img.shields.io/badge/tests-21%20passing-brightgreen)](https://github.com/pouya-nasiri-2008/opencode-memory-local/tree/main/test)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[English](README.md) · [فارسی](README.fa.md) · [کوردیی سۆرانی](README.ckb.md) · [Kurdî](README.kmr.md) · [Հայերեն](README.hy.md) · [Ελληνικά](README.el.md)

</div>

---

## ✨ Ի՞նչ է սա։

OpenCode-ը մոռանում է ամեն ինչ, երբ զրույցն ավարտվում է։ Այս plugin-ը նրան տալիս է **երկարաժամկետ հիշողություն**։

- Հիշում է **փաստեր, նախընտրություններ, որոշումներ և դասեր** քո մասին։
- **Նախագծի մանրամասները** ցույց է տալիս միայն այդ պանակում։
- Պահում է **Markdown նշումների** պանակ, որը կարող ես ինքդ կարդալ և խմբագրել։
- Համապատասխան հիշողությունները **ավտոմատ** ավելացնում է յուրաքանչյուր նոր զրույցի։

```text
Դու:  Հիշիր, որ տեղադրումը անում եմ Docker-ով և սիրում եմ կարճ պատասխաններ։
AI:   Պահվեց։ ✔

— վաղը, նոր զրույց —

AI:   (արդեն գիտի՝ Docker, կարճ պատասխաններ)
```

Ամեն ինչ պահվում է **քո սարքում**՝ երկու պարզ բանում՝ JSON ֆայլ և `.md` ֆայլերի պանակ։

> 💡 Plugin-ը միայն «գործիք» է։ Հիշողությունները քոնն են — երբեք չեն լքի քո համակարգիչը և չեն վերբեռնվի GitHub։

## 🚀 Տեղադրում

### Հեշտ ճանապարհ (GitHub)

```sh
opencode plugin add github:pouya-nasiri-2008/opencode-memory-local
```

### npm-ից

```sh
opencode plugin add opencode-memory-local
```

> 📦 npm-ով հրապարակումը ճանապարհին է։ GitHub-ից տեղադրումն արդեն աշխատում է։

### Ձեռքով

Ավելացրու plugin-ը OpenCode-ի կարգավորումներում՝

```jsonc title="~/.config/opencode/opencode.jsonc"
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["opencode-memory-local"]
}
```

Կարգավորումներով՝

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

OpenCode-ը ինքն է վերաբեռնում plugin-ները։ `/reload`-ը ստիպում է ամբողջական վերաբեռնում։

**Պահանջ.** OpenCode **V2**՝ Linux, macOS կամ Windows-ում։ Այսքանը։

## ⚡ Արագ մեկնարկ

1. Տեղադրիր plugin-ը և բացիր զրույց։
2. Ասա մի բան, որ արժե հիշել՝ «Հիշիր, որ տեղադրումը անում եմ Docker-ով և սիրում եմ կարճ պատասխաններ»։
3. Օգնականը պահում է։ Հաջորդ զրույցում արդեն գիտի։
4. Գրիր `/memory`՝ պահվածը տեսնելու համար։

Կարող ես նշումներ ավելացնել նաև ձեռքով՝

```sh
mkdir -p ~/.local/share/opencode/memory/notes
printf '# Իմ ցանցը\n- NAS՝ 192.168.1.20\n- VPN՝ WireGuard\n' \
  > ~/.local/share/opencode/memory/notes/network.md
```

Ապա գրիր `/memory sync`։

## 🗂 Ի՞նչ է պահվում։

| Տեսակ | Օրինակ | Երբ օգտագործել |
| --- | --- | --- |
| `fact` | «Pouya-ի ժամային գոտին Asia/Tehran է» | Կայուն տեղեկություն |
| `preference` | «Սիրում է կարճ պատասխաններ» | Ճաշակ և ոճ |
| `decision` | «Այս repo-ում օգտագործել pnpm, ոչ npm» | Մշտական ընտրություն |
| `lesson` | «Dev server-ը Pi-ի վրա պահանջում է `--host 0.0.0.0`» | Սովորած դասեր |
| `state` | «Հիմա տեղափոխում ենք auth մոդուլը» | Ժամանակավոր վիճակ |

Յուրաքանչյուր հիշողություն կարող է լինել **global** (բոլոր նախագծերում) կամ **project** (միայն մեկ պանակում)։

## 🛠 Գործիքներ

Plugin-ը գրանցում է `memory` namespace։ Մոդելները տեսնում են `memory_*` անուններով, Code Mode-ում՝ `tools.save`, `tools.search` և այլն։

| Գործիք | Ինչ է անում |
| --- | --- |
| `memory_save` | Պահում է փաստ/նախընտրություն/որոշում/դաս |
| `memory_search` | Որոնում է բանալի բառով՝ հանդուրժելով վրիպակները |
| `memory_list` | Հիշողությունների ցանկ՝ սկզբում pin-վածները |
| `memory_get` | Կարդում է ամբողջ հիշողությունը կամ նշումը |
| `memory_update` | Փոխում է տեքստ/պիտակ, pin, տեսակ |
| `memory_forget` | Ջնջում է հիշողությունը ID-ով |
| `memory_sync` | Վերաինդեքսավորում է նշումները |
| `memory_doctor` | Տեղային ստուգում՝ կրկնօրինակներ, բացակայող ֆայլեր |
| `memory_stats` | Քանակ, չափ, պիտակներ |
| `memory_compact` | Միավորում է մոտ հիշողությունները |
| `memory_extract` | Մոդելով փաստեր հանում (tokens, ըստ ցանկության) |

## 💬 `/memory` հրամանը

`/memory`-ը **ոչ մի մոդելային token չի ծախսում** — պարզապես հաղորդագրություն է ցույց տալիս։

```text
/memory                 ամբողջ ցանկը + վիճակագրություն
/memory stats           քանակ և հիմնական պիտակներ
/memory doctor          ստուգում
/memory search <բառ>    որոնում
/memory get <ID>        կարդալ մեկ հիշողություն/նշում
/memory pin <ID>        միշտ ավելացնել
/memory unpin <ID>      չավելացնել
/memory forget <ID>     ջնջել (նշումների համար խմբագրիր ֆայլը)
/memory compact         միավորել մոտերը
/memory sync            նշումների նոր ինդեքս
/memory extract         վերջին հաղորդագրից հանել (tokens)
```

## ⚙️ Կարգավորում

Բոլոր տարբերակները ըստ ցանկության են, լռելյայնները՝ ապահով։

| Տարբերակ | Լռելյայն | Իմաստ |
| --- | --- | --- |
| `dataDir` | OpenCode-ի տվյալների պանակ + `/memory` | Որտեղ են `memories.json` և `backups/` |
| `notesDir` | `<dataDir>/notes` | Markdown նշումների պանակ |
| `maxChars` | `3000` | Ավելացվող ցանկի չափի սահման |
| `noteIndexChars` | `600` | Նշումների վերնագրերի ինդեքսի սահման |
| `backups` | `7` | Օրական backup-ների քանակ |
| `inject` | `true` | `false` = գործիքները մնում են, բայց չի ավելացվում |
| `autoExtract` | `false` | Ամեն հերթից հետո ավտոմատ հանում (լրացուցիչ կանչ) |
| `extractModel` | ընթացիկ մոդել | Մոդել `memory_extract` / `autoExtract`-ի համար |

## 📍 Որտե՞ղ են տվյալներս։

| Համակարգ | Ուղի |
| --- | --- |
| Linux | `$XDG_DATA_HOME/opencode/memory` կամ `~/.local/share/opencode/memory` |
| macOS | `~/Library/Application Support/opencode/memory` |
| Windows | `%LOCALAPPDATA%\opencode\memory` |

Ներսում՝

```text
memory/
├── memories.json   ← բոլոր հիշողությունները
├── notes/          ← քո Markdown նշումները
└── backups/        ← օրական մեկ backup
```

## 🗒 Նշումներ = քո անձնական վիքին

- Տեղադրիր `.md` ֆայլերը `notes/` պանակում (կամ գրիր `memory_sync`)։
- Յուրաքանչյուր ֆայլ դառնում է մեկ նշում. **ֆայլի անունը վերնագիրն է**։
- Ավելացվում են միայն **վերնագրերը**։ Ամբողջ տեքստը կարդացվում է միայն անհրաժեշտության դեպքում։
- Խմբագրիր նշումը և գրիր `/memory sync`։ ID-ները կայուն են (`note_…`)։

## 🔒 Գաղտնիություն և անվտանգություն

- **100% տեղային։** Ոչինչ չի վերբեռնվում։ Ոչ հաշիվ, ոչ ամպ, ոչ վերլուծություն։
- **Առանց լրացուցիչ մոդելային կանչերի** լռելյայն (`autoExtract`-ը անջատված է)։
- **Ապահով գրառում։** Ժամանակավոր ֆայլ + `fsync` + `rename`, օրական backup և ավտոմատ վերականգնում։
- **Գաղտնիքների պաշտպան։** Չի պահում գաղտնաբառերի, API բանալիների, JWT-ների և `user:pass@host` հղումների նման բաներ։
- **Backup-ները սովորական JSON են։** Եթե զգայուն հիշողություն ջնջեցիր, backup-ներն էլ ջնջիր։

## ❓ Հաճախ տրվող հարցեր

**Աշխատում է առանց ինտերնետի՞։** Այո։ Ամեն ինչ տեղային է։

**Դանդաղեցնում է զրույցնե՞րը։** Ոչ։ Ավելացնում է մի փոքր տեքստ և ոչ մի լրացուցիչ հարցում։

**Աշխատում է ցանկացած մոդելի հետ՞։** Այո, անկախ է մոդելից։

**Գիտի՞ իմ մյուս զրույցները։** Ոչ։ Միայն այն, ինչ պահվել է հիշողության մեջ։

**Ինչպե՞ս backup անել կամ տեղափոխել։** Պատճենիր ամբողջ `memory/` պանակը։

**Ինչպե՞ս սկսել զրոյից։** Ջնջիր `memories.json`-ը և `notes/`-ը, ապա վերագործարկիր OpenCode-ը։

## 🧑‍💻 Մշակում

```sh
bun install
bun test
bun run typecheck
```

- `src/core.ts` — պահում, որոնում, նշումներ, ներարկում
- `src/index.ts` — կապը OpenCode-ի հետ՝ գործիքներ, `/memory`
- `test/` — թեստեր

Տես [CONTRIBUTING.md](CONTRIBUTING.md) և [RELEASE.md](RELEASE.md)։

## 📄 Արտոնագիր

[MIT](LICENSE) © Pouya

<div align="center">

**Եթե այս plugin-ը օգնեց, GitHub-ում ⭐-ը կօգնի ուրիշներին գտնել այն։**

</div>
