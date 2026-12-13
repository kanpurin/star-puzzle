import { dispatchLogicRequest, type LogicWorkerRequest } from "./logicDispatch.ts";

export type { LogicWorkerRequest, LogicWorkerResponse } from "./logicDispatch.ts";

self.addEventListener("message", (e: MessageEvent<LogicWorkerRequest>) => {
  self.postMessage(dispatchLogicRequest(e.data));
});
