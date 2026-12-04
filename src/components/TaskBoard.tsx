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
import {
  Bot,
  Building2,
  CheckCheck,
  ChevronRight,
  Circle,
  CircleCheck,
  CircleDot,
  MoveRight,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import {
  hasSessionOnlyProgress,
  initialTaskGroup,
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
import type { Guide, Step } from "@/lib/types";
import styles from "./TaskBoard.module.css";

const statusIcons = {
  todo: Circle,
  "in-progress": CircleDot,
  done: CircleCheck,
};
const ownerIcons = {
  Developer: UserRound,
  Agent: Bot,
  Provider: Building2,
  "Workspace admin": ShieldCheck,
};
const emptyGroups = {
  todo: "No tasks left to start.",
  "in-progress": "No tasks in progress.",
  done: "No completed tasks yet.",
};
const serverSnapshot = () => null;

type BoardProps = { guide: Guide; onShowStep: (id: string) => void };

export function TaskBoard(props: BoardProps) {
  return <Board key={props.guide.versionId} {...props} />;
}

function useTaskProgress(guide: Guide, onMove?: (status: TaskStatus) => void) {
  const key = taskProgressKey(guide.versionId);
  const subscribe = useCallback(
    (notify: () => void) => subscribeToProgress(key, notify, onMove),
    [key, onMove],
  );
  const read = useCallback(() => readProgressSnapshot(key), [key]);
  const raw = useSyncExternalStore(subscribe, read, serverSnapshot);
  const ids = useMemo(() => guide.steps.map((s) => s.id), [guide.steps]);
  const statuses = useMemo(() => readTaskStatuses(raw, ids), [raw, ids]);
  useEffect(() => {
    if (raw?.trimStart().startsWith("[") && readProgressSnapshot(key) === raw) {
      saveProgressSnapshot(key, serializeTaskStatuses(statuses));
    }
  }, [key, raw, statuses]);

  function setStatus(stepId: string, destination: TaskStatus) {
    const current = readTaskStatuses(readProgressSnapshot(key), ids);
    if (!current.has(stepId) || current.get(stepId) === destination)
      return false;
    current.set(stepId, destination);
    saveProgressSnapshot(key, serializeTaskStatuses(current), destination);
    return true;
  }
  return {
    statuses,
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
  onMoved,
}: {
  guide: Guide;
  stepId: string;
  onMoved: () => void;
}) {
  const { statuses, setStatus } = useTaskProgress(guide);
  const status = statuses.get(stepId);
  if (!status) return null;
  const { label, destination } = advanceAction[status];
  return (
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
  );
}

function Board({ guide, onShowStep }: BoardProps) {
  const [selectedGroup, setActiveGroup] = useState<TaskStatus>();
  const { statuses, setStatus, sessionOnly } = useTaskProgress(
    guide,
    setActiveGroup,
  );
  const count = guide.steps.length;
  const [dragging, setDragging] = useState<string>();
  const [over, setOver] = useState<TaskStatus>();
  const [announcement, setAnnouncement] = useState("");
  const activeGroup = selectedGroup ?? initialTaskGroup(statuses);
  const controls = useRef(new Map<string, HTMLButtonElement>());
  const heading = useId();
  const doneCount = guide.steps.filter(
    (step) => statuses.get(step.id) === "done",
  ).length;
  const percent = count ? Math.round((100 * doneCount) / count) : 0;

  function move(step: Step, destination: TaskStatus, keepFocus = false) {
    if (!setStatus(step.id, destination)) return;
    setAnnouncement(
      step.title + " moved to " + statusLabels[destination] + ".",
    );
    if (keepFocus)
      requestAnimationFrame(() =>
        controls.current.get(step.id)?.focus({ preventScroll: true }),
      );
  }

  function endDrag() {
    setDragging(undefined);
    setOver(undefined);
  }

  return (
    <section className={styles.board} aria-labelledby={heading}>
      <header className={styles.header}>
        <h2 id={heading}>Task board</h2>
        {count > 0 && (
          <div className={styles.progressArea}>
            <div className={styles.progressLabel}>
              <span>
                <strong>{doneCount}</strong> of {count} done
              </span>
              <span>{percent}%</span>
            </div>
            <Progress
              aria-label="Task completion"
              value={percent}
              getValueLabel={() => doneCount + " of " + count + " tasks done"}
              className={styles.progress}
            />
          </div>
        )}
      </header>
      {count === 0 ? (
        <div className={styles.noTasks}>
          <CheckCheck aria-hidden="true" />
          <p>
            There are no setup tasks in this guide yet. Check its open questions
            for what to verify first.
          </p>
        </div>
      ) : (
        <>
          <div className={styles.filters} role="group" aria-label="Task status">
            {taskStatuses.map((status) => (
              <Button
                key={status}
                type="button"
                variant="ghost"
                size="sm"
                aria-pressed={activeGroup === status}
                onClick={() => setActiveGroup(status)}
              >
                {statusLabels[status]}
                <span className={styles.filterCount}>
                  {
                    guide.steps.filter((s) => statuses.get(s.id) === status)
                      .length
                  }
                </span>
              </Button>
            ))}
          </div>
          <div className={styles.columns}>
            {taskStatuses.map((status) => {
              const tasks = guide.steps.filter(
                (s) => statuses.get(s.id) === status,
              );
              const Icon = statusIcons[status];
              const isTarget = !!dragging && statuses.get(dragging) !== status;
              return (
                <section
                  key={status}
                  aria-label={statusLabels[status]}
                  data-task-status={status}
                  data-active={activeGroup === status}
                  data-drop-target={isTarget || undefined}
                  data-hovered={(isTarget && over === status) || undefined}
                  className={styles.column}
                  onDragOver={(event) => {
                    if (!isTarget) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                    if (over !== status) setOver(status);
                  }}
                  onDragLeave={(event) => {
                    if (
                      !(event.relatedTarget instanceof Node) ||
                      !event.currentTarget.contains(event.relatedTarget)
                    )
                      setOver(undefined);
                  }}
                  onDrop={(event) => {
                    if (!dragging) return;
                    event.preventDefault();
                    const step = guide.steps.find((s) => s.id === dragging);
                    if (step) move(step, status);
                    endDrag();
                  }}
                >
                  <h3 className={styles.columnTitle}>
                    <Icon aria-hidden="true" className={styles.statusIcon} />
                    {statusLabels[status]}
                    <span className={styles.count}>{tasks.length}</span>
                  </h3>
                  {tasks.length === 0 ? (
                    <p className={styles.empty}>
                      {isTarget ? "Drop task here" : emptyGroups[status]}
                    </p>
                  ) : (
                    <ul className={styles.tasks}>
                      {tasks.map((step) => {
                        const Owner = ownerIcons[step.owner];
                        return (
                          <li
                            key={step.id}
                            data-task-id={step.id}
                            className={styles.task}
                            draggable
                            data-dragging={dragging === step.id || undefined}
                            onDragStart={(event) => {
                              event.dataTransfer.effectAllowed = "move";
                              event.dataTransfer.setData("text/plain", step.id);
                              setDragging(step.id);
                            }}
                            onDragEnd={endDrag}
                          >
                            <Button
                              type="button"
                              variant="ghost"
                              className={styles.title}
                              aria-label={"Open " + step.title}
                              onClick={() => onShowStep(step.id)}
                            >
                              <span>{step.title}</span>
                              <ChevronRight aria-hidden="true" />
                            </Button>
                            <div className={styles.taskFooter}>
                              <span className={styles.owner}>
                                <Owner aria-hidden="true" />
                                {step.owner}
                              </span>
                              <Select
                                value={status}
                                onValueChange={(value) =>
                                  move(step, value as TaskStatus, true)
                                }
                              >
                                <SelectTrigger
                                  size="sm"
                                  className={styles.move}
                                  aria-label={"Move " + step.title}
                                  ref={(node) => {
                                    if (node)
                                      controls.current.set(step.id, node);
                                    else controls.current.delete(step.id);
                                  }}
                                >
                                  <MoveRight aria-hidden="true" />
                                  <span>Move</span>
                                </SelectTrigger>
                                <SelectContent position="popper" align="end">
                                  {taskStatuses.map((item) => (
                                    <SelectItem key={item} value={item}>
                                      {statusLabels[item]}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
          <p className={styles.storage}>
            {sessionOnly
              ? "Browser storage is unavailable. Progress lasts for this visit."
              : "Progress is saved in this browser."}
          </p>
          <span aria-live="polite" aria-atomic="true" className="sr-only">
            {announcement}
          </span>
        </>
      )}
    </section>
  );
}
