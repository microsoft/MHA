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

In order to get the transport message headers I have to use the EWS makeEwsRequestAsync method, which requires the ReadWriteMailbox permission level. See the article
[Understanding Outlook add-in permissions](https://dev.office.com/docs/add-ins/outlook/understanding-outlook-add-in-permissions)
for more on this. If I could request fewer permissions I would, since I only ever read the one property, but I have no choice in the matter.

When REST is more widely available, and a few REST specific bugs are fixed, I'll be able to switch to REST and request a lower permission level.

Steve
