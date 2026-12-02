import { useCallback, useEffect, useState } from "react";
import { request, type Disclosure } from "../api";
import { QuickLookSheet } from "../components/evidence/QuickLookSheet";
import { ErrorState } from "../components/ui/States";
import { useRoute, type WorkspaceTab } from "../lib/router";
import { MarketingPage } from "../marketing/MarketingPage";
import { Dossiers } from "../workspace/dossiers/Dossiers";
import { Impact } from "../workspace/impact/Impact";
import { Knowledge } from "../workspace/knowledge/Knowledge";
import { Library, type Location } from "../workspace/library/Library";
import { Overview } from "../workspace/overview/Overview";
import { Reviews } from "../workspace/reviews/Reviews";
import { WORKSPACE_NAV, WorkspaceShell } from "../workspace/shell/WorkspaceShell";

export function App() {
  const { route, navigateTo, navigateTab } = useRoute();
  const [documents, setDocuments] = useState<Disclosure[]>([]);
  const [error, setError] = useState("");
  const [mode, setMode] = useState("");
  const [revision, setRevision] = useState(0);
  const [target, setTarget] = useState<{ claim: string; run: string } | null>(null);
  const [externalEventId, setExternalEventId] = useState<string | undefined>(undefined);
  const [location, setLocation] = useState<Location | null>(null);
  const [quickLookLoc, setQuickLookLoc] = useState<Location | null>(null);
  const [citationOrigin, setCitationOrigin] = useState<WorkspaceTab | null>(null);

  const activeTab: WorkspaceTab = route.area === "workspace" ? route.tab : "overview";

  const refresh = useCallback(() => {
    request<Disclosure[]>("/api/documents").then(
      items => {
        setDocuments(items);
        setError("");
      },
      problem => setError(problem.message),
    );
  }, []);

  useEffect(() => {
    if (route.area !== "workspace") return;
    refresh();
    request<{ mode: string }>("/health").then(
      info => setMode(info.mode),
      problem => setError(problem.message),
    );
  }, [route.area, refresh]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.area, activeTab]);

  function openCitation(place: Location) {
    setQuickLookLoc(null);
    setCitationOrigin(activeTab);
    setLocation(place);
    navigateTab("library");
  }

  function updateData() {
    refresh();
    setRevision(value => value + 1);
  }

  if (route.area === "marketing") {
    return (
      <MarketingPage
        onEnterWorkspace={(tab = "overview") => {
          navigateTab(tab);
        }}
      />
    );
  }

  const originNav = citationOrigin
    ? WORKSPACE_NAV.find(item => item.id === citationOrigin)
    : undefined;

  return (
    <WorkspaceShell
      activeTab={activeTab}
      mode={mode}
      onSelectTab={tab => {
        if (tab !== "library") setCitationOrigin(null);
        navigateTab(tab);
      }}
      onGoMarketing={() => navigateTo({ area: "marketing" })}
    >
      {error && (
        <ErrorState
          title="后端连接异常"
          message={error}
          note="请确认后端 API 服务（默认 127.0.0.1:8000）正在运行。"
          onRetry={refresh}
        />
      )}

      <div className="workspace-view" id="overview" hidden={activeTab !== "overview"}>
        <Overview
          mode={mode}
          documents={documents}
          revision={revision}
          onNavigate={tab => navigateTab(tab)}
          onOpenClaim={claimId => {
            setTarget({ claim: claimId, run: "" });
            navigateTab("reviews");
          }}
          onOpenDocument={doc => {
            setCitationOrigin("overview");
            setLocation({
              document: doc.id,
              version: doc.parses.at(-1)?.version ?? "v1",
              page: 1,
            });
            navigateTab("library");
          }}
          onOpenEvent={eventId => {
            setExternalEventId(eventId);
            navigateTab("impact");
          }}
        />
      </div>

      <div className="workspace-view" id="reviews" hidden={activeTab !== "reviews"}>
        <Reviews
          mode={mode}
          target={target}
          revision={revision}
          openCitation={openCitation}
          onQuickLook={place => setQuickLookLoc(place)}
        />
      </div>

      <div className="workspace-view" id="library" hidden={activeTab !== "library"}>
        <Library
          documents={documents}
          location={location}
          visible={activeTab === "library"}
          originLabel={originNav?.title}
          onReturnOrigin={
            citationOrigin
              ? () => {
                  const backTab = citationOrigin;
                  setCitationOrigin(null);
                  navigateTab(backTab);
                }
              : undefined
          }
          onImport={updateData}
        />
      </div>

      <div className="workspace-view" id="impact" hidden={activeTab !== "impact"}>
        <Impact
          mode={mode}
          revision={revision}
          externalEventId={externalEventId}
          onImport={updateData}
          onReview={(claim, run) => {
            setTarget({ claim, run });
            navigateTab("reviews");
          }}
        />
      </div>

      <div className="workspace-view" id="lithium" hidden={activeTab !== "dossiers"}>
        <Dossiers
          visible={activeTab === "dossiers"}
          onImport={updateData}
          openCitation={openCitation}
        />
      </div>

      <div className="workspace-view" id="knowledge" hidden={activeTab !== "knowledge"}>
        <Knowledge
          visible={activeTab === "knowledge"}
          openCitation={openCitation}
        />
      </div>

      <QuickLookSheet
        location={quickLookLoc}
        documents={documents}
        onClose={() => setQuickLookLoc(null)}
        onOpenLibrary={openCitation}
      />
    </WorkspaceShell>
  );
}
