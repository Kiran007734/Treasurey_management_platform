import {recordFailure} from "./server/monitoring/signals";

export function onRequestError() {
  recordFailure("application");
}
