# Minimal Tauri 2 app

このリポジトリは、**Vanilla TypeScript + Vite 8 + Tauri 2** の最小アプリを、既存の Nix 開発環境を保ったまま動かすための最小構成です。

実装方針は絞っています。

- frontend は Vite 8 + plain TypeScript
- backend は Tauri 2 の最小 Rust 構成
- UI はプレーンな HTML/CSS のみ
- Rust command / plugin / API invoke / 製品機能は追加しない
- capability は `core:default` のみ
- Android SDK / NDK や iOS/Xcode は引き続きホスト管理

## 現在の構成

- `src/`: 最小 frontend
- `src-tauri/`: 最小 Tauri 2 backend
- `flake.nix`: 再現可能な dev shell
- `package.json`: pnpm / Vite / Biome / Tauri CLI

## 前提条件

- Nix が使えること
- 任意: `direnv`
- Linux で desktop 実行する場合は GUI セッションがあること
- Android はホスト側に SDK / NDK / platform-tools があること
- iOS は macOS + Xcode があること

## 開発環境に入る

```bash
nix develop
```

`direnv` を使うなら:

```bash
direnv allow
```

## セットアップ

```bash
pnpm install
```

確認コマンド:

```bash
pnpm --version
node --version
rustc -Vv
cargo --version
pnpm tauri --version
pkg-config --modversion gtk+-3.0
pkg-config --modversion webkit2gtk-4.1
```

## frontend 開発

Vite の dev port は `1420` 固定です。desktop では localhost のまま動き、Tauri mobile dev が `TAURI_DEV_HOST` を渡したときだけその host と HMR を使います。

```bash
pnpm dev
```

## desktop 開発

Tauri desktop app を起動します。

```bash
pnpm tauri dev
```

## production build

frontend build:

```bash
pnpm build
```

desktop check:

```bash
cargo check --manifest-path src-tauri/Cargo.toml
pnpm tauri build --debug --no-bundle
```

`--no-bundle` は Linux host 上で最小の検証を通すためです。配布物バンドル検証が必要になったら、その時点でアイコンや OS 配布要件を足してください。

## TypeScript / formatting

```bash
pnpm typecheck
pnpm lint
pnpm test
```

## Android

Android は **SDK/NDK をホスト側で管理** します。Nix shell はそれらの場所を決めません。

例:

```bash
export ANDROID_HOME="$HOME/Android/Sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export NDK_HOME="$ANDROID_HOME/ndk/<version>"
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
```

必要なら JDK を Android Studio 同梱 JBR に切り替えます:

```bash
# Linux
export JAVA_HOME="/opt/android-studio/jbr"

# macOS
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
```

確認:

```bash
sdkmanager --list
adb version
```

初期化:

```bash
pnpm tauri android init
```

開発実行:

```bash
pnpm tauri android dev
```

## iOS

iOS は **macOS only** です。Linux ではできません。

確認:

```bash
xcodebuild -version
pod --version
```

初期化:

```bash
pnpm tauri ios init
```

開発実行:

```bash
pnpm tauri ios dev
```

## 主要ファイル

- `index.html`: エントリ HTML
- `src/main.ts`: 起動エントリ
- `src/app.ts`: 最小マークアップ組み立て
- `src/styles.css`: 最小スタイル。768px 以上では中央の縦長プレビュー、mobile では全幅
- `vite.config.ts`: Vite 8 設定 (`1420`, `strictPort`, `src-tauri` watch ignore)
- `src-tauri/tauri.conf.json`: Tauri 2 設定 (`devUrl`, `frontendDist`)
- `src-tauri/capabilities/default.json`: `core:default`
- `src-tauri/src/lib.rs`: mobile-compatible entry point
- `src-tauri/src/main.rs`: desktop entry point

## ホスト依存のまま残るもの

- Android SDK / NDK / platform-tools / build-tools
- Android Studio
- iOS 用 Xcode
- CocoaPods
- Linux GUI セッションの有無
