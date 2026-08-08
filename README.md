# CANBLE — React / Tauri mock

「宣言すると、みんなが達成できるかどうかに賭ける」プロダクト CANBLE の操作可能なフロントエンドモックです。既存の Nix / Tauri 2 開発環境を保ちながら、frontend を **React 19 + TypeScript + Vite 8** へ移行しています。

デザインは静的プロトタイプ `canble/`（旧 `murideshou/`）の最新版を基準に移植しました。ホーム画面（新8構図＋比較用の旧5案）、装飾密度調整、賭けPを決めるスロットモーダル（レバー操作・リール直接入力）を含みます。賭場以外の画面も、入口から払戻しまで一つの賭場を歩く世界観へ統一しています。

実装方針は絞っています。

- frontend は React 19 + Vite 8 + TypeScript
- backend は Tauri 2 の最小 Rust 構成
- UI はReactコンポーネントと既存プロトタイプのCSS
- Rust command / plugin / API invoke / 製品機能は追加しない
- capability は `core:default` のみ
- Android SDK / NDK や iOS/Xcode は引き続きホスト管理

## 現在の構成

- `src/`: React frontend（宣言・審査・オッズ・賭場・順位・証拠・結果）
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

通常ブラウザ用の Vite dev server は `1420` 固定です。

```bash
pnpm dev
```

- browser Vite: `http://localhost:1420`
- desktop-capable viewport では中央の縦長プレビュー
- narrow/mobile viewport では全幅

## desktop 開発

Tauri desktop app は **別の frontend port** を使います。通常の `pnpm dev` と同時起動できます。

```bash
pnpm tauri dev
```

- Tauri frontend Vite: `http://127.0.0.1:1421`
- mobile HMR websocket: `1422` (`TAURI_DEV_HOST` がある時だけ使用)
- `beforeDevCommand` は `pnpm dev:tauri`
- `pnpm dev:tauri` は wrapper script 経由で desktop 用に `VITE_HOST=127.0.0.1` / `VITE_PORT=1421` / `VITE_HMR_PORT=1422` を固定し、通常ブラウザ用 `pnpm dev` とは独立して起動

Tauri frontend だけ直接起動したい場合:

```bash
pnpm dev:tauri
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

この NixOS ホストでは、**Java 17・Android Studio・rustup は /etc/nixos で declarative に管理**し、**SDK root 自体はユーザー書き込み可能な `~/Android/Sdk` に統一**します。rebuild と再ログイン後は `ANDROID_HOME` / `ANDROID_SDK_ROOT` / `NDK_HOME` / `JAVA_HOME` / `CARGO_HOME` / `RUSTUP_HOME` が通常シェルでも揃い、`sdkmanager`、`avdmanager`、`emulator`、`adb`、`java`、`rustup` が見える状態を想定します。`~/.cargo/bin` を PATH の先頭に入れて、Android build は rustup 管理の `cargo` / `rustc` を使います。

確認:

```bash
printenv ANDROID_HOME
printenv ANDROID_SDK_ROOT
printenv NDK_HOME
printenv JAVA_HOME
which sdkmanager
which avdmanager
which emulator
adb version
java -version
```

AVD の保存先はユーザー session で `ANDROID_AVD_HOME=$HOME/.android/avd` を使います。`NDK_HOME` は writable SDK 側の `~/Android/Sdk/ndk/29.0.13846066` を指す前提です。

必要なら Android Studio 同梱 JBR を一時的に使うこともできますが、再現性の基準は NixOS 側の JDK 17 です。

例:

```bash
export JAVA_HOME="$(dirname "$(dirname "$(readlink -f "$(which android-studio)")")")/jbr"
```

SDK / licenses / rustup proxy / Rust Android targets / `tauri-api35` AVD を揃える標準コマンド:

```bash
android-tauri-bootstrap
```

初期化:

```bash
pnpm tauri android init
```

AVD の作り直しも `android-tauri-bootstrap` に含まれます。個別にやる場合だけ次を使います。

```bash
echo "no" | avdmanager create avd --force --name tauri-api35 --package 'system-images;android-35;google_apis;x86_64'
```

emulator 起動の例:

```bash
emulator -avd tauri-api35 -no-snapshot -no-boot-anim
adb wait-for-device
adb devices
pnpm tauri android dev
```

`pnpm tauri android dev` は `beforeDevCommand` から同じ `pnpm dev:tauri` wrapper を通し、Android のときだけ `adb reverse tcp:1421 tcp:1421` と `adb reverse tcp:1422 tcp:1422` を WebView 起動前に自動で確立します。これにより `devUrl` は `http://127.0.0.1:1421` のまま維持でき、emulator と USB 接続の physical device の両方で host Vite server に到達できます。wrapper は Android では child Vite process から `TAURI_DEV_HOST` を外して、localhost + reverse 前提の 1421/1422 経路を優先します。

`pnpm tauri android dev --open` が Android Studio を開く正規フラグです。`pnpm tauri android dev -- --open` は runner 引数扱いになるので使いません。NixOS 側では PATH 上の `Android Studio` launcher wrapper が `android-studio` 実体へ中継し、同時に `ANDROID_HOME` / `ANDROID_SDK_ROOT` / `ANDROID_USER_HOME` / `ANDROID_AVD_HOME` / `NDK_HOME` を明示して CLI と同じ SDK/AVD root を IDE に渡します。

`pnpm dev:tauri` は起動前に `scripts/android-write-local-properties.mjs` を実行し、`ANDROID_HOME` → `ANDROID_SDK_ROOT` → OS 標準 SDK パス（Linux: `~/Android/Sdk`、macOS: `~/Library/Android/sdk`、Windows: `%LOCALAPPDATA%/Android/Sdk`）の順で探索して、ignored な `src-tauri/gen/android/local.properties` に canonical な `sdk.dir` を書きます。generated Android project がまだ無い時は no-op、project はあるのに SDK が見つからない時は明示的に失敗します。`tauri android init` で Android project を再生成しても、次の `pnpm tauri android dev --open` で再作成されます。Android target なら同じ wrapper が `adb reverse` も自動で張ります。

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
- `src/main.tsx`: React起動エントリ
- `src/app.tsx`: 画面コンポーネント、状態遷移、オッズ計算、賭け操作
- `src/styles.css`: 小物装飾追加前の「無理でしょ」プロトタイプスタイル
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
