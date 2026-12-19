<div align="center">

# 🧠 opencode-memory-local

**Տեղային (local-first) երկարաժամկետ հիշողություն OpenCode-ի համար — քո օգնականը վերջապես հիշում է քեզ։**

SQLite հիշողություններ և Markdown նշումներ՝ քո համակարգչում։ Ամպային համաժամացումը ընտրովի է և լռելյայն անջատված․ telemetry չկա։ Որոնումն ու դասակարգումը տեղային են. ավտոմատ extraction-ի ցանցային բացառությունը բացատրված է ստորև։

[![CI](https://github.com/pouya-nasiri-2008/opencode-memory-local/actions/workflows/ci.yml/badge.svg)](https://github.com/pouya-nasiri-2008/opencode-memory-local/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/pouya-nasiri-2008/opencode-memory-local?color=success)](https://github.com/pouya-nasiri-2008/opencode-memory-local/releases)
[![Tests](https://img.shields.io/badge/tests-226%20passing-brightgreen)](https://github.com/pouya-nasiri-2008/opencode-memory-local/tree/main/test)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[English](README.md) · [کوردیی سۆرانی](README.ckb.md) · [Kurdî](README.kmr.md) · [Հայերեն](README.hy.md) · [Ελληνικά](README.el.md)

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

Ակտիվ հիշողությունները պահվում են SQLite ֆայլում (`memories.sqlite`), իսկ նշումները՝ Markdown ֆայլերում։ Backup-ներն ու export-ները պարզ JSON են։

> 💡 Պահված հիշողությունները մնում են այս սարքում։ Եթե auto-extraction-ը միացված է, վերջին user հաղորդագրությունն ուղարկվում է քո կարգավորված մոդելին․ ոչինչ չի վերբեռնվում GitHub։

## 🚀 Տեղադրում

### Հեշտ ճանապարհ (GitHub)

```sh
opencode plugin add github:pouya-nasiri-2008/opencode-memory-local
```

### Ձեռքով

Ավելացրու plugin-ը OpenCode-ի կարգավորումներում՝

```jsonc title="~/.config/opencode/opencode.jsonc"
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["github:pouya-nasiri-2008/opencode-memory-local#main"]
}
```

Կարգավորումներով (այս օրինակում ավտոմատ extraction-ն անջատված է)՝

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

OpenCode-ը ինքն է վերաբեռնում plugin-ները։ `/reload`-ը ստիպում է ամբողջական վերաբեռնում։

**Պահանջ.** OpenCode **V2**՝ Linux, macOS կամ Windows-ում։ Այսքանը։

### Հեռացում (Uninstall)

```sh
opencode plugin remove github:pouya-nasiri-2008/opencode-memory-local#main
```

Հետո վերագործարկիր OpenCode-ը։ Հիշողություններդ մնում են տվյալների թղթապանակում, մինչև դու ինքդ ջնջես այն։

## ⚡ Արագ մեկնարկ

1. Տեղադրիր plugin-ը և բացիր զրույց։
2. Ասա մի բան, որ արժե հիշել՝ «Հիշիր, որ տեղադրումը անում եմ Docker-ով և սիրում եմ կարճ պատասխաններ»։
3. Օգնականը պահում է։ Հաջորդ զրույցում արդեն գիտի։
4. Գրիր `/memory`՝ պահվածը տեսնելու համար։

**Auto-extraction:** լռելյայն միացված է․ երբ սեսիան idle է, վերջին user հաղորդագրությունն ուղարկվում է կարգավորված մոդելին։ Արդյունքները candidates են և մինչև հաստատվելը ակտիվ չեն դառնում։ Ստուգիր `/memory review list`-ով, հետո ընտրիր `confirm` կամ `reject`։ Լրացուցիչ կանչերը փակելու համար դիր `autoExtract: false`։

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
| `memory_extract` | Մոդելով փաստեր է հանում և դնում candidates (tokens) |
| `memory_review` | Ցույց է տալիս candidates-ը՝ հաստատել կամ մերժել |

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
/memory review list     տեսնել extraction candidates-ը
/memory review confirm <ID>   հաստատել candidate-ը
/memory review reject <ID>    մերժել candidate-ը
/memory cloud status    ամպի վիճակը: provider/ռեժիմ/auto/վերջին sync/կոնֆլիկտներ
/memory cloud sync      քաշել + եռակողմանի միավորում + ուղարկել
/memory cloud login     մուտք Google-ով (բրաուզերում)
```

## ☁️ Ընտրովի ամպային համաժամացում (բազմասարք)

Լռելյայն անջատված է․ տեղային պահեստը միշտ հիմնական աղբյուրն է։ Երկու տարբերակ կա՝ ընտրիր մեկը։

- **Համաժամեցվող թղթապանակ (առանց մուտքի):** սահմանիր `"syncFolder"` տարբերակը Google Drive desktop-ի, OneDrive-ի կամ Dropbox-ի հետ համաժամացվող թղթապանակի վրա։
- **Մուտք Google-ով:** ստեղծիր OAuth client Google Cloud Console-ում (միացրու Drive API-ը; տեսակը՝ **TVs and Limited Input devices**), հետո սահմանիր `"googleClientId"` / `"googleClientSecret"` (կամ `OPENCODE_MEMORY_GOOGLE_CLIENT_ID` / `OPENCODE_MEMORY_GOOGLE_CLIENT_SECRET` env փոփոխականները) և գրիր `/memory cloud login`։ Մուտքը միայն plugin-ի թաքնված Drive թղթապանակին է սահմանափակվում (`drive.appdata`)՝ ոչ Gmail, ոչ քո մյուս ֆայլերը, և plugin-ի առանձին հաշիվ մի ստեղծվում։

Հրամաններ՝ `/memory cloud login|folder|status|sync|push|pull|auto on|off|logout|purge|private setup|private join <key>|private off`։

**Գաղտնիությունը ազնվորեն:** ստանդարտ ռեժիմը պարզ JSON snapshot է քո Drive-ի սեփական թղթապանակում՝ պաշտպանված քո Google հաշվով, TLS-ով և Drive-ի կոդավորմամբ․ Google-ը տեխնիկապես կարող է կարդալ այն։ End-to-end կոդավորման համար օգտագործիր մասնավոր ռեժիմը՝ `/memory cloud private setup` ստեղծում է վերականգնման բանալի (ցուցադրվում է մեկ անգամ՝ պահիր ապահով), մյուս սարքերը միանում են `/memory cloud private join <key>`-ով։ Մասնավոր ռեժիմում Google-ը տեսնում է միայն ciphertext, բայց բանալին կորցնելը նշանակում է կորցնել ամպային պատճենը։

## ⚙️ Կարգավորում

Բոլոր տարբերակները կամընտիր են։ Նշում․ `autoExtract`-ը լռելյայն միացված է․ մոդելի լրացուցիչ կանչերը չուզելու դեպքում դիր `false`։

| Տարբերակ | Լռելյայն | Իմաստ |
| --- | --- | --- |
| `dataDir` | OpenCode-ի տվյալների պանակ + `/memory` | Որտեղ են `memories.sqlite`, հին migration ֆայլերը և `backups/` |
| `notesDir` | `<dataDir>/notes` | Markdown նշումների պանակ |
| `maxChars` | `3000` | Ավելացվող ցանկի չափի սահման |
| `noteIndexChars` | `600` | Նշումների վերնագրերի ինդեքսի սահման |
| `backups` | `7` | Օրական backup-ների քանակ |
| `inject` | `true` | `false` = գործիքները մնում են, բայց չի ավելացվում |
| `autoExtract` | `true` | Երբ սեսիան idle է դառնում, վերջին user հաղորդագրությունն ուղարկում է ընտրված մոդելին extraction-ի համար․ արդյունքը candidate է, ոչ թե անմիջապես ակտիվ հիշողություն։ `false`՝ անջատելու համար։ |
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
├── memories.sqlite ← ակտիվ հիշողություններ և candidates
├── notes/          ← քո Markdown նշումները
└── backups/        ← օրական JSON snapshots
```

## 🗒 Նշումներ = քո անձնական վիքին

- Տեղադրիր `.md` ֆայլերը `notes/` պանակում (կամ գրիր `memory_sync`)։
- Յուրաքանչյուր ֆայլ դառնում է մեկ նշում. **ֆայլի անունը վերնագիրն է**։
- Ավելացվում են միայն **վերնագրերը**։ Ամբողջ տեքստը կարդացվում է միայն անհրաժեշտության դեպքում։
- Խմբագրիր նշումը և գրիր `/memory sync`։ ID-ները կայուն են (`note_…`)։

## 🔒 Գաղտնիություն և անվտանգություն

- **Պահեստավորումը տեղային է․ cloud sync-ը միայն քո ընտրությամբ է։** SQLite-ը, նշումներն ու backups-ը մնում են քո սարքում, քանի դեռ չես միացրել ամպային համաժամացումը (syncFolder կամ Google մուտք)։ Telemetry երբեք չկա։
- **Auto-extraction-ը լռելյայն միացված է։** Երբ սեսիան idle է, վերջին user հաղորդագրությունն ուղարկվում է կարգավորված մոդելին․ secret guard, dedupe և rate limit կան։ Սահմանիր `autoExtract: false`, եթե չես ուզում այդ լրացուցիչ կանչը։ Որոնումն ու ranking-ը տեղային են և մոդել չեն կանչում։
- **Ապահով գրառում։** SQLite transactions, օրական JSON backup և ավտոմատ վերականգնում։
- **Գաղտնիքների պաշտպան։** Չի պահում գաղտնաբառերի, API բանալիների, JWT-ների և `user:pass@host` հղումների նման բաներ։
- **Backup-ները սովորական JSON են։** Եթե զգայուն հիշողություն ջնջեցիր, backup-ներն էլ ջնջիր։

## ❓ Հաճախ տրվող հարցեր

**Աշխատում է առանց ինտերնետի՞։** Պահեստավորումը, որոնումն ու injection-ը՝ այո։ Auto-extraction-ին պետք է ընտրված մոդելը․ `autoExtract: false`՝ լրացուցիչ կանչերը փակելու համար։

**Դանդաղեցնում է զրույցնե՞րը։** Ոչ։ Ավելացնում է մի փոքր տեքստ և ոչ մի լրացուցիչ հարցում։

**Աշխատում է ցանկացած մոդելի հետ՞։** Այո, անկախ է մոդելից։

**Գիտի՞ իմ մյուս զրույցները։** Ոչ։ Միայն այն, ինչ պահվել է հիշողության մեջ։

**Ինչպե՞ս backup անել կամ տեղափոխել։** Պատճենիր ամբողջ `memory/` պանակը։

**Ինչպե՞ս սկսել զրոյից։** Ջնջիր `memories.sqlite`-ը (և եթե կա՝ հին `memories.json`-ը) ու `notes/`-ը, ապա վերագործարկիր OpenCode-ը։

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
