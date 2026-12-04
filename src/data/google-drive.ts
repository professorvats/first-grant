import type { Guide, Step } from "../lib/types";
import { documented, estimate, libraryGuide, source, tested } from "./evidence";

const sources = [
  source("scopes", "Choose Google Drive API scopes", "https://developers.google.com/workspace/drive/api/guides/api-specific-auth", "Non-sensitive scopes and restricted scopes", "Non-sensitive scopes … https://www.googleapis.com/auth/drive.file … Restricted scopes … https://www.googleapis.com/auth/drive.readonly"),
  source("discovery", "Drive v3 discovery document", "https://www.googleapis.com/discovery/v1/apis/drive/v3/rest", "resources.files.methods.get.scopes", "https://www.googleapis.com/auth/drive.file"),
  source("consent", "Configure OAuth consent", "https://developers.google.com/workspace/guides/configure-oauth-consent", "Configure OAuth consent and register your app", "If you selected External for user type, add test users"),
  source("web-client", "Create a web client", "https://developers.google.com/workspace/guides/create-credentials", "OAuth client ID credentials · Web application", "Under Authorized redirect URIs, click Add URI."),
  source("console", "Open Google Auth Platform", "https://console.cloud.google.com/auth/overview", "Setup entry checked", "An anonymous visit to the setup entry redirected to Google sign-in."),
  source("timing", "Google verification timelines", "https://support.google.com/cloud/answer/13463817?hl=en", "Expected time of completion", "Restricted Scope Verification … 6 weeks"),
  source("brand", "Submit for brand verification", "https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification", "Brand verification", "automated brand verification process typically takes a few minutes … manual review process that usually takes 2-3 business days"),
  source("restricted", "Restricted scope verification", "https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification", "Security assessment", "complete a security assessment at least every 12 months"),
  source("submit", "Prepare the verification submission", "https://support.google.com/cloud/answer/13461325", "Prepare and submit for verification", "Scope Justification"),
  source("picker", "Google Picker guide", "https://developers.google.com/workspace/drive/picker/guides/overview", "Google Picker", "Google Picker"),
  source("data-use", "Workspace API user data policy", "https://developers.google.com/workspace/workspace-api-user-data-developer-policy", "Limited use of user data", "beyond that specific user’s personalized model"),
];

const register: Step = {
  id: "register", phase: "First test", owner: "Developer", title: "Register a web client",
  action: "In Google Cloud, select your development project and enable the Drive API. Open Google Auth Platform, set up branding and the External audience, and add a test user. Under Clients, create a Web application and enter the exact callback URL your server handles.",
  doneWhen: "You have a client ID, a registered callback, and a test account in the intended Cloud project.",
  blocker: "If the console asks you to sign in or you cannot edit the project, ask its owner for access. For a redirect mismatch, compare the scheme, host, path, and trailing slash.",
  evidence: documented("Google configures the audience, data access and web client separately.", "console", "consent", "web-client"),
};
const reviewData: Step = {
  id: "data-use", phase: "Customer launch", owner: "Developer", title: "Trace the document through your agent",
  action: "List each service that receives file contents, including model providers. Check the Workspace limited-use rules, the vendor's data-use terms, and your consent disclosure. Keep Drive data out of generalized model training.",
  doneWhen: "Your production data flow, model-provider settings, and published disclosure agree.",
  blocker: "If you cannot confirm a model provider's use of submitted files, resolve its data-use terms or change the data flow before enabling the feature.",
  evidence: documented("Google restricts data transfers and the use of Workspace data for model training.", "data-use"),
};

