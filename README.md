# MHA

[![continuous-integration](https://github.com/microsoft/MHA/actions/workflows/build.yml/badge.svg)](https://github.com/microsoft/MHA/actions/workflows/build.yml)  
[![Deploy Test](https://github.com/microsoft/MHA/actions/workflows/buildDeployTest.yml/badge.svg)](https://github.com/microsoft/MHA/actions/workflows/buildDeployTest.yml)  
[![CodeQL](https://github.com/microsoft/MHA/actions/workflows/codeql.yml/badge.svg)](https://github.com/microsoft/MHA/actions/workflows/codeql.yml)  
[![Dependency Review](https://github.com/microsoft/MHA/actions/workflows/dependency-review.yml/badge.svg)](https://github.com/microsoft/MHA/actions/workflows/dependency-review.yml)  
[![Jest](https://github.com/microsoft/MHA/actions/workflows/jest.yml/badge.svg)](https://github.com/microsoft/MHA/actions/workflows/jest.yml)  
[![OpenSSF
Scorecard](https://api.securityscorecards.dev/projects/github.com/microsoft/MHA/badge)](https://scorecard.dev/viewer/?uri=github.com%2Fmicrosoft%2FMHA)  
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/7511/badge)](https://www.bestpractices.dev/projects/7511)

Message Header Analyzer mail app.

This is the source for the Message Header Analyzer. Install the app from the store here:
<https://marketplace.microsoft.com/en-us/product/WA104005406>

## Obtain, Provide Feedback, and Contribute

- Obtain: Install Message Header Analyzer from the Microsoft Marketplace: <https://marketplace.microsoft.com/en-us/product/WA104005406>
- Provide feedback (bugs/enhancements): Open a GitHub issue: <https://github.com/microsoft/MHA/issues>
- Contribute code/docs: Submit a pull request to this repository and follow the contribution process in `CONTRIBUTING.md`: <https://github.com/microsoft/MHA/blob/main/CONTRIBUTING.md>

## External Interface Reference

This section documents the external interface of the software, including where it is accessed and the expected inputs and outputs.

### End-user interface

- Microsoft Marketplace install endpoint: <https://marketplace.microsoft.com/en-us/product/WA104005406>
- Standalone web interface URL: <https://mha.azurewebsites.net/pages/mha.html>
- Outlook add-in interface: opened from an Outlook message in supported Outlook clients.

### Functional input/output

- Primary input: the currently selected email message in Outlook.
- Data input read by the app: transport message headers retrieved through Outlook mailbox APIs.
- Primary output: parsed and human-readable header analysis shown in the MHA UI.

### Local development/test interface

- Local standalone page: <https://localhost:44336/Pages/mha.html>
- Local unit test runner page: <https://localhost:44336/Pages/test/>
- Local coverage report page: <https://localhost:44336/Pages/coverage/lcov-report/>

### Interface behavior notes

- Manifest permission: ReadWriteMailbox, retained for the EWS fallback; the direct header API requires only ReadItem.
- The app consumes Outlook mailbox APIs and does not expose a separate public REST API.
- The standalone About dialog and Outlook add-in diagnostics identify the build and source commit.
- Build metadata is available as JSON at `/Pages/build-info.json`.
- Local builds display `Local` and identify the Git commit on which the working tree is based.
- About links to [third-party notices](./THIRD-PARTY-NOTICES.md) in the repository,
  from both standalone and Outlook Settings. After dependency updates, run
  `npm run notices` with the locked dependencies installed to regenerate the
  Markdown, including full license and notice text for direct and transitive
  runtime dependencies. Missing license text or installed-version mismatches
  fail generation. Reviewed upstream copies live in `src/data/licenses`.
  An isolated installation of the same lockfile can be used with
  `npm run notices -- --dependencies C:\path\to\checkout`.

## Installation Procedure

Because MHA requires the ReadWriteMailbox permission it can only be installed by the Administrator through the Exchange admin center or by a user as a custom addon. Here are some steps I put together:

1. In Office365, go to the Exchange Admin Center.
1. Click on the Organization tab
1. From there, select the add-ins tab
1. Click the Plus icon/Add from the Office Store
1. Click the Plus icon/Add from the Office Store
1. A new page will load for the store
1. Search for "Message Header Analyzer"
1. Choose MHA in the results
1. Click Add
1. Confirm by clicking Yes
1. Back in the Exchange Admin Center, refresh the list of add-ins
1. You can now edit who the add-in is available for

## A Note on Permissions

On compatible desktop/web clients, MHA first uses
[`getAllInternetHeadersAsync`](https://learn.microsoft.com/en-us/javascript/api/outlook/office.messageread#outlook-office-messageread-getallinternetheadersasync-member(1))
(Mailbox 1.8, ReadItem). This path needs neither a callback token nor private
Office permission metadata. Explicitly reported insufficient permission still
prevents retrieval.

The manifests retain ReadWriteMailbox for the existing EWS fallback; no permission
or client-support reduction is included here. The legacy Outlook REST fallback
is not Microsoft Graph. Legacy Exchange Online callback tokens are
[retired](https://learn.microsoft.com/en-us/office/dev/add-ins/outlook/faq-nested-app-auth-outlook-legacy-tokens);
on-premises Exchange is a separate compatibility case. Modern authentication and
Graph retrieval are not implemented. See
[Outlook add-in permissions](https://learn.microsoft.com/en-us/office/dev/add-ins/outlook/understanding-outlook-add-in-permissions).

## Standalone

Here is a standalone Message Header Analyzer running the same backend code as the MHA app:
<https://mha.azurewebsites.net/pages/mha.html>

## Unit Tests

- Testing policy, local test workflow, coverage requirements, and CI details are documented in [TESTING.md](./TESTING.md).
- `npm test` includes parser properties; `npm run fuzz` runs longer campaigns. Nightly fuzzing files assigned, replayable bug reports. See [TESTING.md](./TESTING.md#parser-property-tests).

## Mobile

For both IOS and Android click open an email, then press the three dots under the date. There you should see the MHA icon. See [outlook-mobile-addins](https://learn.microsoft.com/en-us/office/dev/add-ins/outlook/outlook-mobile-addins) page for more details.

Command availability does not guarantee header retrieval. Outlook mobile's
[supported API list](https://learn.microsoft.com/en-us/office/dev/add-ins/outlook/outlook-mobile-apis)
does not include read-mode `getAllInternetHeadersAsync`, and EWS is unsupported
there. The retired Exchange Online callback-token route cannot be relied on.
If retrieval fails, use supported Outlook desktop/web header retrieval or copy
headers manually into the standalone analyzer. No mobile authentication fix is
claimed by the direct-API capability correction.

## Development & Custom Deployment

### Install and prereqs

1. Install [Node.js](https://nodejs.org/en) 22.22.2+, 24.15.0+, or 26+ and npm 12.0.2+.
   Use an LTS release; the supported ranges are recorded in `package.json`.
1. Clone the repo to your local drive
1. Install the committed dependency versions: `npm ci`

Supported browsers must provide ES2022.

### Manual build

- The IIS configuration in [Web.config](./Web.config) disables ASP.NET debugging
  and sets a one-year HSTS policy. Fluent UI components are bundled from npm
  dependencies rather than loaded from an unversioned runtime URL.
- The commands below for unit/site/add-in testing will also build before starting the server, but you can also build on demand.
- Manual build: `npm run build`
- For continuous build on changes, you can use watch: `npm run watch`

### Live site testing

1. Run `npm run dev-server` and leave it running.
1. In VS Code's Run and Debug dropdown, select **Website (Edge)** and press F5
   (or Ctrl+F5 without debugging). This opens the standalone analyzer at
   <https://localhost:44336/Pages/mha.html>; no Outlook or sideloading is needed.
1. Paste test headers and analyze them. Set a TypeScript breakpoint in
   `src/Scripts/table/Received.ts` to step through Received-header parsing.
1. Source edits compile and reload automatically. Reanalyze the same input after
   changes; refresh if necessary. Stop Debugging closes the debugging session,
   not the separately running dev server.


### Add-in testing (Command line)

- Close Outlook
- Start the add-in: `npm run start:desktop`
- Outlook should start with add-in added as "View Headers Debug Local"
- Changes made to source should live compile and reload in Outlook. Ctrl+R/refresh as needed.

### Add-in testing (VSCode)

- With the dev server running, select **Outlook Desktop (Edge Chromium)** and
  press F5. The task runs `npm run start:desktop`, which selects Outlook once
  via `--app Outlook`. This is separate from **Website (Edge)** testing.
- Follow the steps for [using the Visual Studio Code debugger](https://learn.microsoft.com/en-us/office/dev/add-ins/testing/debug-desktop-using-edge-chromium#use-the-visual-studio-code-debugger).

### Add-in testing (Outlook Web App)

- Start the dev server: `npm run dev-server`
- Sideload your add-in here: <https://aka.ms/olksideload>
- For detailed sideloading instructions, see: <https://learn.microsoft.com/en-us/office/dev/add-ins/outlook/sideload-outlook-add-ins-for-testing?tabs=xmlmanifest#sideload-manually>
- Upload the `ManifestDebugLocal.xml` file when prompted
- The add-in will appear as "View Headers Debug Local" in OWA

### Bundle Analysis

- Start the dev server: `npm run dev-server`
- Generate bundle analysis report: `npm run build:analyze`
- This creates a production build with a detailed bundle composition report
- View the report here: <https://localhost:44336/Pages/bundle-analysis/bundle-report.html>
- The report shows:
  - Bundle size visualization with interactive treemap
  - Chunk breakdown and module dependencies
  - Optimization opportunities for large modules
  - Code splitting effectiveness analysis
- Use this for performance auditing and identifying optimization opportunities

### Clean

- Clean build artifacts: `npm clean`
