<div dir="rtl">

# opencode-memory-local

حافظهٔ بلندمدت محلی برای [OpenCode](https://opencode.ai): واقعیت‌ها، سلیقه‌ها، تصمیم‌ها، درس‌ها و حافظهٔ
مخصوص هر پروژه، به‌همراه یک پایگاه دانش Markdown — همه در فایل‌های سادهٔ روی دستگاه خودت، و به‌طور خودکار
در چت‌های جدید حاضر.

- **بدون ابر، بدون embedding، بدون فراخوانی مدل در هر نوبت.** حافظه یک فایل JSON و یک پوشهٔ نوت Markdown است.
- **بین چت‌ها می‌ماند.** قبل از هر فراخوانی مدل، حافظه‌های مرتبط به system prompt اضافه می‌شوند.
- **پروژه‌ای.** حافظهٔ `project` فقط در همان پوشه ظاهر می‌شود.
- **نوت‌ها به‌عنوان پایگاه دانش.** فقط عنوان نوت‌ها تزریق می‌شود و متن کامل در صورت نیاز خوانده می‌شود.
- **ایمن.** نوشتن اتمیک، بکاپ روزانه، ادغام تکراری‌ها و رد کردن رمز/توکن/کلید.
- **استخراج با مدل اختیاری است** و پیش‌فرض خاموش است تا سهمیه/توکن اضافه مصرف نشود.

## پیش‌نیاز

- OpenCode نسخهٔ **V2**.
- هر سیستم‌عاملی که OpenCode روی آن اجرا می‌شود.

## نصب

از گیت‌هاب:

```sh
opencode plugin add github:pouya-nasiri-2008/opencode-memory-local
```

از npm:

```sh
opencode plugin add opencode-memory-local
```

یا دستی در `~/.config/opencode/opencode.jsonc`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["opencode-memory-local"]
}
```

با تنظیمات:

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

نسخهٔ محلی برای توسعه:

```sh
git clone https://github.com/pouya-nasiri-2008/opencode-memory-local
cd opencode-memory-local
bun install   # یا npm install
```

```jsonc
{
  "plugins": ["/absolute/path/to/opencode-memory-local"]
}
```

برای مسیر محلی، OpenCode وابستگی‌ها را نصب نمی‌کند؛ یک‌بار خودت `bun install` کن. نصب از git یا npm
خودکار انجام می‌شود.

تغییرات پلاگین خودکار reload می‌شوند؛ `/reload` هم یک reload کامل می‌کند.

## شروع سریع

۱. نصب کن و یک چت جدید باز کن.
۲. چیزی بگو که ارزش ماندن دارد: «یادت باشه با Docker دیپلوی می‌کنم و جواب کوتاه دوست دارم.»
۳. مدل `memory_save` را صدا می‌زند. در سشن بعدی، همان واقعیت از قبل در context است.
۴. `/memory` را بزن تا ببینی چه چیزی ذخیره شده.

نوت مستقیم هم می‌شود ساخت:

```sh
mkdir -p ~/.local/share/opencode/memory/notes
printf '# شبکهٔ من\n- NAS روی 192.168.1.20\n- VPN با WireGuard\n' \
  > ~/.local/share/opencode/memory/notes/network.md
