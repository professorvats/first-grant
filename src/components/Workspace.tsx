"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  GitFork,
  Grid2X2,
  Menu,
  Network,
  PanelLeft,
  Search,
  X,
} from "lucide-react";
import type { Guide, ProviderResult } from "@/lib/types";
import { useWorkspaceGuide } from "@/lib/workspace-navigation";
import { Alert, AlertDescription, AlertTitle } from "./ui/alert";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { Separator } from "./ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  useSidebar,
} from "./ui/sidebar";
import { Skeleton } from "./ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import { Brand, navigateInWorkspace } from "./Brand";
import { GuideView } from "./GuideView";
import { HomeContent } from "./HomeContent";
import { OAuthProcess } from "./OAuthProcess";
import { ProviderMark } from "./ProviderMark";
import { ProviderSearch } from "./ProviderSearch";
import { ResearchActivity, useGuideResearch } from "./ResearchActivity";
import "./workspace.css";
import "./dashboard.css";

type View = "library" | "guide" | "process";
interface WorkspaceProps {
  providers: ProviderResult[];
  initialGuide: Guide | null;
  initialGuideId?: string;
  initialView?: View;
}

function WorkspaceSidebar({
  providers,
  view,
  activeSlug,
  openGuide,
  openLibrary,
  openProcess,
}: {
  providers: ProviderResult[];
  view: View;
  activeSlug?: string;
  openGuide: (id: string) => void;
  openLibrary: () => void;
  openProcess: () => void;
}) {
  const { isMobile, setOpenMobile } = useSidebar();
  function go(action: () => void) {
    if (isMobile) setOpenMobile(false);
    action();
  }
  return (
    <Sidebar collapsible="icon" className="fg-sidebar">
      <SidebarHeader className="fg-sidebar-head">
        <Brand onHome={() => go(openLibrary)} />
        {isMobile && (
          <Button
            aria-label="Close navigation"
            variant="ghost"
            size="icon"
            className="fg-close-nav"
            onClick={() => setOpenMobile(false)}
          >
            <X />
          </Button>
        )}
      </SidebarHeader>
      <SidebarContent className="fg-sidebar-content">
        <SidebarGroup>
          <SidebarGroupLabel>Workspace</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={view === "library"}
                  tooltip="Dashboard"
                >
                  <a
                    href="/"
                    aria-current={view === "library" ? "page" : undefined}
                    onClick={(event) =>
                      navigateInWorkspace(event, () => go(openLibrary))
                    }
                  >
                    <Grid2X2 />
                    <span>Dashboard</span>
                  </a>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={view === "process"}
                  tooltip="OAuth process"
                >
                  <a
                    href="/?view=process"
                    aria-current={view === "process" ? "page" : undefined}
                    onClick={(event) =>
                      navigateInWorkspace(event, () => go(openProcess))
                    }
                  >
                    <Network />
                    <span>OAuth process</span>
                  </a>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <Separator className="fg-sidebar-separator" />
        <SidebarGroup>
          <SidebarGroupLabel>Providers</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {providers
                .filter((provider) => provider.scenarios.length)
                .map((provider) => {
                  const active =
                    view === "guide" && activeSlug === provider.slug;
                  const id = provider.scenarios[0].versionId;
                  return (
                    <SidebarMenuItem key={provider.slug}>
                      <SidebarMenuButton
                        asChild
                        tooltip={provider.name}
                        isActive={active}
                      >
                        <a
                          href={"/?guide=" + encodeURIComponent(id)}
                          aria-current={active ? "page" : undefined}
                          onClick={(event) =>
                            navigateInWorkspace(event, () =>
                              go(() => openGuide(id)),
                            )
                          }
                        >
                          <ProviderMark
                            slug={provider.slug}
                            name={provider.name}
                          />
                          <span>{provider.name}</span>
                        </a>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="fg-sidebar-footer">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Source repository" asChild>
              <a
                href="https://github.com/professorvats/first-grant"
                target="_blank"
                rel="noreferrer"
              >
                <GitFork />
                <span>Source repository</span>
                <ArrowUpRight className="fg-repo-arrow" />
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function SidebarToggle() {
  const { toggleSidebar, isMobile } = useSidebar();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="fg-menu-toggle"
          aria-label={isMobile ? "Open navigation" : "Toggle sidebar"}
          onClick={toggleSidebar}
        >
          {isMobile ? <Menu /> : <PanelLeft />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>Toggle navigation</TooltipContent>
    </Tooltip>
  );
}

export function Workspace({
  providers: initialProviders,
  initialGuide,
  initialGuideId,
  initialView,
}: WorkspaceProps) {
  const nav = useWorkspaceGuide(initialGuide, initialGuideId, initialView);
  const [providers, setProviders] = useState(initialProviders);
  const [searchOpen, setSearchOpen] = useState(false);
  const requestedRun = useRef<string | null>(null);
  const takeRequestedRun = useCallback((id: string) => {
    if (requestedRun.current !== id) return false;
    requestedRun.current = null;
    return true;
  }, []);
  const [mac, setMac] = useState(false);
  const reloadProviders = useCallback(async () => {
    try {
      const response = await fetch("/api/providers", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { providers: ProviderResult[] };
      if (Array.isArray(data.providers)) setProviders(data.providers);
    } catch {
      /* The guide itself can still open from its saved ID. */
    }
  }, []);
  const finished = useCallback(
    (id: string) => {
      nav.openGuide(id);
      void reloadProviders();
    },
    [nav.openGuide, reloadProviders],
  );
  const research = useGuideResearch(finished);
  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform));
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((current) => !current);
      }
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [nav.view, nav.guideId]);
  function run(
    query: string,
    scenario?: string,
    toolkitSlug?: string,
    refresh = !toolkitSlug,
  ) {
    setSearchOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" });
    void research.run(query, scenario, toolkitSlug, refresh);
  }
  function openGuide(id: string, startAgent = false) {
    requestedRun.current = startAgent ? id : null;
    setSearchOpen(false);
    research.dismiss();
    nav.openGuide(id);
  }
  function openLibrary() {
    requestedRun.current = null;
    research.dismiss();
    nav.openLibrary();
  }
  function openProcess() {
    requestedRun.current = null;
    research.dismiss();
    nav.openProcess();
  }
  const label =
    nav.view === "guide"
      ? nav.guide?.provider || "Guide"
      : nav.view === "process"
        ? "OAuth process"
        : "Dashboard";
  const variants =
    providers.find((provider) => provider.slug === nav.guide?.slug)
      ?.scenarios || [];

  return (
    <SidebarProvider
      className="fg-workspace"
      style={
        {
          "--sidebar-width": "15rem",
          "--sidebar-width-icon": "3.65rem",
        } as CSSProperties
      }
    >
      <a className="fg-skip" href="#workspace-main">
        Skip to workspace content
      </a>
      <WorkspaceSidebar
        providers={providers}
        view={nav.view}
        activeSlug={nav.guide?.slug}
        openGuide={openGuide}
        openLibrary={openLibrary}
        openProcess={openProcess}
      />
      <SidebarInset className="fg-main-shell">
        <header className="fg-topbar">
          <div className="fg-topbar-left">
            <SidebarToggle />
            <Separator orientation="vertical" />
            <span className="fg-workspace-crumb">Workspace</span>
            <span className="fg-crumb-sep" aria-hidden="true">
              /
            </span>
            <span className="fg-active-crumb">{label}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="fg-open-search"
            onClick={() => setSearchOpen(true)}
            aria-label="Search providers"
          >
            <Search size={15} />
            <span>Search providers</span>
            <kbd>{mac ? "⌘ K" : "Ctrl K"}</kbd>
          </Button>
        </header>
        <div id="workspace-main" className="fg-workspace-main" tabIndex={-1}>
          <ResearchActivity research={research} guideId={nav.view === "guide" ? nav.guideId : null} />
          {nav.view === "library" && (
            <HomeContent
              onRunAgent={id => openGuide(id, true)}
              providers={providers}
              onOpenGuide={openGuide}
              onResearch={run}
            />
          )}
          {nav.view === "process" && <OAuthProcess />}
          {nav.view === "guide" &&
            (nav.loading ? (
              <div
                className="fg-skeleton"
                role="status"
                aria-label="Loading guide"
              >
                <Skeleton />
                <Skeleton />
                <Skeleton />
              </div>
            ) : nav.guide ? (
              <GuideView
                takeRequestedRun={takeRequestedRun}
                key={nav.guide.versionId}
                guide={nav.guide}
                scenarios={variants}
                onOpenGuide={openGuide}
                onResearch={(query, scenario) =>
                  run(query, scenario, nav.guide?.toolkitSlug, true)
                }
              />
            ) : (
              <Alert className="fg-guide-error">
                <AlertCircle />
                <AlertTitle>Guide unavailable</AlertTitle>
                <AlertDescription>
                  <p>{nav.error || "Choose a provider to open a guide."}</p>
                  <div>
                    {nav.guideId && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openGuide(nav.guideId!)}
                      >
                        Try again
                      </Button>
                    )}
                    <Button size="sm" onClick={openLibrary}>
                      Open guide library
                    </Button>
                  </div>
                </AlertDescription>
              </Alert>
            ))}
        </div>
      </SidebarInset>
      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent
          className="fg-search-dialog"
          aria-describedby="fg-search-description"
        >
          <DialogHeader>
            <DialogTitle>Find a provider</DialogTitle>
            <DialogDescription id="fg-search-description">
              Search saved guides and Composio’s OAuth directory, or research a
              public app website.
            </DialogDescription>
          </DialogHeader>
          <ProviderSearch
            mode="dialog"
            providers={providers}
            onOpenGuide={openGuide}
            onResearch={run}
          />
        </DialogContent>
      </Dialog>
    </SidebarProvider>
  );
}
