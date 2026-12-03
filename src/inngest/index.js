import { inngest } from "./client.js";
import { INNGEST_EVENTS } from "./events.js";
import { indexRepo } from "./functions/indexRepo.js";

export { inngest, INNGEST_EVENTS };
export const functions = [indexRepo];
