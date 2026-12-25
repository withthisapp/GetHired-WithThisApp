/**
 * @author GetHired Contributors
 * @package Career Profile
 * @namespace Root
 * @description Index
 */

import type { Preferences } from "./sol.ts";
import type { ResumeAPI } from "./resume.ts";
import type { ResumeImportAPI } from "./import.ts";
import type {
    CareerUpdate,
    CareerResult,
    Details,
    ProfileReply,
    ProfileChat,
    ProfileCheck,
    ProfileCheckResult,
} from "./model.ts";
export * from "./model.ts";
export * from "./sol.ts";
export interface CareerAPI extends ResumeImportAPI, ResumeAPI {
    preferences(): Promise<Preferences>;
    savePreferences(input: Preferences): Promise<boolean>;
    chat(input: ProfileChat): Promise<ProfileReply>;
    cancelChat(): void;
    checkProfile(input: ProfileCheck): Promise<ProfileCheckResult>;
    cancelProfileCheck(): void;
    answers(change?: import("./answers.ts").AnswerChange): Promise<import("./answers.ts").ApplicationFact[] | null>;
    readDetails(): Promise<Details | null>;
    saveDetails(details: Details): Promise<boolean>;
    read(): Promise<CareerResult>;
    update(request: CareerUpdate): Promise<CareerResult>;
}
