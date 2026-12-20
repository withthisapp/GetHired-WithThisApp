/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Ipc
 * @description Accounts
 */

import type { authentication } from "../authentication.ts";
import type { FeatureRoutes } from "./shell.ts";

export function accountsRoutes(auth: ReturnType<typeof authentication>) {
    return {
        requests: {
            "browser:accounts": auth.accounts,
        },
    } satisfies FeatureRoutes;
}
