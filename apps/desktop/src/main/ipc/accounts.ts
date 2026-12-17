/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Main_Ipc
 * @description Accounts
 */

import type { authentication } from "../authentication.ts";
import type { ShellIPC } from "./shell.ts";

export function registerAccounts(ipc: ShellIPC, auth: ReturnType<typeof authentication>) {
    ipc.handle("browser:accounts", (event, command) => auth.accounts(command));
}
