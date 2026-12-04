export type WorkspaceView = "library" | "guide" | "process";
export type WorkspaceLocation = { view: WorkspaceView; guideId: string | null };

export function workspaceLocation(params: URLSearchParams): WorkspaceLocation {
  const id = params.get("guide");
  if (id) return { view: "guide", guideId: id };
  return { view: params.get("view") === "process" ? "process" : "library", guideId: null };
}

export function workspaceHref(view: WorkspaceView, guideId?: string | null) {
  if (view === "guide" && guideId) return "/?guide=" + encodeURIComponent(guideId);
  return view === "process" ? "/?view=process" : "/";
}

export function validGuideId(id: string) {
  return /^[a-zA-Z0-9-]{1,100}$/.test(id);
}
