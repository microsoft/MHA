# Message Header Analyzer Privacy Policy

## TL;DR

This add-in does not intentionally collect or transmit any personal data. All processing occurs client side.

## Microsoft Privacy Statement

This add-in adheres to the [Microsoft Privacy Statement](https://privacy.microsoft.com/en-us/privacystatement).

## Telemetry

This add-in uses [Application Insights](https://docs.microsoft.com/en-us/azure/application-insights/app-insights-data-retention-privacy)
to collect telemetry necessary for maintenance and improvement of the add-in. No personal information is intentionally gathered. All information
gathered is deleted after 90 days.

## Questions

Please refer any questions to the MHA [project](https://github.com/microsoft/MHA/issues/) on GitHub.

## A Note from the Developer on Permissions

The add-in reads one thing from your mailbox: the transport headers of the message you have open. Where Outlook supports it, it
retrieves them with the `getAllInternetHeadersAsync` method, which needs only the ReadItem permission level.

The add-in still requests ReadWriteMailbox because older Outlook versions and some account types can only provide headers through
the EWS `makeEwsRequestAsync` method, which requires it. The add-in never modifies your mailbox. See
[Understanding Outlook add-in permissions](https://learn.microsoft.com/office/dev/add-ins/outlook/understanding-outlook-add-in-permissions)
for more on this.

Steve
