/**
 * @author GetHired Contributers
 * @package Browser Session
 * @namespace Root
 * @description Index
 */

import { session } from "electron";

export function getBrowserSession() {
    return session.fromPartition("persist:applications");
}
