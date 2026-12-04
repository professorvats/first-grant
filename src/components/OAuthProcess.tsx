"use client";

import { ArrowUpRight, KeyRound, Link2 } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  accountStates,
  connectionSteps,
  methodCheckDate,
  oauthDocs,
  toolkitRegistration,
} from "@/data/oauth-process";
import styles from "./OAuthProcess.module.css";

function SourceLink({
  url,
  children,
}: {
  url: string;
  children: React.ReactNode;
}) {
  return (
    <a
      className={styles.sourceLink}
      href={url}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
      <ArrowUpRight aria-hidden="true" size={13} />
    </a>
  );
}

export function RegistrationOptions({ slug }: { slug: string }) {
  const toolkit = toolkitRegistration[slug];
  return (
    <Card className={styles.registrationCard}>
      <CardContent className={styles.compactContent}>
        <Accordion type="single" collapsible>
          <AccordionItem value="ownership" className={styles.cleanAccordion}>
            <AccordionTrigger className={styles.compactTrigger}>
              <span className={styles.compactTitle}>
                <KeyRound aria-hidden="true" size={17} />
                Registration options
              </span>
              <Badge
                variant="outline"
                className={toolkit ? styles.methodBadge : styles.unknownBadge}
              >
                {toolkit
                  ? "Managed OAuth2 available"
                  : "Managed method unconfirmed"}
              </Badge>
            </AccordionTrigger>
            <AccordionContent className={styles.accordionBody}>
              {toolkit ? (
                <>
                  <p>
                    For {toolkit.name} user consent, Composio supplies an{" "}
                    <code>{toolkit.managedSchemes[0]}</code> app. You can start
                    a test connection with its registration. The provider setup
                    checklist applies when you need your own app.
                  </p>
                  <p>{toolkit.scopeNote}</p>
                  <p className={styles.subtle}>
                    The toolkit also lists{" "}
                    <code>{toolkit.otherSchemes[0]}</code> outside its managed
                    OAuth methods. Method metadata checked{" "}
                    <time dateTime={methodCheckDate}>4 Dec 2026</time>.
                  </p>
                  <SourceLink url={toolkit.toolkitUrl}>
                    {toolkit.name} toolkit
                  </SourceLink>
                </>
              ) : (
                <>
                  <p>
                    Search the directory for the exact toolkit, then check its{" "}
                    <code>composio_managed_auth_schemes</code> field. A listed
                    OAuth method lets you reuse Composio’s registration. When
                    the method is absent, plan to register your own app.
                  </p>
                  <SourceLink url={oauthDocs.directory}>
                    Check the managed OAuth directory
                  </SourceLink>
                </>
              )}
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </CardContent>
    </Card>
  );
}

const concepts = [
  {
    title: "OAuth app",
    body: "The identity registered at Notion. It defines which app asks for access and where authorization returns.",
  },
  {
    title: "Integration",
    body: "Atlas’s code for reading selected pages and creating summaries. It runs the product feature.",
  },
  {
    title: "User connection",
    body: "Maya’s grant to that app for specific pages. A second customer authorizes their own workspace.",
  },
] as const;

function RegistrationPanel() {
  return (
    <div className={styles.panel}>
      <h2>Choose who owns the OAuth app</h2>
      <Accordion type="multiple" className={styles.routes}>
        <AccordionItem value="managed">
          <AccordionTrigger>
            <span>
              <strong>Use Composio’s app</strong>
              <small>When its managed permissions cover your feature.</small>
            </span>
          </AccordionTrigger>
          <AccordionContent>
            <p>
              Composio maintains the provider registration, credentials and
              redirect URI. Managed apps work in production and may share
              app-level provider limits across Composio customers.
            </p>
            <SourceLink url={oauthDocs.directory}>
              Managed app directory
            </SourceLink>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="custom">
          <AccordionTrigger>
            <span>
              <strong>Register your own app</strong>
              <small>
                For custom branding, additional permissions, separate quota or a
                provider without managed OAuth.
              </small>
            </span>
          </AccordionTrigger>
          <AccordionContent>
            <p>
              Your app name appears on the provider’s consent screen. Register
              the callback shown in Composio, create a custom auth config with
              the client credentials, then pass its ID when creating each user’s
              session.
            </p>
            <SourceLink url={oauthDocs.ownership}>
              Managed and custom auth
            </SourceLink>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
      <Accordion type="single" collapsible className={styles.details}>
        <AccordionItem value="notes">
          <AccordionTrigger>Registration and approval details</AccordionTrigger>
          <AccordionContent className={styles.registrationNotes}>
            <section>
              <h3>Who handles user tokens?</h3>
              <p>
                Composio handles connected-account tokens in both routes. If you
                move users to a new OAuth app later, each user must authorize it
                once.
              </p>
              <SourceLink url={oauthDocs.ownership}>
                Managed and custom auth
              </SourceLink>
            </section>
            <section>
              <h3>Which starter apps support managed OAuth?</h3>
              <p>
                Composio reports managed support per authentication method.
                These are the published toolkit settings checked on 4 Dec 2026.
              </p>
              <div className={styles.methods}>
                {Object.values(toolkitRegistration).map((item) => (
                  <div key={item.slug}>
                    <SourceLink url={item.toolkitUrl}>{item.name}</SourceLink>
                    <span>
                      <code>OAUTH2</code> managed
                    </span>
                    <small>
                      Also offered separately · {item.otherSchemes[0]}
                    </small>
                  </div>
                ))}
              </div>
            </section>
            <section>
              <h3>What can an agent prepare?</h3>
              <p>
                An agent can find the registration form, map the feature to
                permissions, draft a scope justification and validate a Linear
                manifest. The developer signs in, reviews the values, saves the
                app and submits any required review. The provider decides
                approval.
              </p>
            </section>
            <section>
              <h3>Why does Slack have two managed apps?</h3>
              <p>
                Slack has approved Standard, which has higher method limits.
                Legacy has lower limits and supports four additional triggers
                for channel, direct, bot and general received messages. Check
                which trigger your feature needs before selecting an app.
              </p>
              <SourceLink url={oauthDocs.slack}>
                Compare Slack triggers and rate limits
              </SourceLink>
            </section>
            <section>
              <h3>When does Marketplace review apply?</h3>
              <p>
                Check the provider’s direct-install rules and directory-listing
                rules separately. Notion’s public integration can accept direct
                authorizations before a Marketplace listing. Its 5–10 business
                day estimate is for a first response to a listing submission.
              </p>
              <SourceLink url={oauthDocs.notionListing}>
                Notion Marketplace review
              </SourceLink>
            </section>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </div>
  );
}

