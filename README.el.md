<div align="center">

# 🧠 opencode-memory-local

**Τοπική (local-first) μακροπρόθεσμη μνήμη για το OpenCode — ο βοηθός σου επιτέλους σε θυμάται.**

Όλα σε απλά αρχεία στον υπολογιστή σου. Χωρίς cloud, χωρίς telemetry, χωρίς επιπλέον κλήσεις μοντέλου.

[![CI](https://github.com/pouya-nasiri-2008/opencode-memory-local/actions/workflows/ci.yml/badge.svg)](https://github.com/pouya-nasiri-2008/opencode-memory-local/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/pouya-nasiri-2008/opencode-memory-local?color=success)](https://github.com/pouya-nasiri-2008/opencode-memory-local/releases)
[![Tests](https://img.shields.io/badge/tests-21%20passing-brightgreen)](https://github.com/pouya-nasiri-2008/opencode-memory-local/tree/main/test)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[English](README.md) · [فارسی](README.fa.md) · [کوردیی سۆرانی](README.ckb.md) · [Kurdî](README.kmr.md) · [Հայերեն](README.hy.md) · [Ελληνικά](README.el.md)

</div>

---

## ✨ Τι είναι αυτό;

Το OpenCode ξεχνά τα πάντα όταν τελειώνει μια συζήτηση. Αυτό το plugin του δίνει **μακροπρόθεσμη μνήμη**:

- Θυμάται **γεγονότα, προτιμήσεις, αποφάσεις και μαθήματα** για σένα.
- Δείχνει τις **λεπτομέρειες του έργου** μόνο μέσα σε εκείνον τον φάκελο.
- Κρατά έναν φάκελο **σημειώσεων Markdown** που μπορείς να διαβάσεις και να επεξεργαστείς μόνος σου.
- Προσθέτει **αυτόματα** τις σχετικές μνήμες σε κάθε νέα συζήτηση.

```text
Εσύ:  Θυμήσου ότι κάνω deploy με Docker και προτιμώ σύντομες απαντήσεις.
AI:   Αποθηκεύτηκε. ✔

— αύριο, νέα συζήτηση —

AI:   (ξέρει ήδη: Docker, σύντομες απαντήσεις)
```

Όλα αποθηκεύονται **στη συσκευή σου** σε δύο απλά πράγματα: ένα αρχείο JSON και έναν φάκελο αρχείων `.md`.

> 💡 Το plugin είναι μόνο το «εργαλείο». Οι μνήμες είναι δικές σου — δεν φεύγουν ποτέ από τον υπολογιστή σου και δεν ανεβαίνουν στο GitHub.

## 🚀 Εγκατάσταση

### Ο εύκολος τρόπος (GitHub)

```sh
opencode plugin add github:pouya-nasiri-2008/opencode-memory-local
```

### Από το npm

```sh
opencode plugin add opencode-memory-local
```

> 📦 Η δημοσίευση στο npm έρχεται. Η εγκατάσταση από GitHub δουλεύει ήδη.

### Χειροκίνητα

Πρόσθεσε το plugin στις ρυθμίσεις του OpenCode:

```jsonc title="~/.config/opencode/opencode.jsonc"
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["opencode-memory-local"]
}
```

Με επιλογές:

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

Το OpenCode επαναφορτώνει τα plugins μόνο του. Το `/reload` κάνει πλήρη επαναφόρτωση.

**Απαιτήσεις:** OpenCode **V2** σε Linux, macOS ή Windows. Αυτό είναι όλο.

## ⚡ Γρήγορη εκκίνηση

1. Εγκατέστησε το plugin και άνοιξε μια συζήτηση.
2. Πες κάτι που αξίζει να θυμάται: «Θυμήσου ότι κάνω deploy με Docker και προτιμώ σύντομες απαντήσεις.»
3. Ο βοηθός το αποθηκεύει. Στην επόμενη συζήτηση το ξέρει ήδη.
4. Γράψε `/memory` για να δεις τι έχει αποθηκευτεί.

Μπορείς να προσθέσεις σημειώσεις και χειροκίνητα:

```sh
mkdir -p ~/.local/share/opencode/memory/notes
printf '# Το δίκτυό μου\n- NAS στο 192.168.1.20\n- VPN με WireGuard\n' \
  > ~/.local/share/opencode/memory/notes/network.md
```

Μετά γράψε `/memory sync`.

## 🗂 Τι αποθηκεύεται;

| Τύπος | Παράδειγμα | Πότε να το χρησιμοποιήσεις |
| --- | --- | --- |
| `fact` | «Η ζώνη ώρας του Pouya είναι Asia/Tehran» | Σταθερή πληροφορία |
| `preference` | «Προτιμά σύντομες απαντήσεις» | Γούστο και στυλ |
| `decision` | «Σε αυτό το repo να χρησιμοποιείται pnpm, όχι npm» | Μόνιμες επιλογές |
| `lesson` | «Ο dev server στο Pi χρειάζεται `--host 0.0.0.0`» | Μαθήματα που πήρες |
| `state` | «Τώρα μεταφέρουμε το auth module» | Προσωρινή κατάσταση |

Κάθε μνήμη μπορεί να είναι **global** (όλα τα έργα) ή **project** (μόνο ένας φάκελος).

## 🛠 Εργαλεία

Το plugin καταχωρεί το namespace `memory`. Τα μοντέλα τα βλέπουν ως `memory_*`· στο Code Mode ως `tools.save`, `tools.search` κ.λπ.

| Εργαλείο | Τι κάνει |
| --- | --- |
| `memory_save` | Αποθηκεύει γεγονός/προτίμηση/απόφαση/μάθημα |
| `memory_search` | Αναζήτηση με λέξη-κλειδί, ανεκτική σε τυπογραφικά λάθη |
| `memory_list` | Λίστα μνημών: πρώτα οι καρφιτσωμένες |
| `memory_get` | Διαβάζει ολόκληρη μνήμη ή σημείωση |
| `memory_update` | Αλλάζει κείμενο/ετικέτες, pin, τύπο |
| `memory_forget` | Διαγράφει μνήμη με ID |
| `memory_sync` | Επαναδείκτηση σημειώσεων |
| `memory_doctor` | Τοπικοί έλεγχοι υγείας |
| `memory_stats` | Πλήθος, μέγεθος, ετικέτες |
| `memory_compact` | Συγχωνεύει κοντινές μνήμες |
| `memory_extract` | Εξάγει γεγονότα με μοντέλο (tokens, προαιρετικό) |

## 💬 Η εντολή `/memory`

Το `/memory` **δεν ξοδεύει tokens μοντέλου** — απλώς εμφανίζει ένα μήνυμα.

```text
/memory                 όλα + στατιστικά
/memory stats           πλήθος και κορυφαίες ετικέτες
/memory doctor          έλεγχοι υγείας
/memory search <λέξη>   αναζήτηση
/memory get <ID>        διαβάζει μια μνήμη/σημείωση
/memory pin <ID>        να προστίθεται πάντα
/memory unpin <ID>      να μην προστίθεται
/memory forget <ID>     διαγραφή (για σημειώσεις, επεξεργάσου το αρχείο)
/memory compact         συγχώνευση κοντινών
/memory sync            νέα ευρετηρίαση σημειώσεων
/memory extract         εξαγωγή από το τελευταίο μήνυμα (tokens)
```

## ⚙️ Ρυθμίσεις

Όλες οι επιλογές είναι προαιρετικές και οι προεπιλογές είναι ασφαλείς.

| Επιλογή | Προεπιλογή | Σημασία |
| --- | --- | --- |
| `dataDir` | φάκελος δεδομένων OpenCode + `/memory` | Πού ζουν `memories.json` και `backups/` |
| `notesDir` | `<dataDir>/notes` | Φάκελος σημειώσεων Markdown |
| `maxChars` | `3000` | Όριο μεγέθους της λίστας που προστίθεται |
| `noteIndexChars` | `600` | Όριο του ευρετηρίου τίτλων σημειώσεων |
| `backups` | `7` | Ημερήσια backups προς διατήρηση |
| `inject` | `true` | `false` = τα εργαλεία μένουν, αλλά δεν προστίθεται τίποτα |
| `autoExtract` | `false` | Αυτόματη εξαγωγή μετά από κάθε γύρο (επιπλέον κλήση) |
| `extractModel` | τρέχον μοντέλο | Μοντέλο για `memory_extract` / `autoExtract` |

## 📍 Πού είναι τα δεδομένα μου;

| Σύστημα | Διαδρομή |
| --- | --- |
| Linux | `$XDG_DATA_HOME/opencode/memory` ή `~/.local/share/opencode/memory` |
| macOS | `~/Library/Application Support/opencode/memory` |
| Windows | `%LOCALAPPDATA%\opencode\memory` |

Μέσα:

```text
memory/
├── memories.json   ← όλες οι μνήμες
├── notes/          ← οι σημειώσεις σου σε Markdown
└── backups/        ← ένα backup την ημέρα
```

## 🗒 Σημειώσεις = το προσωπικό σου wiki

- Βάλε αρχεία `.md` στον φάκελο `notes/` (ή τρέξε `memory_sync`).
- Κάθε αρχείο γίνεται μία σημείωση· **το όνομα αρχείου είναι ο τίτλος**.
- Προστίθενται μόνο οι **τίτλοι**. Το πλήρες κείμενο διαβάζεται μόνο όταν χρειάζεται.
- Επεξεργάσου τη σημείωση και τρέξε `/memory sync`. Τα ID είναι σταθερά (`note_…`).

## 🔒 Απόρρητο και ασφάλεια

- **100% τοπικά.** Τίποτα δεν ανεβαίνει. Ούτε λογαριασμός, ούτε cloud, ούτε analytics.
- **Χωρίς επιπλέον κλήσεις μοντέλου** από προεπιλογή (`autoExtract` είναι κλειστό).
- **Ασφαλής εγγραφή.** Προσωρινό αρχείο + `fsync` + `rename`, ημερήσια backup και αυτόματη ανάκτηση.
- **Φρουρός μυστικών.** Δεν αποθηκεύει πράγματα που μοιάζουν με κωδικούς, κλειδιά API, JWT ή συνδέσμους `user:pass@host`.
- **Τα backups είναι απλό JSON.** Αν διαγράψεις ευαίσθητη μνήμη, διέγραψε και τα backups.

## ❓ Συχνές ερωτήσεις

**Δουλεύει χωρίς internet;** Ναι. Όλα είναι τοπικά.

**Καθυστερεί τις συζητήσεις;** Όχι. Προσθέτει ένα μικρό κείμενο και κανένα επιπλέον αίτημα.

**Δουλεύει με οποιοδήποτε μοντέλο;** Ναι, είναι ανεξάρτητο μοντέλου.

**Ξέρει τις άλλες συζητήσεις μου;** Όχι. Ξέρει μόνο ό,τι έχει αποθηκευτεί στη μνήμη.

**Πώς κάνω backup ή μεταφορά;** Αντίγραψε ολόκληρο τον φάκελο `memory/`.

**Πώς ξεκινάω από την αρχή;** Διέγραψε `memories.json` και `notes/`, μετά επανεκκίνησε το OpenCode.

## 🧑‍💻 Ανάπτυξη

```sh
bun install
bun test
bun run typecheck
```

- `src/core.ts` — αποθήκευση, αναζήτηση, σημειώσεις, έγχυση
- `src/index.ts` — σύνδεση με OpenCode: εργαλεία, `/memory`
- `test/` — tests

Δες [CONTRIBUTING.md](CONTRIBUTING.md) και [RELEASE.md](RELEASE.md).

## 📄 Άδεια

[MIT](LICENSE) © Pouya

<div align="center">

**Αν αυτό το plugin σε βοήθησε, ένα ⭐ στο GitHub βοηθά άλλους να το βρουν.**

</div>
