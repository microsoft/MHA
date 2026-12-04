import type { StackFrame, StackTraceOptions } from "stacktrace-js";

import { diagnostics } from "./Diag";
import { Errors } from "./Errors";
import { Strings } from "./Strings";

export class Stack {
    public static options: StackTraceOptions = {offline: false, filter: Stack.filterStack};

    // While trying to get our error tracking under control, let's not filter our stacks
    private static filterStack(item: StackFrame):boolean {
        if (!item.fileName) return true;
        if (item.fileName.indexOf("stacktrace") !== -1) return false; // remove stacktrace.js frames
        if (item.fileName.indexOf("stacks.ts") !== -1) return false; // remove stacks.ts frames
        //if (item.functionName === "ShowError") return false;
        //if (item.functionName === "showError") return false;
        //if (item.functionName === "Errors.log") return false; // Logs with Errors.log in them usually have location where it was called from - keep those
        //if (item.functionName === "GetStack") return false;
        if (item.functionName === "Errors.isError") return false; // Not called from anywhere interesting
        if (item.functionName?.indexOf("Promise._immediateFn") !== -1) return false; // only shows in IE stacks
        return true;
    }

    private static async getExceptionStack(exception: unknown): Promise<StackFrame[]> {
        // Capture the caller before awaiting the processor download.
        const error = Errors.isError(exception) ? exception as Error : new Error();
        const { default: stackTrace } = await import(/* webpackChunkName: "stacktrace" */ "stacktrace-js");
        return stackTrace.fromError(error, Stack.options);
    }

    public static parse(exception: unknown, message: string | null, handler: (eventName: string, stack: string[]) => void): void {
        let stack;
        const exceptionMessage = Errors.getErrorMessage(exception);

        let eventName = Strings.joinArray([message, exceptionMessage], " : ");
        if (!eventName) {
            eventName = "Unknown exception";
        }

        this.getExceptionStack(exception).then((stackframes) => {
            stack = stackframes.map(function (sf) {
                return sf.toString();
            });
            handler(eventName, stack);
        }).catch((err) => {
            diagnostics.trackEvent({ name: "Errors.parse errback" });
            stack = [
                Errors.getErrorMessage(exception),
                Errors.getErrorStack(exception),
                "Parsing error:",
                Errors.getErrorMessage(err),
                Errors.getErrorStack(err)
            ];
            handler(eventName, stack);
        });
    }
}