/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Testing
 * @description Authentication
 */

import { strict as assert } from "node:assert";
import type { Session } from "./smoke.ts";

export async function checkSignIn({ app, shell, current, action, replace, storage }: Session) {
    const login = '<form method="post"><input type="email"><input type="password"><button>Sign in</button></form>';
    await replace('<h1>Newsletter</h1><form><input type="email"><button>Subscribe</button></form>');
    await action("Assistant").waitFor();
    assert.equal(await shell.locator(".ga").count(), 0);
    await replace(
        '<form method="post"><input type="email"><input type="password" autocomplete="new-password">' +
            '<input type="password"><button>Create account</button></form>',
    );
    await action("Create account").click();
    if (storage) {
        const auth = shell.getByRole("region", { name: "Sign-in assistant" });
        await auth.getByText("Enter credentials manually").click();
        await auth.getByLabel("Account email").fill("candidate@example.test");
        await auth.getByText("Generate password").click();
        await auth.getByText("Save account").click();
        // Desktop CI may never receive OS focus. Exercise both states
        // against the local protocol handler without changing app policy.
        await app.evaluate(({ BrowserWindow }) => {
            BrowserWindow.getAllWindows()[0]!.isFocused = () => false;
        });
        await auth.getByText("Fill registration").click();
        await auth.getByRole("alert").waitFor();
        assert.equal(await current('document.querySelector("input[type=password]").value.length'), 0);
        await app.evaluate(({ BrowserWindow }) => {
            BrowserWindow.getAllWindows()[0]!.isFocused = () => true;
        });
        await current('document.querySelector("form").action = "https://unrelated.example/register"');
        await auth.getByText("Fill registration").click();
        await auth.getByRole("alert").waitFor();
        assert.equal(await current('document.querySelector("input[type=password]").value.length'), 0);
        await current('document.querySelector("form").removeAttribute("action")');
        await auth.getByText("Fill registration").click();
        await auth.getByText(/Filled\. Review/).waitFor();
        assert.equal(await current('document.querySelector("input[type=password]").value.length'), 20);
        assert.equal(
            await current(
                'document.querySelector("input[type=password]").value === document.querySelectorAll("input[type=password]")[1].value',
            ),
            true,
        );
        const accounts = await shell.evaluate(() => window.browser.accounts({ action: "list" }));
        assert.equal(accounts.accounts?.length, 1);
        assert.ok(!("sealed" in accounts.accounts[0]!) && !("password" in accounts.accounts[0]!));
        await replace(login);
        await current(
            'window.signIns = 0; document.querySelector("form").onsubmit = e => { e.preventDefault(); window.signIns++; }; void 0',
        );
        const auto = auth.getByLabel("Automatically sign in on this site");
        await auto.waitFor();
        assert.equal(await current("window.signIns"), 0);
        await auto.click();
        await auth.getByText(/Sign-in requested/).waitFor();
        assert.equal(await current("window.signIns"), 1);
        await current('document.querySelector("form").reset()');
        const pageId = await app.evaluate(({ BrowserWindow }) => {
            const view = BrowserWindow.getAllWindows()[0]!.contentView.children.at(-1)!;
            return ((view.children.at(-1) ?? view) as Electron.WebContentsView).webContents.id;
        });
        await shell.evaluate(
            (id) =>
                new Promise<void>((resolve, reject) => {
                    const timeout = setTimeout(() => {
                        stop();
                        reject(new Error("No sign-in observation"));
                    }, 5000);
                    const stop = window.browser.observe((testPageId, _, view) => {
                        if (testPageId !== id || view.kind !== "sign-in") {
                            return;
                        }
                        clearTimeout(timeout);
                        stop();
                        resolve();
                    });
                }),
            pageId,
        );
        assert.equal(await current("window.signIns"), 1);
        await auto.click();
        await auth.locator("input[type=checkbox]:not(:checked):enabled").waitFor();
        await app.evaluate(({ BrowserWindow }) => {
            Reflect.deleteProperty(BrowserWindow.getAllWindows()[0]!, "isFocused");
        });
    }
    await replace('<h2>Verification code</h2><input autocomplete="one-time-code">');
    await action("Verification needed").waitFor();
    await replace('<input id="answer"><button>Sign out</button>');
    await action("Assistant").waitFor();
    await current('document.querySelector("#answer").value = "application draft"');
}

export async function checkAccounts({ shell, open, storage }: Session) {
    await open("Settings");
    if (storage) {
        const savedAccounts = shell.getByRole("region", { name: "Accounts" });
        await savedAccounts.getByText(/apply.example · candidate@example.test/).click();
        await savedAccounts.getByText("Last site status · Account unverified · Signed in").waitFor();
        await savedAccounts.getByText("Clear site data").click();
        await savedAccounts.getByText("Confirm clear").click();
        await savedAccounts.getByText(/Site data cleared/).waitFor();
        await savedAccounts.getByText("Remove account").click();
        await savedAccounts.getByText("Confirm removal").click();
        await savedAccounts.getByText("0 saved").waitFor();
    }
    await shell.getByLabel("Website address").waitFor({ state: "hidden" });
}
