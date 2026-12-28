# Contributing

Thanks for helping improve MultiAcc.

1. Fork the repository and create a feature branch.
2. Install Node.js 20+, stable Rust, Microsoft C++ Build Tools, and WebView2 Runtime.
3. Run `npm install`, generate icons with `python scripts/generate-icons.py`, then `npm run tauri dev`.
4. Before opening a pull request, run:
   - `npm run build`
   - `npm test`
   - `cargo test --manifest-path src-tauri/Cargo.toml`
5. Never commit real account data, cookies, tokens, passwords, or personal screenshots.
6. Keep the app lightweight: prefer system WebView2, avoid new background services, and explain any new dependency.

Bug reports should include the Windows version, MultiAcc version, steps to reproduce, and whether the issue happens with a fresh account profile. Do not include session cookies or private account details.
