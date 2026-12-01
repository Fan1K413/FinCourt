import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/layout.css";
import "./styles/components.css";

import { request, type Disclosure, type Location } from "./api";
import { AppShell, type NavTab } from "./components/AppShell";
import {
  ActivityIcon,
  ArchiveIcon,
  NetworkIcon,
  ScaleIcon,
  ShieldIcon,
} from "./components/Icons";
import { AlertBanner } from "./components/UI";
import { ImpactView } from "./views/ImpactView";
import { KnowledgeView } from "./views/KnowledgeView";
import { LibraryView } from "./views/LibraryView";
import { LithiumView } from "./views/LithiumView";
import { ReviewsView } from "./views/ReviewsView";

type Tab = "reviews" | "library" | "impact" | "lithium" | "knowledge";

function readInitialTheme(): "light" | "dark" {
  try {
    return localStorage.getItem("fincourt-theme") === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function App() {
  const [documents, setDocuments] = useState<Disclosure[]>([]);
  const [error, setError] = useState("");
  const [mode, setMode] = useState("");
  const [tab, setTab] = useState<Tab>("reviews");
  const [returnTab, setReturnTab] = useState<Tab | null>(null);
  const [revision, setRevision] = useState(0);
  const [target, setTarget] = useState<{ claim: string; run: string } | null>(null);
  const [location, setLocation] = useState<Location | null>(null);
  const [theme, setTheme] = useState<"light" | "dark">(readInitialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("fincourt-theme", theme);
    } catch {
      // Ignore storage failures.
    }
  }, [theme]);

  const refresh = useCallback(() => {
    request<Disclosure[]>("/api/documents").then(
      items => {
        setDocuments(items);
        setError("");
      },
      problem => setError(problem.message),
    );
  }, []);

  useEffect(refresh, [refresh]);

  useEffect(() => {
    request<{ mode: string }>("/health").then(
      info => setMode(info.mode),
      problem => setError(problem.message),
    );
  }, []);

  function navigate(next: string) {
    setTab(next as Tab);
    setReturnTab(null);
    window.scrollTo(0, 0);
  }

  function openCitation(place: Location) {
    setLocation(place);
    if (tab !== "library") {
      setReturnTab(tab);
    }
    setTab("library");
    window.scrollTo(0, 0);
  }

  function openReview(claim: string, run: string) {
    setTarget({ claim, run });
    if (tab !== "reviews") {
      setReturnTab(tab);
    }
    setTab("reviews");
    window.scrollTo(0, 0);
  }

  function updateData() {
    refresh();
    setRevision(value => value + 1);
  }

  const tabs: NavTab[] = [
    {
      id: "reviews",
      edition: "01",
      label: "观点",
      title: "观点审查",
      subtitle: "按指定时点核验公告证据与财务口径换算",
      icon: <ScaleIcon size={15} />,
    },
    {
      id: "library",
      edition: "02",
      label: "资料",
      title: "资料库",
      subtitle: "SHA-256 原文件归档、分页文本与引文定位",
      icon: <ArchiveIcon size={15} />,
      count: documents.length,
    },
    {
      id: "impact",
      edition: "03",
      label: "变化",
      title: "变化影响",
      subtitle: "更正字段波及范围追踪与滚动观点重审",
      icon: <ActivityIcon size={15} />,
    },
    {
      id: "lithium",
      edition: "04",
      label: "产业链",
      title: "产业链重审",
      subtitle: "投研案卷、模拟持仓暴露与多模态凭证核验",
      icon: <NetworkIcon size={15} />,
    },
    {
      id: "knowledge",
      edition: "05",
      label: "版本",
      title: "知识版本",
      subtitle: "本体扩展验证、口令审批发布与安全回滚",
      icon: <ShieldIcon size={15} />,
    },
  ];

  return (
    <AppShell
      tabs={tabs}
      activeTab={tab}
      onNavigate={navigate}
      returnTab={returnTab}
      onReturn={() => {
        if (returnTab) {
          setTab(returnTab);
          setReturnTab(null);
          window.scrollTo(0, 0);
        }
      }}
      mode={mode}
      theme={theme}
      onToggleTheme={() => setTheme(current => (current === "light" ? "dark" : "light"))}
      docCount={documents.length}
    >
      {error && <AlertBanner message={error} />}

      <div className="workspace-view" id="reviews" hidden={tab !== "reviews"}>
        <ReviewsView
          mode={mode}
          target={target}
          revision={revision}
          openCitation={openCitation}
        />
      </div>

      <div className="workspace-view" id="library" hidden={tab !== "library"}>
        <LibraryView
          documents={documents}
          location={location}
          visible={tab === "library"}
          onImport={updateData}
        />
      </div>

      <div className="workspace-view" id="impact" hidden={tab !== "impact"}>
        <ImpactView
          mode={mode}
          revision={revision}
          onImport={updateData}
          onReview={openReview}
        />
      </div>

      <div className="workspace-view" id="lithium" hidden={tab !== "lithium"}>
        <LithiumView
          visible={tab === "lithium"}
          onImport={updateData}
          openCitation={openCitation}
        />
      </div>

      <div className="workspace-view" id="knowledge" hidden={tab !== "knowledge"}>
        <KnowledgeView visible={tab === "knowledge"} openCitation={openCitation} />
      </div>
    </AppShell>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
