// Finder Chrome: CHROME_BIN=/sti/til/chrome, ellers den Chromium, Playwright har hentet på en Mac, ellers den almindelige Chrome.
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

function find() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  const root = join(homedir(), 'Library/Caches/ms-playwright'),
    bin = 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
  const dirs = existsSync(root)
    ? readdirSync(root)
        .filter((d) => /^chromium-\d+$/.test(d))
        .sort((a, b) => +b.split('-')[1] - +a.split('-')[1])
    : [];
  for (const d of dirs) if (existsSync(join(root, d, bin))) return join(root, d, bin);
  return (
    { win32: 'C:/Program Files/Google/Chrome/Application/chrome.exe', linux: '/usr/bin/google-chrome' }[
      process.platform
    ] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  );
}
export const CHROME = find();
/** Tegner på grafikkortet. På GitHubs maskiner er der intet, så dér regnes billedet på processoren. */
export const GPU =
  process.platform === 'darwin'
    ? ['--use-angle=metal']
    : process.env.CI
      ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
      : [];