function driveGuide(wholeDrive: boolean): Guide {
  const scope = wholeDrive ? "drive.readonly" : "drive.file";
  const steps: Step[] = [
    {
      id: "choose-scope", phase: "First test", owner: "Developer",
      title: wholeDrive ? "Justify whole-Drive access" : "Choose per-file access",
      action: wholeDrive
        ? "Describe the feature that searches across a customer's entire Drive. Document why asking users to choose specific files would prevent that feature. Configure https://www.googleapis.com/auth/drive.readonly in the app and in Google Auth Platform."
        : "Give people a file picker and request https://www.googleapis.com/auth/drive.file. This permission lets the app modify files opened with it as well as read them. Limit the summarization feature to read operations.",
      doneWhen: wholeDrive ? "You can demonstrate the cross-file feature that requires restricted access." : "Your flow can work entirely with files the user selects or shares with the app.",
      blocker: wholeDrive ? "If users can select their files first, switch to the selected-files guide and remove whole-Drive access." : "If the feature must discover files a user has never selected, switch to the whole-Drive scenario and review its verification requirements.",
      evidence: documented(wholeDrive ? "Google classifies drive.readonly as restricted even though it is read-only." : "Google classifies drive.file as non-sensitive and recommends it for per-file access.", "scopes"),
    },
    register,
    {
      id: "test-file", phase: "First test", owner: "Developer",
      title: wholeDrive ? "Read a file through the test grant" : "Read one selected file",
      action: wholeDrive ? "Authorize your test account, exchange the returned code on your server, and retrieve metadata for a known test file using files.get." : "Enable Google Picker for your project. Authorize a test account, select a test file, then request that file's metadata through files.get with the user's token.",
      doneWhen: "The returned file ID and name match your test document.",
      blocker: wholeDrive ? "Check that the test user can open the target file and that the granted scope matches the configured request." : "On a missing-file error, open the picker again with the same Google account and choose the file explicitly.",
      evidence: tested("We fetched Google's live discovery document and found " + scope + " under files.get. An authenticated file read is still for you to test.", "discovery", ...(wholeDrive ? [] : ["picker"])),
    },
    ...(wholeDrive ? [reviewData] : []),
  ];
  if (wholeDrive) {
    steps.push(
      {
        id: "submit-review", phase: "Customer launch", owner: "Developer", title: "Submit the restricted-scope review",
        action: "Use the production Cloud project. Verify your domain and app branding, publish the audience for production, then open Verification Center. Submit the scope justification, public privacy policy, and a video showing consent and the feature that uses the scope.",
        doneWhen: "The production project shows a submitted request covering drive.readonly and your project contact can receive review email.",
        blocker: "If a reviewer asks for a narrower scope, demonstrate the specific workflow that needs cross-file access or redesign it around files users choose.",
        evidence: documented("Google asks for scope-specific justification and a working demonstration when reviewing a restricted permission.", "submit", "restricted"),
      },
      {
        id: "assessment", phase: "Customer launch", owner: "Provider", title: "Complete the assessment with an approved assessor",
        action: "For this external server-side app, follow Google's review email to arrange the independent security assessment. Track reviewer questions and schedule annual reassessment.",
        doneWhen: "Google confirms the restricted scope and you have the assessor's accepted evidence and renewal date.",
        blocker: "Ask the assigned assessor to confirm its schedule and outstanding documents. A published verification estimate does not set your assessment completion date.",
        evidence: documented("Restricted data that a third-party server can access is subject to independent annual assessment unless an exception applies.", "restricted", "timing"),
      },
    );
  } else {
    steps.push({
      id: "publish", phase: "Customer launch", owner: "Developer", title: "Publish the consent configuration",
      action: "In the production Cloud project, confirm the app requests only the scopes you tested. Set the production audience and complete the branding requirements for the name and logo shown during consent.",
      doneWhen: "An external customer can authorize the production client, pick a file, and use the feature.",
      blocker: "If the console flags restricted verification, inspect all scopes in both the code and Data Access. Remove unused scopes or follow the review path for the ones your feature needs.",
      evidence: documented("Per-file access avoids restricted-scope review. Google handles branding separately.", "scopes", "brand", "timing"),
    });
  }
  const referenced = new Set([...steps.flatMap((step) => step.evidence.sourceIds), "timing"]);
  return libraryGuide({
    versionId: wholeDrive ? "drive-whole-v1" : "drive-picked-v1", provider: "Google Drive", slug: "google-drive", domain: "drive.google.com",
    scenarioId: wholeDrive ? "whole-drive" : "picked-files", scenario: wholeDrive ? "Read the whole Drive" : "Read files users pick",
    summary: wholeDrive ? "Search every file a customer can read from a server-side agent. Broad read access changes the launch schedule." : "Let customers choose the files your agent summarizes using a picker and a per-file grant.",
    difficulty: documented(wholeDrive ? "High · Restricted permission and an independent assessment." : "Moderate · A web client, consent screen, and file picker.", "scopes", wholeDrive ? "restricted" : "picker"),
    effort: estimate(wholeDrive ? "1–2 working days to prepare a review packet if the feature and callback already work. Assessment remediation is additional." : "1–3 hours for console setup and a picker test, assuming a deployed callback and Cloud project access."),
    wait: documented(wholeDrive ? "About 6 weeks for restricted-scope verification. Google gives an estimate. Confirm assessor scheduling separately." : "Brand checks usually take minutes automatically or 2–3 business days with manual review. Per-file access adds no restricted review.", "timing", wholeDrive ? "restricted" : "brand"),
    nextAction: wholeDrive ? "Write down why this feature needs access to files the customer has never selected." : "Confirm the user can choose the files the agent needs, then configure drive.file.",
    steps, sources: sources.filter((item) => referenced.has(item.id)),
    unknowns: [wholeDrive ? "The assessor's fees, work required, and completion date depend on your application." : "Your production branding status depends on the project and consent-screen configuration.", "We checked public API metadata and documentation. An authenticated test and production approval still need your account."],
  });
}

export const driveGuides = [driveGuide(false), driveGuide(true)];
