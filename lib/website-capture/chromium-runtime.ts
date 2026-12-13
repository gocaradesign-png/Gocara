import "server-only";

import { existsSync } from "node:fs";
import type { Browser, LaunchOptions } from "playwright-core";
import { getEnvironmentConfig } from "@/lib/config/environment";
import { sanitizeCaptureFailureDetail } from "@/lib/website-capture/capture-errors";

const EGRESS_BROWSER_ARGS = [
  "--proxy-bypass-list=<-loopback>",
  "--disable-background-networking",
  "--disable-webrtc",
  "--disable-quic",
] as const;

const SPARTICUZ_STRIPPED_ARG_PREFIXES = [
  "--headless",
  "--disable-web-security",
  "--allow-running-insecure-content",
] as const;

export class ChromiumUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChromiumUnavailableError";
  }
}

export { sanitizeCaptureFailureDetail };

export async function launchCaptureBrowser(proxyUrl: string): Promise<Browser> {
  let playwrightModule: typeof import("playwright-core");
  try {
    playwrightModule = await import("playwright-core");
  } catch (error) {
    throw new ChromiumUnavailableError(
      `Playwright runtime could not be loaded: ${sanitizeCaptureFailureDetail(error)}`,
    );
  }

  const { chromium } = playwrightModule;
  const configuredPath = getEnvironmentConfig().websiteCapture.chromiumExecutablePath;
  const baseLaunchOptions: LaunchOptions = {
    headless: true,
    proxy: { server: proxyUrl, bypass: "" },
  };

  if (configuredPath) {
    if (!existsSync(/*turbopackIgnore: true*/ configuredPath)) {
      throw new ChromiumUnavailableError("Configured Chromium executable path does not exist.");
    }
    return chromium.launch({
      ...baseLaunchOptions,
      executablePath: configuredPath,
      args: [...EGRESS_BROWSER_ARGS],
    });
  }

  let localExecutablePath: string | undefined;
  try {
    localExecutablePath = chromium.executablePath();
  } catch {
    localExecutablePath = undefined;
  }

  if (localExecutablePath && existsSync(/*turbopackIgnore: true*/ localExecutablePath)) {
    return chromium.launch({
      ...baseLaunchOptions,
      executablePath: localExecutablePath,
      args: [...EGRESS_BROWSER_ARGS],
    });
  }

  if (process.platform === "linux") {
    try {
      const sparticuz = (await import("@sparticuz/chromium")).default;
      const serverlessPath = await sparticuz.executablePath();
      if (!serverlessPath || !existsSync(/*turbopackIgnore: true*/ serverlessPath)) {
        throw new ChromiumUnavailableError("Serverless Chromium executable could not be extracted.");
      }
      const sparticuzArgs = sparticuz.args.filter(
        (arg) => !SPARTICUZ_STRIPPED_ARG_PREFIXES.some((prefix) => arg.startsWith(prefix)),
      );
      return chromium.launch({
        ...baseLaunchOptions,
        executablePath: serverlessPath,
        args: [...sparticuzArgs, ...EGRESS_BROWSER_ARGS],
      });
    } catch (error) {
      if (error instanceof ChromiumUnavailableError) throw error;
      throw new ChromiumUnavailableError(
        `Serverless Chromium is unavailable: ${sanitizeCaptureFailureDetail(error)}`,
      );
    }
  }

  throw new ChromiumUnavailableError(
    "No Chromium capture engine is installed on this server.",
  );
}
