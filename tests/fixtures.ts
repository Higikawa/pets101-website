import { test as base, expect } from "@playwright/test";

export const test = base.extend<{ autoConsoleGuard: void }>({
  autoConsoleGuard: [
    async ({ page }, use) => {
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      const failedHttpResponses: string[] = [];
      const pendingBodyReads: Promise<void>[] = [];

      const onPageError = (err: Error) => {
        pageErrors.push(err.message || String(err));
      };

      const onConsole = (msg: import("@playwright/test").ConsoleMessage) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      };

      const onResponse = (response: import("@playwright/test").Response) => {
        if (response.status() >= 400) {
          const entryPrefix = `${response.status()} ${response.request().method()} ${response.url()}`;
          const readTask = response
            .text()
            .then((bodyText) => {
              const snippet = bodyText.replace(/\s+/g, " ").trim().slice(0, 300);
              failedHttpResponses.push(
                snippet ? `${entryPrefix} -> ${snippet}` : entryPrefix
              );
            })
            .catch(() => {
              failedHttpResponses.push(entryPrefix);
            });
          pendingBodyReads.push(readTask);
        }
      };

      page.on("pageerror", onPageError);
      page.on("console", onConsole);
      page.on("response", onResponse);

      await use();

      page.off("pageerror", onPageError);
      page.off("console", onConsole);
      page.off("response", onResponse);
      await Promise.allSettled(pendingBodyReads);

      expect(
        pageErrors,
        `Uncaught page error(s):\n${pageErrors.join("\n")}`
      ).toEqual([]);

      const combinedErrors = [...consoleErrors, ...failedHttpResponses];
      const failureMessage = [
        consoleErrors.length > 0
          ? `Console error(s):\n${consoleErrors.join("\n")}`
          : "",
        failedHttpResponses.length > 0
          ? `Failed HTTP response(s) (>= 400):\n${failedHttpResponses.join("\n")}`
          : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      expect(combinedErrors, failureMessage).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
