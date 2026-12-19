<div align="center">

# 🧠 opencode-memory-local

**Τοπική (local-first) μακροπρόθεσμη μνήμη για το OpenCode — ο βοηθός σου επιτέλους σε θυμάται.**

SQLite και Markdown στον υπολογιστή σου. Χωρίς cloud sync (προαιρετικό, απενεργοποιημένο από προεπιλογή) ή telemetry. Η αναζήτηση και η κατάταξη είναι τοπικές· η εξαίρεση της αυτόματης εξαγωγής προς το επιλεγμένο μοντέλο εξηγείται παρακάτω.

[![CI](https://github.com/pouya-nasiri-2008/opencode-memory-local/actions/workflows/ci.yml/badge.svg)](https://github.com/pouya-nasiri-2008/opencode-memory-local/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/pouya-nasiri-2008/opencode-memory-local?color=success)](https://github.com/pouya-nasiri-2008/opencode-memory-local/releases)
[![Tests](https://img.shields.io/badge/tests-226%20passing-brightgreen)](https://github.com/pouya-nasiri-2008/opencode-memory-local/tree/main/test)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[English](README.md) · [کوردیی سۆرانی](README.ckb.md) · [Kurdî](README.kmr.md) · [Հայերեն](README.hy.md) · [Ελληνικά](README.el.md)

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

Οι ενεργές μνήμες αποθηκεύονται σε αρχείο SQLite (`memories.sqlite`) και οι σημειώσεις σε αρχεία Markdown. Τα backup και export είναι απλό JSON.

> 💡 Οι αποθηκευμένες μνήμες μένουν σε αυτή τη συσκευή. Αν είναι ενεργό το auto-extraction, το τελευταίο μήνυμα χρήστη στέλνεται στο μοντέλο που έχεις ρυθμίσει· τίποτα δεν ανεβαίνει στο GitHub.

## 🚀 Εγκατάσταση

### Ο εύκολος τρόπος (GitHub)

```sh
opencode plugin add github:pouya-nasiri-2008/opencode-memory-local
```

### Χειροκίνητα

Πρόσθεσε το plugin στις ρυθμίσεις του OpenCode:

```jsonc title="~/.config/opencode/opencode.jsonc"
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["github:pouya-nasiri-2008/opencode-memory-local#main"]
}
```

Με επιλογές (αυτό το παράδειγμα απενεργοποιεί το auto-extraction):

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

Το OpenCode επαναφορτώνει τα plugins μόνο του. Το `/reload` κάνει πλήρη επαναφόρτωση.

**Απαιτήσεις:** OpenCode **V2** σε Linux, macOS ή Windows. Αυτό είναι όλο.

### Απεγκατάσταση

```sh
opencode plugin remove github:pouya-nasiri-2008/opencode-memory-local#main
```

Μετά επανεκκίνησε το OpenCode. Οι μνήμες σου παραμένουν στον φάκελο δεδομένων μέχρι να τον διαγράψεις ο ίδιος.

## ⚡ Γρήγορη εκκίνηση

1. Εγκατέστησε το plugin και άνοιξε μια συζήτηση.
2. Πες κάτι που αξίζει να θυμάται: «Θυμήσου ότι κάνω deploy με Docker και προτιμώ σύντομες απαντήσεις.»
3. Ο βοηθός το αποθηκεύει. Στην επόμενη συζήτηση το ξέρει ήδη.
4. Γράψε `/memory` για να δεις τι έχει αποθηκευτεί.

**Auto-extraction:** είναι ενεργό από προεπιλογή· όταν η συνεδρία γίνει idle, το τελευταίο μήνυμα χρήστη στέλνεται στο μοντέλο που έχεις ρυθμίσει. Τα αποτελέσματα μπαίνουν σε candidates και δεν ενεργοποιούνται πριν τα επιβεβαιώσεις. Δες `/memory review list` και μετά επίλεξε `confirm` ή `reject`. Για να κλείσεις τις πρόσθετες κλήσεις, βάλε `autoExtract: false`.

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
| `memory_extract` | Εξάγει γεγονότα με μοντέλο και τα βάζει σε candidates (tokens) |
| `memory_review` | Δείχνει candidates για επιβεβαίωση ή απόρριψη |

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
/memory review list     προβολή candidates
/memory review confirm <ID>   επιβεβαίωση candidate
/memory review reject <ID>    απόρριψη candidate
/memory cloud status    κατάσταση cloud: provider/λειτουργία/auto/τελευταίος συγχρονισμός/συγκρούσεις
/memory cloud sync      λήψη + τριμερής συγχώνευση + αποστολή
/memory cloud login     σύνδεση με Google (στο πρόγραμμα περιήγησης)
```

## ☁️ Προαιρετικός συγχρονισμός cloud (πολλαπλές συσκευές)

Κλειστός από προεπιλογή· η τοπική αποθήκευση παραμένει πάντα η πηγή αλήθειας. Δύο τρόποι — διάλεξε έναν:

- **Συγχρονισμένος φάκελος (χωρίς σύνδεση):** όρισε την επιλογή `"syncFolder"` σε έναν φάκελο που συγχρονίζεται με το Google Drive desktop, OneDrive ή Dropbox.
- **Σύνδεση με Google:** δημιούργησε έναν OAuth client στο Google Cloud Console (ενεργοποίησε το Drive API· τύπος **TVs and Limited Input devices**), μετά όρισε τα `"googleClientId"` / `"googleClientSecret"` (ή τις μεταβλητές env `OPENCODE_MEMORY_GOOGLE_CLIENT_ID` / `OPENCODE_MEMORY_GOOGLE_CLIENT_SECRET`) και τρέξε `/memory cloud login`. Η πρόσβαση περιορίζεται στον κρυφό φάκελο του Drive του plugin (`drive.appdata`) — όχι Gmail, όχι τα άλλα σου αρχεία, και δεν δημιουργείται ξεχωριστός λογαριασμός plugin.

Εντολές: `/memory cloud login|folder|status|sync|push|pull|auto on|off|logout|purge|private setup|private join <key>|private off`.

**Απόρρητο με ειλικρίνεια:** η τυπική λειτουργία αποθηκεύει ένα απλό JSON snapshot στον δικό σου φάκελο Drive· προστατεύεται από τον λογαριασμό Google, το TLS και την κρυπτογράφηση του Drive — η Google μπορεί τεχνικά να το διαβάσει. Για κρυπτογράφηση από άκρη σε άκρη χρησιμοποίησε την ιδιωτική λειτουργία: το `/memory cloud private setup` δημιουργεί ένα κλειδί ανάκτησης (εμφανίζεται μία φορά — φύλαξέ το), και οι άλλες συσκευές συνδέονται με `/memory cloud private join <key>`. Στην ιδιωτική λειτουργία η Google βλέπει μόνο ciphertext, αλλά αν χάσεις το κλειδί χάνεις το αντίγραφο cloud.

## ⚙️ Ρυθμίσεις

Όλες οι επιλογές είναι προαιρετικές. Σημείωση: το `autoExtract` είναι ενεργό από προεπιλογή· βάλε `false` αν δεν θέλεις τις πρόσθετες κλήσεις μοντέλου.

| Επιλογή | Προεπιλογή | Σημασία |
| --- | --- | --- |
| `dataDir` | φάκελος δεδομένων OpenCode + `/memory` | Πού ζουν το `memories.sqlite`, τυχόν παλιά migration JSON και τα `backups/` |
| `notesDir` | `<dataDir>/notes` | Φάκελος σημειώσεων Markdown |
| `maxChars` | `3000` | Όριο μεγέθους της λίστας που προστίθεται |
| `noteIndexChars` | `600` | Όριο του ευρετηρίου τίτλων σημειώσεων |
| `backups` | `7` | Ημερήσια backups προς διατήρηση |
| `inject` | `true` | `false` = τα εργαλεία μένουν, αλλά δεν προστίθεται τίποτα |
| `autoExtract` | `true` | Όταν η συνεδρία γίνει idle, στέλνει το τελευταίο μήνυμα χρήστη στο επιλεγμένο μοντέλο για εξαγωγή· τα αποτελέσματα μπαίνουν σε candidates και δεν ενεργοποιούνται απευθείας. `false` για απενεργοποίηση. |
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
├── memories.sqlite ← ενεργές μνήμες και candidates
├── notes/          ← οι σημειώσεις σου σε Markdown
└── backups/        ← καθημερινά JSON snapshots
```

## 🗒 Σημειώσεις = το προσωπικό σου wiki

- Βάλε αρχεία `.md` στον φάκελο `notes/` (ή τρέξε `memory_sync`).
- Κάθε αρχείο γίνεται μία σημείωση· **το όνομα αρχείου είναι ο τίτλος**.
- Προστίθενται μόνο οι **τίτλοι**. Το πλήρες κείμενο διαβάζεται μόνο όταν χρειάζεται.
- Επεξεργάσου τη σημείωση και τρέξε `/memory sync`. Τα ID είναι σταθερά (`note_…`).

## 🔒 Απόρρητο και ασφάλεια

- **Τοπική αποθήκευση· το cloud sync είναι μόνο με δική σου επιλογή.** SQLite, σημειώσεις και backups μένουν στη συσκευή σου, εκτός αν ενεργοποιήσεις τον συγχρονισμό (syncFolder ή σύνδεση Google). Telemetry ποτέ.
- **Το auto-extraction είναι ενεργό από προεπιλογή.** Όταν η συνεδρία γίνει idle, το τελευταίο μήνυμα χρήστη στέλνεται στο επιλεγμένο μοντέλο· υπάρχουν secret guard, dedupe και rate limit. Βάλε `autoExtract: false` για να το απενεργοποιήσεις. Η αναζήτηση και η κατάταξη παραμένουν τοπικές και δεν καλούν μοντέλο.
- **Ασφαλής εγγραφή.** SQLite transactions, καθημερινά JSON backups και αυτόματη ανάκτηση.
- **Φρουρός μυστικών.** Δεν αποθηκεύει πράγματα που μοιάζουν με κωδικούς, κλειδιά API, JWT ή συνδέσμους `user:pass@host`.
- **Τα backups είναι απλό JSON.** Αν διαγράψεις ευαίσθητη μνήμη, διέγραψε και τα backups.

## ❓ Συχνές ερωτήσεις

**Δουλεύει χωρίς internet;** Η αποθήκευση, η αναζήτηση και το context ναι. Το auto-extraction χρειάζεται το επιλεγμένο μοντέλο· βάλε `autoExtract: false` για να αποφύγεις τις πρόσθετες κλήσεις.

**Καθυστερεί τις συζητήσεις;** Όχι. Προσθέτει ένα μικρό κείμενο και κανένα επιπλέον αίτημα.

**Δουλεύει με οποιοδήποτε μοντέλο;** Ναι, είναι ανεξάρτητο μοντέλου.

**Ξέρει τις άλλες συζητήσεις μου;** Όχι. Ξέρει μόνο ό,τι έχει αποθηκευτεί στη μνήμη.

**Πώς κάνω backup ή μεταφορά;** Αντίγραψε ολόκληρο τον φάκελο `memory/`.

**Πώς ξεκινάω από την αρχή;** Διέγραψε `memories.sqlite` (και τυχόν παλιό `memories.json`) και `notes/`, μετά επανεκκίνησε το OpenCode.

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