```

بعد `/memory sync` (یا صبر کن؛ خودکار sync می‌شود).

## ابزارها

| ابزار | کار |
| --- | --- |
| `memory_save` | ذخیرهٔ واقعیت/سلیقه/تصمیم/درس؛ تکراری‌ها ادغام می‌شوند؛ رمز رد می‌شود |
| `memory_search` | جستجوی کلیدواژه‌ای با تحمل غلط تایپی (و سازگار با ی/ي و ک/ك) |
| `memory_list` | فهرست، اول pin شده‌ها بعد جدیدترین |
| `memory_get` | خواندن کامل یک حافظه یا متن کامل یک نوت |
| `memory_update` | ویرایش متن/تگ، pin/unpin، تغییر نوع یا جابه‌جایی global/project |
| `memory_forget` | حذف با شناسه |
| `memory_sync` | ایندکس دوبارهٔ نوت‌ها |
| `memory_doctor` | بررسی سلامت: تکراری، نوت گمشده، بلند، پروژهٔ ناموجود |
| `memory_stats` | آمار و تگ‌ها |
| `memory_compact` | ادغام نزدیک‌به‌تکراری‌ها |
| `memory_extract` | استخراج با مدل (مصرف توکن، اختیاری) |

## کامندها

`/memory` هیچ توکن مدلی مصرف نمی‌کند.

```text
/memory                 همه‌چیز + آمار
/memory stats           آمار
/memory doctor          بررسی سلامت
/memory search <q>      جستجو
/memory get <id>        خواندن یک مورد
/memory pin <id>        همیشه تزریق شود
/memory unpin <id>      لغو pin
/memory forget <id>     حذف حافظه (برای نوت، فایل را ویرایش کن)
/memory compact         ادغام تکراری‌ها
/memory sync            ایندکس دوبارهٔ نوت‌ها
/memory extract         استخراج از آخرین پیام (مصرف توکن)
```

## چطور کار می‌کند

قبل از هر فراخوانی مدل، یک بلوک کوچک به system prompt اضافه می‌شود:

```xml
<memory>
Durable memory about the user, their environment and lessons learned...
- 📌 User's name is Pouya [name, identity]
- ⚙ Editing plugin files triggers a reload [opencode, plugin]
- The workspace is /home/me/app [project] [workspace]
Notes available (find with memory_search, read with memory_get): network, deploy
When you learn a new durable fact ... save it with memory_save ...
</memory>
```

- اول pin شده‌ها، بعد جدیدترین‌ها.
- `maxChars` سقف فهرست حافظه و `noteIndexChars` سقف ایندکس نوت‌هاست.
- از نوت‌ها فقط **عنوان** تزریق می‌شود؛ متن کامل با `memory_get`.
- حافظهٔ پروژه‌ای فقط وقتی تزریق می‌شود که پوشهٔ جاری با پوشهٔ ذخیره‌شده یکی باشد.

نوشتن با فایل موقت + `fsync` + `rename` انجام می‌شود تا کرش، فایل نیمه‌کاره نسازد. نسخهٔ قبلی
روزی یک‌بار در `backups/` کپی می‌شود (پیش‌فرض ۷ نسخه).

## پایگاه دانش نوت‌ها

- مسیر: `<dataDir>/notes` (پیش‌فرض `~/.local/share/opencode/memory/notes`)؛ با `notesDir` قابل تغییر است.
- هر فایل `*.md` یک حافظه با عنوان نام فایل می‌شود.
- افزودن/تغییر/حذف فایل تشخیص داده می‌شود. شناسهٔ نوت‌ها پایدار است (`note_...`).
- متن نوت‌ها تزریق نمی‌شود تا context سبک بماند.
- نوت‌ها با `memory_update`/`memory_forget` ویرایش نمی‌شوند؛ فایل را عوض کن و `/memory sync` بزن.

## تنظیمات

| گزینه | پیش‌فرض | توضیح |
| --- | --- | --- |
| `dataDir` | پوشهٔ دادهٔ OpenCode + `/memory` | محل `memories.json` و `backups/`؛ `~` باز می‌شود |
| `notesDir` | `<dataDir>/notes` | پوشهٔ نوت‌های Markdown |
| `maxChars` | `3000` | سقف فهرست حافظهٔ تزریقی |
| `noteIndexChars` | `600` | سقف ایندکس عنوان نوت‌ها؛ `0` یعنی خاموش |
| `backups` | `7` | تعداد بکاپ روزانه؛ `0` یعنی خاموش |
| `inject` | `true` | `false` یعنی ابزارها بمانند ولی چیزی تزریق نشود |
| `autoExtract` | `false` | استخراج خودکار بعد از هر نوبت (توکن اضافه) |
| `extractModel` | مدل سشن/پیش‌فرض | مدل `memory_extract` و `autoExtract` |

مسیر پیش‌فرض داده:

| سیستم | مسیر |
| --- | --- |
| لینوکس | `$XDG_DATA_HOME/opencode/memory` یا `~/.local/share/opencode/memory` |
| مک | `~/Library/Application Support/opencode/memory` |
| ویندوز | `%LOCALAPPDATA%\opencode\memory` |

نسخهٔ قبلی همین پلاگین همان مسیر پیش‌فرض را دارد، پس داده‌های موجود از دست نمی‌روند.

## حریم خصوصی

- همه‌چیز در فایل‌های محلی زیر `dataDir` می‌ماند.
- پلاگین خودش حافظه را جایی نمی‌فرستد؛ حافظه فقط بخشی از prompt همان سشن می‌شود.
- `memory_save`/`memory_update` چیزهایی که بوی رمز/توکن/کلید بدهند را رد می‌کنند. این یک heuristic است، نه تضمین؛ رمز واقعی ننویس.
- `autoExtract` پیش‌فرض خاموش است چون هر نوبت یک فراخوانی مدل اضافه می‌کند.
- بکاپ‌ها JSON ساده‌اند؛ اگر حافظهٔ حساسی را حذف کردی، بکاپ‌ها را هم پاک کن.

## محدودیت‌های عمدی

- جستجو کلیدواژه‌ای/فازی است، نه معنایی؛ برای چند صد حافظه کافی و سریع است و روی Raspberry Pi سبک می‌ماند.
- همگام‌سازی بین دستگاه‌ها ندارد؛ فایل‌ها را خودت کپی کن.
- حافظهٔ global و project هرگز با هم ادغام نمی‌شوند و نوت‌ها با حافظه‌های معمولی قاطی نمی‌شوند.
- اگر مدل فراموش کند `memory_save` را صدا بزند، می‌توانی صریح بگویی «این را ذخیره کن» یا `autoExtract` را روشن کنی.

## عیب‌یابی

**ابزارها نیستند.** `opencode plugin list` و بعد `/reload`. خطاها در
`~/.local/share/opencode/log/opencode.log` (نقش server) هستند.

**نوت‌ها ظاهر نمی‌شوند.** فایل باید `.md` و مستقیم داخل `notesDir` باشد؛ بعد `/memory sync`. فایل خالی نادیده گرفته می‌شود.

**حافظه یادش نیامد.** `/memory search <کلیدواژه>` بزن. جستجو لغوی است؛ کلمهٔ نادرتر یا تگ را امتحان کن.

**فایل حافظه خراب شد.** خواندن خودکار از جدیدترین بکاپ تلاش می‌کند. می‌توانی وقتی OpenCode بسته است
`backups/memories-YYYY-MM-DD.json` را روی `memories.json` کپی کنی.

**context زیاد مصرف می‌شود.** `maxChars` و `noteIndexChars` را کم کن یا pinهای کم‌مصرف را بردار.

## توسعه

```sh
bun install
bun test
bun run typecheck
```

تنها وابستگی زمان اجرا `@opencode/plugin` است.

```text
src/core.ts    ذخیره‌سازی، جستجو، نوت‌ها، قالب‌بندی، تزریق (بدون وابستگی به OpenCode)
src/index.ts   اتصال پلاگین: ابزارها، کامند، قلاب context، استخراج اختیاری
test/          تست‌های واحد core
```

## مجوز

MIT

</div>
