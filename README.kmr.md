<div align="center">

# 🧠 opencode-memory-local

**Bîrgeheke demdirêj ji bo OpenCode — bi tevahî li ser amûra te.**

Alîkarê te êdî tiştên girîng ji bîr nake: navê te, karê te, biryarên te û wan dersên ku te fêr bûyî.

[![CI](https://github.com/pouya-nasiri-2008/opencode-memory-local/actions/workflows/ci.yml/badge.svg)](https://github.com/pouya-nasiri-2008/opencode-memory-local/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/pouya-nasiri-2008/opencode-memory-local?color=success)](https://github.com/pouya-nasiri-2008/opencode-memory-local/releases)
[![Tests](https://img.shields.io/badge/tests-226%20passing-brightgreen)](https://github.com/pouya-nasiri-2008/opencode-memory-local/tree/main/test)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[English](README.md) · [کوردیی سۆرانی](README.ckb.md) · [Kurdî](README.kmr.md) · [Հայերեն](README.hy.md) · [Ελληνικά](README.el.md)

</div>

---

> **Bi kurtî:** ev pêvekek e ji bo OpenCode ku tiştên girîng tîne bîra te û di her sohbeta nû de wan vedigerîne. Bîranîn di SQLite de û nîşe di Markdown de li ser amûra te dimînin; senkrona ewrî bijarte ye (bêyî mîhengkirinê tu daneyek ji amûrê dernakeve).

## Ev ji bo çi ye?

OpenCode gava sohbetek xilas dibe, her tiştî ji bîr dike. Ev pêvek wê dike ku:

- tiştên girîng ji bîr neke — nav, kar, tercîh, biryar û wan dersên ku te fêr bûyî.
- agahdariya projeyekê tenê di nav wê peldankê de nîşan bide.
- peldankeke nîşeyan biparêze ku tu bi xwe dikarî bixwînî û biguherînî.
- di her sohbeta nû de, tiştên pêwîst bi xweber bîne bîra te.

Wek mînak:

```text
Tu:  Bîr bike ku ez bi Docker belav dikim û bersivên kurt dixwazim.
AI:  Tomar bû ✔

— sibê, sohbeta nû —

AI:  (berê dizane: Docker, bersivên kurt)
```

Bîranînên çalak di pelê SQLite (`memories.sqlite`) de ne, nîşe pelên Markdown in; backup û export jî JSON in.

> 💡 Bîranînên tomarkirî li ser vê amûrê dimînin. Heke auto-extraction vekirî be, peyama dawî diçe cem modela te ya mîhengkirî; tu tiştî li GitHub nayê barkirin.

## Tu çawa saz dikî?

### Rêya herî hêsan (GitHub)

```sh
opencode plugin add github:pouya-nasiri-2008/opencode-memory-local
```

### Bi destan

Pêvekê li mîhenga OpenCode zêde bike:

```jsonc title="~/.config/opencode/opencode.jsonc"
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["github:pouya-nasiri-2008/opencode-memory-local#main"]
}
```

Bi mîhengan (ev mînak `autoExtract`ê vedigire):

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

OpenCode pêvekan bi xwe nû dike. `/reload` her tiştî ji nû ve bar dike.

**Pêwîstî:** tenê OpenCode **V2**, li ser Linux, macOS an Windows.

### Rakirin (Uninstall)

```sh
opencode plugin remove github:pouya-nasiri-2008/opencode-memory-local#main
```

Paşê OpenCode ji nû ve veke. Bîranînên te di pela daneyê de dimînin heta tu bi xwe jê bibî.

## Zû dest pê bike

1. Pêvekê saz bike û sohbetekê veke.
2. Tiştekî girîng bibêje: «Bîr bike ku ez bi Docker belav dikim û bersivên kurt dixwazim.»
3. Alîkar tomar dike û di sohbeta bê de berê dizane.
4. `/memory` binivîse da ku her tiştê tomarkirî bibînî.

**Auto-extraction:** bi xwerû vekirî ye; dema danişîn idle dibe peyama dawî diçe cem modela te ya mîhengkirî. Encaman wek candidates tên parastin û heta piştrastkirinê çalak nabin. `/memory review list` bike, paşê `confirm` an `reject`; ji bo bangên zêde, `autoExtract: false` mîheng bike.

Tu dikarî bi destan jî nîşe zêde bikî:

```sh
mkdir -p ~/.local/share/opencode/memory/notes
printf '# Tora min\n- NAS li 192.168.1.20\n- VPN bi WireGuard\n' \
  > ~/.local/share/opencode/memory/notes/network.md
```

Paşê `/memory sync` binivîse.

## Çi tê bîra wê?

| Cure | Nimûne | Kengî bikar bîne |
| --- | --- | --- |
| `fact` | «Herêma demjimêrê ya Pouya Asia/Tehran e» | Agahdariya sabit |
| `preference` | «Bersivên kurt ên farisî dixwaze» | Tercîh û şêwe |
| `decision` | «Di vê repo de pnpm, ne npm» | Biryareke mayînde |
| `lesson` | «Servera pêşvebirinê li ser Pi `--host 0.0.0.0` hewce dike» | Derseke fêrbûyî |
| `state` | «Niha modûla nasnameyê tê guhertin» | Rewşeke demkî |

Her bîranîn dikare **global** be (ji bo hemû projeyan) an **project** (tenê ji bo projeyekê).

## Amûr

Pêvek navek taybet bi navê `memory` tomar dike. Model wan wek `memory_*` dibînin; di Code Mode de wek `tools.save`, `tools.search` û hwd.

| Amûr | Karê wê |
| --- | --- |
| `memory_save` | Rastî, tercîh, biryar an dersê tomar dike |
| `memory_search` | Bi peyva sereke lê digere, şaşiyên nivîsê jî dihewîne |
| `memory_list` | Lîsteya bîranînan: pêşî yên pinbûyî |
| `memory_get` | Bîranînek an nîşeyekê bi tevahî dixwîne |
| `memory_update` | Nivîs, tag, cure an pin diguhere |
| `memory_forget` | Bîranînekê bi nasnameyê jê dibe |
| `memory_sync` | Nîşeyan ji nû ve îndeks dike |
| `memory_doctor` | Kontrola tenduristiyê: dubare, pelên winda |
| `memory_stats` | Hejmar, mezinahî û tag |
| `memory_compact` | Bîranînên nêzî hev yek dike |
| `memory_extract` | Bi modelê rastiyan derdixe û wek candidate datîne (token) |
| `memory_review` | Candidates dibîne, piştrast dike an red dike |

## Fermana `/memory`

`/memory` tu tokenên modelê xerc nake — tenê peyamekê nîşan dide.

```text
/memory                 hemû tişt + statîstîk
/memory stats           hejmar û tagên sereke
/memory doctor          kontrola tenduristiyê
/memory search <peyv>   lêgerîn
/memory get <nasname>   xwendina bîranînek/nîşeyek
/memory pin <nasname>   her tim were zêdekirin
/memory unpin <nasname> êdî neyê zêdekirin
/memory forget <nasname> jêbirin (ji bo nîşeyê, pelê biguhere)
/memory compact         yên nêzî hev yek bike
/memory sync            nîşeyan nû bike
/memory extract         ji peyama dawî derxe (tokens)
/memory review list     candidates bibîne
/memory review confirm <id>   candidate çalak bike
/memory review reject <id>    candidate red bike
/memory cloud status    rewşa ewrî: provider/mod/auto/senkrona dawî/nakokî
/memory cloud sync      bîne + yekkirina sê-alî + bişîne
/memory cloud login     bi Google têkeve (di gerokê de)
```

## ☁️ Senkronîzasyona ewrî ya bijarte (pir-amûr)

Bi xwerû girtî ye; tomarkirina lokal her tim çavkaniya rastîn e. Du rê hene, yekê hilbijêre:

- **Pela senkronîzekirî (bêyî têketinê):** vebijarka `"syncFolder"` deyne bo pelek ku bi Google Drive desktop, OneDrive an Dropbox tê senkronîze kirin.
- **Têketina bi Google:** di Google Cloud Console de OAuth clientek çêke (Drive API çalak bike; cure **TVs and Limited Input devices**), paşê `"googleClientId"` / `"googleClientSecret"` deyne (an env `OPENCODE_MEMORY_GOOGLE_CLIENT_ID` / `OPENCODE_MEMORY_GOOGLE_CLIENT_SECRET`) û `/memory cloud login` binivîse. Destûr tenê bi pela veşartî ya pêvekê re sînorkirî ye (`drive.appdata`) — na Gmail, ne pelên te yên din, û hesabekî nû yê pêvekê tune ye.

Ferman: `/memory cloud login|folder|status|sync|push|pull|auto on|off|logout|purge|private setup|private join <key>|private off`.

**Nepenîtî bi rastî:** moda normal snapshotek JSON a sade ye di pela Drive a te ya taybet de; bi hesabê Google, TLS û şîfrekirina Drive tê parastin — Google ji aliyê teknîkî ve dikare bixwîne. Ji bo şîfrekirina serî-bi-serî (E2EE) moda taybet bikar bîne: `/memory cloud private setup` mifteyeke vegerandinê çêdike (tenê carekê tê nîşandan — biparêze), amûrên din bi `/memory cloud private join <key>` tevlî dibin. Di moda taybet de Google tenê ciphertext dibîne, lê windakirina miftê tê wateya windakirina kopiya ewrî.

## Mîheng

Hemû mîheng bijarte ne. Têbînî: `autoExtract` bi xwerû vekirî ye; `false` bike heke tu bangên zêde yên modelê naxwazî.

| Mîheng | Xwerû | Wate |
| --- | --- | --- |
| `dataDir` | pela daneya OpenCode + `/memory` | Cihê `memories.sqlite`, pelên JSON ên kevn ên koçkirinê, û `backups/` |
| `notesDir` | `<dataDir>/notes` | Peldanka nîşeyan |
| `maxChars` | `3000` | Mezinahiya lîsteya zêdekirî |
| `noteIndexChars` | `600` | Mezinahiya lîsteya sernavên nîşeyan |
| `backups` | `7` | Hejmara backupên rojane |
| `inject` | `true` | `false` = amûr dimînin lê tiştek nayê zêdekirin |
| `autoExtract` | `true` | Dema danişîn idle dibe, peyama dawî ji bo modela mîhengkirî dişîne; tiştên hatine derxistin wek kandidayan tên parastin, rasterast çalak nabin. `false` bike da ku bigirî. |
| `extractModel` | modela niha | Model ji bo `memory_extract` / `autoExtract` |

## Daneyên min li ku ne?

| Pergal | Rê |
| --- | --- |
| Linux | `$XDG_DATA_HOME/opencode/memory` an `~/.local/share/opencode/memory` |
| macOS | `~/Library/Application Support/opencode/memory` |
| Windows | `%LOCALAPPDATA%\opencode\memory` |

Di hundir de:

```text
memory/
├── memories.sqlite ← bîranînên çalak û kandidayan
├── notes/          ← nîşeyên te (Markdown)
└── backups/        ← snapshotên JSON ên rojane
```

## Nîşe = wîkiya te

- Pelên `.md` bixe nav `notes/` (an `memory_sync` bike).
- Her pel dibe yek nîşe; **navê pelê sernav e**.
- Tenê **sernav** têne zêdekirin. Nivîsa tam tenê dema pêwîst be tê xwendin.
- Nîşeyê biguhere û `/memory sync` binivîse. Nasname sabit in (`note_…`).

## Nepenîtî û ewlehî

- **Tomarkirin li ser amûrê ye; cloud-sync tenê bi bijartina te ye.** SQLite, nîşe û backup li ser amûra te dimînin heta tu senkrona ewrî çalak bikî (syncFolder an têketina Google). Telemetry tu carî tune ye.
- **Auto-extraction bi xwerû vekirî ye.** Dema danişîn idle dibe, peyama dawî diçe cem modela mîhengkirî; secret-guard, dedupe û sînorên bangê hene. `autoExtract: false` bike da ku bigirî. Lêgerîn û ranking her dem lokal in û model nabînin.
- **Nivîsîn ewle ye.** SQLite transaction, backupên JSON ên rojane û sererastkirina xweber.
- **Parêzvanê nehniyan.** Tiştên mîna şîfre, kilîda API, JWT an lînka `user:pass@host` nayê tomarkirin.
- **Backup JSON ên sade ne.** Heke bîranîneke hesas jê birî, backupan jî jê bibe.

## Pirsên gelemperî

**Bê înternet dixebite?** Tomarkirin, lêgerîn û context dixebitin; auto-extraction pêdivî bi modela mîhengkirî heye. `autoExtract: false` bike da ku bangên zêde tune bin.

**OpenCode hêdî dike?** Na, tenê nivîseke biçûk zêde dike.

**Bi hemû modelan re dixebite?** Erê, bi ti modelê ve girêdayî nîne.

**Sohbetên min ên din dizane?** Na, tenê ya ku hatiye tomarkirin dizane.

**Ez çawa backup bigirim an biguhêzim?** Hemû peldanka `memory/` kopî bike.

**Ez çawa ji sifrê dest pê bikim?** `memories.sqlite` (û her `memories.json`a kevn) û `notes/` jê bibe, paşê OpenCode ji nû ve veke.

## Ji bo pêşvebiran

```sh
bun install
bun test
bun run typecheck
```

- `src/core.ts` — tomar, lêgerîn, nîşe, zêdekirin
- `src/index.ts` — girêdana bi OpenCode: amûr, `/memory`
- `test/` — test

Binêre [CONTRIBUTING.md](CONTRIBUTING.md) û [RELEASE.md](RELEASE.md).

## Lîsans

[MIT](LICENSE) © Pouya

<div align="center">

**Heke ev pêvek alîkariya te kir, ⭐ek li GitHubê dibe alîkar ku kesên din hêsantir bibînin.**

</div>
