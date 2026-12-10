<div align="center">

# 🧠 opencode-memory-local

**Bîrgeha demdirêj a bi tevahî herêmî ji bo OpenCode — alîkarê te di dawiyê de tu bi bîr tîne.**

Her tişt di pelên sade de li ser kompûtera te. Bê ewr, bê şopandin, bê bangên zêde yên modelê.

[![CI](https://github.com/pouya-nasiri-2008/opencode-memory-local/actions/workflows/ci.yml/badge.svg)](https://github.com/pouya-nasiri-2008/opencode-memory-local/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/pouya-nasiri-2008/opencode-memory-local?color=success)](https://github.com/pouya-nasiri-2008/opencode-memory-local/releases)
[![Tests](https://img.shields.io/badge/tests-21%20passing-brightgreen)](https://github.com/pouya-nasiri-2008/opencode-memory-local/tree/main/test)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[English](README.md) · [فارسی](README.fa.md) · [کوردیی سۆرانی](README.ckb.md) · [Kurdî](README.kmr.md) · [Հայերեն](README.hy.md) · [Ελληνικά](README.el.md)

</div>

---

## ✨ Ev çi ye?

OpenCode gava gotûbêjek diqede, her tiştî ji bîr dike. Ev pêvekê **bîrgeheke demdirêj** dide wê:

- **Rastî, tercîh, biryar û dersên** te bi bîr tîne.
- **Hûrgiliyên projeyê** tenê di peldanka wê projeyê de nîşan dide.
- Peldankeke **nîşeyên Markdown** diparêze ku tu bi xwe dikarî bixwînî û biguherînî.
- Bîranînên têkildar **bi xweber** li her gotûbêja nû zêde dike.

```text
Tu:   Bîr bike ku ez bi Docker belav dikim û bersivên kurt tercîh dikim.
AI:   Tomar bû. ✔

— sibê, gotûbêja nû —

AI:   (berê dizane: Docker, bersivên kurt)
```

Her tişt **li ser amûra te** û di du tiştên sade de tê tomar kirin: pelê JSON û peldanka pelên `.md`.

> 💡 Pêvek tenê «amûr» e. Bîranînên te yên te ne — tu carî ji kompûtera te dernakevin û li GitHub nayên barkirin.

## 🚀 Sazkirin

### Rêya herî hêsan (GitHub)

```sh
opencode plugin add github:pouya-nasiri-2008/opencode-memory-local
```

### Ji npm

```sh
opencode plugin add opencode-memory-local
```

> 📦 Weşana npm li rê ye. Sazkirina ji GitHub îro dixebite.

### Bi destan

Pêvekê li mîhenga OpenCode zêde bike:

```jsonc title="~/.config/opencode/opencode.jsonc"
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["opencode-memory-local"]
}
```

Bi mîhengan:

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

OpenCode pêvekan bi xwe ji nû ve bar dike. `/reload` barê tam dike.

**Pêdivî:** OpenCode **V2** li ser Linux, macOS an Windows. Her ew qas.

## ⚡ Destpêka bilez

1. Pêvekê saz bike û gotûbêjek veke.
2. Tiştekî hêja bibêje: «Bîr bike ku ez bi Docker belav dikim û bersivên kurt tercîh dikim.»
3. Alîkar tomar dike. Di danişîna bê de berê dizane.
4. `/memory` bikar bîne da ku her tiştî bibînî.

Tu dikarî bi destan jî nîşe zêde bikî:

```sh
mkdir -p ~/.local/share/opencode/memory/notes
printf '# Tora min\n- NAS li 192.168.1.20\n- VPN bi WireGuard\n' \
  > ~/.local/share/opencode/memory/notes/network.md
```

Paşê `/memory sync` bike.

## 🗂 Çi tê tomar kirin?

| Cure | Nimûne | Kengî bikar bîne |
| --- | --- | --- |
| `fact` | «Herêma demjimêrê ya Pouya Asia/Tehran e» | Agahdariya sabit |
| `preference` | «Bersivên kurt ên farisî tercîh dike» | Tercih û şêwe |
| `decision` | «Di vê repo de pnpm, ne npm» | Hilbijartinên mayînde |
| `lesson` | «Servera pêşvebirinê li ser Pi `--host 0.0.0.0` hewce dike» | Dersên hatine fêrkirin |
| `state` | «Niha modûla nasnameyê tê guhertin» | Rewşa demkî |

Her bîranîn dikare **global** (hemû proje) an **project** (tenê peldankek) be.

## 🛠 Amûrên alîkar

Pêvek navspaceya `memory` tomar dike. Model wan wek `memory_*` dibînin; di Code Mode de wek `tools.save`, `tools.search` û hwd.

| Amûr | Kar |
| --- | --- |
| `memory_save` | Tomarkirina rastî/tercîh/biryar/ders |
| `memory_search` | Lêgerîna bi peyva sereke, bi toleransa şaşiyên nivîsê |
| `memory_list` | Lîsteya bîranînan: pêşî yên pinbûyî |
| `memory_get` | Xwendina bîranînek an nîşeyekê bi tevahî |
| `memory_update` | Guherandina nivîs/tag, pin, cure |
| `memory_forget` | Jêbirina bîranînekê bi ID |
| `memory_sync` | Ji nû ve îndekskirina nîşeyan |
| `memory_doctor` | Kontrola tenduristiyê ya herêmî |
| `memory_stats` | Hejmar, mezinahî û tag |
| `memory_compact` | Yekkirina bîranînên nêzî hev |
| `memory_extract` | Derxistina rastiyan bi modelê (tokens, bijarte) |

## 💬 Fermana `/memory`

`/memory` **tu tokenên modelê xerc nake** — tenê peyamekê nîşan dide.

```text
/memory                 hemû + statîstîk
/memory stats           hejmar û tagên sereke
/memory doctor          kontrola tenduristiyê
/memory search <peyv>   lêgerîn
/memory get <ID>        xwendina bîranînek/nîşeyek
/memory pin <ID>        her tim were zêdekirin
/memory unpin <ID>      neyê zêdekirin
/memory forget <ID>     jêbirin (ji bo nîşeyê pelê biguherîne)
/memory compact         yekkirina nêzîkan
/memory sync            îndeksa nû ya nîşeyan
/memory extract         derxistin ji peyama dawî (tokens)
```

## ⚙️ Mîheng

Hemû vebijark bijarte ne û xwerû ewle ne.

| Vebijark | Xwerû | Wate |
| --- | --- | --- |
| `dataDir` | peldanka daneya OpenCode + `/memory` | Cihê `memories.json` û `backups/` |
| `notesDir` | `<dataDir>/notes` | Peldanka nîşeyên Markdown |
| `maxChars` | `3000` | Sînorê mezinahiya lîsteya zêdekirî |
| `noteIndexChars` | `600` | Sînorê îndeksa sernavên nîşeyan |
| `backups` | `7` | Hejmara backupên rojane |
| `inject` | `true` | `false` = amûr dimînin lê zêde nabe |
| `autoExtract` | `false` | Derxistina xweber piştî her dorê (banga zêde) |
| `extractModel` | modela heyî | Model ji bo `memory_extract` / `autoExtract` |

## 📍 Dane li ku ne?

| Pergal | Rê |
| --- | --- |
| Linux | `$XDG_DATA_HOME/opencode/memory` an `~/.local/share/opencode/memory` |
| macOS | `~/Library/Application Support/opencode/memory` |
| Windows | `%LOCALAPPDATA%\opencode\memory` |

Di hundir de:

```text
memory/
├── memories.json   ← hemû bîranîn
├── notes/          ← nîşeyên te yên Markdown
└── backups/        ← rojane yek backup
```

## 🗒 Nîşe = wîkiya te ya kesane

- Pelên `.md` bixe nav `notes/` (an `memory_sync` bike).
- Her pel dibe nîşeyek; **navê pelê sernav e**.
- Tenê **sernav** têne zêdekirin. Nivîsa tam tenê dema hewce be tê xwendin.
- Nîşeyê biguherîne û `/memory sync` bike. ID sabit in (`note_…`).

## 🔒 Nepenîtî û ewlehî

- **100% herêmî.** Tiştek nayê barkirin. Ne hesab, ne ewr, ne statîstîk.
- **Bê banga zêde ya modelê** bi xwerû (`autoExtract` girtî ye).
- **Nivîsîna ewle.** Pela demkî + `fsync` + `rename`, backupên rojane û sererastkirina xweber.
- **Parêzvanê nehniyan.** Tiştên mîna şîfre, kilîda API, JWT an lînka `user:pass@host` nayê tomarkirin.
- **Backup JSON ên sade ne.** Heke bîranîneke hesas jê birî, backupan jî jê bibe.

## ❓ Pirsên gelemperî

**Bê înternet dixebite?** Erê. Her tişt herêmî ye.

**Gotûbêjan hêdî dike?** Na. Tenê blokeke nivîsa biçûk zêde dike.

**Bi her modelê re dixebite?** Erê, serbixwe ye.

**Gotûbêyên din dizane?** Na. Tenê ya ku hatiye tomar kirin dizane.

**Çawa backup bigirim an biguhêzim?** Hemû peldanka `memory/` kopî bike.

**Çawa ji sifrê dest pê bikim?** `memories.json` û `notes/` jê bibe, OpenCode ji nû ve dest pê bike.

## 🧑‍💻 Pêşvebirin

```sh
bun install
bun test
bun run typecheck
```

- `src/core.ts` — tomar, lêgerîn, nîşe, zêdekirin
- `src/index.ts` — girêdana bi OpenCode: amûr, `/memory`
- `test/` — test

Binêre [CONTRIBUTING.md](CONTRIBUTING.md) û [RELEASE.md](RELEASE.md).

## 📄 Lîsans

[MIT](LICENSE) © Pouya

<div align="center">

**Heke ev pêvek alîkariya te kir, ⭐ek li GitHubê dibe alîkar ku kesên din hêsantir bibînin.**

</div>
