# MultiAcc

[فارسی](#فارسی) · [English](#english)

## فارسی

**MultiAcc** یک مدیر چنداکانته‌ی سبک و متن‌باز برای ویندوز ۱۰ و ۱۱ است. هر اکانت در پنجره‌ای مستقل با فضای ذخیره‌سازی، کوکی و نشست جدا باز می‌شود؛ بنابراین می‌توانید چند حساب از یک سایت یا سایت‌های مختلف را بدون خروج و ورود مداوم کنار هم استفاده کنید.

برنامه با **Rust + Tauri 2** ساخته شده و برای لپ‌تاپ‌های ۸ گیگ رم طراحی شده است: مرورگر کامل داخل برنامه قرار نمی‌گیرد و از WebView2 خود ویندوز استفاده می‌شود. هیچ سروری وجود ندارد و همه‌ی داده‌ها روی دستگاه کاربر می‌مانند.

### قابلیت‌ها

- نشست و پروفایل جدا برای هر اکانت و حفظ لاگین پس از بستن برنامه
- قالب آماده‌ی Muse، ChatGPT، Claude، Gemini، Gmail و GitHub و افزودن هر سایت دلخواه
- سایدبار، جستجو، دسته‌بندی قابل ویرایش، رنگ اختصاصی، ایمیل و یادداشت هر اکانت
- پنجره‌ی مستقل، جلو آوردن پنجره‌ی موجود و چیدمان خودکار ۱، ۲ یا ۴ پنجره
- فضاهای کاری، یادداشت و قالب پرامپت مشترک با متغیر
- نمایش وضعیت و رم، خواب دستی و خودکار، بودجه‌ی رم و بستن یکجا
- قفل پین اختیاری، System Tray و میانبرهای Ctrl+K، Ctrl+1..9 و Ctrl+Shift+L
- فارسی راست‌چین و انگلیسی، تم تیره و روشن
- دانلود جدا برای هر اکانت و خروجی/بازیابی پشتیبان بدون نشست‌های لاگین
- بررسی نسخه‌ی جدید از GitHub Releases

### دانلود

فایل نصبی ویندوز از بخش [Releases](https://github.com/gmailaminmanda-coder/MultiAcc/releases) منتشر می‌شود. نسخه‌های اولیه ممکن است امضای دیجیتال نداشته باشند و Windows SmartScreen هشدار نشان دهد؛ فقط از همین مخزن دانلود کنید.

### ساخت از سورس

پیش‌نیازها: Node.js 20+، Rust stable، Microsoft C++ Build Tools و WebView2 Runtime.

```powershell
npm install
python -m pip install pillow
python scripts/generate-icons.py
npm run tauri dev
```

ساخت نصب‌کننده:

```powershell
npm run tauri build
```

### حریم خصوصی

MultiAcc سرور ندارد، حساب کاربری نمی‌سازد و داده‌ای جمع‌آوری نمی‌کند. پروفایل هر اکانت در پوشه‌ی داده‌ی برنامه روی همان دستگاه ذخیره می‌شود. فایل پشتیبان شامل کوکی و نشست لاگین نیست. جزئیات در [PRIVACY.md](PRIVACY.md).

### محدودیت‌های شناخته‌شده

- بعضی سایت‌ها ممکن است ورود داخل WebView را محدود کنند.
- نشان اعلان و تشخیص خودکار پایان نشست به ساختار هر سایت وابسته است و در نسخه‌ی اول به‌صورت دستی/نیمه‌خودکار مدیریت می‌شود.
- رفتار نهایی WebView2، Tray و میانبر سراسری باید روی ویندوز واقعی تست شود.

مجوز: [MIT](LICENSE)

---

## English

**MultiAcc** is a lightweight, open-source multi-account manager for Windows 10 and 11. Every account opens in its own window with isolated storage, cookies, and session, so multiple accounts from the same or different sites can stay signed in side by side.

Built with **Rust + Tauri 2** for modest hardware such as 8 GB RAM laptops. It uses the system WebView2 instead of bundling a full browser. There is no server; all data stays on the user's device.

### Features

- Isolated persistent profile and session per account
- Ready templates for Muse, ChatGPT, Claude, Gemini, Gmail, and GitHub, plus any custom site
- Sidebar, search, editable categories, account colors, email, and notes
- Independent windows, focus-existing behavior, and automatic 1/2/4 window tiling
- Workspaces, shared notes, and prompt templates with variables
- Status and RAM display, manual/auto sleep, RAM budget, and close-all
- Optional PIN lock, system tray, Ctrl+K launcher, Ctrl+1..9, and Ctrl+Shift+L
- Persian RTL and English, dark and light themes
- Per-account downloads and backup export/import without login sessions
- Update checks through GitHub Releases

### Download

Windows installers are published in [Releases](https://github.com/gmailaminmanda-coder/MultiAcc/releases). Early builds may be unsigned and trigger Windows SmartScreen; download only from this repository.

### Build from source

Requirements: Node.js 20+, stable Rust, Microsoft C++ Build Tools, and WebView2 Runtime.

```powershell
npm install
python -m pip install pillow
python scripts/generate-icons.py
npm run tauri dev
```

Build an installer:

```powershell
npm run tauri build
```

### Privacy

MultiAcc has no server, no user account, and no telemetry. Each account profile is stored locally in the app data directory. Backups never include cookies or login sessions. See [PRIVACY.md](PRIVACY.md).

### Known limitations

- Some sites may restrict sign-in inside an embedded WebView.
- Notification badges and automatic session-expiry detection depend on each site's markup and are manual/semi-automatic in the first release.
- Final WebView2, tray, and global-shortcut behavior must be verified on a real Windows machine.

License: [MIT](LICENSE)
