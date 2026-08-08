import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, platform } from "node:os";
import { join } from "node:path";

export const escapePropertiesValue = (value) => {
  return value.replaceAll("\\", "\\\\").replaceAll(":", "\\:").replaceAll(" ", "\\ ");
};

export const writeAndroidLocalProperties = ({
  cwd = process.cwd(),
  env = process.env,
  homeDirectory = homedir(),
  osPlatform = platform(),
  existsSyncImpl = existsSync,
  mkdirSyncImpl = mkdirSync,
  readFileSyncImpl = readFileSync,
  writeFileSyncImpl = writeFileSync,
} = {}) => {
  const androidProjectDir = join(cwd, "src-tauri", "gen", "android");

  if (!existsSyncImpl(androidProjectDir)) {
    return { kind: "skipped" };
  }

  const windowsLocalAppData = env.LOCALAPPDATA ?? "";
  const candidateRoots = [
    env.ANDROID_HOME ?? "",
    env.ANDROID_SDK_ROOT ?? "",
    ...(osPlatform === "linux" ? [join(homeDirectory, "Android", "Sdk")] : []),
    ...(osPlatform === "darwin" ? [join(homeDirectory, "Library", "Android", "sdk")] : []),
    ...(osPlatform === "win32" && windowsLocalAppData !== ""
      ? [join(windowsLocalAppData, "Android", "Sdk")]
      : []),
  ];

  const sdkRoot = [...new Set(candidateRoots.filter((candidate) => candidate !== ""))].find(
    (candidate) => existsSyncImpl(candidate),
  );

  if (sdkRoot === undefined) {
    throw new Error(
      [
        "Android SDK root was not found.",
        "Set ANDROID_HOME or ANDROID_SDK_ROOT, or install the SDK in the standard location for this OS.",
      ].join(" "),
    );
  }

  const localPropertiesPath = join(androidProjectDir, "local.properties");
  const nextContents = `sdk.dir=${escapePropertiesValue(sdkRoot)}\n`;
  const prevContents = existsSyncImpl(localPropertiesPath)
    ? readFileSyncImpl(localPropertiesPath, "utf8")
    : "";

  if (prevContents !== nextContents) {
    mkdirSyncImpl(androidProjectDir, { recursive: true });
    writeFileSyncImpl(localPropertiesPath, nextContents);
    return { kind: "written", sdkRoot, localPropertiesPath };
  }

  return { kind: "unchanged", sdkRoot, localPropertiesPath };
};

try {
  writeAndroidLocalProperties();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
