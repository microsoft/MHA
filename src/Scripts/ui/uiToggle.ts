import "@fluentui/web-components/button.js";
import "@fluentui/web-components/checkbox.js";
import "@fluentui/web-components/dialog.js";
import "@fluentui/web-components/radio.js";
import "@fluentui/web-components/radio-group.js";
import "../fluentTheme";
import "../../Content/fluentCommon.css";
import "../../Content/uiToggle.css";

import { ParentFrame } from "../ParentFrame";
import { initializeAbout } from "./About";
import { initializePrinting } from "./Print";

Office.onReady(async (info) => {
    initializePrinting();
    initializeAbout();
    if (info.host === Office.HostType.Outlook) {
        await ParentFrame.initUI();
    }
});