"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from "@dnd-kit/core";
import { CheckCheck, MoveRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { AgentConnection } from "./AgentConnection";
import { GuideHandoff } from "./GuideHandoff";
import { LiftedTask, StatusTab, TaskLane } from "./TaskLanes";
import {
  boardCollisions,
  nearMobileRail,
  pointerDestination,
  type Point,
  getInsertion,
  keyboardNavigation,
  type Insertion,
} from "./task-board-drag";
import {
  hasSessionOnlyProgress,
  initialTaskGroup,
  moveManualTask,
  projectCompletion,
  readProgressSnapshot,
  readTaskStatuses,
  saveProgressSnapshot,
  serializeTaskStatuses,
  statusLabels,
  subscribeToProgress,
  taskProgressKey,
  taskStatuses,
  type TaskStatus,
} from "@/lib/task-progress";
import {
  hasLinearPreparation,
  linearOverrideKey,
  linearSeedDistribution,
  overrideLinearPreparation,
} from "@/lib/linear-draft-progress";
import type { Guide, Step } from "@/lib/types";
import { BoardAgent, type BoardAgentState } from "./BoardAgent";
import type { useConnectionWatch } from "./ConnectionWatch";
import styles from "./TaskBoard.module.css";

const serverSnapshot = () => null;

type BoardProps = {
  guide: Guide;
  agent: BoardAgentState;
  connection: ReturnType<typeof useConnectionWatch>;
  onShowStep: (id: string) => void;
  onConfigure: () => void;
  onOpenPortal: (stepId: string) => void;
};

export function TaskBoard(props: BoardProps) {
  return <Board key={props.guide.versionId} {...props} />;
}

export function useTaskProgress(guide: Guide, onMove?: (status: TaskStatus) => void, verifiedConnectionId?: string) {
  const key = taskProgressKey(guide.versionId);
  const linear =
    guide.origin === "library" &&
    guide.slug === "linear" &&
    linearSeedDistribution(guide.versionId) === guide.scenarioId;
  const verified = useMemo(
    () => {
      const ids = new Set(
        guide.origin === "research"
          ? guide.steps.filter((s) => s.verifiedByResearch).map((s) => s.id)
          : [],
      );
      if (verifiedConnectionId) ids.add(verifiedConnectionId);
      return ids;
    },
    [guide, verifiedConnectionId],
  );
  const subscribe = useCallback(
    (notify: () => void) => subscribeToProgress(key, notify, onMove),
    [key, onMove],
  );
  const subscribeCredit = useCallback(
    (notify: () => void) => {
      if (!linear) return () => {};
      const stopDraft = subscribeToProgress(key, notify);
      const stopOverride = subscribeToProgress(
        linearOverrideKey(guide.versionId),
        notify,
      );
      return () => {
        stopDraft();
        stopOverride();
      };
    },
    [key, linear, guide.versionId],
  );
  const read = useCallback(() => readProgressSnapshot(key), [key]);
  const readCredit = useCallback(
    () => linear && hasLinearPreparation(guide.versionId),
    [linear, guide.versionId],
  );
  const raw = useSyncExternalStore(subscribe, read, serverSnapshot);
  const credit = useSyncExternalStore(subscribeCredit, readCredit, () => false);
  const ids = useMemo(() => guide.steps.map((s) => s.id), [guide.steps]);
  const manual = useMemo(() => readTaskStatuses(raw, ids), [raw, ids]);
  const statuses = useMemo(
    () => projectCompletion(manual, verified, credit),
    [manual, verified, credit],
  );
  useEffect(() => {
    if (raw?.trimStart().startsWith("[") && readProgressSnapshot(key) === raw) {
      saveProgressSnapshot(key, serializeTaskStatuses(manual));
    }
  }, [key, raw, manual]);

  function setStatus(
    stepId: string,
    destination: TaskStatus,
    beforeId?: string | null,
  ) {
    const current = readTaskStatuses(readProgressSnapshot(key), ids);
    const hasCredit = readCredit();
    const next = moveManualTask(
      current,
      verified,
      hasCredit,
      stepId,
      destination,
      beforeId,
    );
    if (!next) return false;
    if (
      linear &&
      stepId === "prepare" &&
      (hasCredit ? "done" : current.get(stepId)) !== destination
    )
      overrideLinearPreparation(guide.versionId);
    saveProgressSnapshot(key, serializeTaskStatuses(next), destination);
    return true;
  }
  return {
    statuses,
    verified,
    linearPrepared: credit,
    setStatus,
    sessionOnly: !!raw && hasSessionOnlyProgress(key),
  };
}

const advanceAction = {
  todo: { label: "Start task", destination: "in-progress" },
  "in-progress": { label: "Mark done", destination: "done" },
  done: { label: "Reopen task", destination: "in-progress" },
} as const;

export function TaskAdvance({
  guide,
  stepId,
  confirmHandoff = false,
  onMoved,
}: {
  guide: Guide;
  stepId: string;
  confirmHandoff?: boolean;
  onMoved: () => void;
}) {
  const { statuses, setStatus, verified, linearPrepared } =
    useTaskProgress(guide);
  const status = statuses.get(stepId);
  if (!status || verified.has(stepId)) return null;
  const { label, destination } = confirmHandoff && status !== "done"
    ? { label: "Confirm completed", destination: "done" as const }
    : advanceAction[status];
  return (
    <>
      {linearPrepared && stepId === "prepare" && (
        <p className={styles.storage}>
          Your current draft passed Linear’s schema check.
        </p>
      )}
      <Button
        type="button"
        onClick={() => {
          setStatus(stepId, destination);
          onMoved();
        }}
      >
        {label}
        <MoveRight aria-hidden="true" />
      </Button>
    </>
  );
}

function Board({ guide, agent, connection, onShowStep, onConfigure, onOpenPortal }: BoardProps) {
  const [selectedGroup, setActiveGroup] = useState<TaskStatus>();
  const {
    statuses: savedStatuses,
    verified,
    setStatus,
    sessionOnly,
  } = useTaskProgress(guide, setActiveGroup, connection.verified ? connection.stepId : undefined);
  const [dragging, setDragging] = useState<string | null>(null);
  const [insertion, setInsertion] = useState<Insertion | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const keyboard = useRef<Insertion | null>(null);
  const board = useRef<HTMLElement>(null);
  const pointer = useRef<(Point & { pointerId: number }) | null>(null);
  useEffect(() => {
    function track(event: PointerEvent) {
      if (pointer.current?.pointerId === event.pointerId) {
        pointer.current = {
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY,
        };
      }
    }
    // The release may arrive before React has rendered the final drag-over event.
    window.addEventListener("pointermove", track, true);
    window.addEventListener("pointerup", track, true);
    return () => {
      window.removeEventListener("pointermove", track, true);
      window.removeEventListener("pointerup", track, true);
    };
  }, []);
  const heading = useId();
  const dndId = useId();
  const runtimeStep = agent.runtimeStep;
  const activeCheckId =
    runtimeStep?.id ?? (agent.linear && agent.running ? "prepare" : undefined);
  const checkStatus: TaskStatus = agent.running
    ? "in-progress"
    : agent.result?.status === "verified" ||
        (!agent.result && activeCheckId && verified.has(activeCheckId))
      ? "done"
      : "todo";
  const wasRunning = useRef(false);
  useEffect(() => {
    if (agent.running) setActiveGroup("in-progress");
    else if (wasRunning.current && agent.result) {
      const completed = agent.result.status === "verified" ? "done" : "todo";
      setActiveGroup((selected) =>
        selected === "in-progress" ? completed : selected,
      );
    }
    wasRunning.current = agent.running;
  }, [agent.running, agent.result]);
  const checkLabel = agent.running
    ? "Checking"
    : checkStatus === "done"
      ? "Verified"
      : agent.result
        ? "Retry needed"
        : "Ready";
  const statuses = useMemo(() => {
    const projected = new Map(savedStatuses);
    if (activeCheckId) projected.set(activeCheckId, checkStatus);
    if (connection.stepId && connection.watching) projected.set(connection.stepId, "in-progress");
    return projected;
  }, [savedStatuses, activeCheckId, checkStatus, connection.stepId, connection.watching]);
  const previouslyWatching = useRef(false);
  useEffect(() => {
    if (connection.watching) setActiveGroup("in-progress");
    else if (previouslyWatching.current && connection.verified) {
      setActiveGroup(selected => selected === "in-progress" ? "done" : selected);
    }
    previouslyWatching.current = connection.watching;
  }, [connection.watching, connection.verified]);
  const activeGroup = selectedGroup ?? initialTaskGroup(statuses);
  const steps = useMemo(() => {
    const all = new Map(guide.steps.map((step) => [step.id, step]));
    if (runtimeStep) all.set(runtimeStep.id, runtimeStep);
    return all;
  }, [guide.steps, runtimeStep]);
  const lanes = useMemo(() => {
    const groups: Record<TaskStatus, Step[]> = {
      todo: [],
      "in-progress": [],
      done: [],
    };
    for (const [id, status] of statuses) {
      const step = steps.get(id);
      if (step) groups[status].push(step);
    }
    return groups;
  }, [statuses, steps]);
  const count = steps.size;
  const done = lanes.done.length;
  const percent = count ? Math.round((100 * done) / count) : 0;
  const lifted = dragging ? steps.get(dragging) : undefined;
  const detect = useMemo(() => boardCollisions(board, pointer, keyboard), []);
  const canAutoScroll = useCallback(
    () => !nearMobileRail(board.current, pointer.current),
    [],
  );
  const nextCoordinate = useMemo(
    () => keyboardNavigation(statuses, keyboard, setInsertion),
    [statuses],
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: nextCoordinate,
      scrollBehavior: "auto",
    }),
  );
  const announcements: Announcements = {
    onDragStart({ active }) {
      return "Picked up " + steps.get(active.data.current?.stepId)?.title + ".";
    },
    onDragOver({ over }) {
      const target = keyboard.current ?? getInsertion(over);
      if (!target) return "Outside the task board.";
      const next = target.before && steps.get(target.before);
      return (
        statusLabels[target.status] +
        (next ? ", before " + next.title : ", at the end") +
        "."
      );
    },
    onDragEnd({ over }) {
      return over ? "Task dropped." : "Order unchanged.";
    },
    onDragCancel() {
      return "Move cancelled.";
    },
  };

  function focusControl(id: string, selector: string) {
    requestAnimationFrame(() => {
      const node = Array.from(
        board.current?.querySelectorAll<HTMLElement>("[data-task-id]") ?? [],
      ).find((el) => el.dataset.taskId === id);
      node
        ?.querySelector<HTMLElement>(selector)
        ?.focus({ preventScroll: true });
    });
  }

  function fromMenu(step: Step, destination: TaskStatus) {
    if (statuses.get(step.id) === destination) return;
    if (setStatus(step.id, destination))
      setAnnouncement(
        step.title + " moved to " + statusLabels[destination] + ".",
      );
    focusControl(step.id, "[role=combobox]");
  }

  function resetDrag() {
    keyboard.current = null;
    pointer.current = null;
    setDragging(null);
    setInsertion(null);
  }

  function drop(event: DragEndEvent) {
    const id = event.active.data.current?.stepId;
    const target =
      keyboard.current ??
      pointerDestination(board.current, pointer.current, id);
    if (id && target) setStatus(id, target.status, target.before);
    if (id && keyboard.current) focusControl(id, "[data-task-grip]");
    resetDrag();
  }

  return (
    <section
      ref={board}
      className={styles.board}
      aria-labelledby={heading}
      data-drag-active={!!dragging || undefined}
    >
      <header className={styles.header}>
        <h2 id={heading}>Task board</h2>
        {count > 0 && (
          <div className={styles.progressArea}>
            <div className={styles.progressLabel}>
              <span>
                <strong>{done}</strong> of {count} done
              </span>
              <span>{percent}%</span>
            </div>
            <Progress
              aria-label="Task completion"
              value={percent}
              getValueLabel={() => done + " of " + count + " tasks done"}
              className={styles.progress}
            />
          </div>
        )}
      </header>
      <BoardAgent
        guide={guide}
        agent={agent}
        connection={connection}
        statuses={savedStatuses}
        onShowStep={onShowStep}
        onConfigure={onConfigure}
        onOpenPortal={onOpenPortal}
      />
      <div className="fg-board-tools">
        <GuideHandoff guide={guide} steps={Array.from(steps.values())} statuses={statuses} result={agent.result} />
        <AgentConnection />
      </div>
      {count === 0 ? (
        <div className={styles.noTasks}>
          <CheckCheck aria-hidden="true" />
          <p>
            There are no setup tasks in this guide yet. Check its open questions
            for what to verify first.
          </p>
        </div>
      ) : (
        <DndContext
          id={dndId}
          sensors={sensors}
          collisionDetection={detect}
          autoScroll={{ canScroll: canAutoScroll }}
          accessibility={{
            announcements,
            screenReaderInstructions: {
              draggable:
                "Press Space or Enter to pick up a task. Use Up and Down to reorder, Left and Right to switch columns. Press Space or Enter to drop, or Escape to cancel.",
            },
          }}
          onDragStart={({ active, activatorEvent }) => {
            const id = active.data.current?.stepId;
            const status = statuses.get(id);
            if (!status) return;
            setDragging(id);
            if (activatorEvent instanceof PointerEvent) {
              pointer.current = {
                pointerId: activatorEvent.pointerId,
                x: activatorEvent.clientX,
                y: activatorEvent.clientY,
              };
            }
            if (activatorEvent instanceof KeyboardEvent) {
              const group = lanes[status];
              const slot = {
                status,
                before:
                  group[group.findIndex((s) => s.id === id) + 1]?.id ?? null,
              };
              keyboard.current = slot;
              setInsertion(slot);
            }
          }}
          onDragOver={({ over }) => {
            if (!keyboard.current) setInsertion(getInsertion(over));
          }}
          onDragEnd={drop}
          onDragCancel={resetDrag}
        >
          <div
            data-status-rail
            className={styles.filters}
            role="group"
            aria-label="Task status"
          >
            {taskStatuses.map((status) => (
              <StatusTab
                key={status}
                status={status}
                count={lanes[status].length}
                selected={activeGroup === status}
                hovered={!!dragging && insertion?.status === status}
                onSelect={() => setActiveGroup(status)}
              />
            ))}
          </div>
          <div className={styles.columns}>
            {taskStatuses.map((status) => (
              <TaskLane
                key={status}
                status={status}
                steps={lanes[status]}
                verified={verified}
                checkId={activeCheckId}
                checkLabel={checkLabel}
                watchingId={connection.watching ? connection.stepId : undefined}
                selected={activeGroup === status}
                dragging={!!dragging}
                insertion={insertion}
                onOpen={onShowStep}
                onMove={fromMenu}
              />
            ))}
          </div>
          {typeof document !== "undefined" &&
            createPortal(
              <DragOverlay
                dropAnimation={null}
                zIndex={80}
                style={{ pointerEvents: "none" }}
              >
                {lifted ? <LiftedTask step={lifted} /> : null}
              </DragOverlay>,
              document.body,
            )}
          <p className={styles.storage}>
            {sessionOnly
              ? "Browser storage is unavailable. Progress lasts for this visit."
              : "Progress is saved in this browser."}
          </p>
          <span aria-live="polite" aria-atomic="true" className="sr-only">
            {announcement}
          </span>
        </DndContext>
      )}
    </section>
  );
}
