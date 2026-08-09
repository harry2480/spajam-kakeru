{
  description = "Minimal reproducible Tauri 2 mobile development environment";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    rust-overlay.url = "github:oxalica/rust-overlay";
  };

  outputs = { nixpkgs, rust-overlay, ... }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "x86_64-darwin"
        "aarch64-darwin"
      ];
      forEachSystem = nixpkgs.lib.genAttrs systems;
    in
    {
      devShells = forEachSystem (
        system:
        let
          pkgs = import nixpkgs {
            inherit system;
            overlays = [ (import rust-overlay) ];
            config.allowUnfree = false;
          };

          mobileRustTargets =
            if pkgs.stdenv.isDarwin then
              [
                "aarch64-apple-ios"
                "aarch64-apple-ios-sim"
                "x86_64-apple-ios"
              ]
            else
              [
                "aarch64-linux-android"
                "armv7-linux-androideabi"
                "i686-linux-android"
                "x86_64-linux-android"
              ];

          rustToolchain = pkgs.rust-bin.stable.latest.default.override {
            extensions = [
              "clippy"
              "rust-src"
              "rustfmt"
            ];
            targets = mobileRustTargets;
          };

          linuxTauriLibraries = with pkgs; [
            atk
            cairo
            gdk-pixbuf
            glib
            gtk3
            libsoup_3
            openssl
            pango
            webkitgtk_4_1
          ];

          commonPackages = with pkgs; [
            git
            cargo-tauri
            jdk17_headless
            nodejs_22
            pnpm
            pkg-config
            rustToolchain
          ];

          shellPackages = commonPackages ++ pkgs.lib.optionals pkgs.stdenv.isLinux linuxTauriLibraries;
        in
        {
          default = pkgs.mkShell {
            packages = shellPackages;

            env = {
              JAVA_HOME = "${pkgs.jdk17_headless}/lib/openjdk";
            } // pkgs.lib.optionalAttrs pkgs.stdenv.isLinux {
              LD_LIBRARY_PATH = pkgs.lib.makeLibraryPath linuxTauriLibraries;
            };

            shellHook = ''
              echo "Entered Tauri 2 mobile dev shell (${system})."
              echo "Nix-managed: Rust, cargo-tauri, Node.js, pkg-config${pkgs.lib.optionalString pkgs.stdenv.isLinux ", Linux WebKitGTK/GTK/OpenSSL libs"}, JDK 17."
              echo "Host-managed: Android SDK/NDK/platform tools, Android Studio, macOS/Xcode, CocoaPods. See README.md."
            '';
          };
        }
      );
    };
}