export function OAuthProcess() {
  return (
    <section className={styles.process} aria-labelledby="oauth-process-title">
      <div className={styles.intro}>
        <h1 id="oauth-process-title">The OAuth process</h1>
        <p>
          Register an app with the provider once. Each user then grants that app
          access to their account.
        </p>
      </div>
      <Tabs defaultValue="register" className={styles.tabs}>
        <TabsList className={styles.tabList} aria-label="OAuth lifecycle">
          <TabsTrigger value="register">App registration</TabsTrigger>
          <TabsTrigger value="connect">First connection</TabsTrigger>
          <TabsTrigger value="access">Ongoing access</TabsTrigger>
        </TabsList>
        <TabsContent value="register">
          <RegistrationPanel />
        </TabsContent>
        <TabsContent value="connect">
          <div className={styles.panel}>
            <h2>Connect one test account</h2>
            <p className={styles.example}>
              Maya is connecting Notion to Atlas, a fictional agent that
              summarizes the pages she chooses.
            </p>
            <ol className={styles.steps}>
              {connectionSteps.map((step, index) => (
                <li key={step.title}>
                  <span className={styles.number} aria-hidden="true">
                    {index + 1}
                  </span>
                  <div>
                    <span className={styles.actor}>{step.actor}</span>
                    <h3>{step.title}</h3>
                    <p>{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className={styles.links}>
              <SourceLink url={oauthDocs.connect}>
                Starting a Connect Link
              </SourceLink>
              <SourceLink url={oauthDocs.customTools}>
                Using a connection with your own tools
              </SourceLink>
            </div>
            <Accordion type="single" collapsible className={styles.details}>
              <AccordionItem value="own-callback">
                <AccordionTrigger>
                  What if my own backend handles OAuth?
                </AccordionTrigger>
                <AccordionContent>
                  <p>
                    Register your backend’s callback at the provider. Use the
                    authorization-code flow with a per-request state bound to
                    the signed-in user and PKCE with S256 where supported.
                    Validate the return, exchange the code server-side and store
                    the resulting grant for that user. Your backend owns
                    refresh, revocation and reconnect handling.
                  </p>
                  <SourceLink url="https://www.rfc-editor.org/rfc/rfc9700.html#section-2.1.1">
                    OAuth authorization-code guidance
                  </SourceLink>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </div>
        </TabsContent>
        <TabsContent value="access">
          <div className={styles.panel}>
            <h2>Maintain the user’s grant</h2>
            <div className={styles.lifeRows}>
              {accountStates.map((s) => (
                <div key={s.state}>
                  <Badge variant="outline" className={styles.status}>
                    {s.state}
                  </Badge>
                  <div>
                    <h3>{s.title}</h3>
                    <p>{s.body}</p>
                  </div>
                </div>
              ))}
            </div>
            <p className={styles.note}>
              <Link2 aria-hidden="true" size={15} />
              The backend can keep the connected-account ID and receive tool
              results. Keep client secrets, access tokens and refresh tokens out
              of the model, logs and shared guide.
            </p>
            <div className={styles.links}>
              <SourceLink url={oauthDocs.accounts}>
                Connected account lifecycle
              </SourceLink>
              <SourceLink url={oauthDocs.revoke}>
                What revocation confirms
              </SourceLink>
            </div>
          </div>
        </TabsContent>
      </Tabs>
      <Accordion type="single" collapsible className={styles.glossary}>
        <AccordionItem value="terms">
          <AccordionTrigger>
            OAuth app, integration and user connection
          </AccordionTrigger>
          <AccordionContent>
            <p>
              Maya uses Atlas, a fictional agent that summarizes selected Notion
              pages.
            </p>
            <dl className={styles.terms}>
              {concepts.map((item) => (
                <div key={item.title}>
                  <dt>{item.title}</dt>
                  <dd>{item.body}</dd>
                </div>
              ))}
            </dl>
            <SourceLink url={oauthDocs.auth}>
              Composio authentication guide
            </SourceLink>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </section>
  );
}
